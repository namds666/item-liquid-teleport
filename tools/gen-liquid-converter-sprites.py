#!/usr/bin/env python3
"""Builds the Chrono Liquid Converter sprites from the Chrono Item Converter ones:
same frame, bridge and wells, liquid-blue corner accents. Each well is a tank: a white
fill (tinted in game by the chosen liquid) that covers the whole well, and an untinted
shine layer (a surface line near the top, wall shade bottom right) so every liquid reads as a filled tank."""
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
GLOSS = (255, 255, 255, 170)
SHADE = (0, 0, 0, 70)
NEIGHBORS = ((1, 0), (-1, 0), (0, 1), (0, -1))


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


def tank(src_name, fill_name, shine_name):
    src = Image.open(os.path.join(SRC, src_name)).convert("RGBA")
    src.save(os.path.join(OUT, fill_name))
    solid = {(x, y) for y in range(src.height) for x in range(src.width) if src.getpixel((x, y))[3] > 200}
    x0 = min(x for x, _ in solid); y0 = min(y for _, y in solid)
    x1 = max(x for x, _ in solid); y1 = max(y for _, y in solid)

    shine = Image.new("RGBA", src.size, (0, 0, 0, 0))
    surface = y0 + 2
    for (x, y) in solid:
        if y == surface and (x - 1, y) in solid and (x + 1, y) in solid:
            shine.putpixel((x, y), GLOSS)
        elif any((x + dx, y + dy) not in solid for dx, dy in ((1, 0), (0, 1))) and x - x0 + y - y0 > (x1 - x0):
            shine.putpixel((x, y), SHADE)
    shine.save(os.path.join(OUT, shine_name))
    print(fill_name, shine_name, (x0, y0, x1, y1))


def main():
    base = Image.open(os.path.join(SRC, "chrono-item-converter.png")).convert("RGBA")
    recolor_accents(base)
    base.save(os.path.join(OUT, "chrono-liquid-converter.png"))
    print("chrono-liquid-converter.png", base.size)
    tank("chrono-item-converter-item-in.png", "chrono-liquid-converter-liquid-in.png", "chrono-liquid-converter-liquid-in-shine.png")
    tank("chrono-item-converter-item-out.png", "chrono-liquid-converter-liquid-out.png", "chrono-liquid-converter-liquid-out-shine.png")


if __name__ == "__main__":
    main()
