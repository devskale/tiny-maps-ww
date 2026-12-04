#!/usr/bin/env python3
"""The U-Bahn's viaducts in Wien (the Gürtel's Stadtbahnbögen and the other bridges) for the map's 3D view, from
OpenStreetMap's U-Bahn tracks (ODbL; data/wien/routes.osm.json, see fetch_routes.py).

A track way tagged bridge=yes runs up on a viaduct; a stretch of under 350 m between two such (a station on the
viaduct, mapped without the tag) is on it too. Both tracks of a line share one viaduct: it is built on their middle.
Its height comes from the layer (1: 7 m to the rails, as on the Gürtel; each layer more 4 m).

Writes site/data/wien/viaducts.json, {"rail": [[height, [lon, lat, ...]], ...]}: the middle of each viaduct, for the
trains' height on it; and site/data/wien/viaducts/<x>_<y>.json per cell of 0.01 degrees, {"p": [[base, top, ring(, kind)],
...]}: the deck, the piers and the arches as blocks (kind 1: the track bed on top). Lines and rings in micro-degrees, the first point as it is and
every other as the step from the one before.
"""
import json, math, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KX, KY = 111320 * math.cos(math.radians(48.2)), 110540
els = json.load(open(os.path.join(ROOT, "data", "wien", "routes.osm.json")))["elements"]
ways = {e["id"]: e for e in els if e["type"] == "way"}


def height(tags):
    try:
        layer = int(str(tags.get("layer", "1")).split(";")[0])
    except ValueError:
        layer = 1
    return 7.0 + 4.0 * (max(1, layer) - 1)


def length(w):
    g = w.get("geometry") or []
    return sum(math.hypot((b["lon"] - a["lon"]) * KX, (b["lat"] - a["lat"]) * KY) for a, b in zip(g, g[1:]))


# the ways up on a viaduct, along each U-Bahn route in its order (gaps of a station closed)
up = {}
for r in els:
    if r["type"] != "relation" or (r.get("tags") or {}).get("route") != "subway":
        continue
    seq = [ways[m["ref"]] for m in r["members"] if m["type"] == "way" and m["ref"] in ways
           and (ways[m["ref"]].get("tags") or {}).get("railway") in ("subway", "construction", "rail")]
    flags = [(w.get("tags") or {}).get("bridge") not in (None, "no") for w in seq]
    for i, w in enumerate(seq):
        if flags[i]:
            up[w["id"]] = height(w.get("tags") or {})
    # a run of ways not on a bridge between two that are: on the viaduct when short and not in a tunnel
    i = 0
    while i < len(seq):
        if flags[i]:
            i += 1
            continue
        j = i
        while j < len(seq) and not flags[j]:
            j += 1
        if 0 < i and j < len(seq) and sum(length(w) for w in seq[i:j]) < 350 and \
                not any((w.get("tags") or {}).get("tunnel") for w in seq[i:j]):
            h = min(up[seq[i - 1]["id"]], up[seq[j]["id"]])
            for w in seq[i:j]:
                up[w["id"]] = h
        i = j

# the ways joined into whole tracks (OpenStreetMap splits a track at every bridge and station): end to end where
# exactly two of them meet
ends = {}
for wid in up:
    n = ways[wid].get("nodes") or []
    if len(n) > 1:
        for e in (n[0], n[-1]):
            ends.setdefault(e, []).append(wid)
used, chains = set(), []
for wid in sorted(up, key=lambda w: min(len(ends.get((ways[w].get("nodes") or [0])[0], [])), len(ends.get((ways[w].get("nodes") or [0])[-1], [])))):
    if wid in used:
        continue
    used.add(wid)
    nodes = list(ways[wid]["nodes"])
    geo = [(q["lon"], q["lat"]) for q in ways[wid]["geometry"]]
    for side in (0, 1):
        while True:
            e = nodes[-1]
            nxt = [w for w in ends.get(e, []) if w not in used]
            if len(ends.get(e, [])) != 2 or not nxt:
                break
            w = nxt[0]; used.add(w)
            wn, wg = list(ways[w]["nodes"]), [(q["lon"], q["lat"]) for q in ways[w]["geometry"]]
            if wn[0] != e:
                wn.reverse(); wg.reverse()
            nodes += wn[1:]; geo += wg[1:]
        nodes.reverse(); geo.reverse()
    chains.append((up[wid], geo))

# points every 2 m along each track up there
tracks = []
for h, g in chains:
    pts = []
    for (ax, ay), (bx, by) in zip(g, g[1:]):
        d = math.hypot((bx - ax) * KX, (by - ay) * KY)
        n = max(1, int(d / 2))
        pts += [(ax + (bx - ax) * t / n, ay + (by - ay) * t / n) for t in range(n)]
    if g:
        pts.append(g[-1])
    if len(pts) > 1:
        tracks.append((None, h, pts))
tracks.sort(key=lambda t: -len(t[2]))   # the long ones first: a short one beside them adds nothing

# a grid of all track points, to find the other track beside a point
CELL = 0.0002
grid = {}
for ti, (_, _, pts) in enumerate(tracks):
    for x, y in pts:
        grid.setdefault((int(x / CELL), int(y / CELL)), []).append((ti, x, y))


def beside(ti, x, y):
    best = None
    cx, cy = int(x / CELL), int(y / CELL)
    for gx in (cx - 1, cx, cx + 1):
        for gy in (cy - 1, cy, cy + 1):
            for tj, ox, oy in grid.get((gx, gy), []):
                if tj == ti:
                    continue
                d = math.hypot((ox - x) * KX, (oy - y) * KY)
                if 2 < d < 8 and (best is None or d < best[0]):
                    best = (d, ox, oy)
    return best


# the middle of each viaduct: a track's points moved halfway to the track beside them. A track whose middle is
# mostly built already (the other track of a pair) adds only the stretches that are not
built = set()
rail = []
for ti, (wid, h, pts) in enumerate(tracks):
    mids = []
    for x, y in pts:
        b = beside(ti, x, y)
        mids.append(((x + b[1]) / 2, (y + b[2]) / 2) if b else (x, y))
    keys = [(round(mx * KX / 4), round(my * KY / 4)) for mx, my in mids]
    near = [any((kx + dx, ky + dy) in built for dx in (-1, 0, 1) for dy in (-1, 0, 1)) for kx, ky in keys]
    run = []
    for m, k, n in zip(mids, keys, near):
        if n:
            if len(run) > 5:
                rail.append((h, run))
            run = []
        else:
            run.append(m)
    if len(run) > 5:
        rail.append((h, run))
    for (mx, my), k, n in zip(mids, keys, near):
        if not n:
            built.add(k)


def smooth(pts, n=3):
    out = pts[:]
    for _ in range(n):
        out = [out[0]] + [((a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4) for a, b, c in zip(out, out[1:], out[2:])] + [out[-1]]
    return out


rail = [(h, smooth(p)) for h, p in rail if len(p) >= 5]


def ring(c):
    out, px, py = [], 0, 0
    for i, (x, y) in enumerate(c):
        ix, iy = round(x * 1e6), round(y * 1e6)
        out += [ix, iy] if i == 0 else [ix - px, iy - py]
        px, py = ix, iy
    return out


# the blocks: along each middle, slices 1.5 m long and 9 m wide. The deck on top (1.2 m), a pier every 12 m (1.6 m
# thick) down to the ground, and between them the arch: its underside rises from the piers to its crown
# (as on the Gürtel: round arches of about 8 m, piers of 1.3 m, a deck of 1.2 m with a light cornice under it,
# green railings along both edges, two tracks of two rails on the bed)
SPAN, PIER, WIDTH, DECK, SLICE = 8.0, 1.3, 9.0, 1.2, 0.8
parts = []
for h, pts in rail:
    cum = [0.0]
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        cum.append(cum[-1] + math.hypot((bx - ax) * KX, (by - ay) * KY))
    total = cum[-1]

    def at(s):
        s = max(0.0, min(total, s))
        k = max(0, min(len(cum) - 2, next((i for i in range(len(cum) - 1) if cum[i + 1] >= s), len(cum) - 2)))
        t = (s - cum[k]) / ((cum[k + 1] - cum[k]) or 1)
        (ax, ay), (bx, by) = pts[k], pts[k + 1]
        dx, dy = (bx - ax) * KX, (by - ay) * KY
        l = math.hypot(dx, dy) or 1
        return ax + (bx - ax) * t, ay + (by - ay) * t, dx / l, dy / l

    def block(s0, s1, base, top, width=WIDTH, kind=0, off=0.0):
        """A block along the middle from s0 to s1 m, width wide, off metres to the left of the middle."""
        x0, y0, ux0, uy0 = at(s0)
        x1, y1, ux1, uy1 = at(s1)
        a, b = off + width / 2, off - width / 2
        c = [(x0 - uy0 * a / KX, y0 + ux0 * a / KY), (x1 - uy1 * a / KX, y1 + ux1 * a / KY),
             (x1 - uy1 * b / KX, y1 + ux1 * b / KY), (x0 - uy0 * b / KX, y0 + ux0 * b / KY)]
        parts.append([round(base, 2), round(top, 2), ring(c)] + ([kind] if kind else []))

    rise = h - DECK - 1.0          # the arch springs a metre above the ground and reaches up under the deck
    s = 0.0
    while s < total - 0.1:
        e = min(total, s + SLICE)
        mid = (s + e) / 2
        u = (mid % SPAN) / SPAN     # where in its span: 0 and 1 at the piers
        if (mid % SPAN) < PIER or (SPAN - mid % SPAN) < PIER * 0 + 0.01:
            block(s, e, 0, h)
        else:
            # a round arch: the underside along a half ellipse between the piers
            a = (mid % SPAN - PIER) / (SPAN - PIER)
            under = 1.0 + rise * math.sqrt(max(0.0, 1 - (2 * a - 1) ** 2))
            block(s, e, round(under, 1), h)
        s = e
    # on top, the bed of the two tracks (grey ballast, 6.4 m wide, a little raised: kind 1), their four rails
    # (kind 2), the railings along both edges (kind 3) and the light cornice under the deck (kind 4)
    s = 0.0
    while s < total - 0.1:
        e = min(total, s + 6.0)
        block(s, e, h, h + 0.3, 6.4, 1)
        for tr in (-1.9, 1.9):
            for rl in (-0.72, 0.72):
                block(s, e, h + 0.3, h + 0.45, 0.14, 2, tr + rl)
        for side in (-4.35, 4.35):
            block(s, e, h, h + 1.0, 0.18, 3, side)
        block(s, e, h - DECK - 0.15, h - DECK + 0.35, WIDTH + 0.5, 4)
        s = e

# the trains' heights in one small file; the blocks per cell of 0.01 degrees (as the buildings, see fetch_bkm.py),
# loaded only where the map shows them close up
base = os.path.join(ROOT, "site", "data", "wien")
cells = {}
for b in parts:
    cells.setdefault((math.floor(b[2][0] / 1e6 / 0.01), math.floor(b[2][1] / 1e6 / 0.01)), []).append(b)
# (with the list of the cells that have blocks: the page asks for no other)
json.dump({"rail": [[h, ring(p[::5] + [p[-1]])] for h, p in rail], "cells": sorted(f"{cx}_{cy}" for cx, cy in cells)},
          open(os.path.join(base, "viaducts.json"), "w"), separators=(",", ":"))
cdir = os.path.join(base, "viaducts")
os.makedirs(cdir, exist_ok=True)
for f in os.listdir(cdir):
    os.remove(os.path.join(cdir, f))
for (cx, cy), bs in cells.items():
    json.dump({"p": bs}, open(os.path.join(cdir, f"{cx}_{cy}.json"), "w"), separators=(",", ":"))
print(len(rail), "viaducts", round(sum(len(p) for _, p in rail) * 2 / 1000, 1), "km,", len(parts), "blocks in", len(cells),
      "cells; rail file", os.path.getsize(os.path.join(base, "viaducts.json")) // 1024, "KB")
