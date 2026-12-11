#!/usr/bin/env python3
"""Turn the raw downloads in data/ into the small files the page loads.

data/<slug>/*.osm.json (scripts/fetch_city.py, fetch_extra.py, fetch_churches.py) -> site/data/<slug>/
data/at/*.osm.json (scripts/fetch_austria.py) -> site/data/at/ (all Austria in cells)
data/wien/districts.ogd.json, wl-haltestellen.csv (Stadt Wien, Wiener Linien) -> Wien's Bezirke and stop numbers
data/bus/*.osm.json (scripts/fetch_bus.py) -> the bus stops, with the lines that call there
data/at/extra-taxi.osm.json, data/<slug>/taxi.osm.json (scripts/fetch_taxi.py) -> the taxi ranks
Lucide icons + own -> site/icons.js
"""
import json
import math
import os
import re
import sys
sys.setrecursionlimit(100000)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
OUT = os.path.join(ROOT, "site", "data")
LUCIDE = sys.argv[1] if len(sys.argv) > 1 else None
ONLY = sys.argv[2:]  # optional city slugs to build; default all

# Each city: its subdomain, the OSM boundary relation, where the camera starts, how districts are named.
CITIES = [
    {"slug": "wien", "host": "vienna", "name": "Wien", "rel": 109166, "start": [16.3465, 48.1815], "zoom": 14.3,   # over the Reumannplatz's big Anlagen, in 3D: Wiener Wohnen's map opens where its houses are
     "districts": "wien-ogd", "areaWord": "Bezirk", "lines": ["subway"]},
    {"slug": "graz", "host": "graz", "name": "Graz", "rel": 34719, "start": [15.43845, 47.07067], "zoom": 15.6,
     "districts": "osm", "areaWord": "Bezirk", "lines": ["tram"]},
    {"slug": "linz", "host": "linz", "name": "Linz", "rel": 86708, "start": [14.28635, 48.30587], "zoom": 15.6,
     "districts": "osm", "areaWord": "Stadtteil", "lines": ["tram"]},
    {"slug": "salzburg", "host": "salzburg", "name": "Salzburg", "rel": 86538, "start": [13.04395, 47.79941], "zoom": 15.7,
     "districts": "osm", "areaWord": "Stadtteil", "lines": ["trolleybus"]},
    {"slug": "innsbruck", "host": "innsbruck", "name": "Innsbruck", "rel": 4835169, "start": [11.39365, 47.26857], "zoom": 15.7,
     "districts": "osm", "areaWord": "Stadtteil", "lines": ["tram"]},
    {"slug": "klagenfurt", "host": "klagenfurt", "name": "Klagenfurt", "rel": 105870, "start": [14.30797, 46.62386], "zoom": 15.7,
     "districts": "osm", "areaWord": "Bezirk", "lines": []},
    {"slug": "stpoelten", "host": "stpoelten", "name": "St. Pölten", "rel": 134351, "start": [15.62533, 48.20409], "zoom": 15.8,
     "districts": "osm", "areaWord": "Stadtteil", "lines": []},
    {"slug": "bregenz", "host": "bregenz", "name": "Bregenz", "rel": 75073, "start": [9.74710, 47.50310], "zoom": 15.8,
     "districts": "osm", "areaWord": "Stadtteil", "lines": []},
    {"slug": "eisenstadt", "host": "eisenstadt", "name": "Eisenstadt", "rel": 79747, "start": [16.52490, 47.84590], "zoom": 15.8,
     "districts": "osm", "areaWord": "Stadtteil", "lines": []},
]
CITY = CITIES[0]
# All of Austria: blips straight from the map tiles, no baked data, no street graph.
AUSTRIA = {"slug": "oesterreich", "host": "maps", "name": "Österreich", "start": [13.35, 47.7], "zoom": 7.1,
           "areaWord": "Ort", "bounds": [[7.6, 45.4], [19.0, 50.0]], "mode": "tiles"}
# The whole world (world.nenaj.at): blips straight from the map tiles, no island, no own data.
WORLD = {"slug": "welt", "host": "world", "name": "Welt", "start": [12.0, 30.0], "zoom": 1.9, "areaWord": "Ort",
         "bounds": [[-180, -85], [180, 85]], "mode": "world"}


def use_city(c):
    global DATA, OUT, CITY
    CITY = c
    DATA = os.path.join(ROOT, "data", c["slug"])
    OUT = os.path.join(ROOT, "site", "data", c["slug"])
    os.makedirs(OUT, exist_ok=True)

# key, label, icon, group. Order is the legend order and the draw priority.
GROUPS = ["Wahrzeichen und Öffis", "Essen", "Ausgehen und Kultur", "Einkaufen", "Unterwegs", "Freizeit"]
CATS = [
    ("sehenswert", "Sehenswürdigkeiten", "star", 0),
    ("aussicht", "Aussichtspunkte", "binoculars", 0),
    ("ubahn", "U-Bahn", "U", 0),
    ("fernbahnhof", "Fernbahnhöfe", "F", 0),
    ("bahnhof", "S-Bahn, Bahnhöfe", "S", 0),
    ("tram", "Straßenbahn", "tram-front", 0),
    ("bus", "Bus", "bus-front", 0),
    ("flughafen", "Flughäfen", "A", 0),
    ("taxi", "Taxistandplätze", "car-taxi-front", 0),
    ("restaurant", "Restaurants", "utensils", 1),
    ("wirtshaus", "Wirtshäuser", "soup", 1),
    ("kaffeehaus", "Kaffeehäuser", "coffee", 1),
    ("heuriger", "Heurige", "grape", 1),
    ("wuerstel", "Würstelstände", "wurst", 1),
    ("kebab", "Kebab", "kebab", 1),
    ("pizza", "Pizza", "pizza", 1),
    ("fastfood", "Fast Food", "hamburger", 1),
    ("eis", "Eissalons", "ice-cream-cone", 1),
    ("baeckerei", "Bäckereien", "croissant", 1),
    ("vegan", "Vegan", "vegan", 1),
    ("vegetarisch", "Vegetarisch", "leaf", 1),
    ("koscher", "Koscher", "utensils-crossed", 1),
    ("halal", "Halal", "utensils-crossed", 1),
    ("bar", "Bars und Pubs", "beer", 2),
    ("club", "Clubs", "martini", 2),
    ("theater", "Theater und Oper", "drama", 2),
    ("kino", "Kinos", "clapperboard", 2),
    ("museum", "Museen", "landmark", 2),
    ("bibliothek", "Bibliotheken", "library", 2),
    ("kirche", "Gotteshäuser", "church", 2),
    ("markt", "Märkte", "store", 3),
    ("supermarkt", "Supermärkte", "shopping-cart", 3),
    ("trafik", "Trafiken", "cigarette", 3),
    ("buch", "Buchhandlungen", "book-open", 3),
    ("mode", "Mode", "shirt", 3),
    ("friseur", "Friseure", "scissors", 3),
    ("tattoo", "Tattoo", "pen-tool", 3),
    ("hotel", "Hotels", "bed-double", 4),
    ("trinkbrunnen", "Trinkbrunnen", "droplet", 4),
    ("wc", "WCs", "toilet", 4),
    ("bankomat", "Bankomaten", "banknote", 4),
    ("apotheke", "Apotheken", "pill", 4),
    ("post", "Post", "mail", 4),
    ("citybike", "Leihräder", "bike", 4),
    ("laden", "E-Ladestationen", "plug-zap", 4),
    ("tanke", "Tankstellen", "fuel", 4),
    ("werkstatt", "Werkstätten", "spray-can", 4),
    ("waschanlage", "Waschanlagen", "droplets", 4),
    ("spital", "Spitäler", "hospital", 4),
    ("polizei", "Polizei", "shield", 4),
    ("uni", "Unis", "graduation-cap", 4),
    ("bad", "Bäder", "waves", 5),
    ("spielplatz", "Spielplätze", "baby", 5),
    ("hundezone", "Hundezonen", "dog", 5),
    ("fitness", "Fitness", "dumbbell", 5),
    ("stadion", "Stadien", "trophy", 5),
]
KEYS = [c[0] for c in CATS]
DIETS = {"vegan": "vegan", "vegetarian": "vegetarisch", "kosher": "koscher", "halal": "halal"}
WIRTS = re.compile(r"beisl|wirtshaus|gasthaus|gastwirtschaft|heuriger", re.I)


# kinds that are stops: one blip per station (not per platform), with the lines that call there
STATIONS = ("ubahn", "fernbahnhof", "bahnhof", "tram")


def category(t):
    cuisine = t.get("cuisine", "")
    amen = t.get("amenity", "")
    if t.get("aeroway") == "aerodrome":
        return "flughafen" if t.get("iata") else None
    if t.get("station") == "miniature":
        return None
    if t.get("railway") == "tram_stop":
        return "tram"
    if t.get("railway") in ("station", "halt"):
        return "ubahn" if t.get("station") == "subway" or t.get("subway") == "yes" else "bahnhof"
    if "heuriger" in cuisine or t.get("heuriger") not in (None, "no"):
        return "heuriger"
    # a kebab shop that also sells sausages is a kebab shop, a Würstelstand that also sells döner a Würstelstand: the
    # name decides when it says so, else whichever cuisine OpenStreetMap lists first (the main one, by convention)
    cs = [c.strip() for c in re.split(r"[;,]", cuisine) if c.strip()]
    name = (t.get("name") or "").lower()
    kebab_name = re.search(r"keba[bp]|d[öo]ner|d[üu]r[üu]m", name)
    wurst_name = re.search(r"w[üu]e?rstel|wurst|k[äa]sekrainer", name)
    if amen == "fast_food" and "sausage" in cs:
        if not wurst_name and (kebab_name or ("kebab" in cs and cs.index("kebab") < cs.index("sausage"))):
            return "kebab"
        return "wuerstel"
    if amen in ("fast_food", "restaurant") and ("kebab" in cs or (amen == "fast_food" and kebab_name)):
        return "kebab"
    if amen in ("fast_food", "restaurant") and "pizza" in cuisine:
        return "pizza"
    if amen in ("fast_food", "food_court"):
        return "fastfood"
    if amen == "restaurant":
        if re.search(r"austrian|regional|viennese|wiener", cuisine) or WIRTS.search(t.get("name", "")):
            return "wirtshaus"
        return "restaurant"
    tour = t.get("tourism", "")
    if tour == "attraction":
        return "sehenswert"
    if tour == "museum":
        return "museum"
    if tour == "viewpoint":
        return "aussicht"
    if tour in ("hotel", "hostel"):
        return "hotel"
    simple = {
        "cafe": "kaffeehaus", "bar": "bar", "pub": "bar", "biergarten": "bar", "nightclub": "club", "theatre": "theater",
        "cinema": "kino", "marketplace": "markt", "hospital": "spital", "police": "polizei",
        "fuel": "tanke", "public_bath": "bad", "pharmacy": "apotheke", "bicycle_rental": "citybike",
        "ice_cream": "eis", "drinking_water": "trinkbrunnen", "toilets": "wc", "atm": "bankomat",
        "library": "bibliothek", "place_of_worship": "kirche", "post_office": "post", "university": "uni",
        "charging_station": "laden", "taxi": "taxi",
    }
    if amen in simple:
        return simple[amen]
    leis = t.get("leisure", "")
    leisure = {"stadium": "stadion", "water_park": "bad", "swimming_area": "bad", "fitness_centre": "fitness",
               "playground": "spielplatz", "dog_park": "hundezone"}
    if leis in leisure:
        return leisure[leis]
    if amen == "car_wash":
        return "waschanlage"
    shop = {"tobacco": "trafik", "hairdresser": "friseur", "tattoo": "tattoo", "supermarket": "supermarkt",
            "bakery": "baeckerei", "clothes": "mode", "books": "buch", "car_repair": "werkstatt", "tyres": "werkstatt"}
    # a bus stop last: a tram stop or station the buses share stays what it is
    return shop.get(t.get("shop", "")) or ("bus" if is_bus(t) else None)


def is_bus(t):
    return t.get("highway") == "bus_stop" or (
        t.get("public_transport") in ("platform", "stop_position") and "yes" in (t.get("bus"), t.get("trolleybus")))


def details(t):
    """What the info card shows for a business: hours, address, website, phone, cuisine."""
    addr = " ".join(x for x in (t.get("addr:street", ""), t.get("addr:housenumber", "")) if x)
    if addr and t.get("addr:postcode"):
        addr += ", " + t["addr:postcode"]
    web = t.get("website") or t.get("contact:website") or ""
    phone = t.get("phone") or t.get("contact:phone") or ""
    hours = t.get("opening_hours", "")
    cuisine = t.get("cuisine", "").replace("_", " ").replace(";", ", ")
    row = [hours, addr, web, phone, cuisine, t.get("wheelchair", "")]
    # a taxi rank: who runs it and how many taxis wait there (at 9 and 10, after a station's lines, number and buses)
    if t.get("amenity") == "taxi":
        cap = t.get("capacity", "").strip()
        if t.get("operator") or cap.isdigit():
            row += ["", "", "", t.get("operator", "").strip(), cap if cap.isdigit() else ""]
    return row if any(row) else None


def ubahn_lines():
    """For each transit line, its shape, to tell which lines stop at a station."""
    try:
        fc = json.load(open(os.path.join(OUT, "lines.json")))
    except (OSError, ValueError):
        return []
    return [(f["properties"]["ref"], [p for line in f["geometry"]["coordinates"] for p in line]) for f in fc["features"]]


def wl_stops():
    """Wiener Linien stop list: name and position per DIVA number, for live departures."""
    path = os.path.join(DATA, "wl-haltestellen.csv")
    if not os.path.exists(path):
        return []
    rows = []
    for line in open(path, encoding="utf-8").read().splitlines()[1:]:
        f = line.split(";")
        try:
            rows.append((f[0], norm(f[1]), float(f[4]), float(f[5])))
        except (IndexError, ValueError):
            pass
    return rows


def norm(n):
    n = n.lower().replace("ß", "ss").replace("straße", "str").replace("strasse", "str")
    n = re.sub(r"^(wien\s+|bahnhof\s+|u-?bahn-?station\s+)", "", n)
    return re.sub(r"[^a-z0-9äöü]", "", n.replace("hauptbahnhof", "hbf").replace("bf.", "bf"))


def diva_for(name, lon, lat, stops):
    best, bd = None, 1e9
    nn = norm(name)
    for diva, sn, x, y in stops:
        d = math.hypot((x - lon) * 74000, (y - lat) * 111000)
        if d > 400:
            continue
        score = d - (300 if sn == nn else 150 if (nn and (nn in sn or sn in nn)) else 0)
        if score < bd:
            best, bd = diva, score
    return best or ""


# Stops of long-distance, high-speed and night trains (scripts/fetch_rail_air.py): a station there is a Fernbahnhof
def _long_stops():
    path = os.path.join(ROOT, "data", "fernverkehr.osm.json")
    if not os.path.exists(path):
        return []
    return [(e["lon"], e["lat"], norm(e.get("tags", {}).get("name", ""))) for e in json.load(open(path))["elements"] if "lon" in e]


LONG_STOPS = _long_stops()
LOCAL_PART = re.compile(r"\(S-Bahn\)|Autoreisezug|\w+bahn$|Quartier", re.I)


def rail_kind(c, name, lon, lat):
    """A station where long-distance trains stop (within about 250 m, or the same name within 5 km) is a Fernbahnhof."""
    # (not the narrow-gauge lines, S-Bahn halls or car-train ramps that share a long-distance station's square)
    if c != "bahnhof" or not LONG_STOPS or LOCAL_PART.search(name):
        return c
    n = norm(name)
    for x, y, sn in LONG_STOPS:
        dx, dy = abs(x - lon), abs(y - lat)
        if (dx < 0.0034 and dy < 0.0023) or (n and sn == n and dx < 0.07 and dy < 0.045):
            return "fernbahnhof"
    return c


# ---------- bus stops (scripts/fetch_bus.py): one blip per stop and place, both directions' platforms together ----------
BUS = os.path.join(ROOT, "data", "bus")
_BUS_LINES = None


def bus_elements(slug):
    path = os.path.join(BUS, slug + ".osm.json")
    if not os.path.exists(path):
        # (said loudly: a build without them would quietly take every bus stop off the map)
        print(f"WARNING bus: no data/bus/{slug}.osm.json, this build has no bus stops there (scripts/fetch_bus.py)", file=sys.stderr)
        return []
    return json.load(open(path))["elements"]


def bus_lines():
    """OSM element ("n123", "w45") -> the bus lines whose route relation has it as a stop or platform."""
    global _BUS_LINES
    if _BUS_LINES is None:
        _BUS_LINES = {}
        path = os.path.join(BUS, "routes.osm.json")
        if not os.path.exists(path):
            print("WARNING bus: no data/bus/routes.osm.json, bus stops without their lines (scripts/fetch_bus.py)", file=sys.stderr)
        for r in json.load(open(path))["elements"] if os.path.exists(path) else []:
            refs = [x.strip() for x in (r.get("tags", {}).get("ref") or "").split(";") if 0 < len(x.strip()) <= 8]
            for m in r.get("members", []):
                if m["type"] in ("node", "way") and m.get("role", "").startswith(("stop", "platform")):
                    _BUS_LINES.setdefault(m["type"][0] + str(m["ref"]), set()).update(refs)
    return _BUS_LINES


def metres(lon1, lat1, lon2, lat2):
    return math.hypot((lon2 - lon1) * 74000, (lat2 - lat1) * 111000)


# Two blips of one kind on (nearly) the same spot are mostly one place mapped twice in OpenStreetMap: a point and its
# building, a bath and the pool inside it, a playground's area and a node in it. On the map they hide each other in
# turn and a finger got the one without a name, so one stays: the named one, else the one with details, else the first.
# Places with different names both stay, and so do places of different kinds on one spot (a toilet in a park). Stations
# and bus stops are merged by their own rules, chargers are separate charging points, the diets repeat a restaurant
# on purpose. How near counts as the same spot: 15 m; a bath's grounds are larger, its unnamed pools (each basin mapped
# on its own) go into the named bath up to 150 m away, and into each other up to 60 m
STACK_SKIP = set(STATIONS) | {"bus", "laden", "vegan", "vegetarisch", "koscher", "halal"}
STACK_M = {"bad": (150, 60)}  # kind: (a named and an unnamed one, two of the same name or both unnamed)


def drop_stacked(pts):
    """The indices of the points ([kind index, lon, lat, name, detail]) that repeat a blip of the same kind beside them."""
    g = 0.0025  # grid in degrees, wider than the widest reach above (150 m)
    grid = {}
    for i, p in enumerate(pts):
        grid.setdefault((int(p[1] // g), int(p[2] // g)), []).append(i)
    gone = set()
    for i, a in enumerate(pts):
        k = KEYS[a[0]]
        if k in STACK_SKIP or i in gone:
            continue
        gx, gy = int(a[1] // g), int(a[2] // g)
        for j in sorted(j for dx in (-1, 0, 1) for dy in (-1, 0, 1) for j in grid.get((gx + dx, gy + dy), ()) if j > i):
            b = pts[j]
            if b[0] != a[0] or j in gone:
                continue
            na, nb = (a[3] or "").strip(), (b[3] or "").strip()
            if na and nb and na.casefold() != nb.casefold():
                continue
            reach = STACK_M.get(k, (15, 15))[0 if bool(na) != bool(nb) else 1]
            if metres(a[1], a[2], b[1], b[2]) > reach:
                continue
            lose = j if (na and not nb) else i if (nb and not na) else (i if a[4] < 0 <= b[4] else j)
            gone.add(lose)
            if lose == i:
                break
    return gone


def line_order(ref):
    m = re.match(r"([A-Za-z]*)(\d*)(.*)", ref)
    return (m.group(1), int(m.group(2)) if m.group(2) else 0, m.group(3))


def bus_stops(elements):
    """The named bus stops among elements, clustered: the platforms and stop positions with one name within about
    180 m make one stop, at their middle, with every line that calls at any of them."""
    lines = bus_lines()
    seen, groups = set(), {}
    for e in elements:
        oid = e["type"][0] + str(e["id"])
        t = e.get("tags", {})
        if oid in seen or category(t) != "bus":
            continue
        seen.add(oid)
        name = (t.get("name") or "").strip()
        lon = e.get("lon", e.get("center", {}).get("lon"))
        lat = e.get("lat", e.get("center", {}).get("lat"))
        if not name or lon is None:
            continue
        groups.setdefault(norm(name), []).append((name, lon, lat, oid, t.get("public_transport") == "platform"))
    out = []
    for pts in groups.values():
        clusters = []
        for name, lon, lat, oid, platform in pts:
            for c in clusters:
                if metres(c["x"] / c["n"], c["y"] / c["n"], lon, lat) < 180:
                    break
            else:
                c = {"x": 0.0, "y": 0.0, "n": 0, "names": {}, "oid": None, "plat": False, "lines": set()}
                clusters.append(c)
            c["x"] += lon
            c["y"] += lat
            c["n"] += 1
            c["names"][name] = c["names"].get(name, 0) + 1
            if c["oid"] is None or (platform and not c["plat"]):  # the OSM element behind it: a platform if any
                c["oid"], c["plat"] = oid, platform
            c["lines"] |= lines.get(oid, set())
        for c in clusters:
            out.append({"name": max(c["names"], key=c["names"].get), "lon": c["x"] / c["n"], "lat": c["y"] / c["n"],
                        "oid": c["oid"], "lines": " ".join(sorted(c["lines"], key=line_order))})
    out.sort(key=lambda b: (b["lon"], b["lat"]))
    return out


def same_stop(a, b):
    return a == b or (min(len(a), len(b)) >= 4 and (a in b or b in a))


def station_index(stations):
    """stations: (kind, name, lon, lat, detail row) -> a grid of about 1 km to find the one a bus stop belongs to."""
    grid = {}
    for s in stations:
        grid.setdefault((math.floor(s[2] * 100), math.floor(s[3] * 100)), []).append((norm(s[1]),) + tuple(s))
    return grid


def bus_station(grid, b):
    """The station a bus stop is part of: a tram stop of the same name within 250 m (outside Wien too), or a U-Bahn or
    railway station whose departures (Wien's live board) list its buses anyway."""
    nn, gx, gy = norm(b["name"]), math.floor(b["lon"] * 100), math.floor(b["lat"] * 100)
    best, bd = None, 250
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for sn, kind, name, lon, lat, row in grid.get((gx + dx, gy + dy), []):
                if kind != "tram" and not (row and row[7]):
                    continue
                d = metres(lon, lat, b["lon"], b["lat"])
                if d < bd and same_stop(sn, nn):
                    best, bd = (kind, lon, lat, row), d
    return best


def placed_buses(elements, stations):
    """The bus stops, each with the station it is part of (b["st"]: kind, lon, lat, detail row) or None. One at a
    station stands on the station's spot, so it is one blip while both kinds are shown; a tram stop's card lists the
    buses too."""
    grid, out, at = station_index(stations), [], {}
    for b in bus_stops(elements):
        st = b["st"] = bus_station(grid, b)
        if st:
            if (st[1], st[2]) in at:  # (two groups of one name at one station: one blip with all their lines)
                prev = at[(st[1], st[2])]
                prev["lines"] = " ".join(sorted(set(prev["lines"].split()) | set(b["lines"].split()), key=line_order))
                continue
            at[(st[1], st[2])] = b
            b["lon"], b["lat"] = st[1], st[2]
        out.append(b)
    for b in out:
        if b["st"] and b["st"][0] == "tram":
            add_bus_lines(b["st"][3], b)
    return out


def bus_diva(name, lon, lat, stops):
    """A Wien bus stop's DIVA number only for a stop of its own name: the nearest other stop's board would mislead."""
    nn, best, bd = norm(name), "", 400
    for diva, sn, x, y in stops:
        d = metres(x, y, lon, lat)
        if d < bd and same_stop(sn, nn):
            best, bd = diva, d
    return best


def bus_row(b, diva):
    """A bus stop's detail row: no hours or address, the lines (at index 8, so a card draws them as buses) and the stop
    number for live departures; none at all when there is neither."""
    return ["", "", "", "", "", "", "", diva, b["lines"]] if (diva or b["lines"]) else None


def add_bus_lines(row, b):
    """A tram stop the buses share lists their lines too (index 8), so its card shows both."""
    if not b["lines"] or row is None:
        return
    while len(row) < 9:
        row.append("")
    have = set(row[8].split())
    row[8] = " ".join(sorted(have | set(b["lines"].split()), key=line_order))


def taxi_elements(path):
    """The taxi ranks (scripts/fetch_taxi.py): data/at/extra-taxi.osm.json for Austria, data/<slug>/taxi.osm.json per city."""
    if not os.path.exists(path):
        # (said loudly, as for the bus stops: a build without them would quietly take every taxi rank off the map)
        print(f"WARNING taxi: no {os.path.relpath(path, ROOT)}, this build has no taxi ranks there (scripts/fetch_taxi.py)", file=sys.stderr)
        return []
    return json.load(open(path))["elements"]


def pois():
    elements = json.load(open(os.path.join(DATA, "pois.osm.json")))["elements"]
    extra = os.path.join(DATA, "extra.osm.json")  # kinds added later (scripts/fetch_extra.py)
    if os.path.exists(extra):
        elements += json.load(open(extra))["elements"]
    elements += bus_elements(CITY["slug"])
    elements += taxi_elements(os.path.join(DATA, "taxi.osm.json"))
    lines = ubahn_lines()
    stops = wl_stops()
    pts, seen, det, det_idx, stations = [], set(), [], {}, []
    for e in elements:
        t = e.get("tags", {})
        lon = e.get("lon", e.get("center", {}).get("lon"))
        lat = e.get("lat", e.get("center", {}).get("lat"))
        if lon is None:
            continue
        name = (t.get("name") or t.get("brand") or "").strip()
        cats = [rail_kind(category(t), name, lon, lat)] + [DIETS[k] for k in DIETS if t.get("diet:" + k) in ("yes", "only")]
        for c in cats:
            if not c or c == "bus":  # (bus stops come together below)
                continue
            if c in STATIONS:
                if not name:
                    continue
                name = re.sub(r"^(U-Bahn-Station|U-Bahnstation)\s+", "", name)
                key = (c, name)  # one blip per station, not one per platform node
            else:
                key = (c, e["type"], e["id"])
            if key in seen:
                continue
            seen.add(key)
            d = -1
            info = details(t)
            if c in STATIONS:
                near = sorted({ref for ref, ps in lines
                               if any(abs(x - lon) < 0.0012 and abs(y - lat) < 0.0008 for x, y in ps)})
                diva = diva_for(name, lon, lat, stops) if stops else ""
                info = (info or ["", "", "", "", "", ""]) + [" ".join(near), diva]
            if info:
                oid = (e["type"], e["id"], c in STATIONS)
                if oid not in det_idx:
                    det_idx[oid] = len(det)
                    det.append(info)
                d = det_idx[oid]
            pts.append([KEYS.index(c), round(lon, 5), round(lat, 5), name, d])
            if c in STATIONS:
                stations.append((c, name, lon, lat, det[d]))
    for b in placed_buses(elements, stations):
        st = b["st"]
        row = bus_row(b, (st[3][7] if st and st[3][7] else bus_diva(b["name"], b["lon"], b["lat"], stops)) if stops else "")
        d = -1
        if row:
            d = len(det)
            det.append(row)
        pts.append([KEYS.index("bus"), round(b["lon"], 5), round(b["lat"], 5), b["name"], d])
    gone = drop_stacked(pts)  # (one blip per place, see there)
    pts = [p for i, p in enumerate(pts) if i not in gone]
    counts = {k: 0 for k in KEYS}
    for p in pts:
        counts[KEYS[p[0]]] += 1
    cats = [{"key": k, "label": l, "group": g, "n": counts[k]} for k, l, _, g in CATS]
    json.dump({"groups": GROUPS, "cats": cats, "pts": pts}, open(os.path.join(OUT, "pois.json"), "w"),
              ensure_ascii=False, separators=(",", ":"))
    json.dump(det, open(os.path.join(OUT, "details.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    CITY["count"] = sum(v for k, v in counts.items() if k not in DIETS.values())
    CITY["kinds"] = {k: v for k, v in counts.items() if v}  # the legend of the city page counts its own places
    print("pois", len(pts), "details", len(det), {k: v for k, v in counts.items()})


def rdp(points, eps):
    if len(points) < 3:
        return points
    (x1, y1), (x2, y2) = points[0], points[-1]
    dx, dy = x2 - x1, y2 - y1
    norm = math.hypot(dx, dy) or 1e-12
    dmax, idx = 0.0, 0
    for i in range(1, len(points) - 1):
        x, y = points[i]
        d = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / norm
        if d > dmax:
            dmax, idx = d, i
    if dmax > eps:
        return rdp(points[: idx + 1], eps)[:-1] + rdp(points[idx:], eps)
    return [points[0], points[-1]]


def ring(r, eps=0.00008):
    pts = [[round(x, 5), round(y, 5)] for x, y in r]
    half = len(pts) // 2  # a closed ring starts and ends on one point, so simplify it in two halves
    out = rdp(pts[: half + 1], eps)[:-1] + rdp(pts[half:], eps)
    if out[0] != out[-1]:
        out.append(out[0])
    return out if len(out) >= 4 else None


def join_rings(ways):
    """Join member ways into closed rings (an OSM multipolygon's outline comes in pieces)."""
    pieces = [list(w) for w in ways if len(w) > 1]
    rings = []
    while pieces:
        cur = pieces.pop()
        changed = True
        while cur[0] != cur[-1] and changed:
            changed = False
            for i, p in enumerate(pieces):
                if p[0] == cur[-1]:
                    cur += p[1:]
                elif p[-1] == cur[-1]:
                    cur += p[::-1][1:]
                elif p[-1] == cur[0]:
                    cur = p + cur[1:]
                elif p[0] == cur[0]:
                    cur = p[::-1] + cur[1:]
                else:
                    continue
                pieces.pop(i)
                changed = True
                break
        if cur[0] == cur[-1] and len(cur) >= 4:
            rings.append(cur)
    return rings


def bezirke():
    if CITY["districts"] == "wien-ogd":
        raw = json.load(open(os.path.join(DATA, "districts.ogd.json")))
        feats = []
        for f in raw["features"]:
            p, g = f["properties"], f["geometry"]
            polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
            coords = []
            for poly in polys:
                rings = [x for x in (ring(r) for r in poly) if x]
                if rings:
                    coords.append(rings)
            feats.append({"type": "Feature", "properties": {"nr": int(p["BEZNR"]), "name": p["NAMEK"]},
                          "geometry": {"type": "MultiPolygon", "coordinates": coords}})
        feats.sort(key=lambda f: f["properties"]["nr"])
        assert len(feats) == 23, len(feats)
    else:
        raw = json.load(open(os.path.join(DATA, "districts.osm.json")))["elements"]
        by_level = {}
        for e in raw:
            by_level.setdefault(e["tags"].get("admin_level"), []).append(e)
        # the level that splits the city into a readable number of parts
        good = {lv: es for lv, es in by_level.items() if 3 <= len(es) <= 60 and lv != "6"}
        feats = []
        if good:
            level = min(good, key=lambda lv: abs(len(good[lv]) - 15))
            for e in good[level]:
                outer = [[(p["lon"], p["lat"]) for p in m["geometry"]] for m in e.get("members", [])
                         if m["type"] == "way" and m.get("geometry") and m.get("role") in ("outer", "")]
                rings = [x for x in (ring(r) for r in join_rings(outer)) if x]
                if not rings:
                    continue
                name = re.sub(r"^(Katastralgemeinde|KG|Stadtteil|Bezirk)\s+", "", e["tags"].get("name", ""))
                name = re.sub(r"^(Graz|Linz|Salzburg|Innsbruck|Villach|Wels|St\. Pölten|Klagenfurt am Wörthersee)[- ,]+", "", name)
                feats.append({"type": "Feature", "properties": {"name": name},
                              "geometry": {"type": "MultiPolygon", "coordinates": [[r] for r in rings]}})
            print("districts level", level, len(feats))
    json.dump({"type": "FeatureCollection", "features": feats}, open(os.path.join(OUT, "districts.json"), "w"),
              ensure_ascii=False, separators=(",", ":"))
    print("districts", len(feats))


# ---------- Wiens Gemeindebauten: the footprints of every Anlage from Stadt Wien's open data (Wiener Wohnen, CC BY 4.0;
# scripts/fetch_gembauten.py) ----------
GB_EPS = 0.00001  # about a metre: a footprint keeps its shape (the districts' eps would be a whole house front)


def gembauten_ring(r):
    """One ring: simplified, counter-clockwise, without its closing point, as delta-coded millionths of a degree
    (the first value of each axis absolute) in one flat list, the way bkmDecode in app.js reads the building model."""
    pts = [[x, y] for x, y in r]
    if pts[0] != pts[-1]:
        pts.append(pts[0])
    half = len(pts) // 2  # a closed ring starts and ends on one point, so simplify it in two halves
    pts = rdp(pts[: half + 1], GB_EPS)[:-1] + rdp(pts[half:], GB_EPS)[:-1]
    if len(pts) < 3:
        return None
    area = sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]))
    if area < 0:
        pts = pts[::-1]
    out, px, py = [], 0, 0
    for x, y in pts:
        x, y = round(x * 1e6), round(y * 1e6)
        out.extend([x - px, y - py])
        px, py = x, y
    return out


def gemeindebauten(pick=None):
    """site/data/wien/gemeindebauten.json: "a" one row per Anlage (name, address, Bezirk, year built, flats,
    Wiener Wohnen's data sheet, and a point inside its largest building for the card, a route and sharing) and "p" its
    footprints ([row, ring, ring ...]: a polygon's outer ring first, then its courtyards). An Anlage without a name of
    its own is listed under its address alone. pick: only the Anlagen whose name contains one of these strings (for a
    small start before all of them), case-insensitively.
    The city's list (data/wien/gemeindebauten.ogd.json) ends with the year 2004. The Anlagen built since then come from
    data/wien/gemeindebauten.neu.osm.json (scripts/fetch_gembauten_neu.py: Wikipedia's lists, a footprint per house from
    OpenStreetMap), read the same way; their rows carry four values more: the height of the Anlage's houses in metres as
    OpenStreetMap has it (0 when it has none), which tells the page and scripts/gb_roofs.mjs their other source; where
    the footprint is from ("osm", "bkm", "baustelle"); the status (0 finished, 1 under construction, 2 planned); and
    whether the Gemeindebau is part of the building that carries the address (1). An Anlage under construction without
    any captured house is a point alone (its row has no footprint, the page draws the marker)."""
    path = os.path.join(DATA, "gemeindebauten.ogd.json")
    if not os.path.exists(path):
        print("gemeindebauten: no data, skipped (scripts/fetch_gembauten.py)")
        return
    feats = json.load(open(path))["features"]
    neu = os.path.join(DATA, "gemeindebauten.neu.osm.json")
    if os.path.exists(neu):
        more = json.load(open(neu))["features"]
        feats += more
        print("gemeindebauten:", len(more), "Anlagen since 2019 from", os.path.basename(neu))
    anlagen, parts, index = [], [], {}
    for f in sorted(feats, key=lambda f: f["properties"]["OBJECTID"]):
        p = f["properties"]
        hof, addr = (p["HOFNAME"] or "").strip(), (p["ADRESSE"] or "").strip()
        if pick and not any(s.casefold() in hof.casefold() for s in pick):
            continue
        named = any(ch.islower() for ch in hof)  # a name of its own ("Karl-Marx-Hof"), else the address in capitals
        year = int(p["BAUJAHR"]) if str(p["BAUJAHR"]).isdigit() and 1800 <= int(p["BAUJAHR"]) <= 2100 else 0
        flats = int(p["WOHNUNGSANZAHL"] or 0)
        g = f["geometry"]
        extra = [round(float(p["HOEHE"] or 0), 1), p.get("QUELLE") or "", {"fertig": 0, "in Bau": 1, "geplant": 2}.get(p.get("STATUS"), 0), 1 if p.get("TEIL") else 0] if "HOEHE" in p else []
        if g["type"] == "Point":   # nothing captured yet: the Anlage is its address point alone
            named = any(ch.islower() for ch in hof)
            index[p["OBJECTID"]] = len(anlagen)
            anlagen.append([hof if named else addr, addr if named else "", int(p["BEZIRK"]), year, flats, p["PDFLINK"], [g["coordinates"][0], g["coordinates"][1]]] + extra)
            continue
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        # the middle of the largest part: a point inside the Anlage (the middle of all parts could lie on a street)
        def mid(ring):
            a = cx = cy = 0.0
            for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
                k = x1 * y2 - x2 * y1
                a += k
                cx += (x1 + x2) * k
                cy += (y1 + y2) * k
            return abs(a), (cx / (3 * a), cy / (3 * a)) if a else (0, 0)
        big = max((mid(poly[0]) for poly in polys if len(poly[0]) >= 4), default=(0, (0, 0)))
        if not big[0]:
            continue
        row = index.get(p["OBJECTID"])
        if row is None:
            row = index[p["OBJECTID"]] = len(anlagen)
            anlagen.append([hof if named else addr, addr if named else "", int(p["BEZIRK"]), year, flats, p["PDFLINK"],
                            [round(big[1][0], 6), round(big[1][1], 6)]] + extra)
        for poly in polys:
            rings = [x for x in (gembauten_ring(r) for r in poly) if x]
            if rings:
                parts.append([row] + rings)
    # the number of Wiener Wohnen's object (its data sheet's number; scripts/fetch_gembauten_neu.py matches the city's
    # rows to it) as {number: row}, where it is known: the one key of an Anlage that all lists share
    w = {}
    wwfile = os.path.join(DATA, "gemeindebauten.ww.json")
    if os.path.exists(wwfile):
        by_object = {int(k): v for k, v in json.load(open(wwfile))["ogd"].items()}
        w = {ww: index[oid] for oid, ww in by_object.items() if oid in index}
    for f in feats:
        if f["properties"].get("WW") and f["properties"]["OBJECTID"] in index:
            w[f["properties"]["WW"]] = index[f["properties"]["OBJECTID"]]
    json.dump({"a": anlagen, "p": parts, "w": w}, open(os.path.join(OUT, "gemeindebauten.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print("gemeindebauten", len(anlagen), "anlagen", len(parts), "parts", os.path.getsize(os.path.join(OUT, "gemeindebauten.json")) // 1024, "KB")


LINE_DEFAULT = {"subway": "#1D4E9E", "tram": "#D7263D", "light_rail": "#8E44AD", "trolleybus": "#1E88E5"}


def ubahn():
    path = os.path.join(DATA, "lines.osm.json")
    try:
        raw = json.load(open(path))
    except (OSError, ValueError):
        print("ubahn: no data, skipped")
        return
    # one direction per line (the relation with the most ways), so each line is drawn once, not per track
    best = {}
    for e in raw["elements"]:
        if e["tags"].get("route") not in CITY["lines"]:
            continue
        ref = e["tags"].get("ref")
        n = sum(1 for m in e.get("members", []) if m["type"] == "way")
        if ref not in best or n > best[ref][0]:
            best[ref] = (n, e)
    lines = {}
    for _, e in best.values():
        ref = e["tags"].get("ref")
        col = e["tags"].get("colour") or LINE_DEFAULT.get(e["tags"].get("route"), "#1D4E9E")
        ln = lines.setdefault(ref, {"colour": col, "kind": e["tags"].get("route"), "ways": {}})
        for m in e.get("members", []):
            if m["type"] == "way" and m.get("geometry") and m.get("role", "") in ("", "forward", "backward"):
                ln["ways"][m["ref"]] = rdp([[round(p["lon"], 5), round(p["lat"], 5)] for p in m["geometry"]], 0.00003)
    feats = [{"type": "Feature", "properties": {"ref": ref, "colour": v["colour"], "kind": v["kind"]},
              "geometry": {"type": "MultiLineString", "coordinates": list(v["ways"].values())}}
             for ref, v in sorted(lines.items()) if v["ways"]]
    json.dump({"type": "FeatureCollection", "features": feats}, open(os.path.join(OUT, "lines.json"), "w"),
              separators=(",", ":"))
    print("ubahn", [(f["properties"]["ref"], len(f["geometry"]["coordinates"])) for f in feats])


# Own pictogram in the Lucide manner (24 grid, 2px stroke): a hot dog lying at 15 degrees, the sausage longer than the
# bun with round ends, both halves of the bun flat above and below it. WURST is the whole shape, outlined in ink and
# drawn in the kind's colour as every blip is; WURST_TINTS are drawn over it in order, each [markup, colour (None: the
# kind's colour, also as currentColor for a fill), stroke width (None: 2.4)]: the bun filled, the sausage reddish brown
# (the skin of the wanted level's Würstel), the mustard zigzag on top (Bogen: page Würstelstand-Blip)
_HOTDOG = '<g transform="translate(0 -.4) rotate(-15 12 12)">{}</g>'
_BUN_TOP = "M5.4 9.8c0-1.4 1.2-2.4 2.8-2.4h7.6c1.6 0 2.8 1 2.8 2.4"
_BUN_LOW = "M5 13v.6a3.6 3.6 0 0 0 3.6 3.6h6.8a3.6 3.6 0 0 0 3.6-3.6V13"
_SAUSAGE = '<path d="M3.3 9.2h17.4a1.8 1.8 0 0 1 0 3.6H3.3a1.8 1.8 0 0 1 0-3.6z"/><path d="M3.3 11h17.4"/>'
WURST = _HOTDOG.format(f'<path d="{_BUN_TOP}"/><path d="{_BUN_LOW}"/>' + _SAUSAGE)
WURST_TINTS = [
    [_HOTDOG.format(f'<path d="{_BUN_TOP}z" fill="currentColor"/><path d="{_BUN_LOW}z" fill="currentColor"/>'), None, None],
    [_HOTDOG.format(_SAUSAGE), "#DB6E40", None],
    [_HOTDOG.format('<path d="M7 11.9l2-1.8 2 1.8 2-1.8 2 1.8 2-1.8 2 1.8"/>'), None, 2.2],
]
# The kebab shop's döner spit, the same way: a cone of meat higher than wide, its sides only slightly rounded, the
# skewer through it with its tip above and a foot below. The cone is filled in the kind's orange, two roasted grooves
# across it in brown (Bogen: page Kebab-Blip; bread, dürüm and flatbread shrank to a wedge, a pill or a bowl)
_CONE = ("M5.2 3.4h13.6a1.2 1.2 0 0 1 1.2 1.3c-.5 4.8-1.8 9.2-3.6 12.9a1.6 1.6 0 0 1-1.4.9H9a1.6 1.6 0 0 1-1.4-.9"
         "C5.8 13.9 4.5 9.5 4 4.7a1.2 1.2 0 0 1 1.2-1.3z")
KEBAB = f'<path d="{_CONE}"/><path d="M12 .8v2.6"/><path d="M12 18.5v3"/><path d="M8.4 21.5h7.2"/>'
KEBAB_TINTS = [
    [f'<path d="{_CONE}" fill="currentColor"/>', None, None],
    ['<path d="M5.8 7.9q6.2 1.8 12.4 0"/><path d="M6.8 12.6q5.2 1.5 10.4 0"/>', "#B85A26", 2.2],
]
# drawn for this map instead of a Lucide icon: pictogram and its colour layers
OWN = {"wurst": (WURST, WURST_TINTS), "kebab": (KEBAB, KEBAB_TINTS)}


INK = "#0A121E"
# Badges, drawn whole on the 32 grid (no outlined pictogram): U-Bahn blue square, S-Bahn blue disc,
# Fernbahnhof red square with a train, airport violet square with a plane. One place for the map (app.js) and the list pages' sprite (sprite.mjs).
BADGES = {
    "U": f'<rect x="4" y="4" width="24" height="24" rx="5" fill="#1D4E9E" stroke="{INK}" stroke-width="2.6"/>'
         '<path d="M11.8 9.5v7.8a4.2 4.2 0 0 0 8.4 0V9.5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>',
    "S": f'<circle cx="16" cy="16" r="12.5" fill="#2F6DB5" stroke="{INK}" stroke-width="2.6"/>'
         '<path d="M20 11.4c-.8-1.2-2.2-1.9-3.9-1.9-2.4 0-4 1.3-4 3.1 0 4.2 8.2 2.4 8.2 6.7 0 1.9-1.7 3.3-4.2 3.3-1.9 0-3.4-.7-4.2-2.1" fill="none" stroke="#fff" stroke-width="2.7" stroke-linecap="round"/>',
}


def lucide(icon):
    svg = open(os.path.join(LUCIDE, "icons", icon + ".svg")).read()
    return re.sub(r"\s+", " ", svg[svg.index(">", svg.index("<svg")) + 1: svg.rindex("</svg>")]).strip()


def icons():
    badges = dict(BADGES)
    badges["F"] = (f'<rect x="4" y="4" width="24" height="24" rx="5" fill="#D6202F" stroke="{INK}" stroke-width="2.6"/>'
                   f'<g transform="translate(7.6 7.6) scale(.7)" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">{lucide("train-front")}</g>')
    badges["A"] = (f'<rect x="4" y="4" width="24" height="24" rx="5" fill="#4B3FB8" stroke="{INK}" stroke-width="2.6"/>'
                   f'<g transform="translate(7.6 7.6) scale(.7)" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">{lucide("plane")}</g>')
    out = {}
    for _, _, icon, _ in CATS:
        if icon in badges:
            continue
        out[icon] = OWN[icon][0] if icon in OWN else lucide(icon)
    js = ("// Pictograms: Lucide (ISC licence, lucide.dev), except " + " and ".join(OWN) + " which are drawn for this map. Written by scripts/build.py.\n"
          "export const ICONS = " + json.dumps(out, indent=1) + ";\n"
          "export const BADGES = " + json.dumps(badges, indent=1) + ";\n"
          "export const CAT_ICON = " + json.dumps({k: i for k, _, i, _ in CATS}) + ";\n"
          "export const TINTS = " + json.dumps({k: t for k, (_, t) in OWN.items()}) + ";\n")
    open(os.path.join(ROOT, "site", "icons.js"), "w").write(js)
    print("icons", len(out), "badges", len(badges))


ROAD_CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential",
                "living_street", "link"]


def roads():
    """Routable street graph: junction nodes, edges with length, class and direction, and their shape."""
    path = os.path.join(DATA, "roads.osm.json")
    if not os.path.exists(path):
        print("roads: no data, skipped")
        return
    ways = [e for e in json.load(open(path))["elements"] if e["type"] == "way" and e.get("geometry")]
    use = {}
    for w in ways:
        for i, n in enumerate(w["nodes"]):
            use[n] = use.get(n, 0) + (2 if i in (0, len(w["nodes"]) - 1) else 1)
    idx, nodes = {}, []
    edges, geom, gofs = [], [], [0]

    def node(nid, p):
        if nid not in idx:
            idx[nid] = len(nodes)
            nodes.append((round(p["lon"] * 1e5), round(p["lat"] * 1e5)))
        return idx[nid]

    def metres(a, b):
        dx = (b["lon"] - a["lon"]) * 111320 * math.cos(math.radians(CITY["start"][1]))
        dy = (b["lat"] - a["lat"]) * 110540
        return math.hypot(dx, dy)

    for w in ways:
        t = w["tags"]
        hw = t["highway"]
        cls = ROAD_CLASSES.index("link") if hw.endswith("_link") else ROAD_CLASSES.index(hw)
        ow = t.get("oneway", "")
        if ow in ("yes", "true", "1") or t.get("junction") in ("roundabout", "circular") or \
                (hw in ("motorway", "motorway_link") and ow != "no"):
            flag = 1
        elif ow == "-1":
            flag = 2
        else:
            flag = 0
        ns, gs = w["nodes"], w["geometry"]
        start, length, inner = 0, 0.0, []
        for i in range(1, len(ns)):
            length += metres(gs[i - 1], gs[i])
            if use.get(ns[i], 0) > 1 or i == len(ns) - 1:
                a, b = node(ns[start], gs[start]), node(ns[i], gs[i])
                if a != b:
                    pts = rdp([[g["lon"], g["lat"]] for g in gs[start:i + 1]], 0.00002)[1:-1]
                    edges.extend([a, b, max(1, round(length)), cls, flag])
                    for lon, lat in pts:
                        geom.extend([round(lon * 1e5), round(lat * 1e5)])
                    gofs.append(len(geom) // 2)
                start, length = i, 0.0
    flat_nodes, px, py = [], 0, 0
    for x, y in nodes:
        flat_nodes.extend([x - px, y - py])
        px, py = x, y
    flat_geom, px, py = [], 0, 0
    for i in range(0, len(geom), 2):
        flat_geom.extend([geom[i] - px, geom[i + 1] - py])
        px, py = geom[i], geom[i + 1]
    xs = [x for x, _ in nodes]
    ys = [y for _, y in nodes]
    CITY["bounds"] = [[min(xs) / 1e5 - .03, min(ys) / 1e5 - .02], [max(xs) / 1e5 + .03, max(ys) / 1e5 + .02]]
    out = {"classes": ROAD_CLASSES, "n": flat_nodes, "e": edges, "g": flat_geom, "go": gofs}
    json.dump(out, open(os.path.join(OUT, "roads.json"), "w"), separators=(",", ":"))
    print("roads", len(nodes), "nodes", len(edges) // 5, "edges", os.path.getsize(os.path.join(OUT, "roads.json")) // 1024, "KB")


# ---------- all of Austria: places cut into cells the map loads as you look around ----------
CELL = 0.1  # degrees; about 7.5 x 11 km
TOP = {"sehenswert", "ubahn", "fernbahnhof", "bahnhof", "flughafen"}  # always loaded: the overview


def austria():
    src = os.path.join(ROOT, "data", "at")
    # the country download (chunks) plus each city's own, fuller download; the same OSM object counts once
    files = [os.path.join(src, f) for f in sorted(os.listdir(src)) if f.endswith(".osm.json")] if os.path.isdir(src) else []
    files += [os.path.join(ROOT, "data", c["slug"], "pois.osm.json") for c in CITIES if os.path.exists(os.path.join(ROOT, "data", c["slug"], "pois.osm.json"))]
    out = os.path.join(ROOT, "site", "data", "at")
    os.makedirs(os.path.join(out, "c"), exist_ok=True)
    os.makedirs(os.path.join(out, "d"), exist_ok=True)
    os.makedirs(os.path.join(out, "o"), exist_ok=True)
    # line shapes of every city, for the line badges at stations
    lines = []
    for c in CITIES:
        lp = os.path.join(ROOT, "site", "data", c["slug"], "lines.json")
        if os.path.exists(lp):
            lines += [(f["properties"]["ref"], [p for ln in f["geometry"]["coordinates"] for p in ln]) for f in json.load(open(lp))["features"]]
    merged = {"type": "FeatureCollection", "features": []}
    for c in CITIES:
        lp = os.path.join(ROOT, "site", "data", c["slug"], "lines.json")
        if os.path.exists(lp):
            merged["features"] += json.load(open(lp))["features"]
    json.dump(merged, open(os.path.join(out, "lines.json"), "w"), separators=(",", ":"))
    global DATA
    DATA = os.path.join(ROOT, "data", "wien")
    stops = wl_stops()  # Wiener Linien stop numbers, for live departures in Wien
    wien_box = (16.18, 48.11, 16.58, 48.33)
    cells, top, seen = {}, {"p": [], "d": []}, set()
    refs = {}  # cell key (or "top") -> one OSM element per point, in the order of its "p"
    counts = {k: 0 for k in KEYS}
    stations, buses = [], []
    taxi_elements(os.path.join(src, "extra-taxi.osm.json"))  # (only the warning: the file is one of the chunks above)
    files.append(os.path.join(BUS, "at.osm.json"))
    if not os.path.exists(files[-1]):
        print("WARNING bus: no data/bus/at.osm.json, this build has no bus stops in Austria (scripts/fetch_bus.py)", file=sys.stderr)
    for fname in files:
        if not os.path.exists(fname):
            continue
        for e in json.load(open(fname))["elements"]:
            t = e.get("tags", {})
            lon = e.get("lon", e.get("center", {}).get("lon"))
            lat = e.get("lat", e.get("center", {}).get("lat"))
            if lon is None:
                continue
            name = (t.get("name") or t.get("brand") or "").strip()
            for c in [rail_kind(category(t), name, lon, lat)] + [DIETS[k] for k in DIETS if t.get("diet:" + k) in ("yes", "only")]:
                if not c:
                    continue
                if c == "bus":  # (bus stops come together below)
                    buses.append(e)
                    continue
                if c in STATIONS:
                    if not name:
                        continue
                    name = re.sub(r"^(U-Bahn-Station|U-Bahnstation)\s+", "", name)
                    key = (c, name, round(lon, 2), round(lat, 2))  # one blip per station
                else:
                    key = (c, e["type"], e["id"])
                if key in seen:
                    continue
                seen.add(key)
                info = details(t)
                if c in STATIONS:
                    near = sorted({ref for ref, ps in lines if any(abs(x - lon) < 0.0012 and abs(y - lat) < 0.0008 for x, y in ps)})
                    inw = wien_box[0] < lon < wien_box[2] and wien_box[1] < lat < wien_box[3]
                    diva = diva_for(name, lon, lat, stops) if (stops and inw) else ""
                    info = (info or ["", "", "", "", "", ""]) + [" ".join(near), diva]
                ck = "top" if c in TOP else f"{math.floor(lon / CELL)}_{math.floor(lat / CELL)}"
                bucket = top if ck == "top" else cells.setdefault(ck, {"p": [], "d": []})
                d = -1
                if info:
                    d = len(bucket["d"])
                    bucket["d"].append(info)
                bucket["p"].append([KEYS.index(c), round(lon, 5), round(lat, 5), name, d])
                # the OSM element behind the blip ("n123", "w123", "r123"), for "Stimmt etwas nicht?" in the card
                refs.setdefault(ck, []).append(e["type"][0] + str(e["id"]))
                counts[c] += 1
                if c in STATIONS:
                    stations.append((c, name, lon, lat, info))
    # bus stops: one blip per stop and place, at a station of its name on the station's spot (see placed_buses)
    wien_bus, wien_diva = 0, 0
    for b in placed_buses(buses, stations):
        st, lon, lat = b["st"], b["lon"], b["lat"]
        inw =wien_box[0] < lon < wien_box[2] and wien_box[1] < lat < wien_box[3]
        diva = (st[3][7] if st and st[3][7] else bus_diva(b["name"], lon, lat, stops)) if (stops and inw) else ""
        wien_bus, wien_diva = wien_bus + inw, wien_diva + bool(diva)
        ck = f"{math.floor(lon / CELL)}_{math.floor(lat / CELL)}"
        bucket = cells.setdefault(ck, {"p": [], "d": []})
        row, d = bus_row(b, diva), -1
        if row:
            d = len(bucket["d"])
            bucket["d"].append(row)
        bucket["p"].append([KEYS.index("bus"), round(lon, 5), round(lat, 5), b["name"], d])
        refs.setdefault(ck, []).append(b["oid"])
        counts["bus"] += 1
    print("bus stops", counts["bus"], "in Wien's box", wien_bus, "of them with a stop number", wien_diva)
    # one blip per place (see drop_stacked): a point dropped from a cell's "p" drops its OSM element from o/ with it, so
    # both lists keep the same order; its detail row stays unused in d/, the other points' rows keep their numbers
    stacked = 0
    for k, v in [("top", top)] + list(cells.items()):
        gone = drop_stacked(v["p"])
        if not gone:
            continue
        for i in gone:
            counts[KEYS[v["p"][i][0]]] -= 1
        v["p"] = [p for i, p in enumerate(v["p"]) if i not in gone]
        refs[k] = [r for i, r in enumerate(refs.get(k, [])) if i not in gone]
        stacked += len(gone)
    print("stacked places dropped (the same place twice on one spot)", stacked)
    # the points in c/, their details (hours, address, lines, station number) apart in d/: the page loads a cell's
    # details only when a card in it opens, so the map itself gets half the data
    for k, v in cells.items():
        json.dump({"p": v["p"]}, open(os.path.join(out, "c", k + ".json"), "w"), ensure_ascii=False, separators=(",", ":"))
        json.dump(v["d"], open(os.path.join(out, "d", k + ".json"), "w"), ensure_ascii=False, separators=(",", ":"))
    json.dump(top, open(os.path.join(out, "top.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    # each point's OSM element apart in o/ (one list per cell, in the order of its points): only the error report and
    # the "edit in OpenStreetMap" link need it, so neither the map nor a card loads it before then
    for k in list(cells) + ["top"]:
        json.dump(refs.get(k, []), open(os.path.join(out, "o", k + ".json"), "w"), separators=(",", ":"))
    cats = [{"key": k, "label": l, "group": g, "n": counts[k]} for k, l, _, g in CATS]
    json.dump({"groups": GROUPS, "cats": cats, "cell": CELL, "cells": sorted(cells)}, open(os.path.join(out, "meta.json"), "w"),
              ensure_ascii=False, separators=(",", ":"))
    sizes = sorted(os.path.getsize(os.path.join(out, "c", k + ".json")) for k in cells)
    print("austria", sum(counts.values()), "places in", len(cells), "cells; largest cell", sizes[-1] // 1024, "KB; top", len(top["p"]))


if __name__ == "__main__":
    public = []
    for city in CITIES:
        if ONLY and city["slug"] not in ONLY:
            continue
        if not os.path.exists(os.path.join(ROOT, "data", city["slug"], "pois.osm.json")):
            print("no data for", city["slug"])
            continue
        print("==", city["slug"])
        use_city(city)
        roads()
        ubahn()
        pois()
        bezirke()
        if city["slug"] == "wien":
            gemeindebauten()
    for slug in ("oesterreich", "welt"):
        out = os.path.join(ROOT, "site", "data", slug)
        os.makedirs(out, exist_ok=True)
        cats = [{"key": k, "label": l, "group": g, "n": -1} for k, l, _, g in CATS]
        json.dump({"groups": GROUPS, "cats": cats, "pts": []}, open(os.path.join(out, "pois.json"), "w"), ensure_ascii=False)
        for name, empty in (("details", []), ("roads", {"classes": ROAD_CLASSES, "n": [], "e": [], "g": [], "go": [0]}),
                            ("districts", {"type": "FeatureCollection", "features": []}), ("lines", {"type": "FeatureCollection", "features": []})):
            json.dump(empty, open(os.path.join(out, name + ".json"), "w"))
    cfg_path = os.path.join(ROOT, "site", "data", "cities.json")
    cfg = json.load(open(cfg_path)) if os.path.exists(cfg_path) else {}
    for city in CITIES:
        if "bounds" in city and "count" in city:
            cfg[city["slug"]] = {k: city[k] for k in ("slug", "host", "name", "start", "zoom", "areaWord", "bounds", "count", "kinds") if k in city}
            cfg[city["slug"]]["districtNr"] = city["districts"] == "wien-ogd"
    for slug, c in cfg.items():
        c["transit"] = any(os.path.exists(os.path.join(ROOT, "site", "data", slug, n)) for n in ("transit2.json", "transit.json"))
    cfg["oesterreich"] = AUSTRIA
    cfg["welt"] = WORLD
    json.dump(cfg, open(cfg_path, "w"), ensure_ascii=False, indent=1)
    if "at" in ONLY or not ONLY:
        austria()
    if LUCIDE:
        icons()
