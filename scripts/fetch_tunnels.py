#!/usr/bin/env python3
"""Where Wien's U-Bahn, trams and trains run underground (OpenStreetMap, ODbL), for the moving Öffis on the map:
a vehicle in a tunnel is drawn as a faint outline instead of a model on the street.

Writes site/data/wien/tunnels.json: {"subway": [[[lon, lat], ...], ...], "tram": [...], "rail": [...]}, one line per
tunnel way, five decimals: a tram is only underground in a tram tunnel, not above a U-Bahn one."""
import json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Q = """[out:json][timeout:120];area["name"="Wien"]["admin_level"="4"]->.w;
(way(area.w)["railway"~"^(subway|tram|light_rail|rail)$"]["tunnel"~"^(yes|building_passage|covered)$"];
 way(area.w)["railway"~"^(subway|tram|light_rail)$"]["layer"~"^-"];);out geom qt;"""
for attempt in range(4):
    try:
        req = urllib.request.Request("https://overpass-api.de/api/interpreter", data=urllib.parse.urlencode({"data": Q}).encode(),
                                     headers={"User-Agent": "tiny-maps-build/1.0"})
        els = json.loads(urllib.request.urlopen(req, timeout=180).read())["elements"]
        break
    except Exception as e:
        print("overpass:", e, file=sys.stderr); time.sleep(20 * (attempt + 1))
else:
    raise SystemExit("overpass kept failing")
kinds = {"subway": "subway", "tram": "tram", "light_rail": "tram", "rail": "rail"}
out_d = {"subway": [], "tram": [], "rail": []}
for el in els:
    if len(el.get("geometry", [])) > 1:
        out_d[kinds[el["tags"]["railway"]]].append([[round(p["lon"], 5), round(p["lat"], 5)] for p in el["geometry"]])
out = os.path.join(ROOT, "site", "data", "wien", "tunnels.json")
json.dump(out_d, open(out, "w"), separators=(",", ":"))
print(out, {k: len(v) for k, v in out_d.items()}, os.path.getsize(out) // 1024, "KB")
