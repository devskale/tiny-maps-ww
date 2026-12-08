#!/usr/bin/env python3
"""The runways of the world's airports with scheduled service, from OurAirports (public domain,
https://ourairports.com/data/), for the aircraft over the map beyond the 46 airports of site/runways.mjs: per airport
its field height and per runway its two thresholds, its width, its numbers and the paving beyond each threshold, in
the same shape as site/runways.mjs, split into squares of CELL degrees (site/data/runways/<south>_<west>.json, and
index.json with the squares that have any) so a page loads only those near what it shows (site/world-runways.mjs).
The airports are those of relay/world-airports.json (scripts/air_airports.py: large and medium airports with
scheduled service and an IATA code), less the 46 of relay/airports.json, whose OpenStreetMap runways are more precise.

    python3 -I scripts/world_runways.py                          # fetch both files and write
    python3 -I scripts/world_runways.py airports.csv runways.csv  # from saved copies (no network)

A runway (both ends' places known, not closed, numbered 01 to 36): its ends in OurAirports are mostly the ends of the
paving, the displaced thresholds given in feet; where the ends' distance fits the length less the displacements
better than the length itself, the places are the thresholds already. Kept: paved runways, unpaved ones only where
an airport has no paved one (marked, not drawn as paving, no lights); runways without lights marked (no lights drawn).
An airport without a usable runway keeps its field height (rw: []): the aircraft's height over the ground needs it.
Record: {"icao","lat","lon","m","rw":[[lat1,lon1,lat2,lon2,width m,"07/25",beyond1 m,beyond2 m(,flags)]]}, the
low-numbered end first; flags 1 unpaved, 2 without lights.
"""
import csv, io, json, math, os, re, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://davidmegginson.github.io/ourairports-data/"
OUT = os.path.join(ROOT, "site", "data", "runways")
CELL = 15
FT = 0.3048
WATER = re.compile(r"WATER|DELETE")
UNPAVED = re.compile(r"^(GRS|GRASS|TURF|GVL|GRV|GRAVEL|GRE|DIRT|SAN|SAND|CLA|CLAY|LAT|COR|SOIL|EARTH|ICE|SNOW|UNPAVED)|GRASS|GRAVEL|DIRT|SAND|CLAY|TURF|LATERITE|CORAL|SOIL|HARDCORE|CRUSHED")
NUMBER = re.compile(r"^(0?[1-9]|[12]\d|3[0-6])[LRC]?$")


def text(name, path):
    if path:
        return open(path, encoding="utf-8").read()
    req = urllib.request.Request(URL + name, headers={"User-Agent": "tiny-maps-build/1.0 (+https://github.com/marselnenaj/tiny-maps)"})
    return urllib.request.urlopen(req, timeout=120).read().decode("utf-8")


def metres(lat0, lon0, lat, lon):
    """east and north of (lat0, lon0), in metres (flat: a runway is a few km at most)"""
    return ((lon - lon0) * 111320 * math.cos(math.radians(lat0)), (lat - lat0) * 111320)


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def main():
    a_csv = text("airports.csv", sys.argv[1] if len(sys.argv) > 2 else None)
    r_csv = text("runways.csv", sys.argv[2] if len(sys.argv) > 2 else None)
    world = {w[0] for w in json.load(open(os.path.join(ROOT, "relay", "world-airports.json"), encoding="utf-8"))}
    osm = {a["icao"] for a in json.load(open(os.path.join(ROOT, "relay", "airports.json"), encoding="utf-8"))}
    aps = {}
    # (the same choice as scripts/air_airports.py, so the two agree)
    for r in csv.DictReader(io.StringIO(a_csv)):
        if r["type"] not in ("large_airport", "medium_airport") or r["scheduled_service"] != "yes" or not r["iata_code"]:
            continue
        icao = r["icao_code"] or r["gps_code"] or r["ident"]
        if len(icao) != 4 or icao not in world or icao in osm:
            continue
        lat, lon = num(r["latitude_deg"]), num(r["longitude_deg"])
        if lat is None or lon is None:
            continue
        aps[r["ident"]] = {"icao": icao, "lat": round(lat, 4), "lon": round(lon, 4), "ft": num(r["elevation_ft"]), "rws": []}
    for r in csv.DictReader(io.StringIO(r_csv)):
        if r["airport_ident"] in aps:
            aps[r["airport_ident"]]["rws"].append(r)
    why = {}
    count = lambda k: why.__setitem__(k, why.get(k, 0) + 1)
    out = []
    for ap in aps.values():
        rws = []
        for r in ap["rws"]:
            surf = (r["surface"] or "").upper()
            la1, lo1, la2, lo2 = (num(r[k]) for k in ("le_latitude_deg", "le_longitude_deg", "he_latitude_deg", "he_longitude_deg"))
            if r["closed"] == "1":
                count("closed"); continue
            if WATER.search(surf):
                count("water or deleted"); continue
            if None in (la1, lo1, la2, lo2):
                count("no places"); continue
            if not (NUMBER.match(r["le_ident"] or "") and NUMBER.match(r["he_ident"] or "")):
                count("not numbered"); continue
            ex, ey = metres(la1, lo1, la2, lo2)
            D = math.hypot(ex, ey)
            mx, my = metres(ap["lat"], ap["lon"], (la1 + la2) / 2, (lo1 + lo2) / 2)
            if D < 400:
                count("under 400 m"); continue
            if math.hypot(mx, my) > 8000:
                count("over 8 km from the airport"); continue
            L = (num(r["length_ft"]) or 0) * FT
            d1, d2 = (num(r["le_displaced_threshold_ft"]) or 0) * FT, (num(r["he_displaced_threshold_ft"]) or 0) * FT
            if d1 + d2 > 0.6 * D:
                d1 = d2 = 0
            # (the places: the paving's ends, the thresholds the displacements in from them; or the thresholds already)
            ends = True
            if L and d1 + d2 > 0 and abs(D - (L - d1 - d2)) < abs(D - L):
                ends = False
            if L and min(abs(D - L), abs(D - (L - d1 - d2))) > max(300, 0.25 * L):
                count("length does not fit"); continue
            ux, uy = ex / D, ey / D
            k1 = 111320 * math.cos(math.radians(la1))
            if ends:
                t1 = (la1 + uy * d1 / 111320, lo1 + ux * d1 / k1)
                t2 = (la2 - uy * d2 / 111320, lo2 - ux * d2 / k1)
                count("ends of the paving")
            else:
                t1, t2 = (la1, lo1), (la2, lo2)
                count("thresholds")
            w = (num(r["width_ft"]) or 0) * FT
            Lt = D - (d1 + d2 if ends else 0)
            if not 15 <= w <= 100:
                w = 45 if Lt > 2000 else 30
            flags = (1 if UNPAVED.search(surf) else 0) | (2 if r["lighted"] == "0" else 0)
            rws.append({"t1": t1, "t2": t2, "w": round(w), "ref": f'{r["le_ident"]}/{r["he_ident"]}', "b": [round(d1), round(d2)], "f": flags, "len": Lt})
        # (unpaved runways only where the airport has no paved one)
        if any(not (x["f"] & 1) for x in rws):
            n0 = len(rws); rws = [x for x in rws if not (x["f"] & 1)]
            why["unpaved beside a paved one"] = why.get("unpaved beside a paved one", 0) + n0 - len(rws)
        # (the field height: the airport's, else the runways' ends')
        ft = ap["ft"]
        if ft is None:
            hs = [num(r[k]) for r in ap["rws"] for k in ("le_elevation_ft", "he_elevation_ft") if num(r[k]) is not None]
            ft = sum(hs) / len(hs) if hs else None
        rec = {"icao": ap["icao"], "lat": ap["lat"], "lon": ap["lon"], "m": None if ft is None else round(ft * FT), "rw": []}
        for x in sorted(rws, key=lambda x: -x["len"]):
            row = [round(x["t1"][0], 6), round(x["t1"][1], 6), round(x["t2"][0], 6), round(x["t2"][1], 6), x["w"], x["ref"], *x["b"]]
            if x["f"]:
                row.append(x["f"])
            rec["rw"].append(row)
        if rec["m"] is None and not rec["rw"]:
            count("airport without height or runway"); continue
        out.append(rec)
    # into squares, by the airport's place
    cells = {}
    for a in out:
        key = f'{math.floor(a["lat"] / CELL) * CELL}_{math.floor(a["lon"] / CELL) * CELL}'
        cells.setdefault(key, []).append(a)
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".json"):
            os.remove(os.path.join(OUT, f))
    sizes = {}
    for key, lst in sorted(cells.items()):
        lst.sort(key=lambda a: a["icao"])
        body = "[\n" + ",\n".join(json.dumps(a, separators=(",", ":")) for a in lst) + "\n]\n"
        open(os.path.join(OUT, key + ".json"), "w").write(body)
        sizes[key] = len(body)
    index = {"cell": CELL, "source": "OurAirports (public domain), https://ourairports.com/data/", "n": {k: len(v) for k, v in sorted(cells.items())}}
    open(os.path.join(OUT, "index.json"), "w").write(json.dumps(index, separators=(",", ":")) + "\n")
    print(f"{len(out)} airports ({sum(1 for a in out if a['rw'])} with runways, {sum(len(a['rw']) for a in out)} runways) in {len(cells)} squares of {CELL} degrees, "
          f"{sum(sizes.values()) / 1024:.0f} KB; largest: " + ", ".join(f"{k} {v / 1024:.0f} KB" for k, v in sorted(sizes.items(), key=lambda kv: -kv[1])[:6]))
    print("runways:", ", ".join(f"{k} {v}" for k, v in sorted(why.items(), key=lambda kv: -kv[1])))


main()
