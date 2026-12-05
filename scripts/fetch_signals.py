#!/usr/bin/env python3
"""Every traffic light in Austria (OpenStreetMap highway=traffic_signals, ODbL), for the map's close-up view.

OpenStreetMap puts a traffic light on the road's centre line (at the stop line, or in the middle of a junction), so
drawn there it would stand in the middle of the street. Each light is moved to the kerb: on an open stretch to the
right of the traffic it stands for (traffic_signals:direction, else the way's own direction), in a junction to the
corner with the most room between two of its streets. The width comes from the lanes, else from the kind of road.

Writes site/data/at/signals.json: [[lon, lat], ...] at five decimals (about a metre)."""
import json, math, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROADS = "motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|busway|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link"
Q = ('[out:json][timeout:600];area["ISO3166-1"="AT"]["admin_level"="2"]->.at;'
     'node(area.at)["highway"="traffic_signals"]->.s;.s out body qt;'
     f'way(bn.s)["highway"~"^({ROADS})$"];out body geom qt;')
SERVERS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
           "https://overpass.private.coffee/api/interpreter"]
els = None
for attempt in range(6):
    for url in SERVERS:
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": Q}).encode(), headers={"User-Agent": "tiny-maps-build/1.0"})
            els = json.loads(urllib.request.urlopen(req, timeout=660).read())["elements"]
            break
        except Exception as e:
            print("overpass:", url, e, file=sys.stderr)
    if els is not None:
        break
    time.sleep(20 * (attempt + 1))
else:
    raise SystemExit("overpass kept failing")

KX, KY = 111320 * math.cos(math.radians(47.6)), 110540
# half the carriageway when the lanes are not tagged, in metres
HALF = {"motorway": 5.5, "trunk": 5, "primary": 4.5, "secondary": 4, "tertiary": 3.5, "unclassified": 3, "residential": 3,
        "living_street": 2.5, "service": 2.2, "road": 3, "busway": 3}


def half_width(tags):
    try:
        lanes = float(str(tags.get("lanes", "")).split(";")[0])
        if 1 <= lanes <= 8:
            return lanes * 3.2 / 2 if tags.get("oneway") != "yes" or lanes > 1 else 2.2
    except ValueError:
        pass
    return HALF.get(tags.get("highway", "").replace("_link", ""), 3)


signals = {e["id"]: e for e in els if e["type"] == "node"}
arms = {i: [] for i in signals}   # per light: (unit vector out of it east/north, half width, way runs along it +1/-1)
for w in els:
    if w["type"] != "way":
        continue
    g, nodes, tags = w.get("geometry") or [], w.get("nodes") or [], w.get("tags", {})
    for k, nid in enumerate(nodes):
        if nid not in arms or k >= len(g):
            continue
        for j, along in ((k - 1, -1), (k + 1, +1)):
            if 0 <= j < len(g):
                dx, dy = (g[j]["lon"] - g[k]["lon"]) * KX, (g[j]["lat"] - g[k]["lat"]) * KY
                d = math.hypot(dx, dy)
                if d > 0.3:
                    arms[nid].append((dx / d, dy / d, half_width(tags), along))

moved = {"kerb": 0, "corner": 0, "kept": 0}
pts = set()
for nid, s in signals.items():
    a = arms[nid]
    ox = oy = 0.0
    if len(a) in (1, 2):
        # an open stretch: travel runs from the arm behind to the arm ahead, the light stands right of it
        ahead = next((x for x in a if x[3] == +1), a[0])
        back = next((x for x in a if x[3] == -1 and x is not ahead), None)
        if back is None and len(a) == 2:
            back = a[1] if a[0] is ahead else a[0]   # two ways meeting head to head: still one street through
        tx, ty = (ahead[0] - back[0], ahead[1] - back[1]) if back else (ahead[0], ahead[1])
        t = math.hypot(tx, ty) or 1
        tx, ty = tx / t, ty / t
        if s.get("tags", {}).get("traffic_signals:direction") == "backward":
            tx, ty = -tx, -ty
        off = max(x[2] for x in a) + 1.5
        ox, oy = ty * off, -tx * off   # right of the direction of travel
        moved["kerb"] += 1
    elif len(a) >= 3:
        # a junction: the corner with the widest gap between two neighbouring streets
        ang = sorted((math.atan2(y, x), hw) for x, y, hw, _ in a)
        best = None
        for i in range(len(ang)):
            a1, h1 = ang[i]
            a2, h2 = ang[(i + 1) % len(ang)]
            gap = (a2 - a1) % (2 * math.pi) or 2 * math.pi
            if best is None or gap > best[0]:
                best = (gap, a1 + gap / 2, max(h1, h2))
        gap, mid, hw = best
        # out along the bisector until both streets' kerbs are cleared
        off = (hw + 1.5) / max(0.35, math.sin(min(gap, math.pi) / 2))
        off = min(off, 14)
        ox, oy = math.cos(mid) * off, math.sin(mid) * off
        moved["corner"] += 1
    else:
        moved["kept"] += 1
    pts.add((round(s["lon"] + ox / KX, 5), round(s["lat"] + oy / KY, 5)))

out = os.path.join(ROOT, "site", "data", "at", "signals.json")
json.dump([list(p) for p in sorted(pts)], open(out, "w"), separators=(",", ":"))
print(out, len(pts), "lights", moved, os.path.getsize(out) // 1024, "KB")

# then off the tram tracks (see there)
import subprocess
subprocess.run([sys.executable, "-I", os.path.join(ROOT, "scripts", "signals_off_tracks.py")], check=True)
