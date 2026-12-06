#!/usr/bin/env python3
"""Countries for the island picker on world.nenaj.at, from Natural Earth 1:50m (public domain).
site/data/welt/laender.json: [{id, de, en, bbox, nb: [neighbour ids]}]; site/data/welt/land/<id>.json: {rings: [outer rings]}.
Coordinates rounded to 3 decimals and not simplified, so neighbours keep their shared borders vertex for vertex
(the page drops shared edges to draw one coast around several countries).
Then scripts/country_codes.py, on the same Natural Earth file, adds each country's two-letter code and its addresses
(maps.nenaj.at/deutschland), which this script does not keep."""
import json, os, sys
SRC = sys.argv[1]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "data", "welt")
os.makedirs(os.path.join(ROOT, "land"), exist_ok=True)
d = json.load(open(SRC))
index, verts = [], {}
for f in d["features"]:
    p = f["properties"]
    cid = p.get("ADM0_A3") or p.get("ISO_A3")
    g = f["geometry"]
    polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
    rings = []
    for poly in polys:
        r = [[round(x, 3), round(y, 3)] for x, y in poly[0]]
        out = [r[0]] + [q for i, q in enumerate(r[1:], 1) if q != r[i - 1]]
        if len(out) >= 4:
            rings.append(out)
    if not rings:
        continue
    xs = [q[0] for r in rings for q in r]; ys = [q[1] for r in rings for q in r]
    # the main body: the largest ring and every ring within 5 degrees of it (Corsica yes, French Guiana no);
    # the view and the neighbours go by it, the island itself keeps every ring
    area = lambda r: abs(sum(r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1] for i in range(len(r) - 1))) / 2
    box = lambda r: (min(q[0] for q in r), min(q[1] for q in r), max(q[0] for q in r), max(q[1] for q in r))
    m = box(max(rings, key=area))
    main = [r for r in rings if (lambda b: b[0] <= m[2] + 5 and b[2] >= m[0] - 5 and b[1] <= m[3] + 5 and b[3] >= m[1] - 5)(box(r))]
    mb = [min(box(r)[0] for r in main), min(box(r)[1] for r in main), max(box(r)[2] for r in main), max(box(r)[3] for r in main)]
    index.append({"id": cid, "de": p.get("NAME_DE") or p["NAME"], "en": p.get("NAME_EN") or p["NAME"], "bbox": [min(xs), min(ys), max(xs), max(ys)], "mb": mb,
                  # where the name goes and from which zoom (Natural Earth's own label point and rank)
                  "at": [round(p.get("LABEL_X") or (min(xs) + max(xs)) / 2, 3), round(p.get("LABEL_Y") or (min(ys) + max(ys)) / 2, 3)],
                  "z": round(float(p.get("MIN_LABEL") or 5), 1)})
    json.dump({"rings": rings}, open(os.path.join(ROOT, "land", f"{cid}.json"), "w"), separators=(",", ":"))
    for r in main:
        for q in r:
            verts.setdefault((q[0], q[1]), set()).add(cid)
# neighbours: countries that share at least two border points
pairs = {}
for owners in verts.values():
    if 1 < len(owners) < 5:
        for a in owners:
            for b in owners:
                if a < b:
                    pairs[(a, b)] = pairs.get((a, b), 0) + 1
nb = {}
for (a, b), n in pairs.items():
    if n >= 2:
        nb.setdefault(a, []).append(b); nb.setdefault(b, []).append(a)
for c in index:
    c["nb"] = sorted(nb.get(c["id"], []))
index.sort(key=lambda c: c["de"])
json.dump(index, open(os.path.join(ROOT, "laender.json"), "w"), ensure_ascii=False, separators=(",", ":"))
size = sum(os.path.getsize(os.path.join(ROOT, "land", f)) for f in os.listdir(os.path.join(ROOT, "land")))
print(len(index), "countries;", os.path.getsize(os.path.join(ROOT, "laender.json")) // 1024, "KB index;", size // 1024, "KB shapes")
print([ (c["id"], c["nb"]) for c in index if c["id"] in ("AUT", "DEU", "ITA")])
