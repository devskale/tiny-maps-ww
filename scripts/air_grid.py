#!/usr/bin/env python3
"""The aircraft relay's world grid (relay/grid.json): fixed circles of 250 nautical miles (the sources' largest
question) that together cover every place where aircraft fly and receivers hear them, outside the relay's fast
regions as well as inside. Run once; the relay only reads the file.

  python3 -I scripts/air_grid.py

Made from the world map's own data: the countries' outlines (site/data/welt/land, a coarse land mask at one degree)
and its 386 cities (site/data/welt/staedte.json), plus a few boxes of busy airspace and busy sea lanes written here.
A circle is kept when it has a city in it, or land in a busy box, or lies on a sea lane; empty ocean, the polar
caps (beyond 72 N and 56 S) and empty deserts and tundra (land without a city) are left out.

Each circle gets a prior weight: how much traffic to expect there before the relay has read it (cities, capitals,
the busy boxes). The relay learns the real numbers from its readings and lets the prior fade.

Rows: [lat, lon, prior weight]
"""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
NM = 1852.0
EARTH = 6371000.0
RADIUS_NM = 250          # what is asked: the sources' limit
SPACING_NM = 232         # how the circles are laid out: a little less, so neighbours overlap on the sphere
LAT_MIN, LAT_MAX = -56.0, 72.0

# busy airspace: land in here is kept even without a city of the map's list, and weighs more
BUSY = [
    ("usa", -125, 24, -66, 50, 3.0), ("canada-south", -125, 42, -60, 55, 1.2), ("mexico", -118, 14, -86, 33, 1.0),
    ("europe", -11, 35, 32, 62, 3.0), ("uk-scandinavia", -11, 50, 31, 66, 1.5), ("turkey-gulf", 26, 22, 60, 42, 1.5),
    ("india", 68, 8, 92, 33, 1.5), ("china-east", 100, 20, 125, 42, 2.5), ("japan-korea", 124, 30, 146, 45, 2.5),
    ("southeast-asia", 95, -9, 125, 22, 1.5), ("brazil-southeast", -55, -32, -34, -12, 1.2),
    ("australia-east", 138, -39, 154, -26, 1.2), ("south-africa", 16, -35, 33, -24, 0.8), ("caribbean", -86, 10, -59, 27, 0.8),
]
# busy sea lanes: kept even over water (the receivers on the coasts hear them)
LANES = [
    ("north-sea", -4, 51, 9, 61), ("mediterranean", -6, 30, 36, 46), ("gulf-of-mexico", -98, 18, -80, 31),
    ("caribbean", -86, 10, -59, 27), ("persian-gulf", 47, 23, 58, 31), ("east-china-sea", 117, 22, 132, 38),
    ("south-china-sea", 103, 0, 122, 23), ("baltic", 10, 53, 30, 66), ("bay-of-bengal", 80, 8, 95, 22),
    ("red-sea", 32, 12, 44, 30), ("tasman-coast", 150, -38, 155, -28), ("us-east-coast", -82, 25, -66, 45),
    ("us-west-coast", -126, 32, -117, 49),
]

# airports far from the map's cities and the boxes above that still see much traffic: the circle nearest each is kept
HUBS = [("anchorage", 61.17, -150.0), ("honolulu", 21.32, -157.92), ("kahului", 20.9, -156.43), ("gran-canaria", 27.93, -15.39),
        ("tenerife", 28.04, -16.57), ("azores", 37.74, -25.7), ("mauritius", -20.43, 57.68), ("guam", 13.48, 144.8),
        ("noumea", -22.01, 166.21), ("tahiti", -17.55, -149.6), ("fiji", -17.76, 177.44), ("fairbanks", 64.82, -147.86)]


def dist_nm(lat1, lon1, lat2, lon2):
    r = math.radians
    a = math.sin(r(lat2 - lat1) / 2) ** 2 + math.cos(r(lat1)) * math.cos(r(lat2)) * math.sin(r(lon2 - lon1) / 2) ** 2
    return 2 * EARTH * math.asin(min(1.0, math.sqrt(a))) / NM


def inside(x, y, ring):
    c = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


def land_mask():
    """land per one-degree square (by its middle, and every square an outline's corner falls in: small islands)"""
    land = set()
    folder = os.path.join(ROOT, "site", "data", "welt", "land")
    for name in sorted(os.listdir(folder)):
        with open(os.path.join(folder, name)) as f:
            rings = json.load(f)["rings"]
        for ring in rings:
            xs = [p[0] for p in ring]
            ys = [p[1] for p in ring]
            for p in ring:
                land.add((math.floor(p[0]), math.floor(p[1])))
            for gx in range(math.floor(min(xs)), math.floor(max(xs)) + 1):
                for gy in range(math.floor(min(ys)), math.floor(max(ys)) + 1):
                    if (gx, gy) not in land and inside(gx + 0.5, gy + 0.5, ring):
                        land.add((gx, gy))
    return land


def in_box(lat, lon, b):
    return b[1] <= lon <= b[3] and b[2] <= lat <= b[4]


def main():
    land = land_mask()
    with open(os.path.join(ROOT, "site", "data", "welt", "staedte.json")) as f:
        cities = json.load(f)
    # the rows of circles: hexagonal, every 1.5 spacings of latitude, along each row as close as its poleward edge needs
    rows = []
    step_lat = 1.5 * SPACING_NM / 60.0
    n_rows = int(math.ceil((LAT_MAX - LAT_MIN) / step_lat)) + 1
    for k in range(n_rows):
        lat = LAT_MIN + k * step_lat
        edge = min(89.0, abs(lat) + step_lat / 2)
        width = math.sqrt(3) * SPACING_NM / 60.0 / math.cos(math.radians(edge))
        n = int(math.ceil(360.0 / width))
        dl = 360.0 / n
        off = dl / 2 if k % 2 else 0.0
        rows.append([(lat, -180.0 + off + i * dl) for i in range(n)])
    cells = []
    for row in rows:
        for lat, lon in row:
            # land: the one-degree squares within the circle
            tot = got = 0
            dlat = RADIUS_NM / 60.0
            dlon = dlat / max(0.05, math.cos(math.radians(min(89, abs(lat) + dlat))))
            for gy in range(math.floor(lat - dlat), math.floor(lat + dlat) + 1):
                for gx in range(math.floor(lon - dlon), math.floor(lon + dlon) + 1):
                    if dist_nm(lat, lon, gy + 0.5, gx + 0.5) > RADIUS_NM:
                        continue
                    tot += 1
                    if (((gx + 180) % 360) - 180, gy) in land:
                        got += 1
            share = got / tot if tot else 0.0
            town = 0.0
            for c in cities:
                if dist_nm(lat, lon, c["at"][1], c["at"][0]) <= RADIUS_NM:
                    town += 1.0 if c.get("cap") else 0.5
                    town += max(0.0, 5.0 - c["z"]) * 0.5   # (the larger the city, the further out the map names it)
            busy = max([b[5] for b in BUSY if in_box(lat, lon, b)] or [0.0])
            lane = any(in_box(lat, lon, b) for b in LANES)
            hub = any(dist_nm(lat, lon, h[1], h[2]) <= SPACING_NM for h in HUBS)
            keep = (share > 0.02 and town > 0) or (share > 0.1 and busy > 0) or lane or hub
            if not keep:
                continue
            w = round(0.3 + 0.6 * share + min(3.0, town * 0.5) + busy, 2)
            cells.append([round(lat, 3), round(((lon + 180) % 360) - 180, 3), w])
    # check: every kept circle's area is within 250 nm of some kept middle (the layout covers what it keeps)
    worst = 0.0
    for lat, lon, _ in cells:
        for a in range(0, 360, 30):
            for f in (0.5, 0.9):
                d = RADIUS_NM * f / 60.0
                plat = lat + d * math.cos(math.radians(a))
                plon = lon + d * math.sin(math.radians(a)) / max(0.05, math.cos(math.radians(lat)))
                if abs(plat) > 80:
                    continue
                near = min(dist_nm(plat, plon, c[0], c[1]) for c in cells if abs(c[0] - plat) < 10)
                worst = max(worst, near)
    out = os.path.join(ROOT, "relay", "grid.json")
    with open(out, "w") as f:
        f.write("[\n" + ",\n".join(json.dumps(c, separators=(",", ":")) for c in cells) + "\n]\n")
    print(f"{len(cells)} circles of {RADIUS_NM} nm (of {sum(len(r) for r in rows)} laid out), "
          f"farthest point of a kept circle from a kept middle: {worst:.0f} nm -> {out}")


if __name__ == "__main__":
    main()
