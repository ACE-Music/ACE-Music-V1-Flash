"""Frame filter on MLX: the arithmetic of ``pytorch/frame_filter.py``, which describes it."""

from itertools import pairwise

import mlx.core as mx

# The same bands and limits as the PyTorch filter; a test compares the two.
EDGES = (256, 512, 832, 1216, 1664, 2048)
BIN_HZ = 48_000 / 4096
HOPS = 4
NEIGHBORS = 6
FULL_STRENGTH = 1.5


def _ramp(value, low, high):
    x = mx.clip((value - low) / (high - low), 0, 1)
    return x * x * (3 - 2 * x)


def _dot(a, b):
    return mx.mean(a * b, axis=(0, 3, 4, 5), keepdims=True)


def _level(x):
    return mx.sqrt(_dot(x, x) + 1e-18)


def _filter_band(x, first_bin, strength):
    level = _level(x)
    unit = x / level
    past = future = mx.zeros_like(x)
    for lag in range(1, min(NEIGHBORS + 1, x.shape[2])):
        earlier, later = unit[:, :, :-lag], unit[:, :, lag:]
        weight = _ramp(_dot(earlier, later), 0.04, 0.54)
        empty = mx.zeros_like(unit[:, :, :lag])
        past = past + mx.concatenate([empty, weight * earlier], axis=2)
        future = future + mx.concatenate([weight * later, empty], axis=2)

    template = (past + future) / _level(past + future)
    agreement = _dot(past, future) / (_level(past) * _level(future))
    confidence = _ramp(agreement, 0.06, 0.42) * _ramp(_dot(unit, template), 0.06, 0.42)
    confidence = confidence * _ramp(level, 0.075, 0.18)
    power = mx.mean(mx.square(unit), axis=(0, 3, 5), keepdims=True)
    confidence = confidence * _ramp(1 / (mx.mean(mx.square(power), axis=4, keepdims=True) + 1e-8), 0.07, 0.39)

    hz = (mx.arange(x.shape[4], dtype=mx.float32) + first_bin) * BIN_HZ
    mask = (1 - _ramp(power, 3, 9)) * _ramp(hz, 3000, 5000)[:, None]
    amount = mx.mean(x * template, axis=(3, 4, 5), keepdims=True)
    amount = amount / (mx.mean(mx.square(template), axis=(3, 4, 5), keepdims=True) + 1e-6)
    repeated = strength * confidence * amount * template * mask
    shared = mx.sum(x * repeated, axis=(3, 5), keepdims=True)
    shared = shared / (mx.sum(mx.square(repeated), axis=(3, 5), keepdims=True) + 1e-18)
    return x - repeated * mx.clip(shared, 0, 1)


def reduce_frame_texture(spectrum, strength):
    """Filter a float32 spectrum [left songs then right songs, hops, 2048 bins, real/imaginary]."""
    if not strength or spectrum.shape[1] < 3 * HOPS:
        return spectrum
    channels, hops, bins, parts = spectrum.shape
    x = spectrum.reshape(2, channels // 2, hops // HOPS, HOPS, bins, parts)
    bands = [x[..., : EDGES[0], :]]
    bands += [_filter_band(x[..., start:end, :], start, FULL_STRENGTH * strength) for start, end in pairwise(EDGES)]
    return mx.concatenate(bands, axis=4).reshape(spectrum.shape)
