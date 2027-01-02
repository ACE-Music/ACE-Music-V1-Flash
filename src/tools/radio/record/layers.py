"""The renders of the record player as the page gets them: layers.py FOLDER QUALITY [PART...] (wide, tall, shared).
Light has no upper end, a picture has: each is written as sqrt(L / (L + k)) with a k of its own for every lamp, which is
printed and belongs into K of radio-record.js. The wide arrangement decides them (k.json)."""
import json, sys, numpy as np
from pathlib import Path
from PIL import Image
from look import load
LAMPS = {"sun": 0, "sway": 1, "lamp": 2, "set": 3, "soft": 5}   # the groups of record.cu; the display has no light of its own on the set
def calm(light, over=1.35):
    """Without single grains that are far brighter than all their neighbours."""
    h, w = light.shape[:2]; p = np.pad(light, ((1, 1), (1, 1), (0, 0)), "edge"); around = [(y, x) for y in range(3) for x in range(3) if (y, x) != (1, 1)]
    near = np.stack([p[y:y + h, x:x + w] for y, x in around]); hot = light.sum(-1) > over * np.sort(near.sum(-1), 0)[-2] + .002
    light = light.copy(); light[hot] = np.median(near[:, hot], 0); return light
folder, quality = Path(sys.argv[1]), int(sys.argv[2]); want = sys.argv[3:] or ["wide", "tall", "shared"]
known = folder / "k.json"; k = json.loads(known.read_text()) if known.exists() and "wide" not in want else {}
def image(v): return Image.fromarray((np.clip(v, 0, 1) * 255 + .5).astype("u1"))
def save(name, v, q=quality, half=False):
    i = image(v); i = i.resize((i.width // 2, i.height // 2), Image.LANCZOS) if half else i; file = folder / f"radio-record{name}.webp"; i.save(file, quality=q, method=6); print(f"{file.name} {i.width}x{i.height} {file.stat().st_size // 1024} KB")
def curve(light, lamp):
    if lamp not in k: k[lamp] = round(float(max(np.percentile(light[light > 1e-4], 90), np.percentile(light, 99.8) / 14, .01)), 4)
    return np.sqrt(light / (light + k[lamp]))
def written(L, lamp): return curve(calm(L[:, :, LAMPS[lamp]]), lamp)
for name, end in (("wide", ""), ("tall", "-tall")):
    if name not in want: continue
    L, _ = load(folder / f"{name}.bin")
    k["sway"] = k.get("sway") or k.setdefault("sun", round(float(np.percentile(L[:, :, 0][L[:, :, 0] > 1e-4], 90)), 4))   # the same sun, the same number
    for lamp in LAMPS: save(f"{end}-{lamp}", written(L, lamp), half=lamp == "soft")
    L, _ = load(folder / f"{name}-keys.bin"); save(f"{end}-keys", np.concatenate([written(L, lamp) for lamp in LAMPS]))
if "shared" in want:
    L, _ = load(folder / "cone.bin"); save("-cone", np.concatenate([written(L, lamp) for lamp in ("lamp", "soft")]))
    L, _ = load(folder / "empty.bin"); save("-empty", np.concatenate([written(L, lamp) for lamp in LAMPS]))
    # How much of the sun, in both positions of the leaves, and of the lamp falls on white paper.
    L, _ = load(folder / "light.bin"); tiles = [L[:, :, g].mean(-1) for g in (0, 1, 2)]; most = [float(np.percentile(tiles[0], 99)), 0, float(np.percentile(tiles[2], 99.9))]; most[1] = most[0]
    print("white paper: sun", round(most[0], 4), "lamp", round(most[2], 4), "soft", round(float(L[:, :, 5].mean()), 4)); save("-light", np.concatenate([np.sqrt(t / m) for t, m in zip(tiles, most)]), 84)
    # The arm: sun, lamp, soft light and its cover below each other; four angles in a column.
    columns = []
    for c in range(2):
        rows = []
        for i in range(4):
            L, X = load(folder / f"arm{c * 4 + i}.bin"); sun = calm((L[:, :, 0] + L[:, :, 1]) / 2); rows += [curve(sun, "sun"), curve(calm(L[:, :, 2]), "lamp"), curve(calm(L[:, :, 5]), "soft"), X[..., 6:7].repeat(3, 2)]
        columns.append(np.concatenate(rows))
    save("-arm", np.concatenate(columns, 1))
known.write_text(json.dumps(k)); print("K =", json.dumps(k))
