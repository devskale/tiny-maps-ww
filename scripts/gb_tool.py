#!/usr/bin/env python3
"""Look at one place, a list or the built data of Wien's Gemeindebauten — what the pipeline sees, without reading its code.

  gb_tool.py address "Fontanastraße 3" [--radius 150]   the register's points, Wiener Wohnen's object, the Anlage in our data,
                                                        OpenStreetMap's houses around (id, storeys, height, area, address,
                                                        distance), the building model's heights, the city's list around
  gb_tool.py point 48.1406 16.4101 [--radius 150]       the same around a point
  gb_tool.py map "Fontanastraße 3" [out.png] [half_m]   a plan of it: houses blue (id, storeys, height), the model grey with its
                                                        height, the city's list orange, register points purple, ours red
  gb_tool.py lists                                      the three lists against each other: the city's, Wiener Wohnen's, ours
  gb_tool.py data                                       what scripts/build.py made of it

Every question to a server is answered from data/wien/overpass-cache once asked (scripts/wien_sources.py).
usage: gb_tool.py <command> ...
"""
import collections
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wien_sources as S
from wien_sources import addr_key, addr_parts, city, in_ring, metres, osm_around, rings_of, spellings, split_address, sqm, street_key, with_members, ww_objects

ROOT = S.ROOT
OGD = os.path.join(ROOT, "data", "wien", "gemeindebauten.ogd.json")            # the city's list (raw)
NEU = os.path.join(ROOT, "data", "wien", "gemeindebauten.neu.osm.json")        # what the fetch wrote
DATA = os.path.join(ROOT, "site", "data", "wien", "gemeindebauten.json")       # what the build wrote


def city_list():
    """the city's Anlagen as (name, year, flats, Bezirk, outer ring, box)"""
    out = []
    if os.path.exists(OGD):
        for f in json.load(open(OGD))["features"]:
            p, g = f["properties"], f["geometry"]
            for poly in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
                xs, ys = [q[0] for q in poly[0]], [q[1] for q in poly[0]]
                out.append((p["HOFNAME"] or p["ADRESSE"], p["BAUJAHR"], p["WOHNUNGSANZAHL"], int(p["BEZIRK"]), poly[0], (min(xs), min(ys), max(xs), max(ys))))
    return out


def old_at(old, x, y):
    return next((o for o in old if o[4 + 1][0] <= x <= o[5][2] and o[5][1] <= y <= o[5][3] and in_ring(x, y, o[4])), None)


def look(lat, lon, addr=None, radius=150, pts=()):
    old = city_list()
    print(f"=== {addr or f'{lat:.5f},{lon:.5f}'}")
    pts = list(pts) or (sum((city(a) or [] for a in spellings(addr)), []) if addr else [])
    if pts:
        print(f"Adressservice der Stadt: {len(pts)} Punkt(e)" + (f" ({', '.join(sorted({p[2] for p in pts}))[:120]})" if len(pts) <= 12 else ""))
        for la, lo, label in pts[:12]:
            o = old_at(old, lo, la)
            print(f"   {label:40s} {la:.5f},{lo:.5f}" + (f"   in der Anlage der Stadt: {o[0]} ({o[1]})" if o else ""))
        if len(pts) > 12:
            print(f"   ... {len(pts) - 12} weitere")
    if addr:
        k = addr_key(addr)
        for w in ww_objects() or []:
            if k and (k in {addr_key(w["addr"])} | {addr_key(a) for a in w["others"]} | {addr_key(w["name"])}) or (w["name"] and street_key(w["name"]) == street_key(addr)):
                print(f"Wohnen in Wien: Objekt {w['id']} | {w['name']} | {w['addr']} | {w['year'] or '–'} | {w['flats']} WH | weitere Adressen: {w['others'][:4]}")
        if os.path.exists(DATA):
            d = json.load(open(DATA)); w_of = {v: k for k, v in d.get("w", {}).items()}
            for i, r in enumerate(d["a"]):
                if addr and (street_key(r[0]) == street_key(addr) or (r[1] and street_key(r[1]) == street_key(addr)) or (k and addr_key(r[1] or r[0]) == k)):
                    print(f"unsere Daten: Zeile {i} | {r[0]} | {r[1]} | {r[2]}. Bezirk | {r[3]} | {r[4]} WH | {len(r) > 7 and ('Höhe ' + str(r[7]) + ', Quelle ' + r[8] + ', Status ' + ['fertig', 'in Bau', 'geplant'][r[9]] + (', Teil des Gebäudes' if len(r) > 10 and r[10] else '')) or 'Stadt-Liste'} | WW {w_of.get(i, '–')}")
    d = osm_around(pts, lat, lon, radius) if pts else S.osm_api(lat, lon, radius)
    els = with_members(d["elements"]) if d else []
    rows = []
    for e in els:
        if e["type"] == "node":
            continue
        t = e.get("tags", {})
        polys = rings_of(e)
        if not polys:
            continue
        area = sum(S.sqm(p[0]) for p in polys)
        dist = min(S.metres((lon, lat), p) for p in polys[0][0])
        if dist > radius or (area < 25 and "building" in t):
            continue
        rows.append((dist, e["type"][:3], e["id"], area, S.height_of(t), t.get("building"), t.get("building:levels"), t.get("height"), (t.get("addr:street", "") + " " + t.get("addr:housenumber", "")).strip(), t.get("name", ""), t.get("landuse", ""), "building" in t))
    print(f"OpenStreetMap rundum ({'building' in '' or ''}Häuser und Flächen bis {radius:.0f} m):")
    for r in sorted(rows)[:40]:
        if not r[11] and r[10] != "construction":
            continue
        kind = r[5] if r[11] else "landuse=" + r[10]
        print(f"   {r[0]:4.0f} m  {r[1]} {r[2]:>11d}  {r[3]:6.0f} m²  h={r[4]:5.1f}  {kind[:22]:22s} L{r[6] or '?':>4s}  {r[8][:28]:28s} {r[9][:30]}")
    parts = S.wfs_parts(lat, lon) or []
    hs = []
    for part in parts:
        h, base, *prings = part
        if base > 0 or h < 2 or not prings:
            continue
        ring = prings[0]
        if any(in_ring(lo, la, ring) for la, lo, _ in pts) if pts else in_ring(lon, lat, ring):
            hs.append((round(S.sqm(ring)), h))
    print("Baukörpermodell der Stadt am Punkt:", sorted(hs, reverse=True)[:8] or "kein Gebäude")
    if addr and os.path.exists(NEU):
        for f in json.load(open(NEU))["features"]:
            p = f["properties"]
            if p["ADRESSE"] == addr:
                g = f["geometry"]
                n = len(g["coordinates"]) if g["type"] == "MultiPolygon" else 0
                print(f"Fetch-Ausgabe: {g['type']} {n} Teil(e), Quelle {p['QUELLE']}, Status {p['STATUS']}, Höhe {p['HOEHE']}, WW {p.get('WW', '–')}")


def plan(addr, out, half):
    from PIL import Image, ImageDraw
    old = city_list()
    pts = sum((city(a) or [] for a in spellings(addr)), [])
    neu = next((f for f in json.load(open(NEU))["features"] if f["properties"]["ADRESSE"] == addr), None) if os.path.exists(NEU) else None
    if neu and neu["geometry"]["type"] == "MultiPolygon":
        fp = [poly[0] for poly in neu["geometry"]["coordinates"]]
    elif pts:
        fp = [[(lo, la), (lo, la)] for la, lo, _ in pts]
    else:
        sys.exit("kein Punkt zu der Adresse")
    cx = sum(q[0] for r in fp for q in r) / sum(len(r) for r in fp); cy = sum(q[1] for r in fp for q in r) / sum(len(r) for r in fp)
    W, mpp = 1000, 2 * half / W
    px = lambda x, y: (W / 2 + (x - cx) * 74000 / mpp, W / 2 - (y - cy) * 111000 / mpp)
    img = Image.new("RGB", (W, W), "white"); d = ImageDraw.Draw(img)
    for part in S.wfs_parts(cy, cx) or []:
        h, base, *prings = part
        if base > 0 or h < 2 or not prings:
            continue
        ring = [px(*q) for q in prings[0]]
        d.polygon(ring, fill=(236, 236, 236), outline=(150, 150, 150))
        c = ring[len(ring) // 2]; d.text((c[0] - 8, c[1] - 5), f"{h:.0f}", fill=(90, 90, 90))
    for o in old:
        if abs(o[5][0] - cx) * 74000 > half * 1.5:
            continue
        d.polygon([px(*q) for q in o[4]], outline=(230, 140, 0), width=2)
        c = px(*o[4][len(o[4]) // 2]); d.text((c[0] - 10, c[1] + 6), f"{o[0][:14]} {o[1]}", fill=(200, 110, 0))
    els = with_members((osm_around(pts, cy, cx, half + 60) if pts else S.osm_api(cy, cx, half + 60))["elements"])
    ours = {tuple(map(tuple, r[0])) for r in fp}
    for e in els:
        if e["type"] == "node":
            continue
        t = e.get("tags", {})
        if "building" not in t and t.get("landuse") != "construction":
            continue
        ps = rings_of(e)
        if not ps or sum(S.sqm(p[0]) for p in ps) < 40:
            continue
        mine = any(tuple(map(tuple, p[0])) in ours for p in ps)
        ring = [px(*q) for q in ps[0][0]]
        d.polygon(ring, outline=(220, 0, 0) if mine else (0, 90, 200), width=3 if mine else 2)
        d.text((min(q[0] for q in ring), max(min(q[1] for q in ring) - 22, 0)), f"{str(e['id'])[-6:]} L{t.get('building:levels', '-')} {t.get('height', '')[:5]} {t.get('addr:housenumber', '')}", fill=(200, 0, 0) if mine else (0, 60, 160))
    for la, lo, label in pts:
        x, y = px(lo, la); d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(160, 0, 160))
    d.line([(20, W - 20), (20 + 50 / mpp, W - 20)], fill="black", width=3); d.text((22, W - 40), "50 m", fill="black")
    d.text((20, 20), f"{addr}: blau OSM (id, Geschoße, Höhe, Hausnummer), grau Modell (Höhe), orange Stadt-Liste, rot unsere Fläche, lila Adresspunkte", fill="black")
    img.save(out); print(out)


def lists():
    ogd = json.load(open(OGD))["features"] if os.path.exists(OGD) else []
    ww = ww_objects() or []
    by_addr, by_name = {}, {}
    for w in ww:
        for a in [w["addr"], w["name"]] + w["others"]:
            if (k := addr_key(a)):
                by_addr.setdefault(k, w)
        if w["name"]:
            by_name.setdefault(street_key(w["name"]), w)
    hit, seen = set(), set()
    for f in ogd:
        p = f["properties"]
        if p["OBJECTID"] in seen:
            continue
        seen.add(p["OBJECTID"])
        w = by_addr.get(addr_key(p["ADRESSE"] or "")) or by_addr.get(addr_key(p["HOFNAME"] or "")) or by_name.get(street_key(p["HOFNAME"] or ""))
        if w:
            hit.add(w["id"])
    anlagen = {(f["properties"]["HOFNAME"], f["properties"]["ADRESSE"], f["properties"]["BAUJAHR"]) for f in ogd}
    print(f"Stadt-Liste: {len(ogd)} Zeilen, {len(anlagen)} Anlagen (Baujahr {min(a[2] for a in anlagen if a[2])}–{max(a[2] for a in anlagen if a[2])})")
    print(f"Wohnen in Wien: {len(ww)} Objekte, {sum(w['flats'] for w in ww)} Wohnungen; {len(hit)} davon der Stadt-Liste zugeordnet (genau Adresse/Name)")
    only = [w for w in ww if w["id"] not in hit]
    print(f"nur bei Wiener Wohnen (genau gematcht): {len(only)}; die neuesten:")
    for w in sorted(only, key=lambda w: -w["year"])[:25]:
        print(f"   {w['year'] or '–':>4} {w['name'][:40]:40s} {w['addr'][:30]:30s} {w['flats']:>5} WH  id {w['id']}")
    if os.path.exists(DATA):
        data()
    if os.path.exists(NEU):
        neu = json.load(open(NEU))["features"]
        print(f"Fetch-Ausgabe: {len(neu)} Anlagen,", collections.Counter(f["properties"]["STATUS"] for f in neu), collections.Counter(f["properties"]["QUELLE"] for f in neu))


def data():
    d = json.load(open(DATA)); a, p = d["a"], d["p"]
    st = collections.Counter((r[9] if len(r) > 9 else 0) for r in a)
    print(f"Gebaute Daten: {len(a)} Anlagen ({st[0]} fertig, {st[1]} in Bau, {st[2]} geplant), {len(p)} Teile, {len(d.get('w', {}))} WW-Nummern, {os.path.getsize(DATA) // 1024} KB")
    if len(a) and len(a[0]) > 7:
        print("Quellen der Zeilen aus dem Fetch:", collections.Counter(r[8] for r in a if len(r) > 8))


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args[0] not in ("address", "point", "map", "lists", "data"):
        sys.exit(__doc__)
    radius = float(args[args.index("--radius") + 1]) if "--radius" in args else 150
    args = [a for i, a in enumerate(args) if a != "--radius" and (i == 0 or args[i - 1] != "--radius")]
    if args[0] == "address":
        look(None, None, addr=args[1], radius=radius)
    elif args[0] == "point":
        look(float(args[1]), float(args[2]), radius=radius)
    elif args[0] == "map":
        plan(args[1], args[2] if len(args) > 2 else "plan.png", float(args[3]) if len(args) > 3 else 130)
    elif args[0] == "lists":
        lists()
    else:
        data()
