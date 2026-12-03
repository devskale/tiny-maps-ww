#!/usr/bin/env python3
"""Two small downloads from Overpass for all Austria:
- data/fernverkehr.osm.json: every stop of a long-distance, high-speed or night train (Railjet, IC, EC, Nightjet,
  Westbahn ...), so build.py can tell a long-distance station from a local one;
- data/at/extra-air.osm.json: airports with an IATA code (picked up with the country chunks)."""
import json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URLS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
AREA = 'area["ISO3166-1"="AT"]["admin_level"="2"]->.at;'
RAIL = f"""[out:json][timeout:300];{AREA}
(rel(area.at)["route"="train"]["service"~"^(long_distance|high_speed|night)$"];
 rel(area.at)["route"="train"]["name"~"^(RJX?|ICE?|EC|EN|NJ|WB|D|IC|TGV|FR|SC) "];)->.r;
node(r.r)->.s;
.s out qt;"""
AIR = f"""[out:json][timeout:300];{AREA}
nwr(area.at)["aeroway"="aerodrome"]["iata"];
out center tags qt;"""


def get(q):
    for attempt in range(6):
        url = URLS[attempt % len(URLS)]
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "tiny-maps-build/1.0"})
            with urllib.request.urlopen(req, timeout=330) as r:
                return r.read()
        except Exception as e:
            print("overpass:", url, e, file=sys.stderr)
            time.sleep(15 * (attempt + 1))
    raise SystemExit("overpass kept failing")


for q, path in ((RAIL, os.path.join(ROOT, "data", "fernverkehr.osm.json")), (AIR, os.path.join(ROOT, "data", "at", "extra-air.osm.json"))):
    body = get(q)
    n = len(json.loads(body)["elements"])
    open(path, "wb").write(body)
    print(path, n, "elements")
