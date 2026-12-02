#!/usr/bin/env python3
"""Austria's border and the Bundesländer from data/laender.osm.json (Overpass, scripts/q-laender.overpass):
site/data/at/mask.json (the world minus Austria), outline.json (the border line), laender.json (for the readout)."""
import json, os, sys
sys.setrecursionlimit(100000)
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from build import join_rings, rdp

EPS_BORDER, EPS_LAND = 0.0005, 0.003   # about 40 m on the border, 250 m for the Bundesländer (only used for a lookup)
d = json.load(open(os.path.join(ROOT, "data", "laender.osm.json")))["elements"]


def rings(e):
    outer = [[(p["lon"], p["lat"]) for p in m["geometry"]] for m in e["members"]
             if m["type"] == "way" and m.get("geometry") and m.get("role") in ("outer", "")]
    return join_rings(outer)


def simp(r, eps):
    pts = [[round(x, 5), round(y, 5)] for x, y in r]
    half = len(pts) // 2   # rdp keeps the ends: split a closed ring in two halves
    out = rdp(pts[:half + 1], eps)[:-1] + rdp(pts[half:], eps)
    if out[0] != out[-1]:
        out.append(out[0])
    return out


at = next(e for e in d if e["id"] == 16239)
at_rings = [r for r in (simp(r, EPS_BORDER) for r in rings(at)) if len(r) >= 4]
world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]
out = os.path.join(ROOT, "site", "data", "at")
json.dump({"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {},
           "geometry": {"type": "Polygon", "coordinates": [world] + [list(reversed(r)) for r in at_rings]}}]},
          open(os.path.join(out, "mask.json"), "w"), separators=(",", ":"))
json.dump({"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {},
           "geometry": {"type": "MultiLineString", "coordinates": at_rings}}]},
          open(os.path.join(out, "outline.json"), "w"), separators=(",", ":"))
names = {109166: "Wien", 77189: "Niederösterreich", 102303: "Oberösterreich", 35183: "Steiermark", 86539: "Salzburg",
         52343: "Tirol", 52345: "Kärnten", 74942: "Vorarlberg", 76909: "Burgenland"}
laender = [{"type": "Feature", "properties": {"name": names[e["id"]]},
            "geometry": {"type": "MultiPolygon", "coordinates": [[r] for r in (simp(r, EPS_LAND) for r in rings(e)) if len(r) >= 4]}}
           for e in d if e["id"] in names]
json.dump({"type": "FeatureCollection", "features": laender}, open(os.path.join(out, "laender.json"), "w"), ensure_ascii=False, separators=(",", ":"))
for f in ("mask", "outline", "laender"):
    print(f, os.path.getsize(os.path.join(out, f + ".json")) // 1024, "KB")
print("border points", sum(len(r) for r in at_rings))
