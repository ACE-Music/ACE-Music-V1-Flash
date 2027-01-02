"""Bit-exactness tests for FlowText2Music ODE hoisting and zero-sync packing/extraction."""

import importlib.util
from typing import Optional, Tuple
import unittest

if not importlib.util.find_spec("torch"):
    raise unittest.SkipTest("the PyTorch environment provides torch")

import torch  # noqa: E402
from torch import nn  # noqa: E402
from torch.nn import functional as F  # noqa: E402

from acemusic.backend.pytorch.dit_model import FlowText2Music  # noqa: E402


def pack_per_sample_flat_audio_optional_t(
    prompt_h: torch.Tensor,
    lyric_h: torch.Tensor,
    vocal_ref_h: Optional[torch.Tensor],
    t_h: Optional[torch.Tensor],
    audio_h_flat: torch.Tensor,
    prompt_lens: torch.Tensor,
    lyric_lens: torch.Tensor,
    audio_lens_patched: torch.Tensor,
) -> Tuple[torch.Tensor, torch.Tensor]:
    """Pack `[prompt, lyric, optional vocal-ref, optional t-token, audio]` per sample.

    Args:
        prompt_h: ``[1, sum(prompt_lens), H]`` packed prompt hidden states.
        lyric_h: ``[1, sum(lyric_lens), H]`` packed lyric hidden states.
        vocal_ref_h: ``[N, V, H]`` per-sample vocal-reference tokens, or None.
        t_h: ``[N, T, H]`` per-sample timestep tokens, or None (block_adaln).
        audio_h_flat: ``[sum(audio_lens_patched), H]`` packed audio patches.
        prompt_lens, lyric_lens, audio_lens_patched: ``[N]`` per-sample lengths.

    Returns:
        ``(packed [1, total_len, H], position_ids [1, total_len])``; position ids
        restart at 0 for each sample, which is how packed attention finds the
        sample boundaries.
    """
    device = audio_h_flat.device
    prompt_lens = prompt_lens.to(device=device, dtype=torch.long)
    lyric_lens = lyric_lens.to(device=device, dtype=torch.long)
    audio_lens_patched = audio_lens_patched.to(device=device, dtype=torch.long)
    num_vocal_tokens = 0 if vocal_ref_h is None else vocal_ref_h.shape[1]
    num_t_tokens = 0 if t_h is None else t_h.shape[1]

    # Step 1: per-output-position sample id and position relative to that sample's start.
    sample_lens = prompt_lens + lyric_lens + audio_lens_patched + num_vocal_tokens + num_t_tokens
    sample_starts = torch.cumsum(sample_lens, dim=0) - sample_lens
    prompt_starts = torch.cumsum(prompt_lens, dim=0) - prompt_lens
    lyric_starts = torch.cumsum(lyric_lens, dim=0) - lyric_lens
    audio_starts = torch.cumsum(audio_lens_patched, dim=0) - audio_lens_patched

    total_len = int(sample_lens.sum().item())
    positions = torch.arange(total_len, device=device)
    sample_ids = torch.bucketize(positions, sample_starts[1:], right=True)
    rel_pos = positions - sample_starts[sample_ids]

    # Step 2: classify every output position into its segment.
    p_len = prompt_lens[sample_ids]
    l_len = lyric_lens[sample_ids]
    text_end = p_len + l_len
    vocal_end = text_end + num_vocal_tokens
    t_end = vocal_end + num_t_tokens

    is_prompt = rel_pos < p_len
    is_lyric = (rel_pos >= p_len) & (rel_pos < text_end)
    is_vocal = (rel_pos >= text_end) & (rel_pos < vocal_end)
    is_t = (rel_pos >= vocal_end) & (rel_pos < t_end)
    is_audio = rel_pos >= t_end

    # Step 3: concatenate all sources into one table and compute a gather index into it,
    # so the whole packing is a single vectorized gather (no per-sample Python loop).
    vocal_flat = (
        audio_h_flat.new_empty((0, audio_h_flat.shape[-1]))
        if vocal_ref_h is None
        else vocal_ref_h.reshape(-1, vocal_ref_h.shape[-1])
    )
    t_flat = audio_h_flat.new_empty((0, audio_h_flat.shape[-1])) if t_h is None else t_h.reshape(-1, t_h.shape[-1])
    source = torch.cat([prompt_h[0], lyric_h[0], vocal_flat, t_flat, audio_h_flat], dim=0)
    prompt_offset = 0
    lyric_offset = prompt_h.shape[1]
    vocal_offset = lyric_offset + lyric_h.shape[1]
    t_offset = vocal_offset + vocal_flat.shape[0]
    audio_offset = t_offset + t_flat.shape[0]

    source_idx = torch.empty(total_len, device=device, dtype=torch.long)
    source_idx[is_prompt] = prompt_offset + prompt_starts[sample_ids[is_prompt]] + rel_pos[is_prompt]
    source_idx[is_lyric] = lyric_offset + lyric_starts[sample_ids[is_lyric]] + rel_pos[is_lyric] - p_len[is_lyric]
    if vocal_ref_h is not None:
        source_idx[is_vocal] = (
            vocal_offset + sample_ids[is_vocal] * num_vocal_tokens + rel_pos[is_vocal] - text_end[is_vocal]
        )
    if t_h is not None:
        source_idx[is_t] = t_offset + sample_ids[is_t] * num_t_tokens + rel_pos[is_t] - vocal_end[is_t]
    source_idx[is_audio] = audio_offset + audio_starts[sample_ids[is_audio]] + rel_pos[is_audio] - t_end[is_audio]

    packed = source[source_idx].unsqueeze(0)
    position_ids = rel_pos.unsqueeze(0)
    return packed, position_ids


def extract_audio_segments_flat(
    packed_out: torch.Tensor,
    prompt_lens: torch.Tensor,
    lyric_lens: torch.Tensor,
    audio_lens_patched: torch.Tensor,
    num_pt_tokens: int = 1,
    num_vocal_tokens: int = 0,
) -> torch.Tensor:
    """Inverse of pack_per_sample_flat_audio; returns [Total_audio_patches, hidden].

    Vectorized: assigns each packed position to its sample via `bucketize` on sample start offsets,
    then keeps the positions after that sample's prompt, lyric, vocal and pt tokens.
    `num_vocal_tokens` must match the number of vocal-reference tokens packed before pt (default 0).
    """
    device = packed_out.device
    prompt_lens = prompt_lens.to(device=device, dtype=torch.long)
    lyric_lens = lyric_lens.to(device=device, dtype=torch.long)
    audio_lens_patched = audio_lens_patched.to(device=device, dtype=torch.long)
    sample_lens = prompt_lens + lyric_lens + audio_lens_patched + num_vocal_tokens + num_pt_tokens
    sample_starts = torch.cumsum(sample_lens, dim=0) - sample_lens
    total_len = int(sample_lens.sum().item())
    if total_len == 0:
        return packed_out.new_empty((0, packed_out.shape[-1]))
    positions = torch.arange(total_len, device=device)
    sample_ids = torch.bucketize(positions, sample_starts[1:], right=True)
    rel_pos = positions - sample_starts[sample_ids]
    audio_start = prompt_lens[sample_ids] + lyric_lens[sample_ids] + num_vocal_tokens + num_pt_tokens
    is_audio = rel_pos >= audio_start
    return packed_out[0, positions[is_audio]]


class _DummyTransformer(nn.Module):
    def __init__(self, hidden):
        super().__init__()
        self.proj = nn.Linear(hidden, hidden, bias=False)
        self.seen = []

    def positions(self, length, dtype):
        return (
            torch.arange(length, dtype=dtype).unsqueeze(0),
            torch.arange(length, dtype=dtype).unsqueeze(0),
        )

    def forward(self, packed, positions, *, reverse, audio_start):
        self.seen.append((tuple(packed.shape), audio_start, reverse.clone()))
        return self.proj(packed[:, reverse])[:, reverse]


def _reference_forward(model, value, source, chunk_mask, music_tokens, time, prompt, lyric):
    """Original FlowText2Music.forward using pack_per_sample_flat_audio_optional_t + extract_audio_segments_flat."""
    dtype = model.proj_in.weight.dtype
    length = len(value)
    device = value.device
    pos = torch.arange(length, device=device)
    table = model.embeddings.time_embed
    marks = torch.where(pos % 5 == 0, (pos // 5 + 1).clamp_max(table.num_embeddings - 1), 0)
    target_emb = model.target_proj(value.to(dtype))
    src_emb = model.src_proj(source.to(dtype))
    mask_emb = model.embeddings.mask_embed(chunk_mask)
    time_emb = table(marks)
    audio_4d_flat = torch.cat([target_emb, src_emb, mask_emb, time_emb], dim=-1)
    audio_h = F.linear(audio_4d_flat, model.proj_in.weight[:, :, 0], model.proj_in.bias)
    music_h = model.embeddings.ace_music_token_proj(model.embeddings.ace_music_token_embed(music_tokens))
    audio_h = audio_h + music_h

    prompt_h = model.prompt_proj(prompt)
    lyric_h = model.lyric_proj(lyric)
    vocal = model.vocal_ref_encoder.null_token.to(prompt_h.dtype)
    time_h = model.t_embed(time).unsqueeze(1)
    prompt_lens = torch.tensor([prompt_h.shape[1]], device=device)
    lyric_lens = torch.tensor([lyric_h.shape[1]], device=device)
    audio_lens = torch.tensor([length], device=device)
    packed, pos_ids = pack_per_sample_flat_audio_optional_t(
        prompt_h, lyric_h, vocal, time_h, audio_h, prompt_lens, lyric_lens, audio_lens
    )
    positions = model.transformer.positions(packed.shape[1], packed.dtype)
    hidden = model.transformer(packed, positions, reverse=pos_ids[0].flip(0), audio_start=packed.shape[1] - length)
    audio_out = extract_audio_segments_flat(
        hidden, prompt_lens, lyric_lens, audio_lens, num_pt_tokens=1, num_vocal_tokens=1
    )
    depatched = F.linear(audio_out, model.proj_out.weight[:, :, 0].T, model.proj_out.bias)
    return model.flow_head(depatched)


class DitFastpathBitExactTest(unittest.TestCase):
    def _build_model(self, dtype):
        torch.manual_seed(42)
        hidden, text_width = 32, 16
        state = {
            "embeddings.mask_embed.weight": torch.randn(4, hidden, dtype=dtype),
            "embeddings.time_embed.weight": torch.randn(16, hidden, dtype=dtype),
            "embeddings.ace_music_token_embed.weight": torch.randn(64, 24, dtype=dtype),
        }
        model = FlowText2Music(hidden, text_width, state).to(dtype)
        model.transformer = _DummyTransformer(hidden).to(dtype)
        model.eval().requires_grad_(False)
        return model

    def test_prepared_and_unprepared_forward_are_bit_identical_to_reference(self):
        for dtype in (torch.float32, torch.bfloat16):
            model = self._build_model(dtype)
            length = 20
            source = torch.randn(length, 128, dtype=torch.float32)
            chunk_mask = torch.ones(length, dtype=torch.long)
            music_tokens = torch.randint(0, 64, (length,), dtype=torch.long)
            prompt = torch.randn(1, 7, 16, dtype=dtype)
            lyric = torch.randn(1, 11, 16, dtype=dtype)

            window = model.prepare_window(source, chunk_mask, music_tokens, prompt, lyric)
            for raw_t in (1.0, 0.75, 0.25, 0.05):
                value = torch.randn(length, 128, dtype=torch.float32)
                time = torch.tensor([raw_t], dtype=torch.float32)
                with torch.inference_mode():
                    model.transformer.seen.clear()
                    ref = _reference_forward(model, value, source, chunk_mask, music_tokens, time, prompt, lyric)
                    ref_seen = list(model.transformer.seen)

                    model.transformer.seen.clear()
                    fast_unprepared = model(value, source, chunk_mask, music_tokens, time, prompt, lyric)
                    unprep_seen = list(model.transformer.seen)

                    model.transformer.seen.clear()
                    fast_prepared = model(value, source, chunk_mask, music_tokens, time, prompt, lyric, prepared=window)
                    prep_seen = list(model.transformer.seen)

                self.assertTrue(torch.equal(fast_unprepared, ref), f"mismatch unprepared ({dtype}, t={raw_t})")
                self.assertTrue(torch.equal(fast_prepared, ref), f"mismatch prepared ({dtype}, t={raw_t})")
                self.assertEqual(unprep_seen[0][:2], ref_seen[0][:2])
                self.assertEqual(prep_seen[0][:2], ref_seen[0][:2])
                self.assertTrue(torch.equal(unprep_seen[0][2], ref_seen[0][2]))
                self.assertTrue(torch.equal(prep_seen[0][2], ref_seen[0][2]))

    def test_meta_device_construction_and_strict_load_succeed(self):
        hidden, text_width = 32, 16
        real = self._build_model(torch.bfloat16)
        state = {k: v.clone() for k, v in real.state_dict().items() if not k.startswith("transformer.")}
        with torch.device("meta"):
            meta_model = FlowText2Music(hidden, text_width, state)
        meta_model.load_state_dict(state, strict=True, assign=True)
        meta_model.transformer = real.transformer
        meta_model.eval()
        self.assertIsNone(meta_model.t_embed._freqs)
        out = meta_model.t_embed(torch.tensor([0.5]))
        self.assertEqual(out.shape, (1, hidden))
        self.assertIsNotNone(meta_model.t_embed._freqs)


if __name__ == "__main__":
    unittest.main()
