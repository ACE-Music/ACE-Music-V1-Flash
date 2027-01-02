"""The renders of Radio's picture as the page gets them: a WebP for every lamp, and strips of what moves.

`render.sh` calls this: layers.py NAME QUALITY. Light has no upper end, a picture has: each is written as
sqrt(L / (L + k)) with a k of its own for every lamp. They are printed, and belong into `K` of
radio-scene.js. The first arrangement decides them (k.json), so that the strips fit every other one.
"""

import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

LAMPS = {"window": 0, "neon": 1, "lamp": 2, "set": 3, "city": 5}  # the groups of radio.cu
SHARP = ("window", "lamp", "set")  # the others are soft light and need half the size
GROUPS, FACTS = 6, 7  # of a pixel: the light of each group, and the surface with how much of the room it covers


def frames(name):
    """What radio.cu wrote: for each picture its light by group, and how much of the room is covered."""
    with open(name, "rb") as file:
        data = file.read()
    wide, high = struct.unpack("ii", data[:8])
    light, facts = wide * high * GROUPS * 3, wide * high * FACTS
    for at in range(8, len(data), 8 + (light + facts) * 4):
        yield (
            np.frombuffer(data, "f4", light, at).reshape(high, wide, GROUPS, 3),
            np.frombuffer(data, "f4", facts, at + light * 4).reshape(high, wide, FACTS)[..., 6],
        )


def calm(light):
    """Without single grains that are far brighter than all their neighbours."""
    high, wide = light.shape[:2]
    padded = np.pad(light, ((1, 1), (1, 1), (0, 0)), "edge")
    around = [(y, x) for y in range(3) for x in range(3) if (y, x) != (1, 1)]
    near = np.stack([padded[y : y + high, x : x + wide] for y, x in around])
    hot = light.sum(-1) > 1.35 * np.sort(near.sum(-1), 0)[-2] + 0.002
    light = light.copy()
    light[hot] = np.median(near[:, hot], 0)
    return light


def save(name, values, quality, half=False):
    image = Image.fromarray((np.clip(values, 0, 1) * 255 + 0.5).astype("u1"))
    if half:
        image = image.resize((image.width // 2, image.height // 2), Image.LANCZOS)
    image.save(f"{name}.webp", quality=quality, method=6)


def main(name, quality):
    known = Path("k.json")
    k = json.loads(known.read_text()) if known.exists() else {}

    def written(light, lamp):
        light = calm(light[:, :, LAMPS[lamp]])
        if lamp not in k:
            most = max(np.percentile(light[light > 1e-4], 90), np.percentile(light, 99.8) / 14, 0.01)
            k[lamp] = round(float(most), 4)
        return np.sqrt(light / (light + k[lamp]))

    light, covered = next(frames("all.bin"))
    for lamp in LAMPS:
        save(f"{name}-{lamp}", written(light, lamp), quality, half=lamp not in SHARP)
    save(f"{name}-edge", covered, 90)
    for part in ("keys", "bay", "cone"):
        light, _ = next(frames(f"{part}.bin"))
        save(f"{name}-{part}", np.concatenate([written(light, lamp) for lamp in LAMPS]), quality)
    if not known.exists():  # the hubs of the first arrangement serve the others too
        turning = [[light for light, _ in frames(f"hub{i}.bin")] for i in (0, 1)]
        rows = [np.concatenate([written(one, lamp) for one in hub], 1) for hub in turning for lamp in LAMPS]
        save(f"{name}-hubs", np.concatenate(rows), quality)
        known.write_text(json.dumps(k))
    print(k)


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]))
