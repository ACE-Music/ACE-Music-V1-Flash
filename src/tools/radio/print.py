"""What is printed on the set of Radio's picture: the front plates and the scale of the instruments.

`render.sh` calls this. Writes decal0.bin (the plate), decal0-tall.bin (the upright one), decal1.bin (the
scale in black) and decal2.bin (its red part), each with its size and its pixels for one millimetre.
Futura is a font of macOS; FONT names another one.
"""

import math
import os
import struct

import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONT = os.environ.get("FONT", "/System/Library/Fonts/Supplemental/Futura.ttc")
FINE = 24
DIAL = (41, 35)  # millimetres of an instrument
MIDDLE, NEEDLE, ROUND = 20.5, 33.0, 21.2  # where its needle turns, and the radius of the scale
VOLUMES = (-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3)


def save(name, image, size, fine):
    pixels = np.asarray(image.resize((size[0] * fine, size[1] * fine), Image.LANCZOS), dtype="f4") / 255
    with open(f"decal{name}.bin", "wb") as file:
        file.write(struct.pack("iif", pixels.shape[1], pixels.shape[0], fine) + pixels.tobytes())


class Plate:
    def __init__(self, left, wide, high):
        self.left, self.size = left, (wide, high)
        self.image = Image.new("L", (wide * FINE, high * FINE))
        self.pen = ImageDraw.Draw(self.image)

    def text(self, x, y, words, size, apart, middle=True):
        font = ImageFont.truetype(FONT, int(size * FINE))
        wide = sum(self.pen.textlength(one, font=font) for one in words) + apart * FINE * (len(words) - 1)
        at = (x - self.left) * FINE - (wide / 2 if middle else 0)
        for one in words:
            self.pen.text((at, y * FINE), one, font=font, fill=255, anchor="lm")
            at += self.pen.textlength(one, font=font) + apart * FINE

    def marks(self, x, y):
        """Around the knob."""
        for i in range(-10, 11):
            turn, long = math.radians(i * 13.5 - 90), i % 5 == 0
            line = [
                ((x - self.left + r * math.cos(turn)) * FINE, (y + r * math.sin(turn)) * FINE)
                for r in (20.6, 22.7 if long else 22.0)
            ]
            self.pen.line(line, fill=255, width=round((0.36 if long else 0.22) * FINE))


def plates():
    wide = Plate(-112, 388, 163)
    wide.text(135.5, 83.9, "ACE MUSIC", 3.5, 0.45, middle=False)
    for x, y, words in (
        (155.5, 128.6, "LEFT"),
        (200.5, 128.6, "RIGHT"),
        (67, 50.2, "AUTO REVERSE"),
        (-54, 50.2, "FULL RANGE"),
    ):
        wide.text(x, y, words, 1.9, 0.3)
    wide.marks(246.5, 107.5)
    save("0", wide.image, wide.size, 12)
    tall = Plate(0, 150, 246)
    tall.text(75, 185.4, "ACE", 3, 0.5)
    tall.text(75, 189.6, "MUSIC", 3, 0.5)
    save("0-tall", tall.image, tall.size, 12)


def angle(volume):
    """Of the needle, in degrees from the right; the page moves it by the same rule."""
    share, low = 10 ** ((volume - 3) / 20), 10 ** (-23 / 20)
    return -131 + 82 * (share - low) / (1 - low)


def instrument():
    fine = 40
    black, red = (Image.new("L", (DIAL[0] * fine, DIAL[1] * fine)) for _ in range(2))
    pens = ImageDraw.Draw(black), ImageDraw.Draw(red)

    def at(radius, volume):
        turn = math.radians(angle(volume))
        return (MIDDLE + radius * math.cos(turn)) * fine, (NEEDLE + radius * math.sin(turn)) * fine

    def arc(pen, radius, first, last, wide):
        box = [(MIDDLE - radius) * fine, (NEEDLE - radius) * fine, (MIDDLE + radius) * fine, (NEEDLE + radius) * fine]
        pen.arc(box, angle(first), angle(last), fill=255, width=round(wide * fine))

    small, large = (ImageFont.truetype(FONT, int(size * fine)) for size in (2.15, 4.2))
    for volume in VOLUMES:
        pen = pens[volume > 0]
        long = ROUND + (2.6 if volume in (-20, -10, -5, 0, 3) else 1.8)
        pen.line([at(ROUND, volume), at(long, volume)], fill=255, width=round(0.3 * fine))
        if volume in (-20, -10, -5, -3, 0, 3):
            pen.text(at(ROUND + 4.1, volume), str(abs(volume)), font=small, fill=255, anchor="mm")
    arc(pens[0], ROUND, -20, 0, 0.22)
    arc(pens[1], ROUND + 0.35, 0, 3, 0.9)
    pens[0].text((MIDDLE * fine, 21.3 * fine), "VU", font=large, fill=255, anchor="mm")
    save("1", black, DIAL, 20)
    save("2", red, DIAL, 20)


if __name__ == "__main__":
    plates()
    instrument()
