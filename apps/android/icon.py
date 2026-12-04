#!/usr/bin/env python3
"""The foreground of the app's launcher icon (app/src/main/res/drawable-nodpi/ic_launcher_foreground.png), made from
the apps' 1024 px icon (apps/icon-1024.png: the site's Austria icon, scripts/icons.mjs, at the size it is drawn in).
Android shows 72 dp of the 108 dp layer and cuts it to the phone's shape (a circle, a squircle ...); only the middle
66 dp are never cut. The whole icon goes into those 66 dp, so the pins and the lettering stay whole in every shape;
the rest of the layer continues the icon's sea from its edge.

  python3 -I apps/android/icon.py        (needs Pillow and numpy)"""
import os

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
icon = Image.open(os.path.join(HERE, "..", "icon-1024.png")).convert("RGB")
# 1024 px are the 66 dp safe zone, so the 108 dp layer is 1676 px: 326 px of the icon's own edge on every side
pad = round(1024 * 108 / 66 - 1024) // 2
layer = np.pad(np.asarray(icon), ((pad, pad), (pad, pad), (0, 0)), mode="edge")
# 4 px per dp (xxxhdpi); Android scales it down for every other screen
out = os.path.join(HERE, "app", "src", "main", "res", "drawable-nodpi", "ic_launcher_foreground.png")
os.makedirs(os.path.dirname(out), exist_ok=True)
Image.fromarray(layer).resize((432, 432), Image.Resampling.LANCZOS).save(out, optimize=True)
print(out)
