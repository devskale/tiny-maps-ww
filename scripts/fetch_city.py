#!/usr/bin/env python3
"""Download one city's OSM data from Overpass into data/<slug>/.

usage: fetch_city.py <slug> <relation id>
Writes pois.osm.json, roads.osm.json, lines.osm.json, districts.osm.json. Skips files that already exist.
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://overpass-api.de/api/interpreter"

AREA = 'rel({rid});map_to_area->.w;'
QUERIES = {
    "pois": """[out:json][timeout:300];{area}
(
  nwr(area.w)["tourism"~"^(attraction|museum|viewpoint|hotel|hostel)$"];
  nwr(area.w)["railway"~"^(station|halt|tram_stop)$"];
  nwr(area.w)["amenity"~"^(cafe|bar|pub|nightclub|theatre|cinema|marketplace|hospital|police|fuel|public_bath|pharmacy|bicycle_rental|ice_cream|restaurant|drinking_water|toilets|atm|library|place_of_worship|post_office|university|charging_station)$"];
  nwr(area.w)["amenity"="fast_food"];
  nwr(area.w)["leisure"~"^(stadium|water_park|swimming_area|fitness_centre|playground|dog_park)$"];
  nwr(area.w)["shop"~"^(tobacco|hairdresser|tattoo|supermarket|bakery|clothes|books)$"];
);
out center tags qt;""",
    "roads": """[out:json][timeout:300];{area}
way(area.w)["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"]["access"!~"^(no|private)$"]["area"!="yes"];
out geom;""",
    "lines": """[out:json][timeout:200];{area}
rel(area.w)["route"~"^(subway|tram|light_rail|trolleybus)$"];
out geom;""",
    "districts": """[out:json][timeout:200];{area}
rel(area.w)["boundary"="administrative"]["admin_level"~"^(7|8|9|10)$"];
out geom;""",
}


def fetch(q):
    data = urllib.parse.urlencode({"data": q}).encode()
    for attempt in range(8):
        try:
            req = urllib.request.Request(URL, data=data, headers={"User-Agent": "tiny-vienna-build/1.0"})
            with urllib.request.urlopen(req, timeout=330) as r:
                body = r.read()
            json.loads(body)
            return body
        except Exception as err:  # Overpass answers 502/504 under load: wait and try again
            print("  retry", attempt + 1, type(err).__name__, str(err)[:80], flush=True)
            time.sleep(15 + attempt * 10)
    raise SystemExit("overpass kept failing")


def main():
    slug, rid = sys.argv[1], sys.argv[2]
    out = os.path.join(ROOT, "data", slug)
    os.makedirs(out, exist_ok=True)
    for name, q in QUERIES.items():
        path = os.path.join(out, name + ".osm.json")
        if os.path.exists(path):
            continue
        print(slug, name, flush=True)
        body = fetch(q.replace("{area}", AREA.format(rid=rid)))
        open(path, "wb").write(body)
        print("  ", len(json.loads(body)["elements"]), "elements", flush=True)


if __name__ == "__main__":
    main()
