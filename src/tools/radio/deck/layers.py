"""The layers of bake.sh as the page gets them. Light is written as the lamps of the set are: sqrt(L / (L + k)), a row for every lamp; the last row is how much a layer covers.
pack.py [set] [tape] [parts=FOLDER] [q=QUALITY]"""
import struct, sys
from pathlib import Path
import numpy as np
from PIL import Image
LAMPS = (0, 1, 2, 3, 5); K = (.0399, .0456, .0502, .05, .1671)
opts = dict(a.split("=") for a in sys.argv[1:] if "=" in a); want = [a for a in sys.argv[1:] if "=" not in a]
PARTS = opts.get("parts", "parts"); Q = int(opts.get("q", 72))
def read(name):
    d = open(f"{PARTS}/{name}.bin", "rb").read(); w, h = struct.unpack("ii", d[:8]); n = w * h * 18
    return np.frombuffer(d, "f4", n, 8).reshape(h, w, 6, 3), np.frombuffer(d, "f4", w * h * 7, 8 + n * 4).reshape(h, w, 7)[..., 6]
def near8(L):
    p = np.pad(L, ((1, 1), (1, 1), (0, 0)), "edge"); h, w = L.shape[:2]
    return np.stack([p[y:y + h, x:x + w] for y in range(3) for x in range(3) if (y, x) != (1, 1)])
def calm(L):
    """Without single grains that are far brighter than all their neighbours."""
    n = near8(L); hot = L.sum(-1) > 1.35 * np.sort(n.sum(-1), 0)[-2] + .002
    L = L.copy(); L[hot] = np.median(n[:, hot], 0); return L
def box(a, r):
    for axis in (0, 1):
        p = [(0, 0)] * a.ndim; p[axis] = (r + 1, r); c = np.cumsum(np.pad(a, p, "edge"), axis); n = c.shape[axis]
        a = (np.take(c, range(2 * r + 1, n), axis) - np.take(c, range(0, n - 2 * r - 1), axis)) / (2 * r + 1)
    return a
def clean(codes, a, reach=5, strength=1.0):
    """Takes the grain away and leaves what is drawn: every point becomes the mean of those around it whose neighbourhood looks the same under all five lamps and in the cover."""
    c = np.concatenate(codes, -1); h, w, n = c.shape
    med = np.median(near8(c), 0); flat = a > .99 if (a > .99).sum() > 1000 else np.ones_like(a, bool)
    s = 1.4826 * np.median(np.abs(c - med)[flat], 0) + 2e-3; g = np.concatenate([c / s, a[..., None] / .03 * np.sqrt(n)], -1)
    out = np.zeros_like(c); total = np.zeros((h, w, 1)); pc, pg = (np.pad(x, ((reach, reach), (reach, reach), (0, 0)), "edge") for x in (c, g))
    for y in range(-reach, reach + 1):
        for x in range(-reach, reach + 1):
            at = (slice(reach + y, reach + y + h), slice(reach + x, reach + x + w)); d = box(((g - pg[at]) ** 2).mean(-1), 1)[..., None]
            k = np.exp(-np.maximum(d - 2.2, 0) / (1.1 * strength)) * np.exp(-(x * x + y * y) / (2 * (reach * .6) ** 2)); out += k * pc[at]; total += k
    out /= total; return [out[..., i * 3:i * 3 + 3] for i in range(n // 3)]
def blur(a, s):
    r = int(3 * s + 1); g = np.exp(-.5 * (np.arange(-r, r + 1) / s) ** 2); g /= g.sum()
    for axis in (0, 1):
        pad = [(0, 0)] * a.ndim; pad[axis] = (r, r); b = np.pad(a, pad, "edge")
        a = sum(g[i] * np.take(b, range(i, i + a.shape[axis]), axis) for i in range(2 * r + 1))
    return a
def code(L): return [np.sqrt(L[i] / (L[i] + K[i])) for i in range(5)]
def spread(c, a):
    """Colour beyond the edge, so that none of the dark behind it comes in."""
    good = (a > .6).astype("f4")[..., None]; out = np.where(good > 0, c / np.maximum(a, .6)[..., None], 0); have = good.copy(); fill = out * good
    for s in (.8, 1.6, 3.2, 6.4, 13, 26):
        w = blur(have, s); f = blur(fill, s) / np.maximum(w, 1e-5); out = np.where((good < 1) & (w > 1e-3) & (have < 1), f, out); have = np.maximum(have, (w > 1e-3).astype("f4")); fill = out * have
    return out
def sized(x, size): return np.stack([np.asarray(Image.fromarray(x[..., i].astype("f4")).resize(size, Image.LANCZOS)) for i in range(x.shape[-1])], -1)
def save(name, x, q=Q):
    im = Image.fromarray((np.clip(np.nan_to_num(x), 0, 1) * 255 + .5).astype("u1")); im.save(f"{name}.webp", quality=q, method=6, sharp_yuv=False)
    print(name, im.size, Path(f"{name}.webp").stat().st_size, flush=True)
def lamps(L): return [calm(L[:, :, g]) for g in LAMPS]
def grey(a): return np.repeat(a[..., None], 3, -1)
def layer(name, *how): L, a = read(name); return [*clean(code(lamps(L)), a, *how), grey(a)]
if not want or "set" in want:
    for name, out, door, well, white in (("wide", "radio", (512, 352), (480, 318), (497, 331)), ("tall", "radio-tall", (360, 248), (336, 222), (352, 235))):
        save(f"{out}-door", np.concatenate([np.concatenate([sized(x, door) for x in layer(f"{name}-{part}")]) for part in ("front-0", "front-14", "front-28", "hold-0", "hold-28")], 1))
        full = np.ones((well[1], well[0], 3)); wells = [np.concatenate([*(sized(x, well) for x in layer(f"{name}-well-{i}", 9, 3.0)[:5]), full]) for i in (1, 0)]
        shut, open_ = (read(f"{name}-around-{i}")[0] for i in (0, 1)); rows = []
        for a, b, soft in zip(lamps(shut), lamps(open_), (1.6, 1.6, 1.6, 4, 2.4)):  # the two weak lamps are mostly grain
            a, b = blur(a, soft), blur(b, soft); r = np.clip((b + .004 * a.mean() + 1e-5) / (a + .004 * a.mean() + 1e-5), 0, 2)
            gy, gx = r.shape[:2]; y, x = np.mgrid[0:gy, 0:gx]; edge = np.minimum(np.minimum(x, gx - 1 - x), np.minimum(y, gy - 1 - y)) / 30; f = np.clip(edge, 0, 1)[..., None]; f = f * f * (3 - 2 * f)
            rows.append(sized((1 + (r - 1) * f) / 2, well))
        save(f"{out}-well", np.concatenate([*wells, np.concatenate([*rows, full])], 1))
        red = blur(calm(read(f"{name}-rec")[0][:, :, 4]), 1); glow = np.sqrt(red[..., :1] / (red[..., :1] + .05))
        save(f"{out}-white", np.concatenate([*(sized(x, white) for x in layer(f"{name}-white")[:5]), np.repeat(sized(glow, white), 3, -1)]))
if not want or "tape" in want:
    # In the deck (the first three positions), and in the air, where it is never still: coarser.
    for shell, out in ((0, "radio-tape"), (1, "radio-blank")):
        for poses, name, by in (((0, 1, 2), out, 1), ((2, 3, 4, 5, 6), f"{out}-air", .62)):
            cols = []
            for pose in poses:
                tiles = []
                for film in (2, 3, 4, 5):
                    L, a = read(f"tape-{shell}-{pose}-{film}"); c = clean(code([spread(l, a) for l in lamps(L)]), np.ones_like(a)); tiles.append([*c, grey(a)])
                rows = []
                for r in range(6):
                    f, t, e, g = (tiles[i][r] for i in range(4)); corner = np.zeros((t.shape[0], e.shape[1] + g.shape[1], 3))
                    if r < 5: corner[:] = t[:, -1:].mean(0)
                    row = np.concatenate([np.concatenate([f, e, g], 1), np.concatenate([t, corner], 1)]); rows.append(row if by == 1 else sized(row, (round(row.shape[1] * by), round(row.shape[0] * by))))
                cols.append(np.concatenate(rows))
            save(name, np.concatenate(cols, 1))
