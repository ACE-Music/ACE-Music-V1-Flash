"""What is printed on the record player: the plate (decal0), the face of its instrument in black and red (decal1, decal2).
Each twice: as the set lies on a desk, and upright for a phone."""
import math, struct, numpy as np
from PIL import Image, ImageDraw, ImageFont
HN = "/System/Library/Fonts/HelveticaNeue.ttc"
def font(size, weight=10): return ImageFont.truetype(HN, size, index=weight)   # 0 regular, 1 bold, 10 medium
def save(name, image, size, fine):
    p = np.asarray(image.resize((size[0] * fine, size[1] * fine), Image.LANCZOS), dtype="f4") / 255
    with open(f"decal{name}.bin", "wb") as f: f.write(struct.pack("iif", p.shape[1], p.shape[0], fine) + p.tobytes())
def spaced(pen, fine, x, y, words, size, apart, anchor="l", weight=10):
    f = font(int(size * fine), weight); wide = sum(pen.textlength(c, font=f) for c in words) + apart * fine * (len(words) - 1)
    at = x * fine - (wide if anchor == "r" else wide / 2 if anchor == "m" else 0)
    for c in words: pen.text((at, y * fine), c, font=f, fill=255, anchor="ls"); at += pen.textlength(c, font=f) + apart * fine
def plate(name, size, brand):
    fine = 20; im = Image.new("L", (size[0] * fine, size[1] * fine)); pen = ImageDraw.Draw(im)
    spaced(pen, fine, *brand, "ACE MUSIC", 4.3, .5, "r")
    spaced(pen, fine, 319.2, 296.2, "33", 3.7, .05, "m"); spaced(pen, fine, 332.8, 296.2, "45", 3.7, .05, "m")
    save("0" + name, im, size, 10)
def face(name, size, down, R, spread, marks, words, unit):
    """An instrument with two hands; they turn about a point `down` mm below the middle of the window. `spread`: how far to each side."""
    fine = 40; black, red = (Image.new("L", (size[0] * fine, size[1] * fine)) for _ in range(2)); pens = ImageDraw.Draw(black), ImageDraw.Draw(red)
    cx, cy = size[0] / 2, size[1] / 2 + down
    def angle(db): share, low = 10 ** ((db - 3) / 20), 10 ** (-23 / 20); return -90 - spread + 2 * spread * (share - low) / (1 - low)
    def at(r, a): return (cx + r * math.cos(math.radians(a))) * fine, (cy + r * math.sin(math.radians(a))) * fine
    for db in marks:
        pen = pens[db > 0]; long = db in words
        pen.line([at(R, angle(db)), at(R + (2.6 if long else 1.7), angle(db))], fill=255, width=round(.55 * fine))
        if long: pen.text(at(R + 5.6, angle(db)), str(abs(db)), font=font(int(5. * fine), 1), fill=255, anchor="mm")
    box = [(cx - R) * fine, (cy - R) * fine, (cx + R) * fine, (cy + R) * fine]
    pens[0].arc(box, angle(-20), angle(0), fill=255, width=round(.34 * fine)); pens[1].arc([box[0] - .3 * fine, box[1] - .3 * fine, box[2] + .3 * fine, box[3] + .3 * fine], angle(0), angle(3), fill=255, width=round(1.3 * fine))
    pens[0].text((unit[0] * fine, unit[1] * fine), "dB", font=font(int(3.6 * fine), 0), fill=255, anchor="ls")
    save("1" + name, black, size, 20); save("2" + name, red, size, 20)
plate("", (662, 330), (648, 278.2)); plate("-tall", (376, 500), (338, 326))
face("", (124, 28), 98.5, 99.6, 25, (-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3), (-20, -10, -5, -3, 0, 3), (5.4, 24.4))
face("-tall", (42, 46), 27, 34, 24, (-20, -10, -5, -3, 0, 1, 2, 3), (-20, -5, 0, 3), (18.2, 38))
