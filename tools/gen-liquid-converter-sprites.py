#!/usr/bin/env python3
"""Builds the Chrono Liquid Converter sprites from the Chrono Item Converter ones:
same frame and wells, liquid-blue corner accents, a droplet glyph on the bridge,
and white droplet overlays (tinted in game by the chosen liquids) in place of the item squares."""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "sprites", "blocks", "crafting")
OUT = os.path.join(ROOT, "sprites", "blocks", "liquid")

ACCENTS = {
    (0xf7, 0xe8, 0x7e): (0xc6, 0xf3, 0xff),
    (0xe2, 0xae, 0x6f): (0x6e, 0xcb, 0xff),
    (0xd5, 0x7c, 0x64): (0x4f, 0x86, 0xe0),
}
OUTLINE = (0x4a, 0x4b, 0x53, 255)
FILL = (0x6e, 0xcb, 0xff, 255)
SHADE = (0x4f, 0x86, 0xe0, 255)
SHINE = (0xc6, 0xf3, 0xff, 255)
# Drawn untinted over the tinted droplet, so dark liquids still read on the dark well.
EDGE = (0xe4, 0xe8, 0xee, 255)


def droplet_mask(w, h):
    """A droplet that fills a w x h box: round bottom, pointed top. Drawn at 4x and reduced for clean edges."""
    s = 4
    big = Image.new("L", (w * s, h * s), 0)
    d = ImageDraw.Draw(big)
    r = w * s / 2
    cy = h * s - r
    d.ellipse([0, cy - r, w * s - 1, h * s - 1], fill=255)
    d.polygon([(w * s / 2, 0), (w * s * 0.06, cy), (w * s * 0.94, cy)], fill=255)
    return big.resize((w, h), Image.LANCZOS).point(lambda v: 255 if v >= 128 else 0)


def paint_droplet(img, cx, cy, w, h):
    mask = droplet_mask(w, h)
    x0, y0 = cx - w // 2, cy - h // 2
    px = img.load()
    inside = {(x, y) for y in range(h) for x in range(w) if mask.getpixel((x, y))}
    for (x, y) in inside:
        edge = any((x + dx, y + dy) not in inside for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))
        if edge:
            col = OUTLINE
        elif x > w * 0.55 and y > h * 0.55:
            col = SHADE
        elif x < w * 0.45 and h * 0.45 < y < h * 0.7:
            col = SHINE
        else:
            col = FILL
        px[x0 + x, y0 + y] = col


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


def droplet_overlay(src_name, out_name, edge_name):
    src = Image.open(os.path.join(SRC, src_name)).convert("RGBA")
    box = src.getchannel("A").getbbox()
    out = Image.new("RGBA", src.size, (0, 0, 0, 0))
    h = box[3] - box[1]
    w = round(h * 0.75)
    x0 = box[0] + ((box[2] - box[0]) - w) // 2
    mask = droplet_mask(w, h)
    white = Image.new("RGBA", (w, h), (255, 255, 255, 255))
    out.paste(white, (x0, box[1]), mask)
    out.save(os.path.join(OUT, out_name))
    edge = Image.new("RGBA", src.size, (0, 0, 0, 0))
    inside = {(x, y) for y in range(h) for x in range(w) if mask.getpixel((x, y))}
    for (x, y) in inside:
        if any((x + dx, y + dy) not in inside for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            edge.putpixel((x0 + x, box[1] + y), EDGE)
    edge.save(os.path.join(OUT, edge_name))
    print(out_name, edge_name, out.size, "box", box)


def main():
    base = Image.open(os.path.join(SRC, "chrono-item-converter.png")).convert("RGBA")
    recolor_accents(base)
    paint_droplet(base, 32, 32, 10, 13)
    base.save(os.path.join(OUT, "chrono-liquid-converter.png"))
    print("chrono-liquid-converter.png", base.size)
    droplet_overlay("chrono-item-converter-item-in.png", "chrono-liquid-converter-liquid-in.png", "chrono-liquid-converter-liquid-in-edge.png")
    droplet_overlay("chrono-item-converter-item-out.png", "chrono-liquid-converter-liquid-out.png", "chrono-liquid-converter-liquid-out-edge.png")


if __name__ == "__main__":
    main()
