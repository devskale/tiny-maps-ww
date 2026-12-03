#!/usr/bin/env python3
"""Every country's land in a polar azimuthal equidistant projection, for site/polar.mjs.

Reads site/data/welt/land/<id>.json (scripts/countries.py) and writes site/data/welt/polar.json:
{"land": [[x0, y0, x1, y1, ...], ...], "ids": [country id per ring]}, one flat list per ring, in thousandths of the radius,
the North Pole at 0,0 and 0 degrees longitude pointing down."""
import json, math, os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "data", "welt")


def project(lon, lat):
    r = (90 - lat) / 180 * 1000
    a = math.radians(lon)
    return round(r * math.sin(a)), round(r * math.cos(a))


rings, ids = [], []
for f in sorted(os.listdir(os.path.join(ROOT, "land"))):
    for ring in json.load(open(os.path.join(ROOT, "land", f)))["rings"]:
        out = []
        for lon, lat in ring:
            x, y = project(lon, lat)
            if len(out) < 2 or (out[-2], out[-1]) != (x, y):
                out += [x, y]
        if len(out) >= 6:
            rings.append(out)
            ids.append(f[:-5])
with open(os.path.join(ROOT, "polar.json"), "w") as fh:
    json.dump({"land": rings, "ids": ids}, fh, separators=(",", ":"))
print(len(rings), "rings,", os.path.getsize(os.path.join(ROOT, "polar.json")), "bytes")
