#!/usr/bin/env python3
"""Every public transport route in Wien as OpenStreetMap maps it (ODbL): one relation per line and direction, its ways
in order (the bus on its own carriageway, the tram and the U-Bahn on the track of their direction). transit.py lays the
timetable's trips on these lines where they fit.

Writes data/wien/routes.osm.json (Overpass answer: the relations with their members, then the ways with nodes and
geometry). Not in the repository.

usage: fetch_routes.py [SLUG]  another city from site/data/feeds.json: the routes of the kinds it keeps that touch its
box, written to $TRANSIT_DATA/routes.osm.json (or data/<slug>/)."""
import json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SLUG = sys.argv[1] if len(sys.argv) > 1 else "wien"
Q = ('[out:json][timeout:600];area["ISO3166-2"="AT-9"]->.w;'
     'rel(area.w)["type"="route"]["route"~"^(bus|tram|subway|trolleybus|light_rail|train)$"]->.r;'
     '.r out body;way(r.r);out body geom;')
if SLUG != "wien":
    feed = json.load(open(os.path.join(ROOT, "site", "data", "feeds.json")))[SLUG]
    (w, s), (e, n) = feed["bounds"]
    kinds = {0: "tram|light_rail", 1: "subway|light_rail", 2: "train", 3: "bus|trolleybus"}
    want = "|".join(sorted({k for m in feed.get("modes", [0, 1, 2, 3]) for k in kinds[m].split("|")}))
    # (the box only picks the routes: their ways are all kept, also beyond it, so a trip's stop just outside still
    # lies on its line)
    Q = (f'[out:json][timeout:600];'
         f'rel["type"="route"]["route"~"^({want})$"]({s},{w},{n},{e})->.r;.r out body;way(r.r);out body geom;')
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
out = os.path.join(os.environ.get("TRANSIT_DATA") or os.path.join(ROOT, "data", SLUG), "routes.osm.json")
open(out, "wb").write(data)
els = json.loads(data)["elements"]
print(out, sum(1 for e in els if e["type"] == "relation"), "routes", sum(1 for e in els if e["type"] == "way"), "ways",
      len(data) // 1024 // 1024, "MB")
