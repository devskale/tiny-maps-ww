#!/usr/bin/env python3
"""Vienna's building body model (Stadt Wien, Baukörpermodell FMZK, CC BY 4.0) for the optional detailed 3D buildings.

Every building part (679,000 of them: towers, courtyard wings, roof steps, arcades, canopies) with its own height. The
heights are given against the Wiener Null: a part's height is O_KOTE - HOEHE_DGM (the Stephansdom's south tower:
151.5 - 15.4 = 136.1 m), and a part that floats (an arcade, a canopy, a bridge between houses) starts at U_KOTE.

Writes site/data/wien/bkm/<x>_<y>.json, one file per cell of 0.01 degrees (about 750 x 1100 m), each part in the cell
of its first corner: {"p": [[height, base, ring, ring ...], ...]} with each ring as whole micro-degrees, the first
point absolute and the rest as steps from the one before. About 50 MB in all; not in the repository (see .gitignore),
the deploy uploads what is on disk.

usage: fetch_bkm.py [parallel requests, default 4]"""
import concurrent.futures, json, math, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "site", "data", "wien", "bkm")
(W, S), (E, N) = json.load(open(os.path.join(ROOT, "site", "data", "cities.json")))["wien"]["bounds"]
CELL = 0.01
UA = {"User-Agent": "Mozilla/5.0 (compatible; tiny-maps-build/1.0)"}  # the city server answers 500 to a bare tool name


def fetch(cx, cy):
    x0, y0 = cx * CELL, cy * CELL
    q = urllib.parse.urlencode({"service": "WFS", "request": "GetFeature", "version": "1.1.0", "typeName": "ogdwien:FMZKBKMOGD",
                                "srsName": "EPSG:4326", "outputFormat": "json", "bbox": f"{x0:.4f},{y0:.4f},{x0 + CELL:.4f},{y0 + CELL:.4f},EPSG:4326"},
                               safe=",:")   # the server answers 500 to an encoded comma or colon
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request("https://data.wien.gv.at/daten/geo?" + q, headers=UA), timeout=120) as r:
                return cx, cy, json.loads(r.read())["features"]
        except Exception as e:  # noqa: BLE001
            print("cell", cx, cy, e, file=sys.stderr)
            time.sleep(5 * (attempt + 1))
    raise SystemExit(f"cell {cx},{cy} kept failing")


def ring(coords):
    out, px, py = [], None, None
    for lon, lat in coords[:-1] if coords and coords[0] == coords[-1] else coords:
        x, y = round(lon * 1e6), round(lat * 1e6)
        if px is None:
            out += [x, y]
        elif (x, y) != (px, py):
            out += [x - px, y - py]
        px, py = x, y
    return out if len(out) >= 6 else None


def main():
    os.makedirs(OUT, exist_ok=True)
    cells = [(cx, cy) for cx in range(math.floor(W / CELL), math.floor(E / CELL) + 1) for cy in range(math.floor(S / CELL), math.floor(N / CELL) + 1)]
    workers = int(sys.argv[1]) if len(sys.argv) > 1 else 4
    parts = files = 0
    with concurrent.futures.ThreadPoolExecutor(workers) as pool:
        for n, (cx, cy, feats) in enumerate(pool.map(lambda c: fetch(*c), cells), 1):
            keep = []
            for f in feats:
                p, g = f.get("properties") or {}, f.get("geometry") or {}
                top, ground, under = p.get("O_KOTE"), p.get("HOEHE_DGM"), p.get("U_KOTE")
                if top is None or ground is None:
                    continue
                h = round(top - ground, 1)
                b = round(under - ground, 1) if under is not None and under > ground else 0
                if h < 1 or h > 300 or b >= h:
                    continue
                polys = g.get("coordinates") or []
                polys = [polys] if g.get("type") == "Polygon" else polys if g.get("type") == "MultiPolygon" else []
                for poly in polys:
                    if not poly or not poly[0]:
                        continue
                    # each part in exactly one cell: the one its first corner lies in
                    lon, lat = poly[0][0]
                    if math.floor(lon / CELL) != cx or math.floor(lat / CELL) != cy:
                        continue
                    rings = [r for r in (ring(rg) for rg in poly) if r]
                    if rings:
                        keep.append([h, b] + rings)
            path = os.path.join(OUT, f"{cx}_{cy}.json")
            if keep:
                json.dump({"p": keep}, open(path, "w"), separators=(",", ":"))
                parts += len(keep); files += 1
            elif os.path.exists(path):
                os.remove(path)
            if n % 50 == 0:
                print(f"{n}/{len(cells)} cells, {parts} parts", flush=True)
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(OUT, files, "cells", parts, "parts", size // 1024 // 1024, "MB")


if __name__ == "__main__":
    main()
