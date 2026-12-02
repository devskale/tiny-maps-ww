#!/usr/bin/env python3
"""Cut the pixel-art render into 512 px tiles at four sizes for site/pixel/. usage: tile_pixel.py IMAGE"""
import json, os, sys
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src = Image.open(sys.argv[1]).convert("RGB")
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "pixel", "tiles")
T = 512
levels = []
img = src
for lv in range(4):
    d = os.path.join(out, str(lv))
    os.makedirs(d, exist_ok=True)
    w, h = img.size
    for y in range(0, h, T):
        for x in range(0, w, T):
            tile = img.crop((x, y, min(x + T, w), min(y + T, h)))
            tile.quantize(colors=64, method=Image.MEDIANCUT, dither=Image.Dither.NONE).save(os.path.join(d, f"{x // T}_{y // T}.png"), optimize=True)
    levels.append({"w": w, "h": h})
    img = img.resize((max(1, w // 2), max(1, h // 2)), Image.BOX)
json.dump({"tile": T, "levels": levels}, open(os.path.join(out, "..", "meta.json"), "w"))
print("tiles", levels)
