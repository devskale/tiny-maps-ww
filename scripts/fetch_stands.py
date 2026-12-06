#!/usr/bin/env python3
"""The numbers of the aircraft stands and gates at the airports the map draws (relay/airports.json, the same 46 as
site/runways.mjs and site/data/taxiways), from OpenStreetMap through Overpass in one request, one small file per
airport in site/data/stands/<ICAO>.json. site/stands.mjs writes them on the apron close up. Built offline: nothing
asks Overpass when a page is open.

Data (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).

    python3 -I scripts/fetch_stands.py [--raw FILE]   # --raw keeps / reuses the Overpass answer in FILE

A file: { icao, p: [lon, lat, ref, gate, ...] }: aeroway=parking_position (gate 0) and aeroway=gate (gate 1) with a
ref, within 6 km of the airport's reference point. A stand mapped as its lead-in line is placed where the aircraft
stops: the line's end that site/data/taxiways/<ICAO>.json has as a stand (else its last point); a stand
mapped as an area at its middle. Of one stand mapped several times (a point, the pieces of its line) only the surest
spot stays. A gate whose ref a stand within 80 m has too is left out: one number per spot.
"""
import json, math, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URLS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
AIRPORTS = json.load(open(os.path.join(ROOT, "relay", "airports.json")))
OUT = os.path.join(ROOT, "site", "data", "stands")
RADIUS = 6000


def get(q):
    for attempt in range(6):
        url = URLS[attempt % len(URLS)]
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "tiny-maps-build/1.0"})
            with urllib.request.urlopen(req, timeout=400) as r:
                return json.loads(r.read())
        except Exception as e:
            print("overpass:", url, e, file=sys.stderr)
            time.sleep(20 * (attempt + 1))
    raise SystemExit("overpass kept failing")


def metres(ap, lat, lon):
    return ((lon - ap["lon"]) * 111320 * math.cos(math.radians(ap["lat"])), (lat - ap["lat"]) * 111320)


def taxiway_stands(icao):
    """The stand points the taxiway file has (metres east and north of the airport's reference point)."""
    try:
        g = json.load(open(os.path.join(ROOT, "site", "data", "taxiways", icao + ".json")))
    except (OSError, ValueError):
        return []
    return [(g["n"][2 * n] / 10, g["n"][2 * n + 1] / 10) for n in g["s"][0::2]]


def main():
    args = sys.argv[1:]
    raw_path = args[1] if args[:1] == ["--raw"] else None
    if raw_path and os.path.exists(raw_path):
        raw = json.load(open(raw_path))
    else:
        q = "[out:json][timeout:400];(" + "".join(
            f'nwr["aeroway"~"^(parking_position|gate)$"]["ref"](around:{RADIUS},{a["lat"]},{a["lon"]});' for a in AIRPORTS) + ");out tags geom qt;"
        raw = get(q)
        if raw_path:
            json.dump(raw, open(raw_path, "w"))
    os.makedirs(OUT, exist_ok=True)
    per = {a["icao"]: [] for a in AIRPORTS}
    for el in raw["elements"]:
        t = el.get("tags", {})
        ref = " ".join((t.get("ref") or "").split())
        if not ref or len(ref) > 8:
            continue
        if el["type"] == "node":
            pts = [(el["lat"], el["lon"])]
        else:
            pts = [(g["lat"], g["lon"]) for g in (el.get("geometry") or []) if g]
            if not pts:
                b = el.get("bounds")
                if not b:
                    continue
                pts = [((b["minlat"] + b["maxlat"]) / 2, (b["minlon"] + b["maxlon"]) / 2)]
        # the airport it belongs to: the nearest within the radius
        ap = min(AIRPORTS, key=lambda a: math.hypot(*metres(a, *pts[0])))
        if math.hypot(*metres(ap, *pts[0])) > RADIUS:
            continue
        per[ap["icao"]].append((t.get("aeroway") == "gate", ref, pts))
    for ap in AIRPORTS:
        known = taxiway_stands(ap["icao"])
        cands, gates = [], []
        for gate, ref, pts in per[ap["icao"]]:
            # how sure the spot is: 0 a point, 1 an area's middle, 2 a lead-in line's end the taxiway file has as a
            # stand (where the aircraft stops), 3 a lead-in line's last point
            if len(pts) == 1:
                (lat, lon), rank = pts[0], 0
            elif el_closed(pts):
                lat, lon, rank = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts), 1
            else:
                ends = [pts[0], pts[-1]]
                near = [min((math.hypot(x - sx, y - sy) for sx, sy in known), default=1e9) for x, y in (metres(ap, *e) for e in ends)]
                i = 0 if near[0] < near[1] else 1
                (lat, lon), rank = (ends[i], 2) if near[i] < 20 else (ends[1], 3)
            if gate:
                gates.append((round(lon, 6), round(lat, 6), ref))
            else:
                cands.append((rank, round(lon, 6), round(lat, 6), ref))
        # one number per stand: a stand is often mapped as a point and its lead-in line in several pieces, all with
        # its ref; of those within 300 m of each other only the surest spot stays
        stands = []
        for rank, lon, lat, ref in sorted(cands, key=lambda c: c[0]):
            x, y = metres(ap, lat, lon)
            if not any(r == ref and math.hypot(x - sx, y - sy) < 300 for sx, sy, r in ((*metres(ap, la, lo), rr) for lo, la, rr in stands)):
                stands.append((lon, lat, ref))
        out = [v for lon, lat, ref in stands for v in (lon, lat, ref, 0)]
        kept_gates = 0
        for lon, lat, ref in gates:
            x, y = metres(ap, lat, lon)
            if any(r == ref and math.hypot(x - sx, y - sy) < 80 for sx, sy, r in ((*metres(ap, la, lo), rr) for lo, la, rr in stands)):
                continue
            out += [lon, lat, ref, 1]
            kept_gates += 1
        path = os.path.join(OUT, ap["icao"] + ".json")
        if not out:
            if os.path.exists(path):
                os.remove(path)
            print(f'{ap["icao"]}: none')
            continue
        with open(path, "w") as f:
            json.dump({"icao": ap["icao"], "p": out}, f, ensure_ascii=False, separators=(",", ":"))
        print(f'{ap["icao"]}: {len(stands)} stands, {kept_gates} gates (of {len(gates)}), {os.path.getsize(path) // 1024} KB')


def el_closed(pts):
    return len(pts) >= 4 and pts[0] == pts[-1]


if __name__ == "__main__":
    main()
