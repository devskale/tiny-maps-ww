#!/usr/bin/env python3
"""Download every blip-worthy place in Austria from Overpass, one Bundesland at a time, into data/at/<land>.osm.json."""
import json, os, sys, time, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URLS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass-api.de/api/interpreter"]
# Austria cut into 0.5 degree squares, each asked only for the part inside Austria (relation 16239)
CHUNKS = [(round(x, 1), round(y, 1)) for x in [9.5 + 0.5 * i for i in range(16)] for y in [46.3 + 0.5 * j for j in range(6)]]
Q = """[out:json][timeout:300];
rel(16239);map_to_area->.w;
(
  nwr({bbox})(area.w)["tourism"~"^(attraction|museum|viewpoint|hotel|hostel)$"];
  nwr({bbox})(area.w)["railway"~"^(station|halt|tram_stop)$"];
  nwr({bbox})(area.w)["amenity"~"^(cafe|bar|pub|biergarten|nightclub|theatre|cinema|marketplace|hospital|police|fuel|public_bath|pharmacy|bicycle_rental|ice_cream|restaurant|fast_food|food_court|drinking_water|toilets|atm|library|place_of_worship|post_office|university|charging_station)$"];
  nwr({bbox})(area.w)["leisure"~"^(stadium|water_park|swimming_area|fitness_centre|playground|dog_park)$"];
  nwr({bbox})(area.w)["shop"~"^(tobacco|hairdresser|tattoo|supermarket|bakery|clothes|books)$"];
);
out center tags qt;"""
for x, y in CHUNKS:
    land = f"chunk_{x}_{y}"
    path = os.path.join(ROOT, "data", "at", land + ".osm.json")
    if os.path.exists(path):
        continue
    bbox = f"{y},{x},{y + 0.5},{x + 0.5}"
    data = urllib.parse.urlencode({"data": Q.replace("{bbox}", bbox)}).encode()
    for attempt in range(10):
        try:
            req = urllib.request.Request(URLS[attempt % len(URLS)], data=data, headers={"User-Agent": "nenaj-maps-build/1.0 (+https://maps.nenaj.at)"})
            with urllib.request.urlopen(req, timeout=330) as r:
                body = r.read()
            n = len(json.loads(body)["elements"])
            open(path, "wb").write(body)
            print(land, n, "elements", flush=True)
            break
        except Exception as e:
            print(land, "retry", attempt + 1, type(e).__name__, str(e)[:60], flush=True)
            time.sleep(20 + 15 * attempt)
