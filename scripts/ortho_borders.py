#!/usr/bin/env python3
"""The borders of the countries and regions whose own aerial photos the Miniatur look shows on the world map
(site/miniatur.mjs NATIONAL): site/data/ortho/<id>.json, {"type": "MultiLineString", "coordinates": [closed rings]},
outer and inner rings alike (the look cuts tiles along them even-odd, so an enclave stays a hole), simplified to about
40 m like Austria's (scripts/borders.py), coordinates to 5 decimals. From OpenStreetMap (ODbL) through Overpass, the
raw answers kept in data/ortho/<id>.osm.json (not in git: fetched again when missing).
  python3 scripts/ortho_borders.py [id ...]     (no ids: all of them)"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from build import join_rings, rdp

OVERPASS = "https://overpass-api.de/api/interpreter"
EPS = 0.0005
# id: the Overpass selection of its boundary relations (an admin boundary by its ISO 3166 code); eps: coarser for long
# coasts far from any neighbour's photos, to keep the file small
REGIONS = {
    "by": {"q": 'rel["boundary"="administrative"]["ISO3166-2"="DE-BY"]'},
    "ch": {"q": 'rel["boundary"="administrative"]["admin_level"="2"]["ISO3166-1"="CH"]'},
    "cz": {"q": 'rel["boundary"="administrative"]["admin_level"="2"]["ISO3166-1"="CZ"]'},
    "bz": {"q": 'rel["boundary"="administrative"]["ISO3166-2"="IT-BZ"]'},
    "nl": {"q": 'rel(47796)', "eps": 0.0008},
    "fr": {"q": 'rel(1403916)', "eps": 0.001},
    "es": {"q": 'rel(1311341)', "eps": 0.001},
    "lu": {"q": 'rel(2171347)'},
    "vl": {"q": 'rel(53134)'},
    "bru": {"q": 'rel(54094)'},
    "ee": {"q": 'rel(79510)', "eps": 0.001},
    "be": {"q": 'rel(62422)'},
    "bb": {"q": 'rel(62504)'},
    "sn": {"q": 'rel(62467)'},
    "th": {"q": 'rel(62366)'},
    "ni": {"q": 'rel(62771)', "eps": 0.0008},
    "rp": {"q": 'rel(62341)'},
    "hb": {"q": 'rel(62718)'},
    "hh": {"q": 'rel(62782)'},
    "nw": {"q": 'rel(62761)'},
}


def fetch(rid, q):
    raw = os.path.join(ROOT, "data", "ortho", f"{rid}.osm.json")
    if not os.path.exists(raw):
        os.makedirs(os.path.dirname(raw), exist_ok=True)
        body = urllib.parse.urlencode({"data": f"[out:json][timeout:600];{q};out geom;"}).encode()
        for attempt in range(5):
            try:
                req = urllib.request.Request(OVERPASS, data=body, headers={"User-Agent": "tiny-maps-borders/1"})
                with urllib.request.urlopen(req, timeout=900) as r:
                    open(raw, "wb").write(r.read())
                break
            except urllib.error.HTTPError as e:   # (busy: 429, 502, 504; wait and ask again)
                if e.code not in (429, 502, 503, 504) or attempt == 4:
                    raise
                time.sleep(30 * (attempt + 1))
        time.sleep(2)
    return json.load(open(raw))["elements"]


def simp(r, eps):
    pts = [[round(x, 5), round(y, 5)] for x, y in r]
    half = len(pts) // 2   # rdp keeps the ends: a closed ring in two halves
    out = rdp(pts[:half + 1], eps)[:-1] + rdp(pts[half:], eps)
    if out[0] != out[-1]:
        out.append(out[0])
    return out


def main(ids):
    out_dir = os.path.join(ROOT, "site", "data", "ortho")
    os.makedirs(out_dir, exist_ok=True)
    for rid in ids:
        spec = REGIONS[rid]
        els = [e for e in fetch(rid, spec["q"]) if e["type"] == "relation"]
        if len(els) != 1:
            sys.exit(f"{rid}: {len(els)} relations, expected one ({[e.get('tags', {}).get('name') for e in els]})")
        ways = [[(p["lon"], p["lat"]) for p in m["geometry"]] for m in els[0]["members"]
                if m["type"] == "way" and m.get("geometry") and m.get("role") in ("outer", "inner", "")]
        rings = [r for r in (simp(r, spec.get("eps", EPS)) for r in join_rings(ways) if r[0] == r[-1]) if len(r) >= 4]
        path = os.path.join(out_dir, f"{rid}.json")
        json.dump({"type": "MultiLineString", "coordinates": rings}, open(path, "w"), separators=(",", ":"))
        print(rid, els[0]["tags"].get("name"), len(rings), "rings", sum(map(len, rings)), "points", os.path.getsize(path) // 1024, "KB")


if __name__ == "__main__":
    main(sys.argv[1:] or list(REGIONS))
