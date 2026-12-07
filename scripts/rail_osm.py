#!/usr/bin/env python3
"""OpenStreetMap's railway tracks for the trains' build (scripts/rail.py), from a GeoJSON-lines export of the railway
ways (osmium export, see scripts/fetch_rail.py):

  rail_osm.py extract TRACKS.geojsonseq W S E N OUTDIR
      writes OUTDIR/tunnels.osm.json and OUTDIR/diesel.osm.json (the railway tunnels, and the lines without overhead
      wire, in Overpass's form as rail.py reads them) and OUTDIR/tracks.json (every running track in the box, its
      points to 1e-5 degrees, for the platforms below)

offsets(tracks.json, patterns, stops), from rail.py: per stop point of the trains, the other tracks beside it (metres
to its left, measured across the way the course runs there, within 40 m and running alongside, the stop's own track
left out): the tracks a train moved off its own goes to (rail.py platforms), so it stands on a real one."""
import json, math, os, sys

KY = 110540


def kxb(lat):
    return 111320 * math.cos(math.radians(47.6 + 4 * round((lat - 47.6) / 4)))


def extract(src, W, S, E, N, out):
    os.makedirs(out, exist_ok=True)
    tun, dsl, trk = [], [], []
    inside = lambda c: W <= c[0] <= E and S <= c[1] <= N
    with open(src, encoding="utf-8") as f:
        for line in f:
            line = line.lstrip("\x1e").strip()
            if not line:
                continue
            g = json.loads(line)
            coords = g["geometry"]["coordinates"]
            if not any(inside(c) for c in coords):
                continue
            p = g["properties"]
            geom = [{"lat": round(c[1], 6), "lon": round(c[0], 6)} for c in coords]
            if p.get("tunnel") in ("yes", "building_passage", "culvert"):
                tun.append({"type": "way", "geometry": geom})
            if p.get("railway") == "rail" and p.get("electrified") == "no" and not any(x in (p.get("usage") or "") for x in ("industrial", "military", "tourism")) and not p.get("service"):
                dsl.append({"type": "way", "geometry": geom})
            # (running and station tracks: not yards, sidings for parking, spurs to works or crossovers)
            if p.get("service") in (None, "siding") and p.get("usage") not in ("industrial", "military"):
                trk.append([v for c in coords for v in (round(c[0] * 1e5), round(c[1] * 1e5))])
    json.dump({"elements": tun}, open(os.path.join(out, "tunnels.osm.json"), "w"), separators=(",", ":"))
    json.dump({"elements": dsl}, open(os.path.join(out, "diesel.osm.json"), "w"), separators=(",", ":"))
    json.dump(trk, open(os.path.join(out, "tracks.json"), "w"), separators=(",", ":"))
    print(len(tun), "tunnels,", len(dsl), "lines without wire,", len(trk), "tracks", flush=True)


def offsets(path, out, stops):
    """{stop point key: [metres to the left, ...]} for rail.py platforms (its points: (round(x), round(y)) in metres)."""
    C = 0.003   # (the grid: about 300 m)
    want = {}
    for p in out:
        for k in range(len(p["pts"])):
            x, y = p["pts"][k]
            key = (round(x), round(y))
            if key in want:
                continue
            lat = y / KY
            lon = x / kxb(lat)
            want[key] = (lon, lat, p["dirs"][k])
    cells = {}
    for key, (lon, lat, d) in want.items():
        cells.setdefault((int(lon / C), int(lat / C)), []).append(key)
    segs = {}
    for t in json.load(open(path)):
        pts = [(t[i] / 1e5, t[i + 1] / 1e5) for i in range(0, len(t), 2)]
        for a, b in zip(pts, pts[1:]):
            for gx in range(int(min(a[0], b[0]) / C), int(max(a[0], b[0]) / C) + 1):
                for gy in range(int(min(a[1], b[1]) / C), int(max(a[1], b[1]) / C) + 1):
                    if (gx, gy) in cells:
                        segs.setdefault((gx, gy), []).append((a, b))
    res = {}
    for key, (lon, lat, (dx, dy)) in want.items():
        kx = kxb(lat)
        found = []
        seen = set()
        for gx in (int(lon / C) - 1, int(lon / C), int(lon / C) + 1):
            for gy in (int(lat / C) - 1, int(lat / C), int(lat / C) + 1):
                for a, b in segs.get((gx, gy), ()):
                    if (a, b) in seen:
                        continue
                    seen.add((a, b))
                    ax, ay = (a[0] - lon) * kx, (a[1] - lat) * KY
                    bx, by = (b[0] - lon) * kx, (b[1] - lat) * KY
                    sx, sy = bx - ax, by - ay
                    L = math.hypot(sx, sy)
                    if L < 1 or abs((sx * dx + sy * dy) / L) < 0.94:
                        continue   # (not alongside)
                    # (where the line across the stop meets it: along the course 0)
                    den = sx * dx + sy * dy
                    t = -(ax * dx + ay * dy) / den
                    if not 0 <= t <= 1:
                        continue
                    px, py = ax + sx * t, ay + sy * t
                    off = dx * py - dy * px
                    if 3.2 < abs(off) <= 40:
                        found.append(off)
        found.sort()
        merged = []
        for o in found:
            if not merged or o - merged[-1] > 3.6:
                merged.append(o)
        if merged:
            res[key] = [round(o, 1) for o in merged]
    print(len(res), "of", len(want), "stop points with tracks beside them from OpenStreetMap", flush=True)
    return res


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] == "extract":
        extract(a[1], *map(float, a[2:6]), a[6])
    else:
        raise SystemExit(__doc__)
