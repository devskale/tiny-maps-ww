#!/usr/bin/env python3
"""Wiens Gemeindebauten, die der Open-Data-Datensatz der Stadt (fetch_gembauten.py, GEMBAUTENFLOGD) nicht hat: die seit
2019 gebauten und die Wiener Wohnen anders verwaltet. Three lists, joined: the city's (the footprints), Wiener Wohnen's
own "Wohnen in Wien: Gemeindebauten" (wwpipe.at, monthly, CC BY 3.0 AT: 1,690 objects with their number, addresses,
years and flats — 86 of them are in no other list), and the list below, from Wikipedia's "Liste der Wiener
Gemeindebauten/<Bezirk>" (name, address, years, flats; CC BY-SA 4.0) and Wiener Wohnen's pages, read 2026-12, for
what neither has. A row of the list that is one of Wiener Wohnen's objects takes its year, flats and official address
from there; an object of Wiener Wohnen's that neither the city's list nor ours has becomes a row of its own.

An address is all a row needs: the city's address register resolves it (Adressservice Wien, data.gv.at, CC BY 4.0; a
point a Stiege, all of them kept). Where the register has the house under another name (the list follows Wiener
Wohnen's wording), the row carries that name; where it does not know the house, the row carries a point (its source
named), and Tachyon (GEOCODER_URL, docs/geocoder.md) is asked before that. The footprint is OpenStreetMap's building
there (Overpass, ODbL): QUELLE "osm". Where OpenStreetMap has none, it is the part of the city's building model at the
point (site/data/wien/bkm, scripts/fetch_bkm.py, CC BY 4.0; the model as it is now, by the city's WFS, where the copy
lags behind): QUELLE "bkm". An Anlage not finished has OpenStreetMap's building where it has one, else its
construction site (landuse=construction): QUELLE "baustelle"; where nothing is captured, its point alone. STATUS says
it: "fertig", "in Bau" (the year is the one it is finished in), "geplant".

What does not clearly belong stays out and is named in the output. A building belongs to an Anlage when it carries the
address (itself, or an address point in it), or carries the Hof's name, or the row names it; nothing is taken from the
next house. Three checks end a row with a message: (c) the address is that of an Anlage in the city's list (the old
Hof); (a) the register's point lies in an old Anlage and no building carries the address itself, unless the row says
why the new one stands there (on_old); (b) for a finished Anlage whose house is OpenStreetMap's, the floor area per flat, from the model's part heights and
OpenStreetMap's, lies outside 35 to 150 m2, unless the Gemeindebau is part of the building that carries the address
(teil). A relation's ways are joined by their ends, and a house under 25 m2 is no house of flats. Overpass's answers
are kept (data/wien/overpass-cache), as its servers fail for hours at a time; --force asks again. When no Overpass
server answers, OpenStreetMap's own API is asked for the square.
usage: fetch_gembauten_neu.py [--force]
"""
import difflib
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wien_sources as src
from wien_sources import (CACHE, UA, FORCE, OSM_FIRST, WW, addr_key, addr_parts, city, floor_area, height_of, in_ring, keep, metres, model_at, model_wfs, number_matches, osm_api,
                          osm_around, overpass, rings_of, spellings, split_address, sqm, street_key, tachyon, ww_objects, with_members)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "wien", "gemeindebauten.neu.osm.json")
OGD = os.path.join(ROOT, "data", "wien", "gemeindebauten.ogd.json")
UNTIL = 2026   # built by the end of this year
src.FORCE = FORCE
WWJSON = os.path.join(ROOT, "data", "wien", "gemeindebauten.ww.json")   # what it matched in the city's list (build.py)
EDITS = os.path.join(ROOT, "data", "wien", "gemeindebauten.edits.json")     # corrections by hand: add, exclude, edit (with reason, source, date)
# (the sources, the geometry and the address words are in scripts/wien_sources.py; scripts/gb_tool.py looks at one address)

# name ("" when the Anlage has none of its own), address, Bezirk, the year it is finished or planned to be, flats[, a dict]:
#   lookup: the register's name of the house, where the list has another
#   point:  [lat, lon] where no register knows the house
#   status: "in Bau" / "geplant" where the year alone does not say it (a year ahead is "geplant" unless something stands
#           there; a year reached without a finished house is "in Bau")
#   only:   the Anlage's houses in OpenStreetMap, where the address alone takes more than the Anlage
#   parts:  more houses of the Anlage in OpenStreetMap than the address names
#   teil:   the Gemeindebau is part of the building that carries the address
#   on_old: the Anlage stands in the footprint of an old one in the city's list
#   weil:   the reason and source of each of these, a string per key
NEU = [
    # Wiener Wohnen: "drei Bauteile, 7 bzw. 11 Geschoße"; the three ten-storey houses were mapped together and their
    # Stiegen 28-34 run across two of them
    ["", "Berresgasse 5", 22, 2025, 221, {"parts": [1258755528, 1258755549],
        "weil": {"parts": "Wiener Wohnen, Berresgasse (2025): „drei Bauteile, 7 bzw. 11 Geschoße“, 221 Wohnungen; OSM 1258755539/528/549: zehn Geschoße, direkt nebeneinander kartiert, Stiegen 28-34 über 528 und 539, Eingänge 549 „Berresgasse 7“"}}],
    # the model has 8.7 m there in 2026-12 (a shell): not a finished house of 98 flats
    ["", "Brockhausengasse 52-54", 22, 2026, 98, {"status": "in Bau", "weil": {"status": "Baukörpermodell der Stadt, 2026-12: 8,7 m (Rohbau); OpenStreetMap 1484223816/817 ohne Höhe; Wikipedia: Fertigstellung 2026"}}],
    ["", "Donaustadtstraße 35A", 22, 2026, 148],
    ["Lotte-Brainin-Hof", "Mela-Köhler-Gasse 5-7", 22, 2023, 76, {"lookup": "Mela-Köhler-Straße 7"}],
    ["", "Melangasse 1A", 22, 2029, 320],
    ["", "Weidingergasse 2", 22, 2027, 94],
    # Die Presse, 2019-11-05: the Hof „umfasst drei Baukörper“; of the ten OpenStreetMap houses at the address the
    # three of four storeys give its 120 small flats their floor area (the towers are others')
    ["Barbara-Prammer-Hof", "Fontanastraße 3", 10, 2019, 120, {"only": [760741675, 976504051, 976504046],
        "weil": {"only": "Die Presse, 05.11.2019: „drei Baukörper“, 120 Wohnungen, 90 % ein bis drei Zimmer (Wiener Wohnen): die drei viergeschoßigen Häuser 760741675, 976504051, 976504046 tragen die Adresse und haben zusammen rund 58 m2 Geschoßfläche je Wohnung; die Türme an derselben Adresse (682136526, 737007164, 1188462869, 682136523) sind nicht der Hof"}}],
    ["Willi-Resetarits-Hof", "Laxenburger Straße 4A", 10, 2024, 165],
    # one building of 6,900 m2 with two addresses and Stiegen 1-6: the Gemeindebau is part of it
    ["Eisring Süd", "Windtenstraße 10", 10, 2022, 124, {"teil": True, "only": [949527151],
        "weil": {"teil": "OpenStreetMap 949527151: ein Baukörper von 6.900 m2, Stiegen 1-6, Adressen Gußriegelstraße 40 und Windtenstraße 10; 362 m2 Geschoßfläche je Wohnung: der Gemeindebau ist ein Teil davon (Wiener Wohnen: „entlang der Windtenstraße“)"}}],
    ["Gemeindebau im ehemaligen Gaswerk Leopoldau", "Menzelstraße 5", 21, 2021, 46],
    # ("Ödenburger Straße 3b" is what Wiener Wohnen called the site; the seven-storey house is Ottilie-Bondy-Promenade 9)
    ["", "Ödenburger Straße 3b", 21, 2023, 74, {"lookup": "Ottilie-Bondy-Promenade 9", "teil": True,
        "weil": {"teil": "OpenStreetMap 1298763195: 2.150 m2 in sieben Geschoßen, 205 m2 Geschoßfläche je Wohnung; Wiener Wohnen: die 74 Wohnungen liegen „im Stadtquartier Ödenburgerstraße 3b“ neben weiteren Anlagen auf zehn Bauplätzen: der Gemeindebau ist ein Teil des Gebäudes"}}],
    # the new six-storey house stands where a low building of the 1966 Anlage stood; OpenStreetMap's house carries the address
    ["Sabine-Oberhauser-Hof", "Opitzgasse 29A", 13, 2025, 62, {"on_old": True,
        "weil": {"on_old": "OpenStreetMap 187090709 trägt die Adresse Opitzgasse 29A selbst; das Baukörpermodell hat dort 23 Teile von 12-19 m; im Grundriss der Stadt (2004) lag hier ein Flachbau der Anlage Montecuccoliplatz 1-3 (1966)"}}],
    ["", "Ljuba-Welitsch-Promenade 18", 3, 2026, 146],
    ["", "Dr.-Natterer-Gasse 4A", 2, 2024, 118],
    # presse.wien.gv.at, 03.11.2022: the new building was built "an Stelle einer alten Hochgarage" of the 1970s Anlage
    ["Karlheinz-Hora-Hof (neuer Teil)", "Handelskai 214A", 2, 2022, 332, {"on_old": True,
        "weil": {"on_old": "presse.wien.gv.at, 03.11.2022: die bestehende Anlage der 1970er „wurde durch einen neuen Gemeindebau - an Stelle einer alten Hochgarage - ergänzt“; das Baukörpermodell hat dort sieben Teile von 22-33 m (66 m2 je Wohnung), OpenStreetMap nur das eingeschoßige Podest 915712"}}],
    ["", "Wehlistraße 161A", 2, 2025, 102],
    # Wiener Wohnen: Baustart Sommer 2025; Wikipedia has no house number, the point is Wikidata's (Q136334609)
    ["", "Meischlgasse", 23, 2027, 203, {"status": "in Bau", "point": [48.1412454, 16.3213653],
        "weil": {"point": "Wikidata Q136334609 (CC0); Wiener Wohnen: Baustart Sommer 2025, 203 Wohnungen im neuen Stadtquartier Liesing"}}],
    ["Friederike-Mayröcker-Hof", "Schönbrunner Straße 76", 5, 2025, 15],
    ["", "Spengergasse 45", 5, 2027, 21],
    ["Rudolf-Hundstorfer-Hof", "Stumpergasse 56", 6, 2025, 45],
    ["Gemeindebau im Wildgarten", "Wildgartenweg 5", 12, 2021, 123, {"lookup": "Wildgartenallee 5"}],
    ["Elisabeth-Schindler-Hof", "Wolfganggasse 55", 12, 2022, 105],
    ["", "Apollogasse 19", 7, 2026, 46],
    # the new house is not captured yet: the register's point lies in the old Anlage Muhrhoferweg 1-5 (1973)
    ["", "Hoefftgasse 8", 11, 2026, 52],
    # in Wikipedia's list with 0 flats: the address is that of the 1929 Anlage, which the city's list has
    ["", "Schäffergasse 10-12", 4, 2023, 0],
    # Wiener Wohnen: Baustart Winter/Frühjahr 2026, finished spring 2028, an extension of Rudolf-Hitzinger-Hof; the
    # point is Wikidata's (Q136334601)
    ["", "Ichagasse", 21, 2028, 102, {"status": "in Bau", "point": [48.2597766, 16.4195833],
        "weil": {"point": "Wikidata Q136334601 (CC0); Wiener Wohnen: 102 Wohnungen als Erweiterung des Rudolf-Hitzinger-Hofs, Baustart 2026, Fertigstellung Frühjahr 2028; ohne Hausnummer"}}],
]


def rows_with_ww(ogd):
    """the rows to work on and, for build.py, {city OBJECTID: number of Wiener Wohnen's object}: the list above, each row
    that is one of Wiener Wohnen's objects with its year, flats and official address, and an object of Wiener Wohnen's
    that neither the city's list nor ours has as a row of its own"""
    ww = ww_objects() or []
    by_addr, by_name = {}, {}
    for w in ww:
        for a in [w["addr"], w["name"]] + w["others"]:
            k = addr_key(a)
            if k:
                by_addr.setdefault(k, w)
        if w["name"]:
            by_name.setdefault(street_key(w["name"]), w)
    import difflib
    ogd_id, covered = {}, set()
    by_bezirk = {}
    for w in ww:
        for k in [addr_key(w["addr"])] + [addr_key(a) for a in w["others"]]:
            if k:
                by_bezirk.setdefault((w["bezirk"], k[1]), []).append((k[0], w))
    for f in ogd:
        p = f["properties"]
        k = addr_key(p["ADRESSE"] or "")
        w = by_addr.get(k) or by_addr.get(addr_key(p["HOFNAME"] or "")) or by_name.get(street_key(p["HOFNAME"] or ""))
        # (the city wrote some streets abbreviated, "KAISER-EBERSDF.-STR.": the same numbers on a name that is alike)
        for kk in (k, addr_key(p["HOFNAME"] or "")):
            if w or not kk:
                continue
            for street, cand in by_bezirk.get((int(p["BEZIRK"]), kk[1]), []):
                if difflib.SequenceMatcher(None, kk[0], street).ratio() >= 0.8:
                    w = cand
                    break
        if w:
            ogd_id[p["OBJECTID"]] = w["id"]
            covered.add(w["id"])
    rows, used = [], set()
    for r in NEU:
        name, addr, bezirk, year, flats, *tail = r
        x = dict(tail[0]) if tail and isinstance(tail[0], dict) else {}
        x["hand"] = True
        w = by_addr.get(addr_key(addr)) or (by_name.get(street_key(name)) if name else None) or by_addr.get(addr_key(x.get("lookup", "")))
        if w:
            used.add(w["id"])
            x["ww"], x["more"], x["hand"], x["text"] = w["id"], w["others"], True, w.get("text", False)
            if w["flats"]:
                flats = w["flats"]
            if w["year"]:
                year = w["year"]
            addr, bezirk, name = w["addr"], w["bezirk"] or bezirk, name or w["name"]
        rows.append([name, addr, bezirk, year, flats, x])
    seen_addr = set()
    for w in ww:
        if w["id"] in used or w["id"] in covered or (addr_key(w["addr"]) in seen_addr and addr_key(w["addr"])):
            continue
        seen_addr.add(addr_key(w["addr"]))
        x = {"ww": w["id"], "more": w["others"], "text": w.get("text", False), "weil": {"ww": f"Wohnen in Wien (wwpipe.at), Objekt {w['id']}"}}
        if w["year"] >= 2005:   # a new house in the grounds of an old Anlage: Wiener Wohnen's list says it stands there
            x["on_old"] = x["on_old_auto"] = True
            x["weil"]["on_old"] = f"Wohnen in Wien (wwpipe.at), Objekt {w['id']}, Baujahr {w['year']}"
        rows.append([w["name"], w["addr"], w["bezirk"], w["year"], w["flats"], x])
    return rows, ogd_id


def rows_with_edits(rows):
    """the corrections by hand (data/wien/gemeindebauten.edits.json) over the rows of the lists: `exclude` takes rows
    away (by address, or by the number of Wiener Wohnen's object), `edit` sets fields of a row, `add` is a row of its
    own. Every entry has its reason, its source and its date; one that hits no row is named, so none goes stale
    unseen. Returns the rows and the names of those that hit nothing"""
    if not os.path.exists(EDITS):
        return rows, []
    edits = json.load(open(EDITS))
    missed = []

    def find(entry):
        k = addr_key(entry.get("address", ""))
        hits = [r for r in rows if (entry.get("ww") and r[5].get("ww") == str(entry["ww"])) or (k and addr_key(r[1]) == k)]
        if not hits:
            missed.append(entry.get("address") or f"Objekt {entry.get('ww')}")
        return hits
    for entry in edits.get("exclude", []):
        rows = [r for r in rows if r not in find(entry)]
    for entry in edits.get("edit", []):
        for r in find(entry):
            for key, value in entry.get("set", {}).items():
                if key in ("name", "address", "bezirk", "year", "flats"):
                    r[{"name": 0, "address": 1, "bezirk": 2, "year": 3, "flats": 4}[key]] = value
                else:
                    r[5][key] = value
            r[5].setdefault("weil", {})["edit"] = f"{entry.get('reason', '')} ({entry.get('source', '')}, {entry.get('date', '')})".strip(" ()")
            r[5]["edit"] = entry
    more = []
    for entry in edits.get("add", []):
        x = {k: v for k, v in entry.items() if k in ("status", "lookup", "point", "only", "parts", "teil", "on_old")}
        x["hand"], x["edit"] = True, entry
        x["weil"] = {"row": f"{entry.get('reason', '')} ({entry.get('source', '')}, {entry.get('date', '')})"}
        more.append([entry.get("name", ""), entry["address"], int(entry["bezirk"]), int(entry["year"]), int(entry.get("flats") or 0), x])
    return rows + more, missed


def main():
    # the old Anlagen: their footprints (a new house must not be taken for theirs) and their addresses
    old, old_addr = [], set()
    if os.path.exists(OGD):
        for f in json.load(open(OGD))["features"]:
            g, p = f["geometry"], f["properties"]
            street, numbers = split_address(p["ADRESSE"] or "")
            old_addr.add((int(p["BEZIRK"]), street, frozenset(numbers)))
            for poly in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
                xs, ys = [q[0] for q in poly[0]], [q[1] for q in poly[0]]
                old.append((min(xs), min(ys), max(xs), max(ys), poly[0], p["HOFNAME"] or p["ADRESSE"], p["BAUJAHR"], int(p["WOHNUNGSANZAHL"] or 0)))
    def old_at(x, y):
        return next((o for o in old if o[0] <= x <= o[2] and o[1] <= y <= o[3] and in_ring(x, y, o[4])), None)
    def in_old(x, y):
        o = old_at(x, y)
        return f"{o[5]} ({o[6]})" if o else ""
    def model_pts(pts):
        return [q for la, lo, _ in pts for q in (model_at(la, lo) or model_wfs(la, lo) or [])]

    feats, left, notes = [], [], []
    ogd = json.load(open(OGD))["features"] if os.path.exists(OGD) else []
    for f in ogd:
        if f["properties"]["ADRESSE"]:
            street, numbers = split_address(f["properties"]["ADRESSE"])
            old_addr.add((int(f["properties"]["BEZIRK"]), street, frozenset(numbers)))
    rows, ogd_id = rows_with_ww(ogd)
    rows, missed = rows_with_edits(rows)
    if missed:
        print("edits without a hit:", "; ".join(missed), flush=True)
    if ogd_id:
        os.makedirs(os.path.dirname(WWJSON), exist_ok=True)
        json.dump({"ogd": ogd_id, "modified": time.strftime("%Y-%m-%d", time.localtime(os.path.getmtime(WW)))}, open(WWJSON, "w"))
        print("wohnen in wien:", len(ogd_id), "of the city's rows are its objects;", len(rows) - len(NEU), "objects of its own added", flush=True)
    for n, (name, addr, bezirk, year, flats, *tail) in enumerate(rows):
        x = tail[0] if tail and isinstance(tail[0], dict) else {}
        weil = x.get("weil", {})
        project = bool(x.get("ww")) and not year and not flats and not x.get("text")   # (Wiener Wohnen's list has its projects before they have a year; an old house without year and flats has a text)
        street, numbers = addr_parts(addr)
        if (bezirk, street, frozenset(numbers)) in old_addr:
            left.append(f"{addr}: already in the city's list: the address of the old Anlage")
            continue
        lookups = spellings(x.get("lookup", addr)) + x.get("more", [])
        pts, seen = [], set()
        for a in lookups:
            for la, lo, label in city(a) or []:
                if (round(la, 6), round(lo, 6)) not in seen:
                    seen.add((round(la, 6), round(lo, 6)))
                    pts.append((la, lo, label))
        if pts:
            print(f"  {addr}: the city's register has {len(pts)} point(s)" + (f" as {', '.join(lookups)}" if lookups != [addr] else ""), flush=True)
        elif (found := tachyon(addr)):
            pts = [(*found, addr)]
        elif x.get("point"):
            pts = [(*x["point"], addr)]
            print(f"  {addr}: the list's point {x['point'][0]:.5f},{x['point'][1]:.5f} ({weil.get('point', 'no register knows the house')[:90]})", flush=True)
        else:
            left.append(f"{addr}: no address register knows it, and the row has no point")
            continue
        lat, lon = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
        city_pts = [(p[1], p[0]) for p in pts]
        # (a) the register's points in an old Anlage: nothing there is the new one's unless the row says why it stands there
        point_old = "; ".join(sorted({in_old(lo, la) for la, lo, _ in pts} - {""}))
        if x.get("ww") and not x.get("hand") and point_old and year <= 2004 and not project:
            # (the city's list has an Anlage under its main address, Wiener Wohnen's its parts by their own: Leystraße 23
            # and Friedrich-Engels-Platz 9 are rows of Friedrich-Engels-Platz 1; Salvatorgasse 10 is Fischerstiege 1-7.
            # Most of the points in one of the city's, or one with as many flats or the same street, says so; a point
            # at the entrance of a neighbour's house does not)
            inside = [o for o in (old_at(lo, la) for la, lo, _ in pts) if o]
            same = any(o[7] == flats and flats for o in inside) or any(street_key(o[5]) == street for o in inside)
            if len(inside) == len(pts) or len(inside) * 2 >= len(pts) or same:
                left.append(f"{addr}: Wiener Wohnen's object {x['ww']} is part of the city's Anlage {point_old}: already on the map")
                continue
        blocked = bool(point_old) and not x.get("on_old")
        model_blocked = bool(point_old) and bool(x.get("on_old_auto"))   # (the model cannot tell the new house from the old one)
        # known not to be finished (a year ahead, or the row says so): no old house at the address is the new one's, only
        # one that carries the address itself or is tagged under construction; the model cannot tell new from old
        strict = year > UNTIL or project or x.get("status") in ("in Bau", "geplant")
        radius = max(160, int(max(metres((lon, lat), xy) for xy in city_pts)) + 60)
        q = (f'[out:json][timeout:120];(way["building"](around:{radius},{lat},{lon});relation["building"](around:{radius},{lat},{lon});'
             f'node["addr:housenumber"](around:{radius + 40},{lat},{lon}););out tags geom;')
        api = lambda: osm_around(pts, lat, lon, radius + 40)
        d = (api() or overpass(q, attempts=1) if OSM_FIRST else overpass(q, attempts=1) or api()) or overpass(q)
        els = with_members(d["elements"]) if d else []
        points = [(e["lon"], e["lat"]) for e in els if e["type"] == "node"
                  and street_key(e["tags"].get("addr:street", "")) == street and number_matches(e["tags"].get("addr:housenumber"), numbers)]
        houses, how, refused = [], set(), []
        for e in els:
            if e["type"] == "node":
                continue
            polys = rings_of(e)
            if not polys or sum(sqm(p[0]) for p in polys) < 25:   # (a kiosk, a shed: no house of flats)
                continue
            t = e.get("tags", {})
            if "building" not in t:   # (the API's square has every way: the ground under a point is not a house)
                continue
            outer = polys[0][0]
            cx, cy = sum(p[0] for p in outer[:-1]) / (len(outer) - 1), sum(p[1] for p in outer[:-1]) / (len(outer) - 1)
            in_row = e["id"] in x.get("only", []) or e["id"] in x.get("parts", [])
            by_address = street_key(t.get("addr:street", "")) == street and number_matches(t.get("addr:housenumber"), numbers)
            by_name = bool(name) and street_key(t.get("name", "")) == street_key(name)
            in_points = any(in_ring(px, py, p[0]) for p in polys for px, py in points + city_pts)
            under = t.get("building") == "construction" or "construction" in t
            # (known not to be finished: a house tagged under construction, one the row names, or one that carries the address
            # itself where the row is written by hand; Wiener Wohnen's projects without a year take a tagged site only: a
            # house with the address inside an old Anlage is the old one's)
            if strict and not (under or in_row or (by_address and x.get("hand") and not project)):
                continue
            if not (in_row if "only" in x else in_row or by_address or by_name or in_points):
                continue
            # (a house with the entrances of other addresses in it too, and no address of its own, is several Anlagen's:
            # the model's parts at the points say which is this one's)
            others = {street_key(n["tags"].get("addr:street", "")) + " " + n["tags"].get("addr:housenumber", "").casefold()
                      for n in els if n["type"] == "node" and "addr:housenumber" in n.get("tags", {}) and any(in_ring(n["lon"], n["lat"], p[0]) for p in polys)}
            others = {o for o in others if o.split(" ")[0] != street or o.split(" ", 1)[1] not in numbers} - {""}
            if others and not by_address and not in_row and not by_name and not x.get("hand"):   # (a hand-written row says its house)
                notes.append(f"{addr}: {e['id']} not taken alone: the entrances of {', '.join(sorted(others))[:70]} are in it too")
                continue
            o = old_at(cx, cy)
            if o and not (by_address and x.get("on_old")):
                refused.append(f"{e['id']} lies in {o[5]} ({o[6]})" + (", though it carries the address: the row would have to say why (on_old)" if by_address else ""))
                continue
            houses.append((e, polys))
            how.update(w for w, yes in (("address", by_address), ("name", by_name), ("named in the row", in_row), ("address point", in_points)) if yes)
        if "only" in x and [i for i in x["only"] if i not in (e["id"] for e, _ in houses)]:
            left.append(f"{addr}: the row's houses {[i for i in x['only'] if i not in (e['id'] for e, _ in houses)]} are not in OpenStreetMap's answer: " + "; ".join(refused))
            continue
        polys, height, quelle, note = [], 0, "", ""
        teil = 1 if x.get("teil") else 0
        if houses:
            polys = [p for _, ps in houses for p in ps]
            height = max((height_of(e.get("tags", {})) for e, _ in houses), default=0)
            quelle, note = "osm", f"by {'+'.join(sorted(how))}, ways {[e['id'] for e, _ in houses]}"
        elif not blocked and not strict and not model_blocked:
            part = model_pts(pts)
            if part:
                seen = set()
                for rings, h in part:
                    key = tuple((round(a, 6), round(b, 6)) for a, b in rings[0])
                    if key not in seen:
                        seen.add(key)
                        polys.append(rings)
                    height = max(height, h)
                quelle, note = "bkm", f"from the city's building model, {height} m, {len(polys)} part(s)"
        # the status where the row does not say it: the year says it is finished when a house stands in the footprint
        if strict:
            status = x.get("status") or ("in Bau" if polys or year <= UNTIL else "geplant") if year else (x.get("status") or ("in Bau" if polys else "geplant"))
        else:
            # (one of Wiener Wohnen's objects finished before this year without a captured house is a marker in red)
            tall = polys and (height >= 5 or (quelle == "osm" and any(h >= 5 for _, h in model_pts(pts))))
            status = "fertig" if tall or (not polys and year < UNTIL and x.get("ww")) else "in Bau"
        if not polys and status != "fertig":
            # nothing built in OpenStreetMap or the model: the construction site, else the point alone
            site = []
            for e in els if d and "elements" in d and any(e.get("tags", {}).get("landuse") == "construction" for e in els if e["type"] != "node") else (api() or {"elements": []})["elements"]:
                if e["type"] != "node" and e.get("tags", {}).get("landuse") == "construction":
                    site += [p for p in rings_of(e) if any(in_ring(px, py, p[0]) for px, py in city_pts)]
            if site:
                polys, quelle, note = site, "baustelle", f"the construction site in OpenStreetMap, {sum(sqm(p[0]) for p in site):.0f} m2"
                status = "in Bau"
        # (b) the floor area per flat of a finished Anlage from OpenStreetMap's whole house, by the model's part heights
        # (and OpenStreetMap's where the model has nothing): outside 35 to 150 m2 a house too many or too few is in it
        if status == "fertig" and not teil and flats and quelle == "bkm":
            notes.append(f"{addr}: not to check: the footprint is the model's parts at the points, not a whole house ({note})")
        if status == "fertig" and not teil and flats and quelle == "osm":
            floor, covered, area = floor_area(polys, lat, lon)
            if covered < area / 2 and height:
                floor += (area - covered) * max(1, round((height - 1) / 3.1))
            mq = floor / flats
            if covered < area / 2 and not height:
                notes.append(f"{addr}: not to check: {area:.0f} m2 of footprint, the model covers {covered:.0f}, OpenStreetMap has no height ({note})")
            elif not 35 <= mq <= 150 and (x.get("ww") or x.get("edit")) and mq > 150:
                notes.append(f"{addr}: {mq:.0f} m2 of floor area per flat ({area:.0f} m2): the footprint is probably a part of the Anlage; {note}")
            elif mq < 35 and (x.get("ww") or x.get("edit")) and "only" not in x and not blocked and not strict and not model_blocked:
                # too few houses for Wiener Wohnen's flats: the model's parts at the points complete them
                more = [rings for rings, h in model_pts(pts) if not any(in_ring(rings[0][0][0], rings[0][0][1], p[0]) for p in polys)]
                if more:
                    polys += more
                    print(f"  {addr}: {mq:.0f} m2 of floor area per flat in OpenStreetMap's houses alone: {len(more)} of the model added", flush=True)
                    note += f"; completed by {len(more)} part(s) of the city's model"
            elif not 35 <= mq <= 150 and (x.get("ww") or x.get("edit")):
                notes.append(f"{addr}: {mq:.0f} m2 of floor area per flat ({area:.0f} m2): the footprint is probably a part of the Anlage; {note}")
            elif not 35 <= mq <= 150:
                left.append(f"{addr}: {mq:.0f} m2 of floor area per flat ({area:.0f} m2, the model covers {covered:.0f}): a house too many or too few; {note}")
                continue
            print(f"  {addr}: {mq:.0f} m2 of floor area per flat", flush=True)
        p = {"OBJECTID": 9000000 + n, "HOFNAME": name or addr.upper(), "ADRESSE": addr, "BEZIRK": bezirk, "BAUJAHR": str(year),
             "WOHNUNGSANZAHL": flats, "PDFLINK": "", "HOEHE": round(height, 1), "QUELLE": quelle or "punkt", "STATUS": status, "TEIL": teil}
        if x.get("ww"):
            p["WW"] = x["ww"]
        kind = f", part of the building that carries the address" if teil else ""
        if polys:
            feats.append({"type": "Feature", "geometry": {"type": "MultiPolygon", "coordinates": polys}, "properties": p})
            print(f"{addr}: {len(polys)} footprint(s), {quelle}, {status}{kind}, {note}" + (f" (the points lie in the old Anlage {point_old}: {weil.get('on_old', '')[:70]})" if point_old else ""), flush=True)
        else:
            feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": p})
            print(f"{addr}: no house captured, {status}: the point alone" + (f" (it lies in the old Anlage {point_old})" if point_old else ""), flush=True)
        if refused:
            notes.append(f"{addr}: not taken: " + "; ".join(refused))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump({"type": "FeatureCollection", "features": feats}, open(OUT, "w"), ensure_ascii=False)
    print("gemeindebauten neu:", len(feats), "anlagen,", sum(1 for f in feats if f["properties"]["STATUS"] == "fertig"), "fertig;",
          sum(1 for f in feats if f["geometry"]["type"] == "Point"), "points alone;", "left out:", "; ".join(left) or "none")
    for note in notes:
        print("  note:", note)


if __name__ == "__main__":
    main()
