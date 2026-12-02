#!/usr/bin/env python3
"""3D churches from OpenStreetMap: walls plus roofs (spires, gables, domes, onions) built as stacked slices that the
map draws as extrusions. Reads data/<slug>/churches.osm.json, writes site/data/<slug>/churches.json:
  {"hide": [tile building ids to leave out], "type": "FeatureCollection", "features": [... {b, h, c} ...]}
"""
import json
import math
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SLUGS = sys.argv[1:] or ["wien", "graz", "linz", "salzburg", "innsbruck", "klagenfurt", "villach", "wels", "stpoelten", "bregenz", "eisenstadt"]
# colours: the map's blue-grey world, with the church's own colour mixed in so stone, copper and tiles still read
WORLD = (0xA9, 0xB8, 0xCC)
STONE, TILES, COPPER = "#B8AE96", "#77796E", "#5FA587"
COLOURS = {"white": "#F0EEE8", "grey": "#9A9A9A", "gray": "#9A9A9A", "beige": "#D9CBA8", "yellow": "#E6CB6A", "red": "#A8473A",
           "brown": "#7A5A44", "green": "#5FA587", "black": "#333333", "darkgrey": "#555555", "lightgrey": "#C8C8C8"}


def hexrgb(c):
    c = COLOURS.get(c.lower(), c) if c else None
    m = re.fullmatch(r"#?([0-9a-fA-F]{6})", c or "")
    return tuple(int(m.group(1)[i:i + 2], 16) for i in (0, 2, 4)) if m else None


def tint(c, k=0.45):
    rgb = hexrgb(c) or hexrgb(STONE)
    return "#%02X%02X%02X" % tuple(round(a * (1 - k) + b * k) for a, b in zip(rgb, WORLD))


def num(v, d=None):
    try:
        return float(str(v).replace("m", "").replace(",", ".").split(";")[0].strip())
    except (TypeError, ValueError):
        return d


def ring_of(e):
    g = e.get("geometry")
    if not g:
        return None
    r = [(p["lon"], p["lat"]) for p in g]
    return r if len(r) >= 4 and r[0] == r[-1] else None


def centroid(r):
    xs, ys = zip(*r[:-1])
    return sum(xs) / len(xs), sum(ys) / len(ys)


def inside(pt, r):
    x, y = pt
    c = False
    for i in range(len(r)):
        x1, y1 = r[i - 1]
        x2, y2 = r[i]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def long_axis(r, kx):
    """unit vector (in metres) along the longest side: the ridge of a gabled roof runs this way."""
    best, v = 0, (1, 0)
    for i in range(len(r) - 1):
        dx, dy = (r[i + 1][0] - r[i][0]) * kx, (r[i + 1][1] - r[i][1]) * 111320
        d = math.hypot(dx, dy)
        if d > best:
            best, v = d, (dx / d, dy / d)
    return v


def slices(r, base, wall_top, top, shape, kx, direction=None):
    """polygons with their own base and top; roofs are a stack of shrinking slices."""
    r = [(round(x, 6), round(y, 6)) for x, y in r]
    out = [(r, base, max(base + 0.5, wall_top))]
    rh = top - wall_top
    if rh <= 0.5 or shape in ("flat", "", None, "skillion"):
        if shape == "skillion" and rh > 0.5:  # a lean-to roof: say it with a half-height cap
            out = [(r, base, wall_top + rh / 2)]
        return out
    cx, cy = centroid(r)
    n = 10 if shape in ("dome", "onion") else 7
    if shape in ("gabled", "hipped", "half-hipped", "gambrel", "mansard", "saltbox"):
        ax, ay = long_axis(r, kx)
        if direction is not None:  # roof:direction points down the slope, so the ridge runs across it
            a = math.radians(direction)
            ax, ay = math.cos(a), -math.sin(a)
        nx, ny = -ay, ax  # across the ridge
    for k in range(n):
        t0, t1 = k / n, (k + 1) / n
        tm = (t0 + t1) / 2
        if shape in ("pyramidal", "cone", "spire"):
            s = 1 - tm
        elif shape == "dome":
            s = math.sqrt(max(0.0, 1 - tm * tm))
        elif shape == "onion":
            s = (1 + 0.45 * math.sin(math.pi * min(1, tm * 1.5))) * (1 - tm) ** 1.2
        else:  # gables and hips: shrink only across the ridge
            s = 1 - tm
        pts = []
        for x, y in r:
            dx, dy = (x - cx) * kx, (y - cy) * 111320
            if shape in ("gabled", "hipped", "half-hipped", "gambrel", "mansard", "saltbox"):
                across = dx * nx + dy * ny
                along = dx * -ny + dy * nx
                if shape == "hipped":  # a hip also pulls the ends in, but only half as fast
                    along *= 1 - tm * 0.5
                across *= s
                dx, dy = across * nx + along * -ny, across * ny + along * nx
            else:
                dx, dy = dx * s, dy * s
            pts.append((round(cx + dx / kx, 6), round(cy + dy / 111320, 6)))
        if max(abs(p[0] - cx) for p in pts) * kx < 0.15 and max(abs(p[1] - cy) for p in pts) * 111320 < 0.15:
            break  # the tip
        out.append((pts, wall_top + rh * t0, wall_top + rh * t1))
    return out


def build(slug):
    src = os.path.join(ROOT, "data", slug, "churches.osm.json")
    if not os.path.exists(src):
        print(slug, "no data")
        return
    els = json.load(open(src))["elements"]
    churches = [e for e in els if "building:part" not in e.get("tags", {}) and ring_of(e)]
    parts = [e for e in els if "building:part" in e.get("tags", {}) and ring_of(e)]
    feats, hide = [], set()
    used_parts = set()
    for ch in churches:
        r, t = ring_of(ch), ch["tags"]
        kx = 111320 * math.cos(math.radians(r[0][1]))
        mine = [p for p in parts if p["id"] not in used_parts and inside(centroid(ring_of(p)), r)]
        wall_c = tint(t.get("building:colour") or STONE)
        roof_default = COPPER if t.get("roof:material") == "copper" else (t.get("roof:colour") or TILES)
        hide.add(ch["id"])
        todo = mine if mine else [ch]
        for p in todo:
            used_parts.add(p["id"])
            pt, pr = p["tags"], ring_of(p)
            hide.add(p["id"])
            h = num(pt.get("height")) or (num(pt.get("building:levels"), 0) * 4 + 4 if pt.get("building:levels") else (18 if p is ch else 12))
            base = num(pt.get("min_height"), 0) or 0
            shape = pt.get("roof:shape") or ("gabled" if p is ch else "flat")
            rh = num(pt.get("roof:height"))
            if rh is None:
                rh = {"pyramidal": h * 0.35, "cone": h * 0.35, "onion": min(10, h * 0.25), "dome": min(12, h * 0.2), "gabled": min(10, h * 0.35),
                      "hipped": min(8, h * 0.3)}.get(shape, 0)
            rh = min(rh, h - base - 1) if h - base > 2 else 0
            wall_top = h - rh
            roof_c = COPPER if pt.get("roof:material") == "copper" else (pt.get("roof:colour") or roof_default)
            wc = tint(pt.get("building:colour") or t.get("building:colour") or STONE)
            rc = tint(roof_c, 0.3)
            for i, (poly, b, top) in enumerate(slices(pr, base, wall_top, h, shape, kx, num(pt.get("roof:direction")))):
                feats.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": [poly]},
                              "properties": {"b": round(b, 1), "h": round(top, 1), "c": wc if i == 0 else rc}})
    # tile building ids: OpenMapTiles writes osm id times 10, plus 0, 1 or 2 by object kind
    tile_ids = sorted({i * 10 + k for i in hide for k in (0, 1, 2)})
    out = {"type": "FeatureCollection", "hide": tile_ids, "features": feats}
    path = os.path.join(ROOT, "site", "data", slug, "churches.json")
    json.dump(out, open(path, "w"), separators=(",", ":"))
    print(slug, len(churches), "churches,", len(feats), "pieces,", os.path.getsize(path) // 1024, "KB")


if __name__ == "__main__":
    for s in SLUGS:
        build(s)
