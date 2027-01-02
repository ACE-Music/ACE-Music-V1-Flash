# Adapted for inference from ACE-Step 74121a5 (Apache-2.0). See LICENSE.txt.
"""The lyric encoder of ACE-Step 1.0: a Conformer without convolutions, over the whole lyrics at once."""

import math

import torch
import torch.nn.functional as F
from torch import nn


class RelativeAttention(nn.Module):
    """Attention with relative positions, see Section 3.3 of https://arxiv.org/abs/1901.02860."""

    def __init__(self, dim, heads):
        super().__init__()
        self.heads = heads
        self.linear_q = nn.Linear(dim, dim)
        self.linear_k = nn.Linear(dim, dim)
        self.linear_v = nn.Linear(dim, dim)
        self.linear_out = nn.Linear(dim, dim)
        self.linear_pos = nn.Linear(dim, dim, bias=False)
        self.pos_bias_u = nn.Parameter(torch.empty(heads, dim // heads))
        self.pos_bias_v = nn.Parameter(torch.empty(heads, dim // heads))

    def forward(self, x, left_out, positions):
        query, key, value, place = (
            part.unflatten(-1, (self.heads, -1))
            for part in (self.linear_q(x), self.linear_k(x), self.linear_v(x), self.linear_pos(positions))
        )
        key, value, place = (part.transpose(1, 2) for part in (key, value, place))
        content = torch.matmul((query + self.pos_bias_u).transpose(1, 2), key.transpose(-2, -1))
        distance = torch.matmul((query + self.pos_bias_v).transpose(1, 2), place.transpose(-2, -1))
        scores = (content + shifted(distance)) / math.sqrt(key.shape[-1])
        weights = torch.softmax(scores.masked_fill(left_out, -float("inf")), dim=-1).masked_fill(left_out, 0.0)
        return self.linear_out(torch.matmul(weights, value).transpose(1, 2).flatten(2))


def shifted(scores):
    """From a column for every distance to a column for every position."""
    batch, heads, length, distances = scores.shape
    scores = F.pad(scores, (1, 0)).view(batch, heads, distances + 1, length)
    return scores[:, :, 1:].view(batch, heads, length, distances)[..., :length]


class FeedForward(nn.Module):
    def __init__(self, dim, hidden):
        super().__init__()
        self.w_1 = nn.Linear(dim, hidden)
        self.w_2 = nn.Linear(hidden, dim)

    def forward(self, x):
        return self.w_2(F.silu(self.w_1(x)))


class Layer(nn.Module):
    def __init__(self, dim, heads, hidden):
        super().__init__()
        self.self_attn = RelativeAttention(dim, heads)
        self.feed_forward = FeedForward(dim, hidden)
        self.norm_ff = nn.LayerNorm(dim, eps=1e-5)
        self.norm_mha = nn.LayerNorm(dim, eps=1e-5)

    def forward(self, x, left_out, positions):
        x = x + self.self_attn(self.norm_mha(x), left_out, positions)
        return x + self.feed_forward(self.norm_ff(x))


class Embed(nn.Module):
    def __init__(self, dim):
        super().__init__()
        self.out = nn.Sequential(nn.Linear(dim, dim), nn.LayerNorm(dim, eps=1e-5))


def distances(length, dim):
    """Sines and cosines of the distances from ``length - 1`` down to ``1 - length``."""
    rates = torch.exp(torch.arange(0, dim, 2, dtype=torch.float32) * -(math.log(10000.0) / dim))
    angles = torch.arange(length - 1, -length, -1, dtype=torch.float32)[:, None] * rates
    return torch.stack([angles.sin(), angles.cos()], dim=-1).flatten(1)[None]


class LyricEncoder(nn.Module):
    def __init__(self, dim, heads=16, hidden=4096, layers=6):
        super().__init__()
        self.embed = Embed(dim)
        self.after_norm = nn.LayerNorm(dim, eps=1e-5)
        self.encoders = nn.ModuleList(Layer(dim, heads, hidden) for _ in range(layers))

    def forward(self, x, mask):
        """``x`` is batch, tokens and values. Tokens with 0 in the ``mask`` are not attended to."""
        x = self.embed.out(x) * math.sqrt(x.shape[-1])
        positions = distances(x.shape[1], x.shape[-1]).to(x)
        left_out = mask[:, None, None].eq(0)
        for layer in self.encoders:
            x = layer(x, left_out, positions)
        return self.after_norm(x)
