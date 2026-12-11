#!/usr/bin/env python3
"""Wiener Wohnen's own houses (no Gemeindebauten): the Hausbetreuung's head office, the Service-Center and the
Wohnberatung. Their address points come from the list below (Adressservice Wien), their footprints from OpenStreetMap
(the API's map call around each point, ODbL): the building the point stands in, else the nearest within 30 m.
Writes site/data/wien/ww_orte.json, read by site/gemeindebauten.mjs. Kept by hand: add a row, run this again."""
import json, math, os, sys, time, urllib.request
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
ORTE = [
    ["Wiener Wohnen Hausbetreuung, Zentrale", "Erdbergstraße 200", [16.41293, 48.19157]],
    ["Wiener Wohnen Direktion, Service-Center", "Rosa-Fischer-Gasse 2", [16.41631, 48.18578]],
    # (the city's own list of Wiener Wohnen's offices, ogdwien:WIENERWOHNENOGD, has two: the Direktion above and this one)
    ["Wiener Wohnen Baumanagement", "Guglgasse 15", [16.42371, 48.18541]],
    ["Wohnberatung Wien", "Guglgasse 7-9", [16.41901, 48.18579]],
]
KX, KY = 111320 * math.cos(math.radians(48.2)), 110540
def inside(p, ring):
    x, y = p; ok = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1): ok = not ok
    return ok
def dist(p, ring):
    best = 1e9
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        ax, ay, bx, by = (x1 - p[0]) * KX, (y1 - p[1]) * KY, (x2 - p[0]) * KX, (y2 - p[1]) * KY
        dx, dy = bx - ax, by - ay; L = dx * dx + dy * dy
        t = 0 if not L else max(0, min(1, -(ax * dx + ay * dy) / L))
        best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best
out = []
for name, addr, pos in ORTE:
    lon, lat = pos
    url = f"https://api.openstreetmap.org/api/0.6/map.json?bbox={lon - .0012:.6f},{lat - .0008:.6f},{lon + .0012:.6f},{lat + .0008:.6f}"
    d = json.load(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "tiny-maps-fetch"}), timeout=60))
    nodes = {e["id"]: (e["lon"], e["lat"]) for e in d["elements"] if e["type"] == "node"}
    ways = {e["id"]: e for e in d["elements"] if e["type"] == "way"}
    cand = []
    for w in ways.values():
        t = w.get("tags", {})
        if "building" not in t or w["nodes"][0] != w["nodes"][-1] or any(n not in nodes for n in w["nodes"]): continue
        ring = [nodes[n] for n in w["nodes"]]
        cand.append((0 if inside(pos, ring) else dist(pos, ring), w["id"], ring, t))
    for r in (e for e in d["elements"] if e["type"] == "relation" and "building" in e.get("tags", {})):
        for m in r["members"]:
            w = ways.get(m["ref"]) if m["type"] == "way" and m.get("role") in ("outer", "") else None
            if not w or w["nodes"][0] != w["nodes"][-1] or any(n not in nodes for n in w["nodes"]): continue
            ring = [nodes[n] for n in w["nodes"]]
            cand.append((0 if inside(pos, ring) else dist(pos, ring), w["id"], ring, r["tags"]))
    cand.sort(key=lambda c: c[0])
    if not cand or cand[0][0] > 30: print(f"{addr}: no building within 30 m", file=sys.stderr); out.append({"name": name, "addr": addr, "pos": pos}); continue
    far, wid, ring, t = cand[0]
    try: h = float(str(t.get("height", "")).replace("m", "").strip())
    except ValueError: h = float(t["building:levels"]) * 3.4 if str(t.get("building:levels", "")).replace(".", "").isdigit() else 0
    print(f"{addr}: way {wid} {t.get('building')} {t.get('name', '')!r} {far:.0f} m from the point, height {h or 'unknown'}, {len(ring)} points")
    out.append({"name": name, "addr": addr, "pos": pos, "way": wid, "h": round(h, 1), "ring": [[round(x, 6), round(y, 6)] for x, y in ring]})
    time.sleep(1)
json.dump(out, open(os.path.join(ROOT, "site", "data", "wien", "ww_orte.json"), "w"), ensure_ascii=False, separators=(",", ":"))
