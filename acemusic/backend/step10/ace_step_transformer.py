# Adapted for inference from ACE-Step 74121a5 (Apache-2.0). See LICENSE.txt.
# Copyright 2024 The HuggingFace Team. All rights reserved.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
"""The DiT of ACE-Step 1.0, as far as a song needs it: no training, no ControlNet, no variants."""

from collections import OrderedDict

import torch
import torch.nn.functional as F
from torch import nn

from diffusers.configuration_utils import ConfigMixin, register_to_config
from diffusers.models.embeddings import TimestepEmbedding, Timesteps
from diffusers.models.modeling_utils import ModelMixin
from diffusers.models.normalization import RMSNorm

from .lyric_encoder import LyricEncoder


class Rotary(nn.Module):
    """Cosines and sines of the positions, in the format of the model."""

    def __init__(self, dim, positions, base):
        super().__init__()
        rates = 1.0 / (base ** (torch.arange(0, dim, 2, dtype=torch.int64).float() / dim))
        angles = torch.outer(torch.arange(positions, dtype=torch.int64).type_as(rates), rates)
        angles = torch.cat((angles, angles), dim=-1)
        self.register_buffer("cos", angles.cos().to(torch.get_default_dtype()), persistent=False)
        self.register_buffer("sin", angles.sin().to(torch.get_default_dtype()), persistent=False)

    def forward(self, length):
        return self.cos[:length], self.sin[:length]


def rotate(x, rotary):
    """``x`` is batch, heads, positions and values."""
    cos, sin = rotary
    real, imaginary = x.reshape(*x.shape[:-1], -1, 2).unbind(-1)
    turned = torch.stack([-imaginary, real], dim=-1).flatten(3)
    return (x.float() * cos + turned.float() * sin).to(x.dtype)


class Attention(nn.Module):
    def __init__(self, dim, heads):
        super().__init__()
        self.heads = heads
        self.to_q = nn.Linear(dim, dim)
        self.to_k = nn.Linear(dim, dim)
        self.to_v = nn.Linear(dim, dim)
        self.to_out = nn.ModuleList([nn.Linear(dim, dim)])

    def project(self, x, context):
        """Queries of ``x``, keys and values of ``context``: batch, heads, positions and values."""
        return [
            part.unflatten(-1, (self.heads, -1)).transpose(1, 2)
            for part in (self.to_q(x), self.to_k(context), self.to_v(context))
        ]


class LinearAttention(Attention):
    """The song with itself, in time that grows with its length and not with the square of it."""

    def forward(self, x, rotary):
        query, key, value = self.project(x, x)
        query = F.relu(rotate(query, rotary).transpose(-1, -2)).float()
        key = F.relu(rotate(key, rotary)).float()
        # A last row of ones adds up the weights, by which the others are divided.
        value = F.pad(value.transpose(-1, -2).float(), (0, 0, 0, 1), value=1.0)
        out = torch.matmul(torch.matmul(value, key), query)
        out = out[:, :, :-1] / (out[:, :, -1:] + 1e-15)
        out = self.to_out[0](out.flatten(1, 2).transpose(1, 2).to(x.dtype))
        return out.clip(-65504, 65504)


class CrossAttention(Attention):
    """The song with its description and lyrics."""

    def forward(self, x, rotary, context, context_rotary, mask):
        query, key, value = self.project(x, context)
        query, key = rotate(query, rotary), rotate(key, context_rotary)
        out = F.scaled_dot_product_attention(query, key, value, attn_mask=mask)
        return self.to_out[0](out.transpose(1, 2).flatten(2))


def convolution(*args, **options):
    return nn.Sequential(OrderedDict(conv=nn.Conv1d(*args, **options)))


class FeedForward(nn.Module):
    def __init__(self, dim, hidden):
        super().__init__()
        self.inverted_conv = convolution(dim, hidden * 2, 1)
        self.depth_conv = convolution(hidden * 2, hidden * 2, 3, padding=1, groups=hidden * 2)
        self.point_conv = convolution(hidden, dim, 1, bias=False)

    def forward(self, x):
        x = self.depth_conv(F.silu(self.inverted_conv(x.transpose(1, 2))))
        x, gate = x.chunk(2, dim=1)
        return self.point_conv(x * F.silu(gate)).transpose(1, 2)


class Block(nn.Module):
    def __init__(self, dim, heads, ratio):
        super().__init__()
        self.norm1 = RMSNorm(dim, eps=1e-6, elementwise_affine=False)
        self.attn = LinearAttention(dim, heads)
        self.cross_attn = CrossAttention(dim, heads)
        self.norm2 = RMSNorm(dim, eps=1e-6, elementwise_affine=False)
        self.ff = FeedForward(dim, int(dim * ratio))
        self.scale_shift_table = nn.Parameter(torch.empty(6, dim))

    def forward(self, x, time, rotary, context, context_rotary, mask):
        table = self.scale_shift_table[None] + time.unflatten(1, (6, -1))
        shift, scale, gate, ff_shift, ff_scale, ff_gate = table.chunk(6, dim=1)
        x = gate * self.attn(self.norm1(x) * (1 + scale) + shift, rotary) + x
        x = self.cross_attn(x, rotary, context, context_rotary, mask) + x
        return x + ff_gate * self.ff(self.norm2(x) * (1 + ff_scale) + ff_shift)


class PatchEmbed(nn.Module):
    def __init__(self, patch, channels, dim):
        super().__init__()
        self.early_conv_layers = nn.Sequential(
            nn.Conv2d(channels, channels * 256, kernel_size=patch, stride=patch),
            nn.GroupNorm(num_groups=32, num_channels=channels * 256, eps=1e-6),
            nn.Conv2d(channels * 256, dim, kernel_size=1),
        )

    def forward(self, latent):
        return self.early_conv_layers(latent).flatten(2).transpose(1, 2)


class FinalLayer(nn.Module):
    def __init__(self, dim, height, channels):
        super().__init__()
        self.height = height
        self.norm_final = nn.RMSNorm(dim, elementwise_affine=False, eps=1e-6)
        self.linear = nn.Linear(dim, height * channels)
        self.scale_shift_table = nn.Parameter(torch.empty(2, dim))

    def forward(self, x, time):
        shift, scale = (self.scale_shift_table[None] + time[:, None]).chunk(2, dim=1)
        x = self.linear(self.norm_final(x) * (1 + scale) + shift)
        # Batch, frames and height times channels, to a latent of batch, channels, height and frames.
        return x.unflatten(2, (self.height, -1)).permute(0, 3, 2, 1).contiguous()


class ACEStepTransformer2DModel(ModelMixin, ConfigMixin):
    # Only the training reads them. They are 1.4 GB of the release with 16 bits a weight.
    _keys_to_ignore_on_load_unexpected = [r"^projectors\.", r"\.add_[qkv]_proj\.", r"\.to_add_out\."]

    @register_to_config
    def __init__(
        self,
        in_channels=8,
        num_layers=24,
        inner_dim=2560,
        attention_head_dim=128,
        num_attention_heads=20,
        mlp_ratio=2.5,
        out_channels=8,
        max_position=32768,
        rope_theta=1000000.0,
        speaker_embedding_dim=512,
        text_embedding_dim=768,
        # Of the training.
        ssl_encoder_depths=None,
        ssl_names=None,
        ssl_latent_dims=None,
        lyric_encoder_vocab_size=6693,
        lyric_hidden_size=1024,
        patch_size=(16, 1),
        max_height=16,
        max_width=32768,
    ):
        super().__init__()
        dim = num_attention_heads * attention_head_dim
        self.rotary = Rotary(attention_head_dim, max_position, rope_theta)
        self.transformer_blocks = nn.ModuleList(Block(dim, num_attention_heads, mlp_ratio) for _ in range(num_layers))
        self.time_proj = Timesteps(num_channels=256, flip_sin_to_cos=True, downscale_freq_shift=0)
        self.timestep_embedder = TimestepEmbedding(in_channels=256, time_embed_dim=dim)
        self.t_block = nn.Sequential(nn.SiLU(), nn.Linear(dim, 6 * dim))
        self.speaker_embedder = nn.Linear(speaker_embedding_dim, dim)
        self.genre_embedder = nn.Linear(text_embedding_dim, dim)
        self.lyric_embs = nn.Embedding(lyric_encoder_vocab_size, lyric_hidden_size)
        self.lyric_encoder = LyricEncoder(lyric_hidden_size)
        self.lyric_proj = nn.Linear(lyric_hidden_size, dim)
        self.proj_in = PatchEmbed(tuple(patch_size), in_channels, dim)
        self.final_layer = FinalLayer(dim, patch_size[0], out_channels)

    def encode(self, text, text_mask, speaker, lyrics, lyrics_mask):
        """What the song attends to, and which of it counts."""
        words = self.lyric_proj(self.lyric_encoder(self.lyric_embs(lyrics), lyrics_mask))
        hidden = torch.cat([self.speaker_embedder(speaker).unsqueeze(1), self.genre_embedder(text), words], dim=1)
        return hidden, torch.cat([torch.ones_like(text_mask[:, :1]), text_mask, lyrics_mask], dim=1)

    def decode(self, latent, context, mask, timestep):
        """The velocity of the noisy ``latent``."""
        embedded = self.timestep_embedder(self.time_proj(timestep).to(dtype=latent.dtype))
        time = self.t_block(embedded)
        x = self.proj_in(latent)
        rotary, context_rotary = self.rotary(x.shape[1]), self.rotary(context.shape[1])
        mask = torch.where(mask == 1, 0.0, -torch.inf)[:, None, None].to(x.dtype)
        for block in self.transformer_blocks:
            x = block(x, time, rotary, context, context_rotary, mask)
        return self.final_layer(x, embedded)
