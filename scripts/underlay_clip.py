#!/usr/bin/env python3
"""The picture of all Austria under the live map (site/underlay/at.webp and at-m.webp, scripts/underlay.mjs) made
see-through beyond Austria's border, with a soft edge two pixels wide just outside it.

The cities' pages show the land around Austria from the tiles; the picture's plain ground beyond the border lay in a
box over it and showed its edges where the tiles leave the ground bare. Inside Austria it still fills every patch whose
tile is on its way. Run once after scripts/underlay.mjs (each run encodes the pictures again).

usage: python3 -I scripts/underlay_clip.py"""
import json, math, os
from PIL import Image, ImageDraw, ImageFilter
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")
corners = json.load(open(os.path.join(ROOT, "underlay", "at.json")))["coordinates"]
(west, north), (east, _), (_, south), _ = corners
ring = json.load(open(os.path.join(ROOT, "data", "at", "outline.json")))["features"][0]["geometry"]["coordinates"][0]
merc = lambda lat: math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
for name in ("at.webp", "at-m.webp"):
    path = os.path.join(ROOT, "underlay", name)
    im = Image.open(path).convert("RGB")
    W, H = im.size
    # the picture is laid out in Web Mercator: x follows the longitude, y the Mercator latitude
    px = [((x - west) / (east - west) * W, (merc(north) - merc(y)) / (merc(north) - merc(south)) * H) for x, y in ring]
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).polygon(px, fill=255)
    mask = mask.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.5))
    im.putalpha(mask)
    im.save(path, "WEBP", quality=82, method=6)
    print(name, W, "x", H, os.path.getsize(path) // 1024, "KB")
