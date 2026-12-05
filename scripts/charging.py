#!/usr/bin/env python3
"""Every public charging station for cars in Austria, from OpenStreetMap, in one small file for the charger card and
the route planner's "free charger nearby" (site/data/at/laden.json; docs/charging.md).

data/at/*.osm.json and data/<city>/pois.osm.json (scripts/fetch_austria.py, fetch_city.py), Stadt Wien's charger list
(data/wien/eladestellen.ogd.json, fetched when missing) -> site/data/at/laden.json

One row per station: [lon, lat, name, operator, address, points, sockets, evse, osm]
  lon, lat  rounded to 5 places, as the map's blips are (the card finds its row by them)
  points    how many cars can charge at once (capacity, else the sum of the sockets)
  sockets   [[kind, count, kW], ...]; kind one of KINDS below, kW 0 when not mapped
  evse      EVSE ids, ";"-joined: those mapped in OSM (ref:EU:EVSE) and, in Wien, Stadt Wien's (wien_evse below);
            the key for matching a live source
  osm       "n123" / "w123"
  flag      "" a public charger; "p" private or customers only, "b" not for cars (bikes, scooters)
"""
import json
import math
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# the raw downloads (another checkout's data/ may be given as the first argument)
DATA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "data")
OUT = os.path.join(ROOT, "site", "data", "at", "laden.json")

# OSM socket keys -> the plug a driver knows; bicycle plugs are left out
KINDS = {
    "type2": "type2", "type2_cable": "type2", "type2_combo": "ccs", "ccs": "ccs", "tesla_supercharger_ccs": "ccs",
    "chademo": "chademo", "schuko": "schuko", "typee": "schuko", "cee_blue": "cee", "cee_red_16a": "cee",
    "cee_red_32a": "cee", "cee_red_63a": "cee", "tesla_supercharger": "tesla", "tesla_standard": "tesla",
    "tesla_destination": "tesla", "type1": "type1", "type1_combo": "ccs",
}


def kw(v):
    """'11 kW', '22kW', '11', '3.7 kW;11 kW', '150 kVA' -> the highest number in kW (0 when unreadable)."""
    best = 0.0
    for part in str(v or "").replace(",", ".").split(";"):
        m = re.search(r"(\d+(?:\.\d+)?)\s*(kw|kva|w)?", part.strip(), re.I)
        if not m:
            continue
        n, unit = float(m.group(1)), (m.group(2) or "").lower()
        if unit == "w" or n > 1000:
            n /= 1000
        best = max(best, n)
    return round(best, 1)


def count(v):
    try:
        return max(0, int(str(v).split(";")[0].strip()))
    except ValueError:
        return 1 if v in ("yes",) else 0


def station(e):
    t = e.get("tags", {})
    if t.get("amenity") != "charging_station":
        return None
    lon = e.get("lon", e.get("center", {}).get("lon"))
    lat = e.get("lat", e.get("center", {}).get("lat"))
    if lon is None:
        return None
    socks = {}
    for k, v in t.items():
        m = re.fullmatch(r"socket:([a-z0-9_]+)", k)
        if not m or m.group(1) not in KINDS:
            continue
        kind, n = KINDS[m.group(1)], count(v)
        if not n:
            continue
        p = kw(t.get(k + ":output"))
        old = socks.get((kind, p), 0)
        socks[(kind, p)] = old + n
    sockets = sorted(([k, n, p] for (k, p), n in socks.items()), key=lambda s: (-s[2], s[0]))
    # not for a car you drive up in: private, or only for bikes and scooters (the blip and card stay, the planner skips it)
    bike = t.get("motorcar") == "no" or (not sockets and t.get("bicycle") in ("yes", "designated") and t.get("motorcar") != "yes")
    flag = "p" if t.get("access") in ("private", "no", "customers") else "b" if bike else ""
    cap = count(t.get("capacity:motorcar") or t.get("capacity") or 0)
    points = cap or sum(s[1] for s in sockets) or 0
    street = t.get("addr:street") or t.get("object:street") or ""
    nr = t.get("addr:housenumber") or t.get("object:housenumber") or ""
    pc = t.get("addr:postcode") or t.get("object:postcode") or ""
    city = t.get("addr:city") or t.get("object:city") or ""
    addr = " ".join(x for x in (street, nr) if x)
    if addr and (pc or city):
        addr += ", " + " ".join(x for x in (pc, city) if x)
    name = (t.get("name") or t.get("brand") or "").strip()
    op = (t.get("operator") or t.get("network") or t.get("brand") or "").strip()
    op = re.sub(r"\s+(GmbH|AG|Ges\.m\.b\.H\.|GesmbH)$", "", op)
    evse = ";".join(x.strip() for x in (t.get("ref:EU:EVSE") or "").split(";") if x.strip())
    return [round(lon, 5), round(lat, 5), name, op, addr, points, sockets, evse, e["type"][0] + str(e["id"]), flag]


OGD_URL = ("https://data.wien.gv.at/daten/geo?service=WFS&request=GetFeature&version=1.1.0"
           "&typeName=ogdwien:ELADESTELLEOGD&srsName=EPSG:4326&outputFormat=json")


def wien_evse(rows):
    """Wien Energie's chargers in Wien carry their EVSE id in Stadt Wien's open data (CC BY 4.0), most of them not in
    OSM. Each id goes to the nearest OSM charger within 50 m that is Wien Energie's or names no operator: the key a live
    source (E-Control, docs/charging.md) gives its status by. Prints the match rate."""
    path = os.path.join(ROOT, "data", "wien", "eladestellen.ogd.json")
    if not os.path.exists(path):
        try:
            with urllib.request.urlopen(OGD_URL, timeout=60) as r, open(path, "wb") as fh:
                fh.write(r.read())
        except OSError as e:
            print("no Wien charger list:", e)
            return
    feats = json.load(open(path))["features"]
    kx, ky = 111320 * math.cos(48.2 * math.pi / 180), 110540
    grid = {}
    for r in rows:
        grid.setdefault((int(r[0] * 200), int(r[1] * 200)), []).append(r)
    hit = street = street_hit = 0
    for f in feats:
        x, y = f["geometry"]["coordinates"]
        evse = (f["properties"].get("EVSEID") or "").strip()
        if not evse:
            continue
        street += evse.startswith("AT*VNA")
        best, bd = None, 50.0
        gx, gy = int(x * 200), int(y * 200)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for r in grid.get((gx + dx, gy + dy), []):
                    if r[3] and not re.search(r"wien energie", r[3], re.I):
                        continue
                    d = math.hypot((r[0] - x) * kx, (r[1] - y) * ky)
                    if d <= bd:
                        best, bd = r, d
        if best:
            hit += 1
            street_hit += evse.startswith("AT*VNA")
            if evse not in best[7].split(";"):
                best[7] = ";".join(x for x in (best[7], evse) if x)
    print(f"Wien EVSE ids: {hit} of {len(feats)} matched to OSM; street chargers (AT*VNA) {street_hit} of {street}")


def main():
    files = []
    src = os.path.join(DATA, "at")
    if os.path.isdir(src):
        files += [os.path.join(src, f) for f in sorted(os.listdir(src)) if f.endswith(".osm.json")]
    for d in sorted(os.listdir(DATA)):
        p = os.path.join(DATA, d, "pois.osm.json")
        if os.path.exists(p):
            files.append(p)
    rows, seen = [], set()
    for f in files:
        for e in json.load(open(f)).get("elements", []):
            r = station(e)
            if r and r[8] not in seen:
                seen.add(r[8])
                rows.append(r)
    rows.sort(key=lambda r: (r[1], r[0]))
    wien_evse(rows)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as fh:
        json.dump({"s": rows}, fh, ensure_ascii=False, separators=(",", ":"))
    print("laden", len(rows), "stations,", os.path.getsize(OUT) // 1024, "KB")


if __name__ == "__main__":
    main()
