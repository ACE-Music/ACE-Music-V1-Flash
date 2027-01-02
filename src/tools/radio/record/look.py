"""A quick look at a render in the light of some stations: look.py NAME [-w WIDTH] [-q QUALITY] [-c x y w h (mm from the corner)] STATION[:off]|g0..g5...   Writes NAME-STATION.jpg"""
import json, struct, sys, numpy as np
from PIL import Image
LOOKS = json.load(open("looks.json"))
def load(name):
    raw = open(name, "rb").read(); w, h = struct.unpack("ii", raw[:8]); a = np.frombuffer(raw, "f4", offset=8); n = w * h
    return a[:n * 18].reshape(h, w, 6, 3), a[n * 18:].reshape(h, w, 7)
def film(x): x = np.maximum(x, 0); return np.clip((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0, 1) ** (1 / 2.2)
def linear(one): h, by = one; return np.array([(int(h[i:i + 2], 16) / 255) ** 2.2 * by for i in (1, 3, 5)], "f4")
def bright(c): return float(.3 * c[0] + .59 * c[1] + .11 * c[2])
def lights(name, lamp=True):
    """What the scene makes of a station's lamps; the page does the same in `dress`."""
    one = {k: linear(v) for k, v in LOOKS[name]["light"].items()}
    day = float(np.clip((bright(one["low"]) - .12) / .2, 0, 1)); sun = one["window"] * (.24 / bright(one["window"]) ** .5 * (1 - day) + .5 * day) * (1 if lamp else .6)
    soft = one["neon"] * .15 + one["top"] * (3 - .3 * day) + one["city"] * (.08 + .08 * day)
    return [sun * .5, sun * .5, one["lamp"] * (.62 if lamp else 0), one["set"], one["words"], soft * (1 if lamp else .6)]
if __name__ == "__main__":
    a = sys.argv[1:]; name = a.pop(0); wide, q, cut = 0, 72, None
    while a and a[0].startswith("-"):
        k = a.pop(0)
        if k == "-w": wide = int(a.pop(0))
        elif k == "-q": q = int(a.pop(0))
        else: cut = [int(float(a.pop(0))) for _ in range(4)]
    L, X = load(name + ".bin")
    if cut: x, y, w, h = cut; L = L[y:y + h, x:x + w]
    for one in a:
        mood, _, rest = one.partition(":")
        c = [np.eye(6)[int(mood[1])][g] * np.ones(3) for g in range(6)] if mood[0] == "g" and mood[1:].isdigit() else lights(mood, rest != "off")
        im = Image.fromarray((film(sum(L[:, :, g] * np.asarray(c[g], "f4") for g in range(6))) * 255 + .5).astype("u1"))
        if wide: im = im.resize((wide, round(im.height * wide / im.width)), Image.LANCZOS)
        im.save(f"{name}-{mood}{'-off' if rest else ''}.jpg", quality=q)
