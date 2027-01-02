"""Inference components of the DiT flow model.

The release takes one music token per audio frame, two text embeddings and the
learned null vocal reference. The solver calls the same conditional forward
for a complete song or for the valid portion of a streaming window.
"""

from typing import Optional

import torch
from torch import nn
from torch.nn import functional as F


class TimestepEmbedding(nn.Module):
    def __init__(self, hidden_dim: int, frequency_embedding_size: int = 256):
        super().__init__()
        self.mlp = nn.Sequential(
            nn.Linear(frequency_embedding_size, hidden_dim, bias=True),
            nn.SiLU(),
            nn.Linear(hidden_dim, hidden_dim, bias=True),
        )
        self.frequency_embedding_size = frequency_embedding_size
        self._freqs = None

    def freqs(self, device: torch.device, max_period: int = 10000) -> torch.Tensor:
        """Cached sinusoidal frequencies on ``device`` (same CPU-computed bits as the reference)."""
        cached = self._freqs
        if cached is not None and cached.device == device and max_period == 10000:
            return cached
        half = self.frequency_embedding_size // 2
        computed = torch.exp(
            -torch.log(torch.tensor(max_period)) * torch.arange(start=0, end=half, dtype=torch.float32) / half
        ).to(device=device)
        if max_period == 10000 and not torch.compiler.is_compiling():
            self._freqs = computed
        return computed

    @staticmethod
    def timestep_embedding(
        t: torch.Tensor, dim: int, max_period: int = 10000, freqs: Optional[torch.Tensor] = None
    ) -> torch.Tensor:
        half = dim // 2
        if freqs is None:
            freqs = torch.exp(
                -torch.log(torch.tensor(max_period)) * torch.arange(start=0, end=half, dtype=torch.float32) / half
            ).to(device=t.device)
        args = t[:, None].float() * freqs[None]
        embedding = torch.cat([torch.cos(args), torch.sin(args)], dim=-1)
        if dim % 2:
            embedding = torch.cat([embedding, torch.zeros_like(embedding[:, :1])], dim=-1)
        return embedding

    def forward(self, t: torch.Tensor) -> torch.Tensor:
        """
        Args:
            t: [N] or [N, T] — values in [0, 1] for GRN signal ratio.
        Returns:
            [..., hidden_dim] embedding.
        """
        # Flatten leading dims so we can run the sinusoid uniformly
        original_shape = t.shape
        t_flat = t.reshape(-1)
        t_freq = self.timestep_embedding(t_flat, self.frequency_embedding_size, freqs=self.freqs(t_flat.device))
        t_freq = t_freq.to(dtype=self.mlp[0].weight.dtype)
        t_emb = self.mlp(t_freq)
        # Restore leading dims
        return t_emb.reshape(*original_shape, -1)


class FlowText2Music(nn.Module):
    """The in-context timestep, final-norm, patch-one path used by Flash."""

    def __init__(self, hidden, text_width, state):
        super().__init__()
        self.target_proj = nn.Linear(128, hidden)
        self.src_proj = nn.Linear(128, hidden)
        self.proj_in = nn.Conv1d(4 * hidden, hidden, 1)
        self.proj_out = nn.ConvTranspose1d(hidden, hidden, 1)
        self.prompt_proj = nn.Linear(text_width, hidden)
        self.lyric_proj = nn.Linear(text_width, hidden)
        self.flow_head = nn.Linear(hidden, 128)
        self.t_embed = TimestepEmbedding(hidden)
        self.embeddings = nn.Module()
        for name in ("mask_embed", "time_embed", "ace_music_token_embed"):
            size, width = state[f"embeddings.{name}.weight"].shape
            setattr(self.embeddings, name, nn.Embedding(size, width))
        music_width = self.embeddings.ace_music_token_embed.embedding_dim
        self.embeddings.ace_music_token_proj = nn.Linear(music_width, hidden, bias=False)
        self.vocal_ref_encoder = nn.Module()
        self.vocal_ref_encoder.null_token = nn.Parameter(torch.empty(1, 1, hidden))

    def prepare_window(self, source, chunk_mask, music_tokens, prompt, lyric):
        """Precompute the ODE-invariant projections, embeddings, RoPE and reverse index once per window."""
        dtype = self.proj_in.weight.dtype
        length = len(source)
        device = source.device
        pos = torch.arange(length, device=device)
        # Each call starts at the training silence prefix. Time IDs mark every fifth frame.
        table = self.embeddings.time_embed
        marks = torch.where(pos % 5 == 0, (pos // 5 + 1).clamp_max(table.num_embeddings - 1), 0)
        src_emb = self.src_proj(source.to(dtype))
        mask_emb = self.embeddings.mask_embed(chunk_mask)
        time_emb = table(marks)
        static_tail = torch.cat([src_emb, mask_emb, time_emb], dim=-1)
        music_h = self.embeddings.ace_music_token_proj(self.embeddings.ace_music_token_embed(music_tokens))

        prompt_h = self.prompt_proj(prompt)
        lyric_h = self.lyric_proj(lyric)
        vocal = self.vocal_ref_encoder.null_token.to(prompt_h.dtype)
        prefix_h = torch.cat([prompt_h, lyric_h, vocal], dim=1)
        total_len = prefix_h.shape[1] + 1 + length
        positions = self.transformer.positions(total_len, prefix_h.dtype)
        reverse = torch.arange(total_len - 1, -1, -1, device=device, dtype=torch.long)
        self.t_embed.freqs(device)
        return prefix_h, static_tail, music_h, positions, reverse

    def forward(self, value, source, chunk_mask, music_tokens, time, prompt, lyric, *, prepared=None):
        """Run the forward at one ODE time on one song, including its padded tail."""
        if prepared is None:
            prepared = self.prepare_window(source, chunk_mask, music_tokens, prompt, lyric)
        prefix_h, static_tail, music_h, positions, reverse = prepared
        dtype = self.proj_in.weight.dtype
        length = value.shape[0]
        target_emb = self.target_proj(value.to(dtype))
        audio_4d_flat = torch.cat([target_emb, static_tail], dim=-1)
        # These are the patch_size == 1 branches of the native patchifier and depatchifier.
        audio_h = F.linear(audio_4d_flat, self.proj_in.weight[:, :, 0], self.proj_in.bias) + music_h
        time_h = self.t_embed(time).unsqueeze(1)
        # Single-sample packing and extraction avoid two .item() GPU-CPU sync stalls per ODE step
        # and are bit-identical to pack_per_sample_flat_audio_optional_t / extract_audio_segments_flat.
        packed = torch.cat([prefix_h, time_h, audio_h.unsqueeze(0)], dim=1)
        hidden = self.transformer(packed, positions, reverse=reverse, audio_start=packed.shape[1] - length)
        audio_out = hidden[0, -length:]
        depatched = F.linear(audio_out, self.proj_out.weight[:, :, 0].T, self.proj_out.bias)
        return self.flow_head(depatched)
