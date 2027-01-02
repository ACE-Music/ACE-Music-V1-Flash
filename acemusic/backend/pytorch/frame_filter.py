"""Frame filter: an optional step inside the Flash audio decoder, before the inverse STFT.

The decoder writes four spectrum frames for every latent frame (40 ms). Part of its noise above
3 kHz is nearly the same four frames again and again, which is heard as a steady fizz at 25 Hz.
For every latent frame and frequency band the filter averages up to six latent frames on each side
that resemble it. What the average and a channel of the frame have in common is the repeating
part, and ``strength`` decides how much of it is taken away.

Most of the work is to leave everything else alone: nothing changes below 3 kHz, in near silence,
where the two sides do not agree (hits and changes), in single bins that stand out (tones), or
where the sound fills only a few bins. The left and right channel share each decision. There are
no weights. ``mlx/frame_filter.py`` is the same arithmetic on MLX.
"""

from itertools import pairwise

import torch

# Bands of about 3 to 6, 6 to 10, 10 to 14, 14 to 19.5 and 19.5 to 24 kHz. The bins below stay as they are.
EDGES = (256, 512, 832, 1216, 1664, 2048)
BIN_HZ = 48_000 / 4096
HOPS = 4  # spectrum frames per latent frame
# Latent frames on each side. They fit in the 16 frames that a chunk's margins leave out.
NEIGHBORS = 6
# What strength 1 stands for inside the filter, chosen by measuring decoded songs.
FULL_STRENGTH = 1.5


def _ramp(value, low, high):
    """0 below ``low``, 1 above ``high`` and a smooth way between."""
    x = ((value - low) / (high - low)).clamp(0, 1)
    return x * x * (3 - 2 * x)


def _dot(a, b):
    """One value per song and latent frame: both channels, all hops, bins and complex parts of the band."""
    return (a * b).mean(dim=(0, 3, 4, 5), keepdim=True)


def _level(x):
    return (_dot(x, x) + 1e-18).sqrt()


def _filter_band(x, first_bin, strength):
    """Filter one band of [channel, song, latent frame, hop, bin, real/imaginary]."""
    level = _level(x)
    unit = x / level
    past, future = torch.zeros_like(x), torch.zeros_like(x)
    for lag in range(1, min(NEIGHBORS + 1, x.shape[2])):
        earlier, later = unit[:, :, :-lag], unit[:, :, lag:]
        weight = _ramp(_dot(earlier, later), 0.04, 0.54)
        past[:, :, lag:] += weight * earlier
        future[:, :, :-lag] += weight * later

    # The frame itself is not in the average, and both sides have to agree on what repeats.
    template = (past + future) / _level(past + future)
    agreement = _dot(past, future) / (_level(past) * _level(future))
    confidence = _ramp(agreement, 0.06, 0.42) * _ramp(_dot(unit, template), 0.06, 0.42)
    # A decoded silence has a level of about 0.04. Overlapping windows cancel each other there.
    confidence = confidence * _ramp(level, 0.075, 0.18)
    # How evenly the band is filled: 1 is the same power in every bin.
    power = unit.square().mean(dim=(0, 3, 5), keepdim=True)
    confidence = confidence * _ramp(1 / (power.square().mean(dim=4, keepdim=True) + 1e-8), 0.07, 0.39)

    hz = (torch.arange(x.shape[4], dtype=x.dtype, device=x.device) + first_bin) * BIN_HZ
    mask = (1 - _ramp(power, 3, 9)) * _ramp(hz, 3000, 5000)[:, None]
    # The channels share the decision, but each has its own amount of the repeating part.
    amount = (x * template).mean(dim=(3, 4, 5), keepdim=True)
    amount = amount / (template.square().mean(dim=(3, 4, 5), keepdim=True) + 1e-6)
    repeated = strength * confidence * amount * template * mask
    # Take no more from a channel's bin than it shares with the repeating part, and nothing if it
    # has the opposite sign. So no bin of the spectrum gets louder. The lost level is not given
    # back: a gain would make a drum hit in the same frame louder.
    shared = (x * repeated).sum(dim=(3, 5), keepdim=True)
    shared = shared / (repeated.square().sum(dim=(3, 5), keepdim=True) + 1e-18)
    return x - repeated * shared.clamp(0, 1)


def reduce_frame_texture(spectrum, strength):
    """Filter a float32 spectrum [left songs then right songs, hops, 2048 bins, real/imaginary]."""
    if not strength or spectrum.shape[1] < 3 * HOPS:
        return spectrum
    channels, hops, bins, parts = spectrum.shape
    x = spectrum.reshape(2, channels // 2, hops // HOPS, HOPS, bins, parts)
    bands = [x[..., : EDGES[0], :]]
    bands += [_filter_band(x[..., start:end, :], start, FULL_STRENGTH * strength) for start, end in pairwise(EDGES)]
    return torch.cat(bands, dim=4).reshape(spectrum.shape)
