#!/usr/bin/env python3
"""The paved ground of the airports the map draws (relay/airports.json, the same 46 as site/runways.mjs,
site/data/taxiways and site/data/stands), from a Geofabrik extract of OpenStreetMap, one small file per airport in
site/data/paving/<ICAO>.json. site/paving.mjs draws it: the areas over the map's grass, the airport's ground inside
its fence and along the lines under it (the map's own grass and fields then keep their edges, the unmapped land
between shows paving, as the aerial photo does: checked against basemap.at's at the Austrian airports and Munich,
about nine tenths of the ground inside the fence that OpenStreetMap maps as nothing is paved).

Why: the map's tiles (OpenMapTiles) keep an airport's aprons and runway or taxiway areas only as far as they are
mapped as aeroway=apron/runway/taxiway, not area:aeroway, not car parks or service areas, and draw taxiways and
runways as thin lines. At Vienna the aprons are mapped in pieces with unmapped ground between them, and the paved
shoulders along every taxiway and runway are mapped as nothing at all: both showed the land's green on the map.

Data (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).

    PAVING_HOME=/mnt/linux-data/tiny-maps/airport-paving python3 -I scripts/fetch_paving.py [ICAO ...]

PAVING_HOME holds the work files (off a worn disk): paving.osm.pbf (the tags used here, out of the whole extract),
ext/<ICAO>.osm.pbf (that in a box of about 8 km around each airport) and the GeoJSON exported from them, made again
when the extract is newer or with FRESH=1. OSM_PBF is
the extract (default PAVING_HOME/../osm/europe-latest.osm.pbf, the one scripts/rail_europe.py downloads), OSMIUM the
osmium command (default the container "podman run --rm -v PAVING_HOME/..:PAVING_HOME/.. localhost/osmium osmium").

A file: { icao, s, g, a, b, l }, places as whole millionths of a degree:
  g  the airport's fence: its aeroway=aerodrome polygon (by its ICAO code, else the one around its reference point)
  s  how much wider (m, each side) the ground along a line or around an area of a is drawn: ICAO's shoulders, 7.5 m
     where the longest runway is 45 m wide or more (code letter D to F: 23 m taxiways with 38 m of paving), else 5 m
  a  the airport's own areas, as polygons [[lon, lat, ...] outline, [..] holes...]: aeroway=apron, helipad and
     taxiway/runway/stopway mapped as areas, every area:aeroway; paved (not grass, dirt...)
  b  the other paved areas inside the airport's boundary (aeroway=aerodrome): car parks on the ground
     (amenity=parking, not underground or multi-storey) and road areas (area:highway)
  l  the lines [width (m), lon, lat, ...]: paved taxiways, taxilanes, runways and stopways, their width as mapped
     (width=) or ICAO's for the airport's code letter
Straight runs are thinned (Douglas-Peucker, 0.3 m), and only what lies within 7 km of the airport's reference point
is kept.
"""
import json, math, os, shlex, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AIRPORTS = json.load(open(ROOT / "relay" / "airports.json"))
OUT = ROOT / "site" / "data" / "paving"
HOME = Path(os.environ.get("PAVING_HOME", "/mnt/linux-data/tiny-maps/airport-paving"))
OSM_PBF = Path(os.environ.get("OSM_PBF", HOME.parent / "osm" / "europe-latest.osm.pbf"))
OSMIUM = shlex.split(os.environ.get("OSMIUM", f"podman run --rm -v {HOME.parent}:{HOME.parent} localhost/osmium osmium"))
BOX = 0.075        # half the box cut around an airport, degrees of latitude (about 8 km)
KEEP = 7000        # m from the reference point
UNPAVED = {"grass", "dirt", "earth", "ground", "gravel", "fine_gravel", "unpaved", "sand", "mud", "grass_paver", "water", "snow", "ice", "compacted", "pebblestone", "woodchips"}
LINES = {"taxiway", "taxilane", "runway", "stopway"}
AREAS = {"apron", "helipad", "taxiway", "taxilane", "runway", "stopway", "heliport"}


def extract(airports):
    """The tags that matter here out of the whole extract (one streaming pass), then a box around each airport out of
    that (cutting 46 boxes straight from all Europe needs more memory than a machine has), then GeoJSON."""
    ext = HOME / "ext"
    ext.mkdir(parents=True, exist_ok=True)
    flt = HOME / "paving.osm.pbf"
    if os.environ.get("FRESH") or not flt.exists() or flt.stat().st_mtime < OSM_PBF.stat().st_mtime:
        subprocess.run(OSMIUM + ["tags-filter", str(OSM_PBF), "nwr/aeroway", "nwr/area:aeroway", "nwr/amenity=parking", "nwr/area:highway",
                                 "-o", str(flt), "--overwrite"], check=True)
    todo = [a for a in airports if os.environ.get("FRESH") or not (ext / f"{a['icao']}.osm.pbf").exists() or not (ext / f"{a['icao']}.osm.pbf").stat().st_size
            or (ext / f"{a['icao']}.osm.pbf").stat().st_mtime < flt.stat().st_mtime]
    # (a few boxes a pass: osmium keeps a set of object ids per box as large as OpenStreetMap's highest id, about 2 GB
    # each; complete_ways keeps a way that leaves the box whole)
    for k in range(0, len(todo), 4):
        cfg = {"directory": str(ext), "extracts": [{"output": f"{a['icao']}.osm.pbf", "bbox": [
            round(a["lon"] - BOX / math.cos(math.radians(a["lat"])), 5), round(a["lat"] - BOX, 5),
            round(a["lon"] + BOX / math.cos(math.radians(a["lat"])), 5), round(a["lat"] + BOX, 5)]} for a in todo[k:k + 4]]}
        (ext / "config.json").write_text(json.dumps(cfg))
        subprocess.run(OSMIUM + ["extract", "-s", "complete_ways", "-c", str(ext / "config.json"), str(flt), "--overwrite"], check=True)
    for a in airports:
        src, seq = ext / f"{a['icao']}.osm.pbf", ext / f"{a['icao']}.geojsonseq"
        if not seq.exists() or seq.stat().st_mtime < src.stat().st_mtime:
            subprocess.run(OSMIUM + ["export", str(src), "-f", "geojsonseq", "-a", "type,id", "-o", str(seq), "--overwrite"], check=True)


def metres(a):
    kx = 111320 * math.cos(math.radians(a["lat"]))
    return lambda lon, lat: ((lon - a["lon"]) * kx, (lat - a["lat"]) * 111320)


def thin(pts, xy, tol=0.3):
    """Douglas-Peucker on a list of [lon, lat], tolerance in metres."""
    if len(pts) < 3:
        return pts
    P = [xy(*p) for p in pts]
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        (ax, ay), (bx, by) = P[i], P[j]
        dx, dy = bx - ax, by - ay; L = math.hypot(dx, dy)
        best, k = -1, -1
        for m in range(i + 1, j):
            px, py = P[m]
            d = abs((px - ax) * dy - (py - ay) * dx) / L if L else math.hypot(px - ax, py - ay)
            if d > best:
                best, k = d, m
        if best > tol:
            keep[k] = True; stack += [(i, k), (k, j)]
    return [p for p, f in zip(pts, keep) if f]


def flat(pts):
    out = []
    for lon, lat in pts:
        out += [round(lon * 1e6), round(lat * 1e6)]
    return out


def inside(pt, polys):
    x, y = pt
    for poly in polys:
        c = False
        for ring in poly:
            for i in range(len(ring) - 1):
                (x1, y1), (x2, y2) = ring[i], ring[i + 1]
                if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
                    c = not c
        if c:
            return True
    return False


def width(t):
    try:
        return float(str(t.get("width", "")).replace("m", "").replace(",", ".").split(";")[0].strip())
    except ValueError:
        return None


def build(a, seq):
    xy = metres(a)
    near = lambda pts: any(math.hypot(*xy(*p)) < KEEP for p in pts)
    feats = [json.loads(line.strip().lstrip("\x1e")) for line in open(seq) if line.strip()]
    polys = lambda g: [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"] if g["type"] == "MultiPolygon" else []
    # the airport's boundary: its aerodrome polygon (by its ICAO code, else the one around its reference point; never
    # a neighbouring airfield's)
    dromes = [f for f in feats if f["properties"].get("aeroway") == "aerodrome" and f["geometry"]["type"] in ("Polygon", "MultiPolygon")]
    own = [f for f in dromes if f["properties"].get("icao") == a["icao"]] or [f for f in dromes if inside([a["lon"], a["lat"]], polys(f["geometry"]))]
    fence = [p for f in own for p in polys(f["geometry"])]
    paved = lambda t: str(t.get("surface", "")).split(";")[0] not in UNPAVED and t.get("area:aeroway") != "grass"
    # the code letter's widths, from the widest paved runway
    rws = [width(f["properties"]) or 45 for f in feats if f["properties"].get("aeroway") == "runway" and paved(f["properties"])
           and f["geometry"]["type"] == "LineString" and near(f["geometry"]["coordinates"])]
    big = max(rws, default=30) >= 45
    s = 7.5 if big else 5
    default = {"taxiway": 23 if big else 15, "taxilane": 15 if big else 10.5, "runway": 45 if big else 30, "stopway": 45 if big else 30}
    A, B, L = [], [], []
    for f in feats:
        t, g = f["properties"], f["geometry"]
        if not paved(t):
            continue
        aw, aa = t.get("aeroway"), t.get("area:aeroway")
        if g["type"] in ("Polygon", "MultiPolygon"):
            for p in polys(g):
                if not near(p[0]):
                    continue
                rings = [flat(thin(r, xy)) for r in p]
                if aa or aw in AREAS:
                    A.append(rings)
                elif fence and (t.get("amenity") == "parking" and t.get("parking", "surface") in ("surface", "lane", "street_side", "layby", "") or
                                t.get("area:highway") or (t.get("highway") and t.get("area") == "yes")):
                    if t.get("amenity") == "parking" and (t.get("location") == "underground" or t.get("building")):
                        continue
                    # (inside the fence: a point of the area's outline within it)
                    if inside(p[0][len(p[0]) // 2], fence) or inside(p[0][0], fence):
                        B.append(rings)
        elif g["type"] == "LineString" and aw in LINES and near(g["coordinates"]):
            L.append([round(width(t) or default[aw], 1)] + flat(thin(g["coordinates"], xy)))
    G = [[flat(thin(r, xy, 1.0)) for r in p] for p in fence]
    return {"icao": a["icao"], "s": s, "g": G, "a": A, "b": B, "l": L}


def main():
    want = set(sys.argv[1:])
    airports = [a for a in AIRPORTS if not want or a["icao"] in want]
    extract(airports)
    OUT.mkdir(parents=True, exist_ok=True)
    for a in airports:
        j = build(a, HOME / "ext" / f"{a['icao']}.geojsonseq")
        path = OUT / f"{a['icao']}.json"
        path.write_text(json.dumps(j, separators=(",", ":")))
        print(a["icao"], "areas", len(j["a"]), "other areas", len(j["b"]), "lines", len(j["l"]), f"{path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
