#!/usr/bin/env python3
"""The taxiway network of the airports the aircraft relay knows (relay/airports.json: Austria's six and the European
capitals' and hubs' main airports), from OpenStreetMap through Overpass, one small file per airport in
site/data/taxiways/<ICAO>.json. site/ground.mjs moves aircraft on the ground along it: taxiing on the taxiways'
centrelines, parking on a stand, lining up on a runway (docs/aircraft.md). Built offline: the site only serves the
files, nothing asks Overpass when a page is open.

Data (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).

    python3 -I scripts/fetch_taxiways.py [ICAO ...]          # fetch (a few airports a request) and write
    python3 -I scripts/fetch_taxiways.py --raw DIR [ICAO ...] # keep / reuse the Overpass answers in DIR

A file: { icao, lat, lon (the airport's reference point), n: [e, n, ...] node places in decimetres east and north of
it, e: [a, b, kind, ...] edges between node indices (kind 0 taxiway, 1 taxilane, 2 runway, 3 a stand's lead-in line),
s: [node, heading or -1, ...] stands (the node the aircraft stops at, and its heading when the lead-in line tells it),
h: [node, ...] holding points, r: [the taxiways' names ("ref"), the first ""], w: [per edge its way's name in r] }.
Straight runs of a way are thinned (a node kept where the way turns by 2 degrees or
more, at least every 150 m, and wherever ways meet).
"""
import json, math, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URLS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
AIRPORTS = json.load(open(os.path.join(ROOT, "relay", "airports.json")))
OUT = os.path.join(ROOT, "site", "data", "taxiways")
KIND = {"taxiway": 0, "taxilane": 1, "runway": 2, "parking_position": 3}


def get(q):
    for attempt in range(6):
        url = URLS[attempt % len(URLS)]
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(), headers={"User-Agent": "tiny-maps-build/1.0"})
            with urllib.request.urlopen(req, timeout=300) as r:
                return r.read()
        except Exception as e:
            print("overpass:", url, e, file=sys.stderr)
            time.sleep(20 * (attempt + 1))
    raise SystemExit("overpass kept failing")


def metres(lat0, lon0, lat, lon):
    return ((lon - lon0) * 111320 * math.cos(math.radians(lat0)), (lat - lat0) * 111320)


def build(ap, elements):
    lat0, lon0 = ap["lat"], ap["lon"]
    pos, ways, holds, stand_nodes = {}, [], set(), {}
    for el in elements:
        t = el.get("tags", {})
        if el["type"] == "node":
            pos[el["id"]] = metres(lat0, lon0, el["lat"], el["lon"])
            if t.get("aeroway") == "holding_position":
                holds.add(el["id"])
            elif t.get("aeroway") == "parking_position":
                stand_nodes[el["id"]] = -1
        elif el["type"] == "way" and t.get("aeroway") in KIND and len(el.get("nodes", [])) >= 2:
            if t.get("aeroway") == "runway" and t.get("surface", "asphalt") in ("grass", "dirt", "gravel", "ground", "unpaved", "sand", "water"):
                continue
            for nid, g in zip(el["nodes"], el.get("geometry") or []):
                if g:
                    pos[nid] = metres(lat0, lon0, g["lat"], g["lon"])
            ways.append((KIND[t["aeroway"]], [n for n in el["nodes"] if n in pos], (t.get("ref") or t.get("name") or "").strip()[:24]))
    # only what lies within 6 km of the airport's reference point
    ways = [(k, ns, r) for k, ns, r in ways if len(ns) >= 2 and any(math.hypot(*pos[n]) < 6000 for n in ns)]
    # a way that ends a few metres short of another (common: a stand's lead-in line, a taxiway stub): joined to the
    # nearest point of another way within 25 m, a new node put into that way there
    count = {}
    for k, ns, r in ways:
        for n in ns:
            count[n] = count.get(n, 0) + 1
    cells = {}
    for wi, (k, ns, r) in enumerate(ways):
        for i in range(len(ns) - 1):
            (ax, ay), (bx, by) = pos[ns[i]], pos[ns[i + 1]]
            for cx in range(int(min(ax, bx) // 50) - 1, int(max(ax, bx) // 50) + 2):
                for cy in range(int(min(ay, by) // 50) - 1, int(max(ay, by) // 50) + 2):
                    cells.setdefault((cx, cy), set()).add((wi, i))
    new_id, extra = -1, []
    for wi, (k, ns, ref) in enumerate(ways):
        for end in (ns[0], ns[-1]):
            if count.get(end, 0) != 1:
                continue
            ex, ey = pos[end]
            best = None
            for (wj, i) in cells.get((int(ex // 50), int(ey // 50)), ()):
                if wj == wi:
                    continue
                nj = ways[wj][1]
                (ax, ay), (bx, by) = pos[nj[i]], pos[nj[i + 1]]
                L = math.hypot(bx - ax, by - ay) or 1
                t = max(0.0, min(1.0, ((ex - ax) * (bx - ax) + (ey - ay) * (by - ay)) / (L * L)))
                qx, qy = ax + (bx - ax) * t, ay + (by - ay) * t
                d = math.hypot(ex - qx, ey - qy)
                if d < 25 and (best is None or d < best[0]):
                    best = (d, wj, i, t, qx, qy)
            if not best:
                continue
            d, wj, i, t, qx, qy = best
            nj = ways[wj][1]
            if t <= 0.001:
                target = nj[i]
            elif t >= 0.999:
                target = nj[i + 1]
            else:
                target = new_id
                new_id -= 1
                pos[target] = (qx, qy)
                nj.insert(i + 1, target)
            count[end] = 2
            extra.append((k, [end, target], ref))
    ways += extra
    use = {}
    for k, ns, r in ways:
        for i, n in enumerate(ns):
            use[n] = use.get(n, 0) + (1 if i in (0, len(ns) - 1) else 2)
    # a stand's lead-in line: the aircraft stops at its end that is not on the network, facing along the line
    stands = {}
    for k, ns, r in ways:
        if k != 3:
            continue
        a, b = ns[0], ns[-1]
        on_a, on_b = use.get(a, 0) > 1, use.get(b, 0) > 1
        stop, prev = (b, ns[-2]) if on_a and not on_b else (a, ns[1]) if on_b and not on_a else (b, ns[-2])
        (x0, y0), (x1, y1) = pos[prev], pos[stop]
        stands[stop] = round(math.degrees(math.atan2(x1 - x0, y1 - y0)) % 360)
    for n, h in stand_nodes.items():
        if n in pos and math.hypot(*pos[n]) < 6000:
            stands.setdefault(n, h)
    # thin straight runs, keep junctions, ends, stands and holding points
    keep = lambda n: use.get(n, 0) != 2 or n in stands or n in holds
    index, nodes, edges, refs = {}, [], [], {"": 0}

    def idx(n):
        if n not in index:
            index[n] = len(nodes)
            nodes.append(pos[n])
        return index[n]
    for k, ns, ref in ways:
        ri = refs.setdefault(ref, len(refs)) if k in (0, 1) else 0
        last = ns[0]
        for i in range(1, len(ns)):
            n = ns[i]
            end = i == len(ns) - 1
            if not end and not keep(n):
                (ax, ay), (bx, by), (cx, cy) = pos[last], pos[n], pos[ns[i + 1]]
                turn = abs(((math.degrees(math.atan2(cx - bx, cy - by)) - math.degrees(math.atan2(bx - ax, by - ay))) + 180) % 360 - 180)
                if turn < 2 and math.hypot(bx - ax, by - ay) < 150:
                    continue
            if n != last:
                edges.append((idx(last), idx(n), k, ri))
            last = n
    # stand nodes that are not on any way (a point only): joined to the nearest node, as a short lead-in
    for n, h in stands.items():
        if n in index or n not in pos:
            continue
        x, y = pos[n]
        best = min(range(len(nodes)), key=lambda i: (nodes[i][0] - x) ** 2 + (nodes[i][1] - y) ** 2, default=None)
        if best is not None and math.hypot(nodes[best][0] - x, nodes[best][1] - y) < 120:
            edges.append((best, idx(n), 3, 0))
    holds_out = [index[n] for n in holds if n in index]
    stands_out = [[index[n], h] for n, h in stands.items() if n in index]
    return {"icao": ap["icao"], "lat": lat0, "lon": lon0,
            "n": [v for x, y in nodes for v in (round(x * 10), round(y * 10))],
            "e": [v for a, b, k, ri in edges for v in (a, b, k)],
            "s": [v for st in stands_out for v in st], "h": holds_out,
            "r": sorted(refs, key=refs.get), "w": [ri for a, b, k, ri in edges]}


def main():
    args = sys.argv[1:]
    raw_dir = None
    if args[:1] == ["--raw"]:
        raw_dir, args = args[1], args[2:]
        os.makedirs(raw_dir, exist_ok=True)
    want = [a for a in AIRPORTS if not args or a["icao"] in args]
    os.makedirs(OUT, exist_ok=True)
    for ap in want:
        cache = raw_dir and os.path.join(raw_dir, ap["icao"] + ".json")
        if cache and os.path.exists(cache):
            raw = json.load(open(cache))
        else:
            q = (f'[out:json][timeout:240];(way["aeroway"~"^(taxiway|taxilane|runway|parking_position)$"](around:6000,{ap["lat"]},{ap["lon"]});'
                 f'node["aeroway"~"^(holding_position|parking_position)$"](around:6000,{ap["lat"]},{ap["lon"]}););out body geom qt;')
            raw = json.loads(get(q))
            if cache:
                json.dump(raw, open(cache, "w"))
            time.sleep(4)
        g = build(ap, raw["elements"])
        path = os.path.join(OUT, ap["icao"] + ".json")
        with open(path, "w") as f:
            json.dump(g, f, separators=(",", ":"))
        print(f'{ap["icao"]}: {len(g["n"]) // 2} nodes, {len(g["e"]) // 3} edges, {len(g["s"]) // 2} stands, {len(g["h"])} holding points, {os.path.getsize(path) // 1024} KB')


if __name__ == "__main__":
    main()
