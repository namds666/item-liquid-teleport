#!/usr/bin/env python3
"""Builds the Chrono Liquid Converter sprites from the Chrono Item Converter ones:
same frame, bridge and wells, liquid-blue corner accents."""
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "sprites", "blocks", "crafting")
OUT = os.path.join(ROOT, "sprites", "blocks", "liquid")

ACCENTS = {
    (0xf7, 0xe8, 0x7e): (0xc6, 0xf3, 0xff),
    (0xe2, 0xae, 0x6f): (0x6e, 0xcb, 0xff),
    (0xd5, 0x7c, 0x64): (0x4f, 0x86, 0xe0),
}


def recolor_accents(img):
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if not a:
                continue
            if (r, g, b) in ACCENTS:
                px[x, y] = ACCENTS[(r, g, b)] + (a,)
            elif r > b + 40 and g > b:
                light = (r + g + b) / 3
                px[x, y] = (ACCENTS[(0xf7, 0xe8, 0x7e)] if light > 190 else ACCENTS[(0xe2, 0xae, 0x6f)] if light > 150 else ACCENTS[(0xd5, 0x7c, 0x64)]) + (a,)


def main():
    base = Image.open(os.path.join(SRC, "chrono-item-converter.png")).convert("RGBA")
    recolor_accents(base)
    base.save(os.path.join(OUT, "chrono-liquid-converter.png"))
    print("chrono-liquid-converter.png", base.size)


if __name__ == "__main__":
    main()
