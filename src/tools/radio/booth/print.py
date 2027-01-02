"""What is printed on the booth's gear, as the renderer reads it (fonts of macOS; the folder to write into is the argument).

plate.bin: the players and the mixer, from x -300, y 90; plate-tall.bin: the upright player, from x -100, y 80;
bar.bin: the end of the long screen, from x -300, y 40; tape.bin: the writing on the gaffer tape, its middle at 40, 12.
All in millimetres, FINE pixels for one. No words stand at what one turns: the page writes them in the user's language.
"""
import math, random, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

DIN = "/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf"
FUTURA = "/System/Library/Fonts/Supplemental/Futura.ttc"
MARKER = "/System/Library/Fonts/MarkerFelt.ttc"
OUT = sys.argv[1] if len(sys.argv) > 1 else "."
OVER = 2


def save(image, name, fine):
    image.save(f"{OUT}/{name}.png", optimize=True)
    written(name, fine)


def written(name, fine):
    a = np.asarray(Image.open(f"{OUT}/{name}.png"), "f4") / 255
    open(f"{OUT}/{name}.bin", "wb").write(struct.pack("iif", a.shape[1], a.shape[0], fine) + a.tobytes())


class Plate:
    def __init__(self, x, y, wide, high, fine):
        self.x, self.y, self.f, self.fine, self.size = x, y, fine * OVER, fine, (int(wide * fine), int(high * fine))
        self.image = Image.new("L", (self.size[0] * OVER, self.size[1] * OVER))
        self.pen = ImageDraw.Draw(self.image)

    def text(self, x, y, words, size, apart=0.0, at="m", font=DIN, ink=255):
        f = ImageFont.truetype(font, int(size * self.f))
        wide = sum(f.getlength(c) for c in words) + apart * self.f * (len(words) - 1)
        left = (x - self.x) * self.f - {"m": wide / 2, "l": 0, "r": wide}[at]
        for c in words:
            self.pen.text((left, (y - self.y) * self.f), c, font=f, fill=ink, anchor="lm")
            left += f.getlength(c) + apart * self.f

    def line(self, a, b, wide, ink=255):
        self.pen.line([((x - self.x) * self.f, (y - self.y) * self.f) for x, y in (a, b)], fill=ink, width=max(1, round(wide * self.f)))

    def ticks(self, x, y):
        """Round a knob that turns 270 degrees. The middle has no mark here: the page lights a small lamp there."""
        for k in range(11):
            a = math.radians(-135 + 27 * k)
            if abs(a) < 1:
                continue
            r0, r1 = 10.4, 12.6 if k % 10 == 0 else 11.7
            self.line((x + r0 * math.sin(a), y - r0 * math.cos(a)), (x + r1 * math.sin(a), y - r1 * math.cos(a)), 0.34)

    def save(self, name):
        save(self.image.resize(self.size, Image.LANCZOS), name, self.fine)


p = Plate(-300, 90, 600, 282, 10)
for s in (-1, 1):
    for i in range(3):
        p.ticks(s * 54, 167.5 + 32.5 * i)
    for k in range(11):  # the channel faders
        y = 287 - 27 + 5.4 * k
        for side in (-1, 1):
            p.line((s * 52 + side * 13.6, y), (s * 52 + side * (16.6 if k % 5 == 0 else 15.3), y), 0.28)
    for k in range(5):
        p.line((s * 8.5 * k, 334.0 - 2.4), (s * 8.5 * k, 334.0 - (0.9 if k else 0.2)), 0.28)
    p.text(s * 43.5, 345.5, "1" if s < 0 else "2", 4.6)
    p.text(s * 90, 143.2, "1" if s < 0 else "2", 8.5, 0, "l" if s > 0 else "r")
p.save("plate")

p = Plate(-100, 80, 200, 320, 10)
for i in range(6):
    p.ticks(-75 + 30 * i, 266)
p.save("plate-tall")

b = Plate(-300, 40, 100, 48, 12)
b.text(-253, 64.5, "ACE MUSIC", 8.2, 1.15, font=FUTURA)
b.save("bar")
save(Image.new("L", (4, 4)), "none", 1)

random.seed(5)
t = Image.new("L", (80 * 32, 24 * 32))
f = ImageFont.truetype(MARKER, int(9.6 * 32), index=1)
words, apart = "NO REQUESTS", 0.9 * 32
left = (t.width - sum(f.getlength(c) * .93 + apart for c in words)) / 2
for c in words:
    one = Image.new("L", (500, 600))
    ImageDraw.Draw(one).text((250, 300), c, font=f, fill=255, anchor="mm")
    one = one.rotate(random.uniform(-5, 5), Image.BICUBIC)
    w = f.getlength(c) * .93
    t.paste(255, (int(left + w / 2 - 250), int(t.height / 2 - 300 + random.uniform(-18, 18))), one)
    left += w + apart
ImageDraw.Draw(t).line([(250, 655), (900, 640), (1500, 652), (2250, 628)], fill=235, width=22, joint="curve")
save(t.filter(ImageFilter.GaussianBlur(2)).resize((80 * 16, 24 * 16), Image.LANCZOS), "tape", 16)
