#!/usr/bin/env python3
"""OpenStreetMap data for the landmark models (scripts/landmarks.py): every building, building part, fountain,
statue, flagpole, wall and footway around each landmark, with their geometry. Writes data/wien/landmarks.osm.json
(about 4 MB, not in the repository: data/**/*.osm.json).

usage: fetch_landmarks.py"""
import json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "wien", "landmarks.osm.json")
URLS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
# (south, west, north, east): the Ring from the Rathaus to the Hofburg and the ministries round Minoritenplatz and
# Ballhausplatz; the Stubenring's ministries apart
BOXES = [(48.2000, 16.3520, 48.2140, 16.3720), (48.2060, 16.3780, 48.2110, 16.3850)]


def query(box):
    b = "(%.4f,%.4f,%.4f,%.4f)" % box
    q = ("[out:json][timeout:150];("
         f'way["building"]{b};relation["building"]{b};way["building:part"]{b};relation["building:part"]{b};'
         f'way["amenity"="fountain"]{b};way["highway"~"pedestrian|footway|steps"]{b};way["barrier"~"wall|retaining_wall"]{b};'
         f'node["tourism"="artwork"]{b};node["historic"]{b};node["man_made"="flagpole"]{b};'
         ");out body geom;")
    for attempt in range(8):
        url = URLS[attempt % len(URLS)]
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "tiny-maps-build/1.0"})
            with urllib.request.urlopen(req, timeout=200) as r:
                return json.loads(r.read())["elements"]
        except Exception as e:  # noqa: BLE001 (busy servers answer 429/504 or HTML)
            print("overpass", url, e, file=sys.stderr)
            time.sleep(15 * (attempt + 1))
    raise SystemExit("overpass kept failing")


def main():
    seen, out = set(), []
    for box in BOXES:
        for e in query(box):
            k = (e["type"], e["id"])
            if k not in seen:
                seen.add(k)
                out.append(e)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump({"elements": out}, open(OUT, "w"))
    print(len(out), "elements ->", OUT)


if __name__ == "__main__":
    main()
