#!/usr/bin/env python3
"""The towns and villages beyond the border inside the Austrian maps' search box (worker.js AUSTRIA_BOX), for the
geocoder (relay/geocoder, docs/geocoder.md): with them it knows that "München", "Bratislava" or "Bozen" mean a place
abroad, and the API relay asks komoot's Photon for those questions instead of answering with an Austrian look-alike.

Source: OpenStreetMap (ODbL), place nodes (city, town, village, suburb) in 9.4,46.2,17.3,49.2, extracted with osmium:
  osmium tags-filter europe-latest.osm.pbf n/place=city,town,village,suburb,hamlet,borough,quarter -o places.osm.pbf
  osmium extract -b 9.4,46.2,17.3,49.2 places.osm.pbf -o box.osm.pbf
  osmium export box.osm.pbf -f geojsonseq -o box.geojsonseq
Those inside Austria (site/data/at/laender.json) are left out: the geocoder has them from Photon's export of Austria.
The country of each from site/data/welt/land/<ISO3>.json. Places change rarely: run again once a year or so.

usage: python3 -I scripts/geocoder_border.py <box.geojsonseq> [relay/geocoder/border_places.tsv]
Writes: name, other names (|), place, population, lon, lat, ISO country code, country in German; tab separated."""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOX = (9.5, 46.3, 17.2, 49.1)
KEEP = {"city", "town", "village", "suburb"}
NEIGHBOURS = {"DEU": ("DE", "Deutschland"), "CZE": ("CZ", "Tschechien"), "SVK": ("SK", "Slowakei"), "HUN": ("HU", "Ungarn"),
              "SVN": ("SI", "Slowenien"), "ITA": ("IT", "Italien"), "CHE": ("CH", "Schweiz"), "LIE": ("LI", "Liechtenstein")}
OTHER_NAMES = ["name", "name:de", "name:en", "alt_name", "official_name", "name:it", "name:sl", "name:hu", "name:cs", "name:sk"]


def inside(x, y, rings):
    """Even-odd rule over all rings (outer rings and holes alike)."""
    hit = False
    for ring in rings:
        n = len(ring)
        for i in range(n):
            x1, y1 = ring[i][0], ring[i][1]
            x2, y2 = ring[(i + 1) % n][0], ring[(i + 1) % n][1]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                hit = not hit
    return hit


def main():
    src = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, "relay", "geocoder", "border_places.tsv")
    austria = []
    for f in json.load(open(os.path.join(ROOT, "site", "data", "at", "laender.json"), encoding="utf-8"))["features"]:
        g = f["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        austria.append([ring for poly in polys for ring in poly])
    lands = {iso: json.load(open(os.path.join(ROOT, "site", "data", "welt", "land", f"{iso}.json"), encoding="utf-8"))["rings"] for iso in NEIGHBOURS}
    rows, skipped = [], {"austria": 0, "nowhere": 0, "kind": 0}
    for line in open(src, encoding="utf-8"):
        line = line.strip().lstrip("\x1e")
        if not line:
            continue
        f = json.loads(line)
        p = f.get("properties") or {}
        x, y = f["geometry"]["coordinates"][:2]
        if p.get("place") not in KEEP or not p.get("name") or not (BOX[0] <= x <= BOX[2] and BOX[1] <= y <= BOX[3]):
            skipped["kind"] += 1
            continue
        if any(inside(x, y, rings) for rings in austria):
            skipped["austria"] += 1
            continue
        # (the countries' outlines are coarse: a town by the border, Freilassing, may be in none of them, and then
        # belongs to the one whose outline passes nearest)
        country = next((iso for iso, rings in lands.items() if inside(x, y, rings)), None)
        if not country:
            near = min(((min((px - x) ** 2 + (py - y) ** 2 for ring in rings for px, py in ring), iso) for iso, rings in lands.items()))
            if near[0] > 0.15 ** 2:
                skipped["nowhere"] += 1
                continue
            country = near[1]
        display = (p.get("name:de") or p["name"]).replace("\t", " ").strip()
        others = []
        for k in OTHER_NAMES:
            for v in (p.get(k) or "").split(";"):
                v = v.replace("\t", " ").replace("|", " ").strip()
                if v and v != display and v not in others:
                    others.append(v)
        pop = "".join(c for c in (p.get("population") or "") if c.isdigit())[:9]
        cc, land = NEIGHBOURS[country]
        rows.append([display, "|".join(others), p["place"], pop, f"{x:.5f}", f"{y:.5f}", cc, land])
    rows.sort(key=lambda r: (r[6], r[0]))
    with open(out + ".part", "w", encoding="utf-8") as fh:
        fh.write("# places beyond the border in the Austrian search box; © OpenStreetMap contributors, ODbL (scripts/geocoder_border.py)\n")
        for r in rows:
            fh.write("\t".join(r) + "\n")
    os.replace(out + ".part", out)
    by = {}
    for r in rows:
        by[r[6]] = by.get(r[6], 0) + 1
    print(f"{len(rows)} places written to {out}: {by}; left out {skipped}")


if __name__ == "__main__":
    main()
