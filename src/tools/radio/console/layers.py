"""The renders of the desk as the page gets them: layers.py QUALITY. Light is written as sqrt(L / (L + k)) with a k of its
own for every lamp (they go into `k` of radio-console.js); the caps of the faders and their shadows lie flat, as if seen straight from above."""
import json, struct, sys
import numpy as np
from PIL import Image
LAMPS = {"window": 0, "neon": 1, "lamp": 2, "set": 3, "city": 5}
SHARP = ("window", "lamp", "set")
MID = 157.5                                   # where the caps of the pieces `odd` and `even` stand
CAP, CAP_FINE, CAP_UP = (-9, -15, 18, 31), 5.6, 7     # the piece around a cap: across from its slot, along from its middle, its size, and the plane it lies in
SHADE, SHADE_FINE = (-17, -30, 42, 60), 2.6
def load(name):
    raw = open(name, "rb").read(); w, h = struct.unpack("ii", raw[:8]); a = np.frombuffer(raw, "f4", offset=8); n = w * h
    return a[:n * 18].reshape(h, w, 6, 3), a[n * 18:].reshape(h, w, 7)
def calm(L):
    """Without single grains that are far brighter than all around them."""
    L = L.copy()
    for g in range(L.shape[2]):
        one = L[:, :, g]; h, w = one.shape[:2]; p = np.pad(one, ((1, 1), (1, 1), (0, 0)), "edge"); near = np.stack([p[y:y + h, x:x + w] for y in range(3) for x in range(3) if (y, x) != (1, 1)])
        hot = one.sum(-1) > 1.35 * np.sort(near.sum(-1), 0)[-2] + .002; one[hot] = np.median(near[:, hot], 0)
    return L
def blur(a, sigma):
    """A soft picture; a very soft one is worked out small."""
    if a.ndim == 2: return blur(a[..., None], sigma)[..., 0]
    h, w = a.shape[:2]; f = int(sigma / 3)
    if f > 1:
        H, W = -(-h // f) * f, -(-w // f) * f; small = np.pad(a, ((0, H - h), (0, W - w), (0, 0)), "edge").reshape(H // f, f, W // f, f, -1).mean((1, 3)); small = blur(small, sigma / f)
        return np.stack([np.asarray(Image.fromarray(small[..., i].astype("f4")).resize((W, H), Image.BICUBIC))[:h, :w] for i in range(a.shape[2])], -1)
    q = int(3.5 * sigma + 1); p = np.pad(a, ((q, q), (q, q), (0, 0)), "edge").astype("f4"); k = np.exp(-.5 * (np.arange(-q, q + 1) / sigma) ** 2); k /= k.sum()
    n, m = p.shape[:2]; p = sum(v * p[i:n - 2 * q + i] for i, v in enumerate(k)); return sum(v * p[:, i:m - 2 * q + i] for i, v in enumerate(k)).astype("f4")
def main(quality):
    from desk import deck, seen
    plan = json.load(open("layout.json")); K, facts = {}, {}
    def light(name): L, aux = load(name + ".bin"); return calm(L), np.clip(aux[..., 6], 0, 1)
    def written(one, lamp):
        if lamp not in K: K[lamp] = round(float(max(np.percentile(one[one > 1e-4], 90), np.percentile(one, 99.8) / 14, .01)), 4)
        one = np.maximum(one, 0); return np.sqrt(one / (one + K[lamp]))
    def save(name, v, q=quality, half=False):
        im = Image.fromarray((np.clip(v, 0, 1) * 255 + .5).astype("u1")); im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS) if half else im; im.save(f"out/{name}.webp", quality=q, method=6)
    def at(a, X, Y, box, fine):
        h, w = a.shape[:2]; u, v = np.clip((X - box[0]) * fine - .5, 0, w - 1.001), np.clip((Y - box[1]) * fine - .5, 0, h - 1.001); i, j = u.astype(int), v.astype(int); more = (None,) * (a.ndim - 2); u, v = (u - i)[(...,) + more], (v - j)[(...,) + more]
        return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
    def outline(eye, X, Y, cx):
        """How far outside the cap a place of the picture is, in mm."""
        d = 1e9
        for up in np.linspace(1.2, 10, 12):
            x, s = deck(eye, X, Y, up); qx, qy = abs(x - cx) - 6.3 + .05 * (up - 5.6) + 1.1, abs(s - MID) - 10.3 + 1.1; d = np.minimum(d, np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - 1.1)
        return d
    def fill(a, w, sigma):
        """What has no weight is filled from around it."""
        out, have = a * w[..., None], w
        for s in (sigma, sigma * 2, sigma * 5, sigma * 12):
            b, c = blur(a * w[..., None], s), blur(w, s); ok = np.clip(c * 50, 0, 1) * (1 - have); out = out + ok[..., None] * b / np.maximum(c, 1e-6)[..., None]; have = have + ok
        return out / np.maximum(have, 1e-6)[..., None]
    for name, one in plan.items():
        eye, fine, sheet = one["eye"], one["fine"], one["sheet"]; L, cover = light(name + "-all")
        for lamp, much in (("lamp", 3), ("set", 1)):          # what shines very brightly gives some of it to the air around it
            i = LAMPS[lamp]; hot = np.minimum(np.maximum(L[:, :, i] * much - 1.6, 0), 12) / much; L[:, :, i] += .25 * blur(hot, 2.2 * fine) + .25 * blur(blur(hot, 6.4 * fine), 6.4 * fine)
        for lamp, i in LAMPS.items(): save(f"{name}-{lamp}", written(L[:, :, i], lamp), half=lamp not in SHARP)
        save(f"{name}-edge", cover, 88)
        rows = lambda M: np.concatenate([written(M[:, :, i], lamp) for lamp, i in LAMPS.items()])
        save(f"{name}-keys", rows(light(name + "-keys")[0])); save(f"{name}-bare", rows(light(name + "-bare")[0]))
        save(f"{name}-cone", np.concatenate([rows(light(f"{name}-cone{i}")[0]) for i in (0, 1)], 1))
        # How much light the keys have, for the colour of their words.
        ks = one["keyStrip"]; half = (144 if fine < 5 else 81) - 7.5; say = {}
        for what, j in (("red", 0), ("cream", 1)):
            x, y = seen(eye, (j - 2.5) * half / 3, 91.5, 5); a, b = int((x - sheet[0]) * fine), int((y - sheet[1]) * fine); q = int(5 * fine); part = L[b - q // 2:b + q // 2, a - q:a + q]; say[what] = {lamp: [round(float(v), 4) for v in part[:, :, i].mean((0, 1))] for lamp, i in LAMPS.items()}
        facts[name] = say
        # The caps that slide, and how much of each lamp they leave to what is beside them.
        box, cf = one["capsBox"], one["capsFine"]; none = light(name + "-none")[0]; both = [light(f"{name}-{p}")[0] for p in ("odd", "even")]; caps, shades = [], []
        for j in range(6):
            M, cx = both[j % 2], (j - 2.5) * one["pitch"] + one["slot"]
            x0, y0, w, h = CAP; u, v = np.meshgrid(x0 + (np.arange(round(w * CAP_FINE)) + .5) / CAP_FINE, y0 + (np.arange(round(h * CAP_FINE)) + .5) / CAP_FINE); X, Y = seen(eye, cx + u, MID + v, CAP_UP); tile = at(M, X, Y, box, cf); d = outline(eye, X, Y, cx)
            inside = np.clip(-d * 4 - .6, 0, 1).astype("f4"); col = [written(fill(tile[:, :, i], inside, 1.5), lamp) for lamp, i in LAMPS.items()]; alpha = np.clip(.5 - d * CAP_FINE / 1.5, 0, 1); caps.append(np.concatenate(col + [np.repeat(alpha[..., None], 3, 2)]))
            x0, y0, w, h = SHADE; u, v = np.meshgrid(x0 + (np.arange(round(w * SHADE_FINE)) + .5) / SHADE_FINE, y0 + (np.arange(round(h * SHADE_FINE)) + .5) / SHADE_FINE); X, Y = seen(eye, cx + u, MID + v, 0); d = outline(eye, X, Y, cx)
            soft = lambda P: at(blur(P.sum(-1), .32 * cf), X, Y, box, cf); ratio = (soft(M) + 3e-4) / (soft(none) + 3e-4)
            small = one["pitch"] == 23; bx, bs = (10.5, 3.4) if small else (15, 4.5); free = (d > .55) & ~((abs(u - bx) < bs + 1.5) & (v + MID < 141)) & (v + MID < 191)
            edge = np.clip(np.minimum(np.minimum(u - x0, x0 + w - u), np.minimum(v - y0, y0 + h - v)) / 5, 0, 1); ratio = fill(ratio, free.astype("f4"), 2); ratio = 1 + (np.clip(ratio, 0, 1.2) - 1) * edge[..., None]; i = [LAMPS[l] for l in LAMPS]
            r = ratio[..., i] / 1.2; shades.append(np.concatenate([r[..., :3], np.stack([r[..., 3], r[..., 4], r[..., 4]], -1)]))
        save(f"{name}-caps", np.concatenate(caps, 1)); save(f"{name}-shade", np.concatenate(shades, 1), 90)
    # The room behind the glass: four kinds of lamps, one below the other, far out of focus.
    R, _ = load("room.bin"); R = calm(R); rows, far = [], []
    for g in range(4):
        one = R[:, :, g]; hot = np.minimum(np.maximum(one - 1.6, 0), 12); one = blur(one, .8) + .25 * blur(hot, 2.2) + .25 * blur(hot, 9); one = np.maximum(one, 0); one = np.minimum(one, 5); k = round(float(max(np.percentile(one, 97), one.max() / 14, .01)), 4); far.append(k); rows.append(np.sqrt(one / (one + k)))
    save("radio-console-room", np.concatenate(rows), 88)
    print(json.dumps(dict(k=K, far=far, keys=facts)))
    json.dump(dict(k=K, far=far, keys=facts), open("out/facts.json", "w"))
if __name__ == "__main__": main(int(sys.argv[1]))
