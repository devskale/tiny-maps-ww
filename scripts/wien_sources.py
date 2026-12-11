#!/usr/bin/env python3
"""Wien's open sources for the Gemeindebauten (and anything else at an address in Wien): the city's address register,
OpenStreetMap around a point, the city's building model, Wiener Wohnen's list of its objects, and the geometry and
address words they are read with. Every answer from a server is kept under data/wien/overpass-cache (written in one
piece): a run asks each address, square and model cell once. CC BY 4.0 (Stadt Wien), ODbL (OpenStreetMap),
CC BY 3.0 AT (Wiener Wohnen). Used by scripts/fetch_gembauten_neu.py and scripts/gb_tool.py.
"""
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
OVERPASS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter",   # a mirror that answers while the main instance
             "https://overpass-api.de/api/interpreter",                    # is under load (it answers 502 for minutes)
             "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
OSM_API = "https://api.openstreetmap.org/api/0.6/map"                 # OpenStreetMap's own API, a square at a time (osm_api)
OSM_FIRST = os.environ.get("OSM_FIRST") == "1"   # OpenStreetMap's API before Overpass: a run over many addresses while Overpass fails
GEOCODER = os.environ.get("GEOCODER_URL", "http://127.0.0.1:8789").rstrip("/")   # Tachyon, docs/geocoder.md
UA = {"User-Agent": "Mozilla/5.0 (compatible; tiny-maps-build/1.0)"}    # the WFS answers 500 to a User-Agent that is not a browser's
FORCE = False   # ask every server again although the answer is kept (scripts set it from --force)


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


