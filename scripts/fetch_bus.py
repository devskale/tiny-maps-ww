#!/usr/bin/env python3
"""Bus stops (and trolleybus stops) for all Austria and each city, and the bus lines that call at them.

Writes data/bus/<slug>.osm.json (the stops: platforms, bus_stop nodes, stop positions) and data/bus/routes.osm.json
(every bus and trolleybus route relation in Austria, members without geometry, for the lines at a stop).
data/bus may be a link to a bigger disk: the Austria files are some tens of MB. Skips files that already exist
(--force fetches again)."""
import json, os, sys, time, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "bus")
URLS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
STOPS = """[out:json][timeout:900];rel({rid});map_to_area->.w;
(
  nwr(area.w)["highway"="bus_stop"];
  nwr(area.w)["public_transport"="platform"]["bus"="yes"];
  nwr(area.w)["public_transport"="platform"]["trolleybus"="yes"];
  node(area.w)["public_transport"="stop_position"]["bus"="yes"];
  node(area.w)["public_transport"="stop_position"]["trolleybus"="yes"];
);
out center tags qt;"""
ROUTES = """[out:json][timeout:900];rel(16239);map_to_area->.w;
rel(area.w)["type"="route"]["route"~"^(bus|trolleybus)$"];
out body qt;"""
TARGETS = {"at": 16239, "wien": 109166, "graz": 34719, "linz": 86708, "salzburg": 86538, "innsbruck": 4835169,
           "klagenfurt": 105870, "stpoelten": 134351, "bregenz": 75073, "eisenstadt": 79747}


def fetch(name, q):
    path = os.path.join(OUT, name + ".osm.json")
    if os.path.exists(path) and "--force" not in sys.argv:
        return
    data = urllib.parse.urlencode({"data": q}).encode()
    for attempt in range(8):
        try:
            req = urllib.request.Request(URLS[attempt % 2], data=data, headers={"User-Agent": "nenaj-maps-build/1.0 (+https://maps.nenaj.at)"})
            body = urllib.request.urlopen(req, timeout=950).read()
            n = len(json.loads(body)["elements"])
            open(path, "wb").write(body)
            print(name, n, "elements", len(body) // 1024, "KB", flush=True)
            return
        except Exception as e:
            print(name, "retry", attempt + 1, type(e).__name__, str(e)[:60], flush=True)
            time.sleep(15 + 10 * attempt)
    raise SystemExit("overpass kept failing")


os.makedirs(OUT, exist_ok=True)
only = [a for a in sys.argv[1:] if not a.startswith("--")]
for slug, rid in TARGETS.items():
    if not only or slug in only:
        fetch(slug, STOPS.replace("{rid}", str(rid)))
if not only or "routes" in only:
    fetch("routes", ROUTES)
