#!/usr/bin/env python3
"""Every traffic light in Austria (OpenStreetMap highway=traffic_signals, ODbL), for the map's close-up view.

Writes site/data/at/signals.json: [[lon, lat], ...] at five decimals (about a metre)."""
import json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Q = '[out:json][timeout:300];area["ISO3166-1"="AT"]["admin_level"="2"]->.at;node(area.at)["highway"="traffic_signals"];out skel qt;'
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
pts = sorted({(round(e["lon"], 5), round(e["lat"], 5)) for e in els})
out = os.path.join(ROOT, "site", "data", "at", "signals.json")
json.dump([list(p) for p in pts], open(out, "w"), separators=(",", ":"))
print(out, len(pts), "lights", os.path.getsize(out) // 1024, "KB")
