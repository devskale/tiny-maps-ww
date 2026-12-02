#!/usr/bin/env python3
"""Churches with their building parts and roof tags, per city: data/<slug>/churches.osm.json"""
import json, os, sys, time, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URLS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass-api.de/api/interpreter"]
Q = """[out:json][timeout:300];
rel({rid});map_to_area->.w;
(
  way(area.w)["building"~"^(church|cathedral|chapel|basilica|mosque|synagogue|temple|shrine)$"];
  way(area.w)["amenity"="place_of_worship"]["building"];
  relation(area.w)["building"~"^(church|cathedral|chapel|basilica)$"];
)->.c;
.c out geom tags;
.c map_to_area->.ca;
way(area.ca)["building:part"];
out geom tags;"""
CITIES = {"wien": 109166, "graz": 34719, "linz": 86708, "salzburg": 86538, "innsbruck": 4835169, "klagenfurt": 105870,
          "villach": 106163, "wels": 63175, "stpoelten": 134351, "bregenz": 75073, "eisenstadt": 79747}
for slug in (sys.argv[1:] or CITIES):
    path = os.path.join(ROOT, "data", slug, "churches.osm.json")
    if os.path.exists(path):
        continue
    data = urllib.parse.urlencode({"data": Q.replace("{rid}", str(CITIES[slug]))}).encode()
    for attempt in range(8):
        try:
            req = urllib.request.Request(URLS[attempt % 2], data=data, headers={"User-Agent": "nenaj-maps-build/1.0 (+https://maps.nenaj.at)"})
            with urllib.request.urlopen(req, timeout=330) as r:
                body = r.read()
            n = len(json.loads(body)["elements"])
            open(path, "wb").write(body)
            print(slug, n, "elements", flush=True)
            break
        except Exception as e:
            print(slug, "retry", attempt + 1, type(e).__name__, flush=True)
            time.sleep(15 + 10 * attempt)
