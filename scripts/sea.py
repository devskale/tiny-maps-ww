#!/usr/bin/env python3
"""The sea around Austria: shallow water along the coast, a darker trench further out, open sea.
Drawn from the distance to the border, transparent over the land: site/underlay/sea.webp + sea.json (corners)."""
import json, math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
W_, S_, E_, N_ = 8.3, 45.6, 18.4, 49.8
def merc_y(lat): return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
W = 3000
H = round(W * (merc_y(N_) - merc_y(S_)) / math.radians(E_ - W_))
def px(lon, lat): return ((lon - W_) / (E_ - W_) * W, (merc_y(N_) - merc_y(lat)) / (merc_y(N_) - merc_y(S_)) * H)
ring = json.load(open(os.path.join(ROOT, "site/data/at/outline.json")))["features"][0]["geometry"]["coordinates"][0]
land = Image.new("L", (W, H), 0)
ImageDraw.Draw(land).polygon([px(x, y) for x, y in ring], fill=255)
# distance in pixels from the land, by repeated dilation (cheap and good enough at this size)
dist = np.full((H, W), 999, np.float32)
cur = land
dist[np.array(land) > 0] = 0
for d in range(1, 121):
    cur = cur.filter(ImageFilter.MaxFilter(3))
    a = np.array(cur) > 0
    dist[(dist == 999) & a] = d
km_per_px = (E_ - W_) * 111.32 * math.cos(math.radians(47.6)) / W
k = dist * km_per_px  # kilometres from the coast
ocean = np.array([0x2E, 0x91, 0xB0], np.float32)
shallow = np.array([0x45, 0xA9, 0xC6], np.float32)
trench = np.array([0x28, 0x7F, 0x9C], np.float32)
def smooth(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
col = shallow[None, None, :] * (1 - smooth(k, 2, 9))[..., None] + ocean[None, None, :] * smooth(k, 2, 9)[..., None]
band = np.exp(-((k - 22) / 7) ** 2)  # a darker channel a little way out
col = col * (1 - 0.8 * band[..., None]) + trench[None, None, :] * (0.8 * band[..., None])
alpha = np.where(dist == 0, 0, 255).astype(np.uint8)
img = Image.fromarray(np.dstack([col.clip(0, 255).astype(np.uint8), alpha]), "RGBA")
img = img.filter(ImageFilter.GaussianBlur(5))
os.makedirs(os.path.join(ROOT, "site/underlay"), exist_ok=True)
img.save(os.path.join(ROOT, "site/underlay/sea.webp"), "WEBP", quality=70, method=6)
json.dump({"coordinates": [[W_, N_], [E_, N_], [E_, S_], [W_, S_]]}, open(os.path.join(ROOT, "site/underlay/sea.json"), "w"))
print(W, H, os.path.getsize(os.path.join(ROOT, "site/underlay/sea.webp")) // 1024, "KB")
