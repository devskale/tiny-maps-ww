#!/usr/bin/env python3
"""The runways of the airports the aircraft relay knows (relay/airports.json), from OpenStreetMap through Overpass, as
site/runways.mjs: per airport its field height and per runway the two ends of its centreline, its width and its
numbers. site/aircraft.mjs puts landing and departing aircraft onto them (docs/aircraft.md).

Data (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).

    python3 -I scripts/fetch_runways.py            # fetch and write
    python3 -I scripts/fetch_runways.py raw.json   # write from a saved Overpass answer (no network)
"""
import json, math, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URLS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
AIRPORTS = json.load(open(os.path.join(ROOT, "relay", "airports.json")))
OUT = os.path.join(ROOT, "site", "runways.mjs")


def get(q):
    for attempt in range(6):
        url = URLS[attempt % len(URLS)]
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "tiny-maps-build/1.0"})
            with urllib.request.urlopen(req, timeout=200) as r:
                return r.read()
        except Exception as e:
            print("overpass:", url, e, file=sys.stderr)
            time.sleep(15 * (attempt + 1))
    raise SystemExit("overpass kept failing")


def metres(lat0, lon0, lat, lon):
    """east and north of (lat0, lon0), in metres (flat: a runway is a few km at most)"""
    return ((lon - lon0) * 111320 * math.cos(math.radians(lat0)), (lat - lat0) * 111320)


def main():
    if len(sys.argv) > 1:
        raw = json.load(open(sys.argv[1]))
    else:
        around = "".join(f'way["aeroway"="runway"](around:6000,{a["lat"]},{a["lon"]});' for a in AIRPORTS)
        raw = json.loads(get(f"[out:json][timeout:180];({around});out geom tags qt;"))
    out = []
    for ap in AIRPORTS:
        rws = []
        for w in raw["elements"]:
            g = w.get("geometry") or []
            if w.get("type") != "way" or len(g) < 2:
                continue
            t = w.get("tags", {})
            a, b = g[0], g[-1]
            ea, na = metres(ap["lat"], ap["lon"], a["lat"], a["lon"])
            eb, nb = metres(ap["lat"], ap["lon"], b["lat"], b["lon"])
            length = math.hypot(eb - ea, nb - na)
            # (this airport's: its middle within 5 km; a long paved one only, not a grass strip beside it, a
            # helipad or a model airfield's, nor a short one without numbers, often a taxiway drawn as a runway)
            if math.hypot((ea + eb) / 2, (na + nb) / 2) > 5000 or length < 800 or (not t.get("ref") and length < 1500):
                continue
            if t.get("surface", "asphalt") in ("grass", "dirt", "gravel", "ground", "unpaved", "sand", "water"):
                continue
            try:
                width = float(str(t.get("width", "")).replace("m", "").strip())
            except ValueError:
                width = 0
            if not 15 <= width <= 100:
                width = 45 if length > 2000 else 30
            rws.append({"ref": t.get("ref", ""), "a": [round(a["lat"], 6), round(a["lon"], 6)], "b": [round(b["lat"], 6), round(b["lon"], 6)],
                        "w": round(width), "len": round(length)})
        # (one runway drawn as two ways end to end, with the same numbers: joined)
        joined = []
        for r in sorted(rws, key=lambda r: (r["ref"], -r["len"])):
            same = next((j for j in joined if j["ref"] and j["ref"] == r["ref"]), None)
            if same:
                pts = [same["a"], same["b"], r["a"], r["b"]]
                best = max(((p, q) for p in pts for q in pts), key=lambda pq: math.hypot(*metres(pq[0][0], pq[0][1], pq[1][0], pq[1][1])))
                same["a"], same["b"] = best
                same["len"] = round(math.hypot(*metres(best[0][0], best[0][1], best[1][0], best[1][1])))
                continue
            joined.append(r)
        if not joined:
            print("no runway:", ap["icao"], file=sys.stderr)
            continue
        out.append({"icao": ap["icao"], "lat": ap["lat"], "lon": ap["lon"], "m": round(ap["ft"] * 0.3048),
                    "rw": [[r["a"][0], r["a"][1], r["b"][0], r["b"][1], r["w"], r["ref"]] for r in sorted(joined, key=lambda r: -r["len"])]})
        print(ap["icao"], " ".join(f'{r["ref"] or "?"}:{r["len"]}m' for r in joined))
    head = ("// The runways of the airports the aircraft relay knows: per airport its field height (m) and per runway its\n"
            "// centreline's two ends [lat, lon, lat, lon], its width (m) and its numbers. Written by scripts/fetch_runways.py.\n"
            "// Data (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).\n")
    body = ",\n".join(json.dumps(a, separators=(",", ":")) for a in out)
    open(OUT, "w").write(head + "export default [\n" + body + "\n];\n")
    print(OUT, len(out), "airports", sum(len(a["rw"]) for a in out), "runways")


main()
