#!/usr/bin/env python3
"""Wien's open sources for the Gemeindebauten (and anything else at an address in Wien): the city's address register,
OpenStreetMap around a point, the city's building model, Wiener Wohnen's list of its objects, and the geometry and
address words they are read with. Every answer from a server is kept under data/wien/overpass-cache (written in one
piece): a run asks each address, square and model cell once. CC BY 4.0 (Stadt Wien), ODbL (OpenStreetMap),
CC BY 3.0 AT (Wiener Wohnen).

Two doors. For looking: `Place("Fontanastraße 3")` (or `Place(lat=48.14, lon=16.41)`) knows the register's points,
Wiener Wohnen's object there, the Anlage in the built data, OpenStreetMap's houses around, the building model's parts,
the city's list around, draws a plan and writes a report; `Lists.coverage()` sets the three lists against the built
data. For building: the functions below, as scripts/fetch_gembauten_neu.py uses them (addresses, rings, the servers).
"""
import collections
import difflib
import functools
import hashlib
import json
import math
import os
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "data", "wien", "overpass-cache")     # every answer kept, by a hash of the question
BKM = os.path.join(ROOT, "site", "data", "wien", "bkm")          # the city's building model as copied, a file per cell
CELL = 0.01    # the model's cells in degrees (scripts/fetch_bkm.py)
CITY = "https://data.wien.gv.at/daten/OGDAddressService.svc/GetAddressInfo"   # Adressservice Wien (data.gv.at)
WFS = "https://data.wien.gv.at/daten/geo"                            # the city's WFS (the building model, ogdwien:FMZKBKMOGD)
WW = os.path.join(ROOT, "data", "wien", "gemeindebauten.wwpipe.xml")     # "Wohnen in Wien: Gemeindebauten" (wwpipe.at)
WW_URL = "https://www.wwpipe.at/web-services/rest/ogd/GemeindebautenWien.xml"
OGD = os.path.join(ROOT, "data", "wien", "gemeindebauten.ogd.json")              # the city's list, raw (scripts/fetch_gembauten.py)
NEU = os.path.join(ROOT, "data", "wien", "gemeindebauten.neu.osm.json")          # what the fetch of the other lists wrote
DATA = os.path.join(ROOT, "site", "data", "wien", "gemeindebauten.json")         # what scripts/build.py wrote
OVERPASS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter",   # a mirror that answers while the main instance
             "https://overpass-api.de/api/interpreter",                    # is under load (it answers 502 for minutes)
             "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
OSM_API = "https://api.openstreetmap.org/api/0.6/map"                 # OpenStreetMap's own API, a square at a time (osm_api)
OSM_FIRST = os.environ.get("OSM_FIRST") == "1"   # OpenStreetMap's API before Overpass: a run over many addresses while Overpass fails
GEOCODER = os.environ.get("GEOCODER_URL", "http://127.0.0.1:8789").rstrip("/")   # Tachyon, docs/geocoder.md
UA = {"User-Agent": "Mozilla/5.0 (compatible; tiny-maps-build/1.0)"}    # the WFS answers 500 to a User-Agent that is not a browser's
FORCE = False   # ask every server again although the answer is kept (scripts set it from --force)
WIKI_UA = {"User-Agent": "tiny-maps build (research; contact via maps.nenaj.at)"}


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
    for n in re.findall(r"\d+\s*(?:[a-zA-Z](?![a-zA-Z]))?", tag or ""):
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


def keep(path, obj):
    """an answer kept for the next run, written in one piece (a run stopped half-way leaves no broken file)"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    json.dump(obj, open(path + ".tmp", "w"))
    os.replace(path + ".tmp", path)


def kept(path):
    """an answer kept earlier, or None when there is none or a stopped run left it broken"""
    if not os.path.exists(path):
        return None
    try:
        return json.load(open(path))
    except ValueError:
        os.remove(path)
        return None


def overpass(query, attempts=6):
    """Overpass's answer to a query, kept under data/wien/overpass-cache by the query's hash; None when none answered
    (a server under load answers 429, 502 or 504, a mirror with a database that is down an error page with a 200)"""
    path = os.path.join(CACHE, hashlib.sha1(query.encode()).hexdigest()[:20] + ".json")
    if not FORCE and (d := kept(path)) is not None:
        return d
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
            keep(path, d)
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
    if not FORCE and (d := kept(path)) is not None:
        return d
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
    keep(path, d)
    time.sleep(1)
    return d


def osm_around(pts, lat, lon, radius):
    """OpenStreetMap's API for an Anlage's surroundings: one square of the radius around the middle where it is small
    enough (the API answers 400 to a square with too many nodes), else a square of 200 m around every register point,
    the elements united"""
    if radius <= 220:
        return osm_api(lat, lon, radius)
    seen, els, cells = set(), [], set()
    # (one square per cell of about 250 m that has a point in it, not one per point: a big Anlage has hundreds)
    for la, lo, _ in pts:
        cells.add((round(la / 0.00225), round(lo / 0.0034)))
    for cy, cx in sorted(cells):
        d = osm_api(cy * 0.00225, cx * 0.0034, 200)
        for e in (d or {}).get("elements", []):
            if (e["type"], e["id"]) not in seen:
                seen.add((e["type"], e["id"]))
                els.append(e)
    return {"elements": els} if els else None


def with_members(els):
    """the relations' member ways with their geometry: some servers leave the geometry out of the answer (the mirrors
    do), then a second query asks for the relations' members (out body) and their ways (> out geom)"""
    # (only a building's relation is worth asking for: the API's square has every relation in it, a street's or a
    # quarter's among them, whose ways lie outside and are no house)
    ids = [e["id"] for e in els if e["type"] == "relation" and "building" in e.get("tags", {}) and not any(m.get("geometry") for m in e.get("members", []))]
    if not ids:
        return [e for e in els if e["type"] != "relation" or "building" in e.get("tags", {})]
    d = overpass(f'[out:json][timeout:60];rel(id:{",".join(map(str, ids))});out body;>;out geom;', attempts=1)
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


def addr_parts(addr):
    """an address as the street's key and every house number in it ("Viehtriftgasse 9, 11, 12, 14": four)"""
    m = re.match(r"^(.*?)\s*(\d.*)$", addr.strip())
    street = street_key(m.group(1) if m else addr)
    numbers = set()
    if m:
        rest = m.group(2)
        for a, b in re.findall(r"(\d+)\s*[-–/]\s*(\d+)", rest):   # a span of numbers: every one of it
            numbers |= {str(k) for k in range(int(a), int(b) + 1)}
        rest = re.sub(r"\d+\s*[-–/]\s*\d+", " ", rest)
        numbers |= {n.replace(" ", "").casefold() for n in re.findall(r"\d+\s*(?:[a-zA-Z](?![a-zA-Z]))?", rest)}
    return street, numbers


def addr_key(addr):
    street, numbers = addr_parts(addr)
    return (street, frozenset(numbers)) if street and numbers else None


def spellings(addr):
    """the addresses to ask the register, one a number: "Viehtriftgasse 9, 11, 12, 14" -> four, "Berresgasse 5-7" -> two"""
    m = re.match(r"^(.*?)\s*(\d.*)$", addr.strip())
    if not m:
        return [addr]
    street, rest = m.group(1).strip(), m.group(2)
    out = []
    for a, al, b, bl in re.findall(r"(\d+)\s*([A-Z]?)\s*[-–]\s*(\d+)\s*([A-Z]?)", rest):
        if al and bl and int(a) == int(b):
            out += [f"{street} {a}{chr(c)}" for c in range(ord(al), ord(bl) + 1)]
        elif not al and not bl and int(b) - int(a) <= 80:
            out += [f"{street} {k}" for k in range(int(a), int(b) + 1)]
        else:
            out += [f"{street} {a}{al}", f"{street} {b}{bl}"]
    rest = re.sub(r"\d+\s*[A-Z]?\s*[-–]\s*\d+\s*[A-Z]?", " ", rest)
    out += [f"{street} {n.replace(' ', '')}" for n in re.findall(r"\d+\s*(?:[a-zA-Z](?![a-zA-Z]))?", rest)]
    seen, uniq = set(), []
    for o in out:
        if o not in seen:
            seen.add(o)
            uniq.append(o)
    return uniq or [addr]


def ww_objects():
    """Wiener Wohnen's own list, "Wohnen in Wien: Gemeindebauten" (wwpipe.at, CC BY 3.0 AT, monthly): every object with its
    number, its name, its addresses (the main one and the others), its Bezirk, its year and its flats; the file is
    fetched when missing or a week old. None when the service does not answer and there is no file"""
    if FORCE or not os.path.exists(WW) or time.time() - os.path.getmtime(WW) > 7 * 86400:
        try:
            data = urllib.request.urlopen(urllib.request.Request("https://www.wwpipe.at/web-services/rest/ogd/GemeindebautenWien.xml", headers=UA), timeout=300).read()
        except Exception as e:
            print("wohnen in wien:", e, flush=True)
            if not os.path.exists(WW):
                return None
        else:
            os.makedirs(os.path.dirname(WW), exist_ok=True)
            open(WW, "wb").write(data)
            print("wohnen in wien:", len(data) // 1024, "KB", flush=True)
    ad = lambda a: ((a.findtext("street") or "").strip() + " " + (a.findtext("streetnumber") or "").strip()).strip()
    out = []
    for b in ET.parse(WW).getroot().findall("building"):
        addrs = b.findall("addresses/address")
        mains = [a for a in addrs if a.findtext("type") == "HAUPT"] or addrs
        if not mains:
            continue
        plz = mains[0].findtext("zipcode") or ""
        ys = [(int(y.findtext("yearFrom") or 0), int(y.findtext("yearTo") or 0)) for y in b.findall("yearOfConstructions/yearOfConstruction")]
        out.append({"id": b.findtext("id"), "name": (b.findtext("buildingName") or "").strip(), "addr": ad(mains[0]),
                    "others": [ad(a) for a in addrs if a is not mains[0] and ad(a)],
                    "bezirk": int(plz[1:3]) if plz[:1] == "1" and plz[1:3].isdigit() else 0,
                    "year": max((t or f for f, t in ys), default=0), "flats": int(b.findtext("numberOfFlats") or 0),
                    "text": bool((b.findtext("architectureDescriptionText") or "").strip())})
    return out


def city(addr):
    """the city's address register (Adressservice Wien) on an address: a point a Stiege, as [(lat, lon, "3/5"), ...]; None
    when the service does not answer. It wants "Straße Nummer" as it is: a district or "Wien" added makes it answer the
    street alone"""
    street, numbers = split_address(addr)
    path = os.path.join(CACHE, "city-" + hashlib.sha1(addr.casefold().encode()).hexdigest()[:20] + ".json")
    if not FORCE and (feats := kept(path)) is not None:
        return [tuple(p) for p in feats]      # (kept as lists)
    feats = None
    for attempt in range(int(os.environ.get("CITY_TRIES", "4"))):
        try:
            q = urllib.parse.urlencode({"Address": addr, "crs": "EPSG:4326", "limit": 50})
            req = urllib.request.Request(f"{CITY}?{q}", headers=UA)
            feats = json.load(urllib.request.urlopen(req, timeout=20)).get("features", [])
            break
        except Exception as e:
            print("adressservice:", e, flush=True)
            time.sleep(5 * (attempt + 1))
    if feats is None:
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
    if not FORCE:
        keep(path, out)      # (the service is slow at times: an address is asked once)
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


def wfs_parts(lat, lon):
    """the city's building model as it is now (WFS, FMZKBKMOGD, CC BY 4.0), a square of about 370 x 400 m around a
    point, in the shape of the copy's parts ([height, base, ring, ring ...], rings decoded); None when the WFS does not
    answer; the answer is kept with Overpass's"""
    path = os.path.join(CACHE, "wfs-bkm-" + hashlib.sha1(f"{lat:.4f},{lon:.4f}".encode()).hexdigest()[:20] + ".json")
    if not FORCE and os.path.exists(path):
        feats = json.load(open(path))
    else:
        q = (f"service=WFS&request=GetFeature&version=1.1.0&typeName=ogdwien:FMZKBKMOGD&srsName=EPSG:4326&outputFormat=json"
             f"&bbox={lon - 0.0025:.6f},{lat - 0.0018:.6f},{lon + 0.0025:.6f},{lat + 0.0018:.6f},EPSG:4326")
        try:
            feats = json.load(urllib.request.urlopen(urllib.request.Request(f"{WFS}?{q}", headers=UA), timeout=120))["features"]
        except Exception as e:
            print("wfs:", e, flush=True)
            return None
        keep(path, feats)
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
    return parts


def model_wfs(lat, lon):
    """the model's parts at a point (parts_at) as it is now: asked where the copy lags behind (the newest houses)"""
    parts = wfs_parts(lat, lon)
    if parts is None:
        return None
    found = parts_at(parts, lat, lon)
    if not found:
        low = [part[0] for part in parts if part[1] == 0 and in_ring(lon, lat, part[2])]
        if low:
            print(f"  the city's model has only {max(low):.1f} m at the point (a site under construction)", flush=True)
    return found


def floor_area(rings_list, lat, lon):
    """the floor area in m2 of footprints ([outer, hole ...] each) as the city's model has them: every part of the model
    by the share of its area that lies in a footprint (a grid of 8 x 8 over the part), times its storeys (3.1 m each);
    (floor area, the footprint's area the model covers, the footprint's area)"""
    parts = wfs_parts(lat, lon) or []
    area = sum(sqm(r[0]) for r in rings_list)
    xs, ys = [q[0] for r in rings_list for q in r[0]], [q[1] for r in rings_list for q in r[0]]
    X0, X1, Y0, Y1 = min(xs), max(xs), min(ys), max(ys)

    def inside(x, y):
        return any(in_ring(x, y, r[0]) and not any(in_ring(x, y, h) for h in r[1:]) for r in rings_list)
    covered = floor = 0
    n = 8
    for part in parts:
        h, base, *prings = part
        if base > 0 or h < 3:
            continue
        ring = prings[0]
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        if x1 < X0 or x0 > X1 or y1 < Y0 or y0 > Y1:
            continue
        hit = tot = 0
        for i in range(n):
            for j in range(n):
                x, y = x0 + (x1 - x0) * (i + 0.5) / n, y0 + (y1 - y0) * (j + 0.5) / n
                if in_ring(x, y, ring):
                    tot += 1
                    if inside(x, y):
                        hit += 1
        if tot and hit:
            share = hit / tot
            covered += sqm(ring) * share
            floor += sqm(ring) * share * max(1, round(h / 3.1))
    return floor, covered, area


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


def wikipedia_rows(force=None):
    """Wikipedia's "Liste der Wiener Gemeindebauten/<Bezirk>" (CC BY-SA 4.0): every row as (Bezirk, name, address, years,
    flats); the pages are kept a week. None when Wikipedia does not answer and nothing is kept"""
    force = FORCE if force is None else force
    api = "https://de.wikipedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "list": "prefixsearch", "pssearch": "Liste der Wiener Gemeindebauten", "pslimit": 50, "format": "json", "formatversion": 2})
    titles = None
    path = os.path.join(CACHE, "wiki-titles.json")
    if not force and (kept(path) or {}).get("time", 0) > time.time() - 7 * 86400:
        titles = kept(path)["titles"]
    if titles is None:
        for attempt in range(6):
            try:
                titles = [p["title"] for p in json.load(urllib.request.urlopen(urllib.request.Request(api, headers=WIKI_UA), timeout=60))["query"]["prefixsearch"]]
                break
            except Exception as e:
                print("wikipedia:", e, flush=True)
                time.sleep(10 * (attempt + 1))
        if titles is None:
            return None
        keep(path, {"time": time.time(), "titles": titles})
    rows = []
    for t in titles:
        if "/" not in t:
            continue
        path = os.path.join(CACHE, "wiki-" + re.sub(r"\W+", "_", t.split("/")[1]) + ".json")
        page = kept(path)
        if force or not page or page.get("time", 0) < time.time() - 7 * 86400:
            u = "https://de.wikipedia.org/w/api.php?" + urllib.parse.urlencode({"action": "parse", "page": t, "prop": "wikitext", "format": "json", "formatversion": 2, "maxlag": 5})
            for attempt in range(8):
                try:
                    wt = json.load(urllib.request.urlopen(urllib.request.Request(u, headers=WIKI_UA), timeout=60))["parse"]["wikitext"]
                    page = {"time": time.time(), "wikitext": wt}
                    keep(path, page)
                    time.sleep(4)
                    break
                except Exception as e:
                    print("wikipedia:", t, e, flush=True)
                    time.sleep(15)
        if not page:
            continue
        for b in re.split(r"\{\{Gemeindebau Wien Tabellenzeile", page["wikitext"])[1:]:
            g = lambda k: (re.search(r"\|" + k + r"\s*=([^\n|]*)", b) or [None, ""])[1]
            rows.append((t.split("/")[1], plain(g("Name")), plain(g("Adresse")), plain(g("Baujahr")), plain(g("Wohnungen"))))
    return rows


def plain(s):
    """a table cell's text: no comment, reference, link or template, one line"""
    s = s or ""
    s = re.sub(r"<!--.*?-->|<ref[^>]*>.*?</ref>|<ref[^/]*/>", " ", s, flags=re.S)
    s = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]", r"\1", s).replace("[[", "")
    s = re.sub(r"\{\{[^}]*\}\}", " ", s).replace("(Wien)", "").replace("\u2019", "").replace("'", "").replace("\u2013", "-")
    s = re.sub(r"\s+", " ", s).strip()
    return re.sub(r"(?i)^Wohnhausanlage\s+", "", s)


# ---------- the two doors: looking ----------
@functools.lru_cache(maxsize=1)
def city_list():
    """the city's Anlagen (its raw list) as tuples (name, year, flats, Bezirk, outer ring, box)"""
    out = []
    if os.path.exists(OGD):
        for f in json.load(open(OGD))["features"]:
            p, g = f["properties"], f["geometry"]
            for poly in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
                xs, ys = [q[0] for q in poly[0]], [q[1] for q in poly[0]]
                out.append((p["HOFNAME"] or p["ADRESSE"], p["BAUJAHR"], p["WOHNUNGSANZAHL"], int(p["BEZIRK"]), poly[0], (min(xs), min(ys), max(xs), max(ys))))
    return out


def city_anlage_at(lon, lat):
    """the Anlage of the city's list whose footprint holds a point, as (name, year, flats), or None"""
    return next((o[:3] for o in city_list() if o[5][0] <= lon <= o[5][2] and o[5][1] <= lat <= o[5][3] and in_ring(lon, lat, o[4])), None)


@functools.lru_cache(maxsize=1)
def built():
    """what scripts/build.py wrote: {"a": rows, "p": parts, "w": {number of Wiener Wohnen's object: row}}"""
    return json.load(open(DATA)) if os.path.exists(DATA) else {"a": [], "p": [], "w": {}}


@functools.lru_cache(maxsize=1)
def fetched():
    """what the fetch of the other lists wrote, by address"""
    return {f["properties"]["ADRESSE"]: f for f in json.load(open(NEU))["features"]} if os.path.exists(NEU) else {}


@functools.lru_cache(maxsize=1)
def edits():
    """the corrections by hand (data/wien/gemeindebauten.edits.json): add, exclude, edit — each with reason, source, date"""
    path = os.path.join(ROOT, "data", "wien", "gemeindebauten.edits.json")
    return json.load(open(path)) if os.path.exists(path) else {"add": [], "exclude": [], "edit": []}


@functools.lru_cache(maxsize=1)
def ww_by_key():
    """Wiener Wohnen's objects by the keys of their addresses and names"""
    by = {}
    for w in ww_objects() or []:
        for a in [w["addr"], w["name"]] + w["others"]:
            if (k := addr_key(a)):
                by.setdefault(k, w)
    return by


class Place:
    """one place in Wien — an address, or a point — and everything the sources know about it. `report()` says it in
    words, `plan()` draws it; the attributes are the facts"""

    def __init__(self, address=None, lat=None, lon=None, radius=150):
        self.address, self.radius = address, radius
        if address:
            # a name is as good as an address: Wiener Wohnen's object or the Anlage in the built data gives the address
            k = addr_key(address)
            if not (k and k[1]):
                w = ww_by_key().get(k) if k else None
                row = next((r for r in built()["a"] if r[0] and street_key(r[0]) == street_key(address)), None)
                added = next((e for e in edits().get("add", []) if e.get("name") and street_key(e["name"]) == street_key(address)), None)
                address = (w["addr"] if w else None) or (added["address"] if added else None) or (row[5] if row and len(row) > 5 else None) or (row[1] if row else None) or address
            self.points = []
            seen = set()
            for a in spellings(address):
                for la, lo, label in city(a) or []:
                    if (round(la, 6), round(lo, 6)) not in seen:
                        seen.add((round(la, 6), round(lo, 6)))
                        self.points.append((la, lo, label))
            if not self.points and lat is None:
                raise ValueError(f"the register does not know {address}")
        else:
            self.points = [(lat, lon, f"{lat:.5f},{lon:.5f}")]
        self.lat = sum(p[0] for p in self.points) / len(self.points)
        self.lon = sum(p[1] for p in self.points) / len(self.points)

    @property
    def object(self):
        """Wiener Wohnen's object at the address (its number, name, addresses, year, flats), or None"""
        k = addr_key(self.address) if self.address else None
        return ww_by_key().get(k) if k else None

    @property
    def anlage(self):
        """the Anlage in the built data: its row, name, address, Bezirk, year, flats, and for one of the other lists its
        height, source, status, part-flag and number; or None"""
        k = addr_key(self.address) if self.address else None
        names = {street_key(self.address)} if self.address else set()
        for i, r in enumerate(built()["a"]):
            keys = {addr_key(s) for s in (r[1], r[0], r[5] if len(r) > 5 else "")} - {None}
            if (k and k in keys) or (r[0] and street_key(r[0]) in names):
                out = {"row": i, "name": r[0], "addr": r[1], "bezirk": r[2], "year": r[3], "flats": r[4], "ww": next((n for n, v in built()["w"].items() if v == i), None)}
                if len(r) > 7:
                    out.update(height=r[7], source=r[8], status=("fertig", "in Bau", "geplant")[r[9]], part=bool(len(r) > 10 and r[10]))
                return out
        return None

    @property
    def in_city_list(self):
        """the Anlage of the city's list whose footprint holds a register point, or None"""
        return next((x for x in (city_anlage_at(lo, la) for la, lo, _ in self.points) if x), None)

    @property
    def fetch_output(self):
        """the feature the fetch wrote for the address, or None"""
        return fetched().get(self.address) if self.address else None

    def _elements(self, radius):
        d = osm_around(self.points, self.lat, self.lon, radius) if len(self.points) > 1 else osm_api(self.lat, self.lon, radius)
        return with_members(d["elements"]) if d else []

    def houses(self, radius=None, min_area=25):
        """OpenStreetMap's buildings within the radius, the nearest first: id, type, levels, height, area, address, name,
        kind (the building tag), construction (a site), distance, rings"""
        radius = radius or self.radius
        out = []
        for e in self._elements(radius):
            if e["type"] == "node":
                continue
            t = e.get("tags", {})
            if "building" not in t and t.get("landuse") != "construction":
                continue
            polys = rings_of(e)
            if not polys:
                continue
            area = sum(sqm(p[0]) for p in polys)
            dist = min(metres((self.lon, self.lat), p) for p in polys[0][0])
            if dist > radius or area < min_area:
                continue
            out.append({"id": e["id"], "type": e["type"], "levels": t.get("building:levels"), "height": height_of(t), "area": area,
                        "address": (t.get("addr:street", "") + " " + t.get("addr:housenumber", "")).strip(), "name": t.get("name", ""),
                        "kind": t.get("building", "landuse=construction"), "site": t.get("landuse") == "construction", "distance": dist, "rings": polys})
        return sorted(out, key=lambda h: h["distance"])

    def model(self, near=0):
        """the building model's parts at the place: height, area, storeys, rings; with near > 0 the nearest within that
        many metres when none holds a point"""
        parts = []
        for part in wfs_parts(self.lat, self.lon) or []:
            h, base, *prings = part
            if base > 0 or h < 2 or not prings:
                continue
            inside = any(in_ring(lo, la, prings[0]) for la, lo, _ in self.points)
            d = min(metres((self.lon, self.lat), p) for p in prings[0])
            if inside or (near and d <= near):
                parts.append({"height": h, "area": sqm(prings[0]), "storeys": max(1, round(h / 3.1)), "rings": prings, "distance": 0 if inside else d})
        return sorted(parts, key=lambda p: (p["distance"], -p["area"]))

    def plan(self, out, half=130):
        """a plan of the place as a PNG: houses blue (id, storeys, height), the model grey with its height, the city's
        list orange, our footprint red, register points purple"""
        from PIL import Image, ImageDraw
        f = self.fetch_output
        fp = [poly[0] for poly in f["geometry"]["coordinates"]] if f and f["geometry"]["type"] == "MultiPolygon" else [[(lo, la), (lo, la)] for la, lo, _ in self.points]
        cx = sum(q[0] for r in fp for q in r) / sum(len(r) for r in fp)
        cy = sum(q[1] for r in fp for q in r) / sum(len(r) for r in fp)
        W = 1000
        mpp = 2 * half / W
        px = lambda x, y: (W / 2 + (x - cx) * 74000 / mpp, W / 2 - (y - cy) * 111000 / mpp)
        img = Image.new("RGB", (W, W), "white")
        d = ImageDraw.Draw(img)
        for part in wfs_parts(cy, cx) or []:
            h, base, *prings = part
            if base > 0 or h < 2 or not prings:
                continue
            ring = [px(*q) for q in prings[0]]
            d.polygon(ring, fill=(236, 236, 236), outline=(150, 150, 150))
            c = ring[len(ring) // 2]
            d.text((c[0] - 8, c[1] - 5), f"{h:.0f}", fill=(90, 90, 90))
        for o in city_list():
            if abs(o[5][0] + o[5][2] - 2 * cx) * 37000 > half * 1.5:
                continue
            d.polygon([px(*q) for q in o[4]], outline=(230, 140, 0), width=2)
            c = px(*o[4][len(o[4]) // 2])
            d.text((c[0] - 10, c[1] + 6), f"{o[0][:14]} {o[1]}", fill=(200, 110, 0))
        ours = {tuple(map(tuple, r)) for r in fp}
        houses = self.houses(half + 60, min_area=40)
        for n, h in enumerate(houses):   # (the 40 nearest and every one with an address carry their words: more would overlap)
            ring = [px(*q) for q in h["rings"][0][0]]
            mine = any(tuple(map(tuple, p[0])) in ours for p in h["rings"])
            d.polygon(ring, outline=(220, 0, 0) if mine else (0, 90, 200), width=3 if mine else 2)
            if n < 40 or h["address"]:
                d.text((min(q[0] for q in ring), max(min(q[1] for q in ring) - 22, 0)), f"{str(h['id'])[-6:]} L{h['levels'] or '-'} {h['height'] or ''} {h['address'].split(' ')[-1]}", fill=(200, 0, 0) if mine else (0, 60, 160))
        for la, lo, _ in self.points:
            x, y = px(lo, la)
            d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(160, 0, 160))
        d.line([(20, W - 20), (20 + 50 / mpp, W - 20)], fill="black", width=3)
        d.text((22, W - 40), "50 m", fill="black")
        d.text((20, 20), f"{self.address or self.points[0][2]}: blau OSM (id, Geschoße, Höhe, Hausnummer), grau Modell (Höhe), orange Stadt-Liste, rot unsere Fläche, lila Adresspunkte", fill="black")
        img.save(out)
        return out

    def report(self, houses=40):
        L = []
        L.append(f"=== {self.address or self.points[0][2]}")
        L.append(f"Adressservice der Stadt: {len(self.points)} Punkt(e)")
        for la, lo, label in self.points[:12]:
            o = city_anlage_at(lo, la)
            L.append(f"   {label:40s} {la:.5f},{lo:.5f}" + (f"   in der Anlage der Stadt: {o[0]} ({o[1]})" if o else ""))
        if len(self.points) > 12:
            L.append(f"   ... {len(self.points) - 12} weitere")
        w = self.object
        if w:
            L.append(f"Wohnen in Wien: Objekt {w['id']} | {w['name']} | {w['addr']} | {w['year'] or '–'} | {w['flats']} WH | weitere Adressen: {w['others'][:4]}")
        r = self.anlage
        if r:
            more = f", Höhe {r['height']}, Quelle {r['source']}, Status {r['status']}" + (", Teil des Gebäudes" if r.get("part") else "") if "height" in r else ", Stadt-Liste"
            L.append(f"unsere Daten: Zeile {r['row']} | {r['name']} | {r['addr']} | {r['bezirk']}. Bezirk | {r['year']} | {r['flats']} WH{more} | WW {r['ww'] or '–'}")
        f = self.fetch_output
        if f:
            p, g = f["properties"], f["geometry"]
            L.append(f"Fetch-Ausgabe: {g['type']} {len(g['coordinates']) if g['type'] == 'MultiPolygon' else 0} Teil(e), Quelle {p['QUELLE']}, Status {p['STATUS']}, Höhe {p['HOEHE']}, WW {p.get('WW', '–')}")
        L.append(f"OpenStreetMap rundum (bis {self.radius:.0f} m):")
        for h in self.houses()[:houses]:
            L.append(f"   {h['distance']:4.0f} m  {h['type'][:3]} {h['id']:>11d}  {h['area']:6.0f} m²  h={h['height']:5.1f}  {h['kind'][:22]:22s} L{h['levels'] or '?':>4s}  {h['address'][:28]:28s} {h['name'][:30]}")
        m = self.model()
        L.append("Baukörpermodell der Stadt am Punkt: " + (", ".join(f"{p['area']:.0f} m² {p['height']:.1f} m" for p in m[:8]) or "kein Gebäude"))
        return "\n".join(L)


class Lists:
    """the three lists — the city's, Wiener Wohnen's, Wikipedia's — and whether the map has them"""

    @staticmethod
    def city():
        return json.load(open(OGD))["features"] if os.path.exists(OGD) else []

    @staticmethod
    def wohnen_in_wien():
        return ww_objects() or []

    @staticmethod
    def wikipedia():
        return wikipedia_rows() or []

    @staticmethod
    def coverage():
        """are they all on the map? A row of a list is on the map when an Anlage's name, address or lookup address has
        its street and numbers, or its name, or its street and one of its numbers (a row of a bigger Anlage under the
        main address), or a street written much the same way with the same numbers; Wiener Wohnen's also by its number.
        Returns {"map": n, "ww": {"total", "on_map", "missing": [...]}, "wiki": {...}}"""
        rows = []
        for i, r in enumerate(built()["a"]):
            keys = {addr_key(s) for s in (r[1], r[0], r[5] if len(r) > 5 else "")} - {None}
            rows.append({"i": i, "name": r[0], "keys": keys, "streets": {k[0] for k in keys}, "numbers": {n for k in keys for n in k[1]}})
        w = built()["w"]
        all_streets = collections.defaultdict(set)
        for r in rows:
            for s in r["streets"]:
                all_streets[s] |= r["numbers"]

        def how(keys, name, ww_id):
            if ww_id and ww_id in w:
                return "number"
            for k in keys:
                if any(k in r["keys"] for r in rows):
                    return "address"
            for k in keys:
                if any(k[0] in r["streets"] and k[1] & r["numbers"] for r in rows):
                    return "street+number"
                if any(k[1] & all_streets[s] for s in difflib.get_close_matches(k[0], list(all_streets), n=1, cutoff=0.85)):
                    return "street alike"
            nk = street_key(name)
            if nk and any(nk == street_key(r["name"]) for r in rows):
                return "name"
            return None

        out = {"map": len(built()["a"]), "city_rows": len(Lists.city())}
        ww = Lists.wohnen_in_wien()
        missing = [x for x in ww if not how({addr_key(s) for s in [x["addr"], x["name"]] + x["others"]} - {None}, x["name"], x["id"])]
        out["ww"] = {"total": len(ww), "on_map": len(ww) - len(missing), "by_number": len(w), "missing": missing, "flats_missing": sum(x["flats"] for x in missing)}
        wiki = Lists.wikipedia()
        missing = [row for row in wiki if row[2] and not how({addr_key(row[2]), addr_key(row[1])} - {None}, row[1], None)]
        out["wiki"] = {"total": len(wiki), "on_map": len(wiki) - len(missing), "missing": missing}
        return out

    @staticmethod
    def report():
        c = Lists.coverage()
        L = [f"Die Karte: {c['map']} Anlagen; die Stadt-Liste: {c['city_rows']} Zeilen (alle auf der Karte, es ist ihre Quelle)."]
        L.append(f"Wiener Wohnen: {c['ww']['total']} Objekte mit Adresse, {c['ww']['on_map']} auf der Karte ({c['ww']['by_number']} über ihre Nummer). Nicht zuordenbar: {len(c['ww']['missing'])}, {c['ww']['flats_missing']} Wohnungen:")
        L += [f"   {x['year'] or '–':>4} {x['flats']:>5} WH  {x['name'][:40]:40s} {x['addr'][:36]}  (Objekt {x['id']})" for x in sorted(c["ww"]["missing"], key=lambda x: -x["flats"])]
        if c["wiki"]["total"]:
            L.append(f"\nWikipedia: {c['wiki']['total']} Zeilen, {c['wiki']['on_map']} auf der Karte. Nicht zuordenbar: {len(c['wiki']['missing'])}:")
            L += [f"   [{m[0]:17s}] {m[2][:40]:40s} | {m[1][:30]:30s} | {m[3][:11]} | {m[4]}" for m in sorted(c["wiki"]["missing"])]
        return "\n".join(L)


def summary():
    """the built data in numbers: Anlagen by status, parts, numbers of Wiener Wohnen's objects, the sources of the rows
    from the other lists, the file's size"""
    d = built()
    a = d["a"]
    st = collections.Counter((r[9] if len(r) > 9 else 0) for r in a)
    return {"anlagen": len(a), "fertig": st[0], "in Bau": st[1], "geplant": st[2], "parts": len(d["p"]), "ww": len(d.get("w", {})),
            "sources": dict(collections.Counter(r[8] for r in a if len(r) > 8)), "kb": os.path.getsize(DATA) // 1024 if os.path.exists(DATA) else 0}
