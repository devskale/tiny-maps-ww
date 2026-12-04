#!/usr/bin/env python3
"""Each stop of Wien's timetable (site/data/wien/transit.json) with its real-time stop numbers (Wiener Linien open
data, CC BY 4.0): every platform within 45 m. The map asks those numbers for the vehicle you tap, to show whether it
is air-conditioned and low-floor and how late it runs.

Writes site/data/wien/rbl.json: [[stop number, ...], ...] in the order of transit.json's stops."""
import csv, io, json, math, os, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://www.wienerlinien.at/ogd_realtime/doku/ogd/wienerlinien-ogd-haltepunkte.csv"
raw = urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": "tiny-maps-build/1.0"}), timeout=60).read().decode("utf-8-sig")
points = [(int(r["StopID"]), float(r["Longitude"]), float(r["Latitude"])) for r in csv.DictReader(io.StringIO(raw), delimiter=";") if r["Longitude"] and r["Latitude"]]
cell, grid = 0.001, {}
for p in points: grid.setdefault((math.floor(p[1] / cell), math.floor(p[2] / cell)), []).append(p)
stops = json.load(open(next(f for f in (os.path.join(ROOT, "site", "data", "wien", n) for n in ("transit2.json", "transit.json")) if os.path.exists(f))))["stops"]
kx, ky = 111320 * math.cos(math.radians(48.2)), 110540
out = []
for _, x, y in stops:
    near = []
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for rbl, px, py in grid.get((math.floor(x / cell) + dx, math.floor(y / cell) + dy), []):
                if math.hypot((px - x) * kx, (py - y) * ky) < 45: near.append(rbl)
    out.append(sorted(set(near))[:8])
path = os.path.join(ROOT, "site", "data", "wien", "rbl.json")
json.dump(out, open(path, "w"), separators=(",", ":"))
print(path, sum(1 for o in out if o), "of", len(out), "stops matched", os.path.getsize(path) // 1024, "KB")
