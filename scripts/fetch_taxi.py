#!/usr/bin/env python3
"""Taxi ranks (Taxistandplätze, OSM amenity=taxi, nodes and areas) for all Austria and each city, in one Overpass
request. Writes data/at/extra-taxi.osm.json (picked up with the country chunks) and data/<slug>/taxi.osm.json (the
ranks inside that city, for its own list pages). Skips the download when the files exist (--force fetches again)."""
import json, os, sys, time, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URLS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
CITIES = {"wien": 109166, "graz": 34719, "linz": 86708, "salzburg": 86538, "innsbruck": 4835169, "klagenfurt": 105870,
          "stpoelten": 134351, "bregenz": 75073, "eisenstadt": 79747}
AT = os.path.join(ROOT, "data", "at", "extra-taxi.osm.json")
# every rank in Austria, then per city a marker ("city" with its slug) followed by the ids of the ranks inside it
Q = ('[out:json][timeout:300];rel(16239);map_to_area->.at;nwr(area.at)["amenity"="taxi"]->.t;.t out center tags qt;'
     + "".join(f'rel({rid});map_to_area->.a;make city slug="{slug}";out;nwr.t(area.a);out ids qt;' for slug, rid in CITIES.items()))


def get(q):
    data = urllib.parse.urlencode({"data": q}).encode()
    for attempt in range(6):
        try:
            req = urllib.request.Request(URLS[attempt % 2], data=data, headers={"User-Agent": "nenaj-maps-build/1.0 (+https://maps.nenaj.at)"})
            return json.loads(urllib.request.urlopen(req, timeout=330).read())
        except Exception as e:
            print("overpass retry", attempt + 1, type(e).__name__, str(e)[:60], flush=True)
            time.sleep(15 + 15 * attempt)
    raise SystemExit("overpass kept failing")


if os.path.exists(AT) and "--force" not in sys.argv:
    print("have", AT, "(--force fetches again)")
    sys.exit(0)
els = get(Q)["elements"]
ranks, by_id, city, inside = [], {}, None, {}
for e in els:
    if e["type"] == "city":
        city = e["tags"]["slug"]
        inside[city] = []
    elif city is None:
        ranks.append(e)
        by_id[(e["type"], e["id"])] = e
    else:
        r = by_id.get((e["type"], e["id"]))
        if r:
            inside[city].append(r)
json.dump({"elements": ranks}, open(AT, "w"), ensure_ascii=False, separators=(",", ":"))
print("Austria", len(ranks), "taxi ranks")
for slug, rs in inside.items():
    json.dump({"elements": rs}, open(os.path.join(ROOT, "data", slug, "taxi.osm.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print(slug, len(rs))
