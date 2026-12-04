#!/usr/bin/env python3
"""The foreground of the app's launcher icon (app/src/main/res/drawable-nodpi/ic_launcher_foreground.png), made from
the site's Austria icon (site/icons/oesterreich-512.png, scripts/icons.mjs). That icon is drawn to be cut into any
shape, so it fills the 72 dp of the 108 dp layer that a launcher shows; the 18 dp around it, which a launcher only
shows while it moves the layer, continue its edge.

  python3 -I apps/android/icon.py        (needs Pillow and numpy)"""
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
icon = Image.open(os.path.join(HERE, "..", "..", "site", "icons", "oesterreich-512.png")).convert("RGB")
# 512 px are the 72 dp in view, so the 108 dp layer is 768 px: 128 px of the icon's own edge on every side
layer = np.pad(np.asarray(icon), ((128, 128), (128, 128), (0, 0)), mode="edge")
# 4 px per dp (xxxhdpi); Android scales it down for every other screen
out = os.path.join(HERE, "app", "src", "main", "res", "drawable-nodpi", "ic_launcher_foreground.png")
os.makedirs(os.path.dirname(out), exist_ok=True)
Image.fromarray(layer).resize((432, 432), Image.Resampling.LANCZOS).save(out, optimize=True)
print(out)
