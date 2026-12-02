#!/usr/bin/env python3
"""Kinds added after the first downloads: car repair (Werkstätten) and car washes, for all Austria and each city.
Writes data/at/extra-auto.osm.json (picked up with the country chunks) and data/<slug>/extra.osm.json."""
import json, os, sys, time, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URLS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
Q = """[out:json][timeout:600];rel({rid});map_to_area->.w;
(nwr(area.w)["shop"~"^(car_repair|tyres)$"];nwr(area.w)["amenity"="car_wash"];);out center tags qt;"""
TARGETS = {"at": 16239, "wien": 109166, "graz": 34719, "linz": 86708, "salzburg": 86538, "innsbruck": 4835169, "klagenfurt": 105870,
           "villach": 106163, "wels": 63175, "stpoelten": 134351, "bregenz": 75073, "eisenstadt": 79747}
for slug, rid in TARGETS.items():
    path = os.path.join(ROOT, "data", slug, "extra-auto.osm.json" if slug == "at" else "extra.osm.json")
    if os.path.exists(path) and "--force" not in sys.argv:
        continue
    data = urllib.parse.urlencode({"data": Q.replace("{rid}", str(rid))}).encode()
    for attempt in range(8):
        try:
            req = urllib.request.Request(URLS[attempt % 2], data=data, headers={"User-Agent": "nenaj-maps-build/1.0 (+https://maps.nenaj.at)"})
            body = urllib.request.urlopen(req, timeout=650).read()
            n = len(json.loads(body)["elements"])
            open(path, "wb").write(body)
            print(slug, n, flush=True)
            break
        except Exception as e:
            print(slug, "retry", attempt + 1, type(e).__name__, flush=True)
            time.sleep(15 + 10 * attempt)
