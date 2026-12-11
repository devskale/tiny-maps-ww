#!/usr/bin/env python3
"""Wiens neue Gemeindebauten ("Gemeindewohnungen NEU", since 2019): Stadt Wien's open data (fetch_gembauten.py) ends
with the year 2003, and no open dataset lists the new ones. The list below is from Wikipedia's "Liste der Wiener
Gemeindebauten/<Bezirk>" (name, address, years, flats and a point; CC BY-SA 4.0), read 2026-12; the footprints are
OpenStreetMap's buildings at that address (Overpass, ODbL), written to data/wien/gemeindebauten.neu.osm.json in the
shape of the city's file, so scripts/build.py reads both alike.

A building belongs to an Anlage when it carries the address (itself, or an address point in it), or stands on the
list's point; when none does, the nearest building within 30 m of the point. Only what is built: a row whose last
year lies in the future, or where OpenStreetMap has no building yet, is left out (and named in the output).
usage: fetch_gembauten_neu.py
"""
import json
import math
import os
import re
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "wien", "gemeindebauten.neu.osm.json")
OGD = os.path.join(ROOT, "data", "wien", "gemeindebauten.ogd.json")
OVERPASS = "https://overpass-api.de/api/interpreter"
UNTIL = 2026   # built by the end of this year

# name ("" when the Anlage has none of its own), address, Bezirk, the year it was finished, flats, lat, lon
NEU = [
    ["", "Berresgasse 5", 22, 2025, 221, 48.242664, 16.483057],
    ["", "Brockhausengasse 52-54", 22, 2026, 98, 48.205535, 16.485767],
    ["", "Donaustadtstraße 35A", 22, 2026, 148, 48.230562, 16.443862],
    ["Lotte-Brainin-Hof", "Mela-Köhler-Gasse 5-7", 22, 2023, 76, 48.22779, 16.510822],
    ["", "Melangasse 1A", 22, 2029, 320, None, None],
    ["", "Weidingergasse 2", 22, 2027, 94, 48.222871, 16.458807],
    ["Barbara-Prammer-Hof", "Fontanastraße 3", 10, 2019, 120, 48.140618, 16.41013],
    ["Willi-Resetarits-Hof", "Laxenburger Straße 4A", 10, 2024, 165, 48.181644, 16.373098],
    ["Eisring Süd", "Windtenstraße 10", 10, 2022, 124, 48.169794, 16.355606],
    ["Gemeindebau im ehemaligen Gaswerk Leopoldau", "Menzelstraße 5", 21, 2021, 46, 48.275445, 16.427408],
    ["", "Ödenburger Straße 3b", 21, 2023, 74, None, None],
    ["Sabine-Oberhauser-Hof", "Opitzgasse 29A", 13, 2025, 62, 48.174947, 16.296995],
    ["", "Ljuba-Welitsch-Promenade 18", 3, 2026, 146, 48.187943, 16.395045],
    ["", "Dr.-Natterer-Gasse 4A", 2, 2024, 118, 48.21248, 16.4204],
    ["Karlheinz-Hora-Hof (neuer Teil)", "Handelskai 214A", 2, 2022, 332, 48.221101, 16.410745],
    ["", "Wehlistraße 161A", 2, 2025, 102, 48.22255, 16.407818],
    ["", "Meischlgasse", 23, 2027, 203, None, None],
    ["Friederike-Mayröcker-Hof", "Schönbrunner Straße 76", 5, 2025, 15, 48.189499, 16.351567],
    ["", "Spengergasse 45", 5, 2027, 21, 48.18808, 16.353829],
    ["Rudolf-Hundstorfer-Hof", "Stumpergasse 56", 6, 2025, 45, 48.195446, 16.34315],
    ["Gemeindebau im Wildgarten", "Wildgartenweg 5", 12, 2021, 123, 48.158223, 16.298599],
    ["Elisabeth-Schindler-Hof", "Wolfganggasse 55", 12, 2022, 105, 48.179077, 16.345506],
    ["", "Apollogasse 19", 7, 2026, 46, 48.197805, 16.340945],
    ["", "Hoefftgasse 8", 11, 2026, 52, 48.155043, 16.469482],
    ["", "Schäffergasse 10-12", 4, 2023, 0, 48.194424, 16.36468],
]


def street_key(s):
    s = s.casefold().replace("ß", "ss").replace("str.", "strasse")
    return re.sub(r"[^a-z0-9äöü]", "", s)


def split_address(addr):
    """("Mela-Köhler-Gasse 5-7") -> the street's key and the house numbers it spans ({"5", "6", "7"}; "4a" as it is)"""
    m = re.match(r"^(.*?)\s+(\d+\s*[a-zA-Z]?)(?:\s*-\s*(\d+)\s*[a-zA-Z]?)?$", addr.strip())
    if not m:
        return street_key(addr), set()
    first = m.group(2).replace(" ", "").casefold()
    numbers = {first}
    if m.group(3):
        a, b = int(re.match(r"\d+", first).group()), int(m.group(3))
        numbers |= {str(n) for n in range(a, b + 1)}
    return street_key(m.group(1)), numbers


def number_matches(tag, numbers):
    # OpenStreetMap writes "5-7", "5,7", "4A", "214A/1": every number in the tag, with its letter
    for n in re.findall(r"\d+\s*[a-zA-Z]?", tag or ""):
        if n.replace(" ", "").casefold() in numbers:
            return True
    return False


def overpass(query):
    for attempt in range(6):
        try:
            req = urllib.request.Request(OVERPASS, data=urllib.parse.urlencode({"data": query}).encode(),
                                         headers={"User-Agent": "tiny-maps build"})
            return json.load(urllib.request.urlopen(req, timeout=180))
        except Exception as e:   # (busy servers answer 429 or 504)
            print("overpass:", e, "again in", 15 * (attempt + 1), "s", flush=True)
            time.sleep(15 * (attempt + 1))
    sys.exit("overpass: no answer")


def in_ring(x, y, ring):
    inside = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def metres(a, b):
    return math.hypot((a[0] - b[0]) * 74000, (a[1] - b[1]) * 111000)


def rings_of(e):
    """an element's polygons as [[outer, hole ...] ...] of closed [lon, lat] rings"""
    if e["type"] == "way":
        r = [[p["lon"], p["lat"]] for p in e.get("geometry", [])]
        return [[r]] if len(r) >= 4 and r[0] == r[-1] else []
    outers, inners = [], []
    for m in e.get("members", []):
        r = [[p["lon"], p["lat"]] for p in m.get("geometry", [])]
        if len(r) >= 4 and r[0] == r[-1]:   # (a ring out of several ways is left out: rare for a house)
            (inners if m.get("role") == "inner" else outers).append(r)
    return [[o] + [i for i in inners if in_ring(i[0][0], i[0][1], o)] for o in outers]


def height_of(tags):
    try:
        return round(float(re.match(r"[\d.]+", tags["height"]).group()), 1)
    except (KeyError, AttributeError, ValueError):
        pass
    try:
        return round(float(tags["building:levels"]) * 3.1 + 1, 1)
    except (KeyError, ValueError):
        return 0


def main():
    # the old Anlagen's footprints: a new part beside an old Hof must not take the old houses again
    old = []
    if os.path.exists(OGD):
        for f in json.load(open(OGD))["features"]:
            g = f["geometry"]
            for poly in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
                xs, ys = [p[0] for p in poly[0]], [p[1] for p in poly[0]]
                old.append((min(xs), min(ys), max(xs), max(ys), poly[0]))
    def is_old(x, y):
        return any(b[0] <= x <= b[2] and b[1] <= y <= b[3] and in_ring(x, y, b[4]) for b in old)

    feats, left = [], []
    for n, (name, addr, bezirk, year, flats, lat, lon) in enumerate(NEU):
        if year > UNTIL:
            left.append(f"{addr}: not built yet ({year})")
            continue
        street, numbers = split_address(addr)
        if lat is None:
            # no point in the list: the address itself, anywhere in Wien
            q = (f'[out:json][timeout:120];area["wikidata"="Q1741"]->.w;'
                 f'(nwr["addr:housenumber"]["addr:street"~"^{re.escape(addr.rsplit(" ", 1)[0][:6])}"](area.w););out tags center;')
            found = [e for e in overpass(q)["elements"] if street_key(e["tags"].get("addr:street", "")) == street
                     and number_matches(e["tags"].get("addr:housenumber"), numbers)]
            if not found:
                left.append(f"{addr}: address not in OpenStreetMap")
                continue
            e = found[0]
            lat, lon = (e["lat"], e["lon"]) if "lat" in e else (e["center"]["lat"], e["center"]["lon"])
            time.sleep(2)
        q = (f'[out:json][timeout:120];(way["building"](around:160,{lat},{lon});relation["building"](around:160,{lat},{lon});'
             f'node["addr:housenumber"](around:200,{lat},{lon}););out tags geom;')
        els = overpass(q)["elements"]
        time.sleep(2)
        points = [(e["lon"], e["lat"]) for e in els if e["type"] == "node"
                  and street_key(e["tags"].get("addr:street", "")) == street and number_matches(e["tags"].get("addr:housenumber"), numbers)]
        houses, nearest = [], (1e9, None)
        for e in els:
            if e["type"] == "node":
                continue
            polys = rings_of(e)
            if not polys:
                continue
            t = e.get("tags", {})
            outer = polys[0][0]
            cx, cy = sum(p[0] for p in outer[:-1]) / (len(outer) - 1), sum(p[1] for p in outer[:-1]) / (len(outer) - 1)
            if is_old(cx, cy):
                continue
            hit = (street_key(t.get("addr:street", "")) == street and number_matches(t.get("addr:housenumber"), numbers)) \
                or any(in_ring(lon, lat, p[0]) for p in polys) or any(in_ring(x, y, p[0]) for p in polys for x, y in points)
            if hit:
                houses.append((e, polys))
            d = min(metres((lon, lat), p) for p in outer)
            if d < nearest[0]:
                nearest = (d, (e, polys))
        if not houses and nearest[0] <= 30:
            houses = [nearest[1]]
        if not houses:
            left.append(f"{addr}: no building in OpenStreetMap yet")
            continue
        polys = [p for _, ps in houses for p in ps]
        height = max((height_of(e.get("tags", {})) for e, _ in houses), default=0)
        feats.append({"type": "Feature", "geometry": {"type": "MultiPolygon", "coordinates": polys},
                      "properties": {"OBJECTID": 9000000 + n, "HOFNAME": name or addr.upper(), "ADRESSE": addr, "BEZIRK": bezirk,
                                     "BAUJAHR": str(year), "WOHNUNGSANZAHL": flats, "PDFLINK": "", "HOEHE": height}})
        print(f"{addr}: {len(houses)} building(s), {height} m, ways {[e['id'] for e, _ in houses]}", flush=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump({"type": "FeatureCollection", "features": feats}, open(OUT, "w"), ensure_ascii=False)
    print("gemeindebauten neu:", len(feats), "anlagen;", "left out:", "; ".join(left) or "none")


if __name__ == "__main__":
    main()
