#!/usr/bin/env python3
"""Wiens neue Gemeindebauten ("Gemeindewohnungen NEU", since 2019): Stadt Wien's open data (fetch_gembauten.py) ends
with the year 2004, and no open dataset lists the new ones. The list below is from Wikipedia's "Liste der Wiener
Gemeindebauten/<Bezirk>" (name, address, years, flats; CC BY-SA 4.0), read 2026-12.

An address is all a row needs: the city's address register resolves it (Adressservice Wien, data.wien.gv.at, CC BY
4.0; a point a Stiege, all of them kept). Where the register has the house under another name (the list follows Wiener
Wohnen's wording), the row carries that name; where it does not know the house, the row carries the point itself, and
Tachyon (GEOCODER_URL, docs/geocoder.md) is asked before that. The footprint is OpenStreetMap's building there (Overpass,
ODbL): QUELLE "osm". Where OpenStreetMap has none yet, it is the part of the city's building model at the point (site/data/wien/bkm, scripts/fetch_bkm.py, CC BY 4.0;
the model as it is now, by the city's WFS, where the copy lags behind): QUELLE "bkm". Written to
data/wien/gemeindebauten.neu.osm.json in the shape of the city's file, so scripts/build.py reads both alike.

A building belongs to an Anlage when it carries the address (itself, or an address point in it), or carries the Hof's
name; when none does, the nearest house within 30 m of the point that is not at another
street. A relation's ways are joined by their ends (their geometry asked for again where the server left it out), and
a house under 25 m² is no house of flats. Only what is built: a row whose last year lies in the future is left out
(and named in the output). Overpass's answers are kept (data/wien/overpass-cache), as its servers fail for hours at a
time; --force asks again. When no Overpass server answers, OpenStreetMap's own API is asked for the square.
usage: fetch_gembauten_neu.py [--force]
"""
import hashlib
import json
import math
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "wien", "gemeindebauten.neu.osm.json")
OGD = os.path.join(ROOT, "data", "wien", "gemeindebauten.ogd.json")
BKM = os.path.join(ROOT, "site", "data", "wien", "bkm")          # the city's building model, a file per cell
CACHE = os.path.join(ROOT, "data", "wien", "overpass-cache")     # Overpass's answers, kept by the query's hash
CITY = "https://data.wien.gv.at/daten/OGDAddressService.svc/GetAddressInfo"   # Adressservice Wien (data.gv.at)
GEOCODER = os.environ.get("GEOCODER_URL", "http://127.0.0.1:8789").rstrip("/")   # Tachyon, docs/geocoder.md
FORCE = "--force" in sys.argv
OVERPASS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter",   # a mirror that answers while the main instance
             "https://overpass-api.de/api/interpreter",                    # is under load (it answers 502 for minutes)
             "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
OSM_API = "https://api.openstreetmap.org/api/0.6/map"                 # OpenStreetMap's own API, a square at a time (osm_api)
WFS = "https://data.wien.gv.at/daten/geo"                            # the city's WFS (the building model, ogdwien:FMZKBKMOGD)
UA = {"User-Agent": "Mozilla/5.0 (compatible; tiny-maps-build/1.0)"}    # the WFS answers 500 to a User-Agent that is not a browser's
UNTIL = 2026   # built by the end of this year
CELL = 0.01    # the model's cells in degrees (fetch_bkm.py)

# name ("" when the Anlage has none of its own), address, Bezirk, the year it was finished, flats[, the register's name
# of the house, where it has it under another (a string); or lat, lon: the point, where it does not know the house]
NEU = [
    ["", "Berresgasse 5", 22, 2025, 221],
    ["", "Brockhausengasse 52-54", 22, 2026, 98],
    ["", "Donaustadtstraße 35A", 22, 2026, 148],
    ["Lotte-Brainin-Hof", "Mela-Köhler-Gasse 5-7", 22, 2023, 76, "Mela-Köhler-Straße 7"],
    ["", "Melangasse 1A", 22, 2029, 320],
    ["", "Weidingergasse 2", 22, 2027, 94],
    ["Barbara-Prammer-Hof", "Fontanastraße 3", 10, 2019, 120],
    ["Willi-Resetarits-Hof", "Laxenburger Straße 4A", 10, 2024, 165],
    ["Eisring Süd", "Windtenstraße 10", 10, 2022, 124],
    ["Gemeindebau im ehemaligen Gaswerk Leopoldau", "Menzelstraße 5", 21, 2021, 46],
    # ("Ödenburger Straße 3b" is what Wiener Wohnen called the site; the seven-storey house is Ottilie-Bondy-Promenade 9)
    ["", "Ödenburger Straße 3b", 21, 2023, 74, "Ottilie-Bondy-Promenade 9"],
    ["Sabine-Oberhauser-Hof", "Opitzgasse 29A", 13, 2025, 62],
    ["", "Ljuba-Welitsch-Promenade 18", 3, 2026, 146],
    ["", "Dr.-Natterer-Gasse 4A", 2, 2024, 118],
    ["Karlheinz-Hora-Hof (neuer Teil)", "Handelskai 214A", 2, 2022, 332],
    ["", "Wehlistraße 161A", 2, 2025, 102],
    ["", "Meischlgasse", 23, 2027, 203],
    ["Friederike-Mayröcker-Hof", "Schönbrunner Straße 76", 5, 2025, 15],
    ["", "Spengergasse 45", 5, 2027, 21],
    ["Rudolf-Hundstorfer-Hof", "Stumpergasse 56", 6, 2025, 45],
    ["Gemeindebau im Wildgarten", "Wildgartenweg 5", 12, 2021, 123, "Wildgartenallee 5"],
    ["Elisabeth-Schindler-Hof", "Wolfganggasse 55", 12, 2022, 105],
    ["", "Apollogasse 19", 7, 2026, 46],
    ["", "Hoefftgasse 8", 11, 2026, 52],
    ["", "Schäffergasse 10-12", 4, 2023, 0],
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


TYPE = re.compile(r"(strasse|gasse|weg|platz|allee|promenade|zeile|ring|steig|gurtel|grund)$")


def street_root(s):
    """a street's name without its kind, for a register that writes another ("Mela-Köhler-Straße" for the list's
    "Mela-Köhler-Gasse")"""
    return TYPE.sub("", street_key(s))


def number_near(tag, numbers):
    # "4" in the register for "4A" in the list: every number's digits
    for n in re.findall(r"\d+", tag or ""):
        if any(n == re.match(r"\d+", w).group() for w in numbers):
            return True
    return False


def overpass(query, attempts=6):
    """Overpass's answer to a query, kept under data/wien/overpass-cache by the query's hash; None when none answered
    (a server under load answers 429, 502 or 504, a mirror with a database that is down an error page with a 200)"""
    path = os.path.join(CACHE, hashlib.sha1(query.encode()).hexdigest()[:20] + ".json")
    if not FORCE and os.path.exists(path):
        return json.load(open(path))
    for attempt in range(attempts):
        for url in OVERPASS:
            try:
                req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": query}).encode(),
                                             headers={"User-Agent": "tiny-maps build"})
                d = json.load(urllib.request.urlopen(req, timeout=120))
            except Exception as e:
                print("overpass:", url.split("/")[2], e, flush=True)
                continue
            if not isinstance(d, dict) or "remark" in d or not isinstance(d.get("elements"), list):
                print("overpass:", url.split("/")[2], "no answer but", str(d)[:120], flush=True)
                continue
            os.makedirs(CACHE, exist_ok=True)
            json.dump(d, open(path, "w"))
            time.sleep(2)
            return d
        print("overpass: none answered, again in", 15 * (attempt + 1), "s", flush=True)
        time.sleep(15 * (attempt + 1))
    return None


def osm_api(lat, lon, radius):
    """OpenStreetMap's own API for a square of radius metres around a point (the map call: every node, way and relation
    in it, and the nodes of its ways), in the shape of Overpass's answer: ways with their geometry, relations with
    their member ways' geometry; None when it does not answer. Asked when no Overpass server does (they fail for hours
    at a time, the API does not)"""
    path = os.path.join(CACHE, "osm-api-" + hashlib.sha1(f"{lat:.5f},{lon:.5f},{radius}".encode()).hexdigest()[:20] + ".json")
    if not FORCE and os.path.exists(path):
        return json.load(open(path))
    rlon, rlat = radius / 74000, radius / 111000
    try:
        url = f"{OSM_API}?bbox={lon - rlon:.6f},{lat - rlat:.6f},{lon + rlon:.6f},{lat + rlat:.6f}"
        root = ET.fromstring(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "tiny-maps build"}), timeout=120).read())
    except Exception as e:
        print("osm api:", e, flush=True)
        return None

    def tags(el):
        return {t.get("k"): t.get("v") for t in el.findall("tag")}
    nodes = {n.get("id"): (float(n.get("lon")), float(n.get("lat"))) for n in root.findall("node")}

    def geometry(way):
        return [{"lat": nodes[r][1], "lon": nodes[r][0]} for r in (nd.get("ref") for nd in way.findall("nd")) if r in nodes]
    ways = {w.get("id"): geometry(w) for w in root.findall("way")}
    els = [{"type": "node", "id": int(n.get("id")), "lon": nodes[n.get("id")][0], "lat": nodes[n.get("id")][1], "tags": tags(n)}
           for n in root.findall("node") if tags(n)]
    els += [{"type": "way", "id": int(w.get("id")), "tags": tags(w), "geometry": ways[w.get("id")]} for w in root.findall("way")]
    els += [{"type": "relation", "id": int(r.get("id")), "tags": tags(r),
             "members": [{"type": "way", "ref": int(m.get("ref")), "role": m.get("role", ""), "geometry": ways[m.get("ref")]}
                         for m in r.findall("member") if m.get("type") == "way" and m.get("ref") in ways]}
            for r in root.findall("relation")]
    d = {"elements": els}
    os.makedirs(CACHE, exist_ok=True)
    json.dump(d, open(path, "w"))
    time.sleep(1)
    return d


def with_members(els):
    """the relations' member ways with their geometry: some servers leave the geometry out of the answer (the mirrors
    do), then a second query asks for the relations' members (out body) and their ways (> out geom)"""
    ids = [e["id"] for e in els if e["type"] == "relation" and not any(m.get("geometry") for m in e.get("members", []))]
    if not ids:
        return els
    d = overpass(f'[out:json][timeout:120];rel(id:{",".join(map(str, ids))});out body;>;out geom;')
    got = d["elements"] if d else []
    ways = {e["id"]: e["geometry"] for e in got if e["type"] == "way" and e.get("geometry")}
    rels = {e["id"]: e.get("members", []) for e in got if e["type"] == "relation"}
    for e in els:
        if e["type"] == "relation" and e["id"] in ids:
            e["members"] = [dict(m, geometry=ways[m["ref"]]) for m in rels.get(e["id"], []) if m.get("ref") in ways]
    return els


def sqm(ring):
    """a ring's area in square metres at Vienna's latitude"""
    a = 0
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        a += x1 * y2 - x2 * y1
    return abs(a) * 0.5 * 74000 * 111000


def close(ways):
    """closed rings out of a role's ways, joined by their ends: a big new house is mapped as several ways at times"""
    ways = [list(w) for w in ways if len(w) >= 2]
    rings = []
    while ways:
        r = ways.pop()
        while r[0] != r[-1]:
            k = next((k for k, w in enumerate(ways) if w[0] == r[-1] or w[-1] == r[-1]), None)
            if k is None:
                break
            w = ways.pop(k)
            r += w if w[0] == r[-1] else w[::-1]
        if len(r) >= 4 and r[0] == r[-1]:
            rings.append(r)
    return rings


def rings_of(e):
    """an element's polygons as [[outer, hole ...] ...] of closed [lon, lat] rings: a way, or a relation whose ways are
    joined by their ends (with_members gave them their geometry where the answer came without it)"""
    if e["type"] == "way":
        r = [[p["lon"], p["lat"]] for p in e.get("geometry", [])]
        return [[r]] if len(r) >= 4 and r[0] == r[-1] else []

    def ways(role):
        return [[[p["lon"], p["lat"]] for p in m.get("geometry", [])] for m in e.get("members", []) if m.get("role") == role]
    return [[o] + [i for i in close(ways("inner")) if in_ring(i[0][0], i[0][1], o)] for o in close(ways("outer"))]


def decode(r):
    """a ring of the building model's files: millionths of a degree, the first value of each axis absolute"""
    out, x, y = [], 0, 0
    for i in range(0, len(r), 2):
        x, y = (x + r[i], y + r[i + 1]) if i else (r[i], r[i + 1])
        out.append([x / 1e6, y / 1e6])
    out.append(out[0])
    return out


def city(addr):
    """the city's address register (Adressservice Wien) on an address: a point a Stiege, as [(lat, lon, "3/5"), ...]; None
    when the service does not answer. It wants "Straße Nummer" as it is: a district or "Wien" added makes it answer the
    street alone"""
    street, numbers = split_address(addr)
    try:
        q = urllib.parse.urlencode({"Address": addr, "crs": "EPSG:4326", "limit": 50})
        req = urllib.request.Request(f"{CITY}?{q}", headers=UA)
        feats = json.load(urllib.request.urlopen(req, timeout=40)).get("features", [])
    except Exception as e:
        print("adressservice:", e, flush=True)
        return None
    out = []
    for f in feats:
        p = f["properties"]
        if p.get("Kategorie") != "Adresse":
            continue
        same = street_key(p.get("StreetName", "")) == street or street_root(p.get("StreetName", "")) == street_root(addr)
        if same and number_matches(p.get("StreetNumber", ""), numbers):
            lon, lat = f["geometry"]["coordinates"]
            out.append((lat, lon, p.get("Adresse")))
    return out


def tachyon(addr):
    """the address register's point of an address in Wien as (lat, lon), or None: the house of the same street and
    number in Tachyon's answer (the register's before OpenStreetMap's); failing that the number's digits alone ("4"
    for "4A"), then the street's name without its kind"""
    street, numbers = split_address(addr)
    try:
        q = urllib.parse.urlencode({"q": f"{addr}, Wien", "limit": 8, "lat": 48.21, "lon": 16.37})
        with urllib.request.urlopen(f"{GEOCODER}/api?{q}", timeout=10) as r:
            feats = json.load(r).get("features", [])
    except Exception as e:
        print("tachyon:", e, flush=True)
        return None
    houses = [f for f in feats if f["properties"].get("type") == "house" and str(f["properties"].get("postcode", "")).startswith("1")
              and f["properties"].get("city") == "Wien"]
    houses.sort(key=lambda f: f["properties"].get("osm_id") is not None)

    def pick(test, what):
        for f in houses:
            p = f["properties"]
            if test(p):
                lon, lat = f["geometry"]["coordinates"]
                print(f"  {addr}: the register's point {lat:.5f},{lon:.5f} ({what})", flush=True)
                return lat, lon
        return None
    return pick(lambda p: street_key(p.get("street", "")) == street and number_matches(p.get("housenumber"), numbers), "the address") \
        or pick(lambda p: street_key(p.get("street", "")) == street and number_near(p.get("housenumber"), numbers), "its number's digits") \
        or pick(lambda p: street_root(p.get("street", "")) == street_root(addr) and number_matches(p.get("housenumber"), numbers), "its street written another way")


def parts_at(parts, lat, lon):
    """of a building model's parts ([height, base, ring, ring ...], rings decoded) the ones on the ground (base 0, a house
    not a canopy) of at least 5 m whose ring holds the point, as [(rings, height), ...]; the nearest such within 20 m
    when the register's point lies at the kerb or under a porch; None when there is none"""
    inside, nearest, low = [], (1e9, None), []
    for part in parts:
        h, base, *flat = part
        rings = [r if isinstance(r[0], list) else decode(r) for r in flat]
        if not rings or len(rings[0]) < 4 or base > 0:
            continue
        if in_ring(lon, lat, rings[0]):
            (inside if h >= 5 else low).append((rings, h))
        if h >= 5:
            d = min(metres((lon, lat), p) for p in rings[0])
            if d < nearest[0]:
                nearest = (d, (rings, h))
    if inside:
        return inside
    if nearest[0] <= 20:
        return [nearest[1]]
    return None


def model_at(lat, lon):
    """the city's building model as copied to site/data/wien/bkm/<x>_<y>.json (a file per cell of 0.01 degrees) at a
    point (parts_at); None when the copy has no house there"""
    path = os.path.join(BKM, f"{math.floor(lon / CELL)}_{math.floor(lat / CELL)}.json")
    return parts_at(json.load(open(path))["p"], lat, lon) if os.path.exists(path) else None


def model_wfs(lat, lon):
    """the city's building model as it is now (WFS, FMZKBKMOGD, CC BY 4.0), a square of 150 m around a point, in the
    shape of the copy's parts, then parts_at: asked where the copy lags behind (the newest houses). None when the WFS
    does not answer; the answer is kept with Overpass's"""
    path = os.path.join(CACHE, "wfs-bkm-" + hashlib.sha1(f"{lat:.4f},{lon:.4f}".encode()).hexdigest()[:20] + ".json")
    if not FORCE and os.path.exists(path):
        feats = json.load(open(path))
    else:
        q = (f"service=WFS&request=GetFeature&version=1.1.0&typeName=ogdwien:FMZKBKMOGD&srsName=EPSG:4326&outputFormat=json"
             f"&bbox={lon - 0.002:.6f},{lat - 0.0014:.6f},{lon + 0.002:.6f},{lat + 0.0014:.6f},EPSG:4326")
        try:
            feats = json.load(urllib.request.urlopen(urllib.request.Request(f"{WFS}?{q}", headers=UA), timeout=300))["features"]
        except Exception as e:
            print("wfs:", e, flush=True)
            return None
        os.makedirs(CACHE, exist_ok=True)
        json.dump(feats, open(path, "w"))
        time.sleep(1)
    parts = []
    for f in feats:
        p, g = f.get("properties") or {}, f.get("geometry") or {}
        top, ground, under = p.get("O_KOTE"), p.get("HOEHE_DGM"), p.get("U_KOTE")
        if top is None or ground is None:
            continue
        h = round(top - ground, 1)
        b = round(under - ground, 1) if under is not None and under > ground else 0
        polys = g.get("coordinates") or []
        polys = [polys] if g.get("type") == "Polygon" else polys if g.get("type") == "MultiPolygon" else []
        for poly in polys:
            rings = [[[x, y] for x, y in rg] for rg in poly if len(rg) >= 4]
            if rings:
                parts.append([h, b] + rings)
    found = parts_at(parts, lat, lon)
    if not found:
        low = [part[0] for part in parts if part[1] == 0 and in_ring(lon, lat, part[2])]
        if low:
            print(f"  the city's model has only {max(low):.1f} m at the point (a site under construction)", flush=True)
    return found


def in_ring(x, y, ring):
    inside = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def metres(a, b):
    return math.hypot((a[0] - b[0]) * 74000, (a[1] - b[1]) * 111000)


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
    for n, (name, addr, bezirk, year, flats, *tail) in enumerate(NEU):
        if year > UNTIL:
            left.append(f"{addr}: not built yet ({year})")
            continue
        street, numbers = split_address(addr)
        tail = tail[0] if tail else None
        lookup = tail if isinstance(tail, str) else addr      # the register's name of the house, where the list has another
        point = tail if isinstance(tail, (list, tuple)) else None
        pts = city(lookup)
        if pts:
            print(f"  {addr}: the city's register has {len(pts)} point(s)" + (f" as {lookup}" if lookup != addr else ""), flush=True)
        elif (found := tachyon(addr)):
            pts = [(*found, addr)]
        elif point:
            pts = [(*point, addr)]
            print(f"  {addr}: the list's point {point[0]:.5f},{point[1]:.5f} (no register knows the house)", flush=True)
        else:
            left.append(f"{addr}: no address register knows it, and the row has no point")
            continue
        lat, lon = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
        city_pts = [(p[1], p[0]) for p in pts]
        radius = max(160, int(max(metres((lon, lat), xy) for xy in city_pts)) + 60)
        q = (f'[out:json][timeout:120];(way["building"](around:{radius},{lat},{lon});relation["building"](around:{radius},{lat},{lon});'
             f'node["addr:housenumber"](around:{radius + 40},{lat},{lon}););out tags geom;')
        d = overpass(q, attempts=1) or osm_api(lat, lon, radius + 40) or overpass(q)
        els = with_members(d["elements"]) if d else []
        points = [(e["lon"], e["lat"]) for e in els if e["type"] == "node"
                  and street_key(e["tags"].get("addr:street", "")) == street and number_matches(e["tags"].get("addr:housenumber"), numbers)]
        houses, how, nearest = [], set(), (1e9, None)
        for e in els:
            if e["type"] == "node":
                continue
            polys = rings_of(e)
            if not polys or sum(sqm(p[0]) for p in polys) < 25:   # (a kiosk, a shed: no house of flats)
                continue
            t = e.get("tags", {})
            other_street = bool(t.get("addr:street")) and street_key(t.get("addr:street", "")) != street
            outer = polys[0][0]
            cx, cy = sum(p[0] for p in outer[:-1]) / (len(outer) - 1), sum(p[1] for p in outer[:-1]) / (len(outer) - 1)
            if is_old(cx, cy):
                continue
            by_address = street_key(t.get("addr:street", "")) == street and number_matches(t.get("addr:housenumber"), numbers)
            by_name = bool(name) and street_key(t.get("name", "")) == street_key(name)
            in_points = any(in_ring(x, y, p[0]) for p in polys for x, y in points + city_pts)
            if by_address or by_name or in_points:
                houses.append((e, polys))
                how.update(w for w, yes in (("address", by_address), ("name", by_name), ("address point", in_points)) if yes)
            # (the nearest house stands in when none is the Anlage's: not one that lies at another street, the neighbour's)
            if not other_street:
                dd = min(metres((lon, lat), p) for p in outer)
                if dd < nearest[0]:
                    nearest = (dd, (e, polys))
        if not houses and nearest[0] <= 30:
            houses = [nearest[1]]
            how.add("nearest")
        if houses:
            polys = [p for _, ps in houses for p in ps]
            height = max((height_of(e.get("tags", {})) for e, _ in houses), default=0)
            quelle = "osm"
            note = f"by {'+'.join(sorted(how))}, ways {[e['id'] for e, _ in houses]}"
        else:
            part = [q for la, lo, _ in pts for q in (model_at(la, lo) or model_wfs(la, lo) or [])]
            if not part:
                left.append(f"{addr}: neither a building in OpenStreetMap nor one in the city's model at the point" + ("" if d else " (Overpass and its API did not answer)"))
                continue
            seen, polys, height = set(), [], 0
            for rings, h in part:
                key = tuple((round(x, 6), round(y, 6)) for x, y in rings[0])
                if key not in seen:
                    seen.add(key)
                    polys.append(rings)
                height = max(height, h)
            quelle = "bkm"
            note = f"from the city's building model, {height} m, {len(polys)} part(s)"
        feats.append({"type": "Feature", "geometry": {"type": "MultiPolygon", "coordinates": polys},
                      "properties": {"OBJECTID": 9000000 + n, "HOFNAME": name or addr.upper(), "ADRESSE": addr, "BEZIRK": bezirk,
                                     "BAUJAHR": str(year), "WOHNUNGSANZAHL": flats, "PDFLINK": "", "HOEHE": round(height, 1), "QUELLE": quelle}})
        print(f"{addr}: {len(polys)} footprint(s), {quelle}, {note}", flush=True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump({"type": "FeatureCollection", "features": feats}, open(OUT, "w"), ensure_ascii=False)
    print("gemeindebauten neu:", len(feats), "anlagen;", "left out:", "; ".join(left) or "none")


if __name__ == "__main__":
    main()
