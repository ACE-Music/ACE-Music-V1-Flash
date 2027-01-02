"""The renders of the booth as the page gets them: a WebP for every lamp, and strips of what moves.

`render.sh` calls this: layers.py radio-booth|radio-booth-tall QUALITY. Light has no upper end, a picture has: each is
written as sqrt(L / (L + k)) with a k of its own for every lamp. The wide arrangement decides them (k.json); they belong
into `K` of radio-booth.js.
"""

import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

LAMPS = {"window": 0, "neon": 1, "lamp": 2, "set": 3, "city": 5}  # the groups of booth.cu
SHARP = ("window", "neon", "lamp")  # the others are soft light and need half the size
GROUPS, FACTS = 6, 7  # of a pixel: the light of each group, and the surface with how much of the room it covers


def frame(name):
    """What the renderer wrote: the light by group, the colours of the surfaces, and how much is covered."""
    with open(name, "rb") as file:
        wide, high = struct.unpack("ii", file.read(8))
        light = np.fromfile(file, "f4", wide * high * GROUPS * 3).reshape(high, wide, GROUPS, 3)
        facts = np.fromfile(file, "f4", wide * high * FACTS).reshape(high, wide, FACTS)
    return light, facts


def calm(light):
    """Without single grains that are far brighter than all their neighbours."""
    high, wide = light.shape[:2]
    for reach in (1, 2):
        padded = np.pad(light, ((reach, reach), (reach, reach), (0, 0)), "edge")
        steps = (-reach, 0, reach) if reach == 1 else (-2, 0, 2)
        around = [(y + reach, x + reach) for y in steps for x in steps if (y, x) != (0, 0)]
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
    first = not name.endswith("-tall")
    k = {} if first else json.loads(known.read_text())
    folder = "parts-" + name + "/"

    def written(light, lamp):
        light = calm(light[:, :, LAMPS[lamp]])
        if lamp not in k:
            most = max(np.percentile(light[light > 1e-4], 90), np.percentile(light, 99.8) / 14, 0.01)
            k[lamp] = round(float(most), 4)
        return np.sqrt(light / (light + k[lamp]))

    light, facts = frame(folder + "all.bin")
    for lamp in LAMPS:
        save(f"{name}-{lamp}", written(light, lamp), quality, half=lamp not in SHARP)
    # Dark is the club behind, grey is the gear, white is what lies over it.
    _, seen = frame(folder + "mask.bin")
    save(f"{name}-edge", 0.5 * seen[..., 6] + 0.5 * np.minimum(seen[..., 0], seen[..., 6]), 92)
    for part in ("keys", "knobs", "cross"):
        if not Path(folder + part + ".bin").exists():
            continue
        light, _ = frame(folder + part + ".bin")
        if part == "knobs" and first:  # nothing is taken from between the two rows
            light[:, int(light.shape[1] * 0.2) : int(light.shape[1] * 0.8)] = 0
        save(f"{name}-{part}", np.concatenate([written(light, lamp) for lamp in LAMPS]), quality)
    if first:
        known.write_text(json.dumps(k))
    print(k)


if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]))
