"""What is printed, engraved and written on the desk: prints.py writes the .bin files console.cu reads (size, pixels for one millimetre, values)."""
import math, random, struct
import numpy as np
from PIL import Image, ImageDraw, ImageFont
LETTERS, HAND = "/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf", "/System/Library/Fonts/Supplemental/Bradley Hand Bold.ttf"
STRIP, METERS = 36, 15
WRITTEN = ["Room L", "Room R", "Tom 1", "Tom 2", "OH", "Kick", "Snare", "Hat", "Bass", "", "", "", "", "", "", "Strings", "Brass", "Sax", "Vox", "Choir", "Verb", "Delay", "FX", "Spare"]
BANDS = ["L", "R", "32", "63", "125", "250", "500", "1k", "2k", "4k", "8k", "16k", "FX", "L", "R"]
class Plate:
    def __init__(self, wide, high, fine, over=2):
        self.size, self.fine, self.k = (wide, high), fine, fine * over
        self.image = Image.new("L", (round(wide * self.k), round(high * self.k))); self.pen = ImageDraw.Draw(self.image)
    def text(self, x, y, words, size, apart=.12, anchor="m", font=LETTERS):
        k, f = self.k, ImageFont.truetype(font, max(1, round(size * self.k)))
        wide = sum(f.getlength(c) for c in words) + apart * k * (len(words) - 1); at = x * k - (wide / 2 if anchor == "m" else wide if anchor == "r" else 0)
        for c in words: self.pen.text((at, y * k), c, font=f, fill=255, anchor="lm"); at += f.getlength(c) + apart * k
    def line(self, *points, wide=.2): self.pen.line([(x * self.k, y * self.k) for x, y in points], fill=255, width=max(1, round(wide * self.k)))
    def round(self, x, y, r0, r1, n=11, span=270, wide=.22, big=5):
        for i in range(n):
            a = math.radians(-90 - span / 2 + span * i / (n - 1)); r = r1 + (.5 if i % big == 0 else 0)
            self.line((x + r0 * math.cos(a), y + r0 * math.sin(a)), (x + r * math.cos(a), y + r * math.sin(a)), wide=wide)
    def save(self, name):
        a = np.asarray(self.image.resize((round(self.size[0] * self.fine), round(self.size[1] * self.fine)), Image.LANCZOS), "f4") / 255
        open(name + ".bin", "wb").write(struct.pack("iif", a.shape[1], a.shape[0], self.fine) + a.tobytes())
def strip():
    p = Plate(STRIP, 192, 20)
    p.round(18, 15, 9.5, 10.5); p.text(18, 26.1, "GAIN", 1.9)
    p.text(11, 37.9, "PAD", 1.6); p.text(25, 37.9, "INV", 1.6)
    p.round(18, 48.4, 7.9, 8.8); p.text(18, 57.5, "HIGH", 1.9); p.text(7.2, 54.6, "–", 2.4); p.text(28.8, 54.6, "+", 2.4)
    p.round(9.7, 66, 6.3, 7.0, 7, big=3); p.round(26.3, 66, 6.3, 7.0, 7, big=3); p.text(9.7, 73.9, "FREQ", 1.6); p.text(26.3, 73.9, "MID", 1.6)
    p.round(18, 83.8, 7.9, 8.8); p.text(18, 92.9, "LOW", 1.9); p.text(7.2, 90, "–", 2.4); p.text(28.8, 90, "+", 2.4)
    p.text(11, 105.2, "EQ", 1.6); p.text(25, 105.2, "SEND", 1.6)
    top, low = 137.5, 177.5
    for part, name in ((0, "10"), (.13, "5"), (.27, "0"), (.4, "5"), (.53, "10"), (.67, "20"), (.8, "30"), (.91, "40"), (1, "∞")):
        y = top + part * (low - top); p.line((4.9, y), (7.1, y), wide=.34 if name == "0" else .2)
        if name != "∞": p.text(4.2, y, name, 1.8, .05, "r")
        else: p.text(4.4, y, name, 2.4, 0, "r", "/System/Library/Fonts/Helvetica.ttc")
    for i in range(33):
        y = top + i / 32 * (low - top)
        if i % 4: p.line((6.1, y), (7.1, y), wide=.12)
    p.save("strip")
def scale():
    wide, high = 51, 36; black, red = Plate(wide, high, 24), Plate(wide, high, 24); MIDDLE, PIVOT, R = 25.5, 33, 23
    def at(r, v):
        part, low = 10 ** ((v - 3) / 20), 10 ** (-23 / 20); a = math.radians(-136 + 92 * (part - low) / (1 - low)); return MIDDLE + r * math.cos(a), PIVOT + r * math.sin(a)
    for v in (-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3):
        pen = red if v > 0 else black; pen.line(at(R, v), at(R + (2.6 if v in (-20, -10, -5, 0, 3) else 1.8), v), wide=.3)
        if v in (-20, -10, -7, -5, -3, 0, 3): pen.text(*at(R + 4.2, v), str(abs(v)), 2.5, .02)
    black.line(*[at(R, -20 + 20 * i / 60) for i in range(61)], wide=.24); red.line(*[at(R + .4, 3 * i / 30) for i in range(31)], wide=1.0)
    for i in range(0, 11): black.line(at(R - 1.6, 20 * math.log10(max(.0708, i / 10))), at(R - .9, 20 * math.log10(max(.0708, i / 10))), wide=.16)
    black.text(MIDDLE, 19.4, "VU", 5, .1); black.save("scale"); red.save("scale-red")
def master():
    p = Plate(288, 108, 16)
    p.text(16, 49.6, "ACE MUSIC", 5.2, .95, "l", "/System/Library/Fonts/Supplemental/Futura.ttc")
    for i, name in enumerate(("MONO", "DIM", "CUE", "TALK")): p.text(16 + 13.2 * i, 71.6, name, 1.9)
    p.round(252, 55.5, 15, 16.4, 21, 300, .24)
    p.save("master")
def tape():
    random.seed(4); p = Plate(24 * STRIP, 18, 12)
    for i, name in enumerate(WRITTEN):
        if not name: continue      # what is set there is written by the page
        k = p.k; f = ImageFont.truetype(HAND, round((8.2 if len(name) < 6 else 7) * k)); one = Image.new("L", (36 * k, 11 * k)); ImageDraw.Draw(one).text((17.4 * k, 5.4 * k), name, font=f, fill=255, anchor="mm", stroke_width=round(.17 * k), stroke_fill=255)
        one = one.rotate(random.uniform(-3.5, 2.5), Image.BICUBIC, translate=(round(random.uniform(-2, 2) * k), round(random.uniform(-.4, .5) * k))); p.image.paste(255, (i * STRIP * k, 0), one)
        p.text(i * STRIP + 6, 14.6, str(i + 1), 3.6, .05)
    p.save("tape")
def real():
    """The scales of the six faders that are moved, each on 32 mm with its slot at 14.5, and a plain one: their middle for a band, from nothing to all for the others."""
    p = Plate(7 * 32, 70, 20); top, low = 12.8, 52.8          # a little above the slot's ends, as the line on a cap is seen from the chair
    for i in range(7):
        x = 32 * i; y = lambda part: low + (top - low) * part
        if i < 3:
            for n in range(25):
                big = n % 12 == 0; mid = n % 6 == 0; at = y(n / 24); long = 2.9 if big else 2.1 if mid else 1.2
                p.line((x + 7.6 - long, at), (x + 7.6, at), wide=.4 if big else .28 if mid else .17)
            for part, name in ((1, "+"), (0, "–")): p.text(x + 2.6, y(part), name, 4.6, 0)
            p.line((x + 2.2, y(.5)), (x + 7.6, y(.5)), wide=.5); p.pen.polygon([((x + 1.1) * p.k, (y(.5) - 1.15) * p.k), ((x + 3.1) * p.k, y(.5) * p.k), ((x + 1.1) * p.k, (y(.5) + 1.15) * p.k)], fill=255)
        else:
            for n in range(21):
                big = n % 10 == 0; mid = n % 2 == 0; at = y(n / 20); long = 2.9 if big else 2.1 if mid else 1.2
                p.line((x + 7.6 - long, at), (x + 7.6, at), wide=.4 if big else .28 if mid else .17)
            if i < 6:
                for part, name in ((1, "10"), (.8, "8"), (.6, "6"), (.4, "4"), (.2, "2"), (0, "0")): p.text(x + 4.4, y(part), name, 2.5, .03, "r")
    p.save("real")
def bridge():
    p = Plate(METERS * 57.6, 5, 16)
    for i, name in enumerate(BANDS): p.text((i + .5) * 57.6, 2.45, name, 2.7, .25)
    p.save("bridge")
if __name__ == "__main__": strip(); scale(); master(); tape(); bridge(); real()
