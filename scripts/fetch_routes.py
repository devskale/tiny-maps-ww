#!/usr/bin/env python3
"""Every public transport route in Wien as OpenStreetMap maps it (ODbL): one relation per line and direction, its ways
in order (the bus on its own carriageway, the tram and the U-Bahn on the track of their direction). transit.py lays the
timetable's trips on these lines where they fit.

Writes data/wien/routes.osm.json (Overpass answer: the relations with their members, then the ways with nodes and
geometry). Not in the repository."""
import json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Q = ('[out:json][timeout:600];area["ISO3166-2"="AT-9"]->.w;'
     'rel(area.w)["type"="route"]["route"~"^(bus|tram|subway|trolleybus|light_rail|train)$"]->.r;'
     '.r out body;way(r.r);out body geom;')
SERVERS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
           "https://overpass.private.coffee/api/interpreter"]
UA = {"User-Agent": "Mozilla/5.0 (compatible; tiny-maps-build/1.0)"}
data = None
for attempt in range(6):
    for url in SERVERS:
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": Q}).encode(), headers=UA)
            data = urllib.request.urlopen(req, timeout=660).read()
            json.loads(data)
            break
        except Exception as e:  # noqa: BLE001
            print("overpass:", url, e, file=sys.stderr)
            data = None
    if data:
        break
    time.sleep(20 * (attempt + 1))
else:
    raise SystemExit("overpass kept failing")
out = os.path.join(ROOT, "data", "wien", "routes.osm.json")
open(out, "wb").write(data)
els = json.loads(data)["elements"]
print(out, sum(1 for e in els if e["type"] == "relation"), "routes", sum(1 for e in els if e["type"] == "way"), "ways",
      len(data) // 1024 // 1024, "MB")
