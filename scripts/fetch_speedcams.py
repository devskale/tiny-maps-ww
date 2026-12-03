#!/usr/bin/env python3
"""Fixed speed cameras in Austria (OpenStreetMap highway=speed_camera, and the devices of enforcement=maxspeed
relations; ODbL), for the map and the optional warning while navigating. Only places that stand still: OpenStreetMap
holds no mobile checks, and none are added from anywhere else.

Writes site/data/at/blitzer.json: {"stand": date, "lizenz": ..., "pts": [[lon, lat, limit km/h or 0], ...]} at five
decimals (about a metre), cut at the Austrian border (site/data/at/outline.json), not at a box around it. The file is a
database derived from OpenStreetMap and stays under the ODbL; this script is how it is made."""
import datetime, json, os, re, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Q = ('[out:json][timeout:300];area["ISO3166-1"="AT"]["admin_level"="2"]->.at;'
     '(node(area.at)["highway"="speed_camera"];'
     'rel(area.at)["type"="enforcement"]["enforcement"="maxspeed"];node(r:"device");)->.all;.all out body qt;')
for attempt in range(5):
    try:
        req = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": Q}).encode(),
                                     headers={"User-Agent": "tiny-maps-build/1.0"})
        els = json.loads(urllib.request.urlopen(req, timeout=330).read())["elements"]
        break
    except Exception as e:
        print("overpass:", e, file=sys.stderr); time.sleep(20 * (attempt + 1))
else:
    raise SystemExit("overpass kept failing")

def limit(tags):
    m = re.match(r"^\s*(\d{2,3})\s*$", tags.get("maxspeed", ""))
    return int(m.group(1)) if m and 10 <= int(m.group(1)) <= 160 else 0

seen = {}
for e in els:
    if e.get("type") != "node" or "lon" not in e: continue
    key = (round(e["lon"], 5), round(e["lat"], 5))
    seen[key] = max(seen.get(key, 0), limit(e.get("tags", {})))
ring = json.load(open(os.path.join(ROOT, "site", "data", "at", "outline.json")))["features"][0]["geometry"]["coordinates"][0]
def inside(x, y):
    hit = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: hit = not hit
    return hit
pts = sorted([k[0], k[1], v] for k, v in seen.items() if inside(*k))
out = os.path.join(ROOT, "site", "data", "at", "blitzer.json")
json.dump({"stand": datetime.date.today().isoformat(), "lizenz": "ODbL 1.0, OpenStreetMap-Mitwirkende, openstreetmap.org/copyright",
           "pts": pts}, open(out, "w"), separators=(",", ":"), ensure_ascii=False)
print(out, len(pts), "cameras,", sum(1 for p in pts if p[2]), "with a limit,", os.path.getsize(out) // 1024, "KB")
