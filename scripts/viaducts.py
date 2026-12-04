#!/usr/bin/env python3
"""The U-Bahn's viaducts in Wien (the Gürtel's Stadtbahnbögen and the other bridges) for the map's 3D view, from
OpenStreetMap's U-Bahn tracks (ODbL; data/wien/routes.osm.json, see fetch_routes.py).

A track way tagged bridge=yes runs up on a viaduct; a stretch of under 350 m between two such (a station on the
viaduct, mapped without the tag) is on it too. Both tracks of a line share one viaduct: it is built on their middle.
Its height comes from the layer (1: 7 m to the rails, as on the Gürtel; each layer more 4 m); embankments are raised
too, and the ramps between the ground, the portals and the viaducts are part of it (see profile()).

Writes site/data/wien/viaducts.json, {"rail": [[[height per point], [lon, lat, ...](, [[first, last], ...])], ...]}: the
middle of each viaduct and ramp, for the trains' height on it (and its stretches under a roof); and site/data/wien/viaducts/<x>_<y>.json per cell of 0.01 degrees, {"p": [[base, top, ring(, kind)],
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
    h = 7.0 + 4.0 * (max(1, layer) - 1)
    # the bridges over the Donau and the Neue Donau stand higher than the Gürtel's arches
    return max(h, 11.0) if "Donau" in tags.get("bridge:name", "") else h


def length(w):
    g = w.get("geometry") or []
    return sum(math.hypot((b["lon"] - a["lon"]) * KX, (b["lat"] - a["lat"]) * KY) for a, b in zip(g, g[1:]))


# How high each track runs, along each U-Bahn route in its order, as one profile per metre:
#   a bridge: its height; an embankment: raised too (7 m, a solid body, no arches); a tunnel, a cutting or a way
#   below the ground: 0, fixed; any other way: on the ground, but raised when it is a short stretch (under 350 m, a
#   station mapped without the tag) between two raised ones.
# Then the ramps: a raised stretch runs out onto the ground beside it at 4 %, and comes down to 0 at a tunnel's
# portal at no more than 5 % (the deck itself descends where the bridge ends at the portal). So the height changes
# nowhere in a step: not at a ramp, not where a bridge of another layer begins.
RAMP, STEEP, BANK = 0.04, 0.05, 7.0
ARCH, SOLID, GIRDER = 0, 1, 2
# The other lines' viaducts are newer and of concrete: a plain deck on slim piers (MODERN: the U2 in the Donaustadt, the
# U1 from Kaisermühlen to Kagran and at Rennbahnweg), longer spans over the Donau (SPAN), walls of concrete under ramps
# and raised stations (WALL), and the U1 inside the Reichsbrücke, under its roadway (BOX: a roof on columns over it).
# On them a way's level says how high it runs (OpenStreetMap's layer is only the order of crossing things): a bridge
# with no level of 1 or more stays on the ground (the U4 over the Wienfluss at Hütteldorf and under the Zollamtsbrücke,
# short bridges at Oberlaa and Heiligenstadt: the track is level there, what it crosses lies lower)
MODERN, SPAN, WALL, BOX = 3, 4, 5, 6
# the Donau where the U2 crosses it on the Donaustadtbrücke (its ways carry no name): lon, lat, lon, lat
RIVERS = [(16.4318, 48.2064, 16.4399, 48.2118)]


def num(tags, key, default=0):
    try:
        return int(float(str(tags.get(key, default)).split(";")[0]))
    except ValueError:
        return default


def over_river(w):
    g = w.get("geometry") or []
    return any(all(x0 <= q["lon"] <= x1 and y0 <= q["lat"] <= y1 for q in (g[0], g[-1])) for x0, y0, x1, y1 in RIVERS)
dense = {}   # way id: its points every 2 m in its own direction, (lon, lat, height, style)


def kind_of(tags, u6=True):
    if not u6:
        layer, level = num(tags, "layer"), num(tags, "level")
        tunnel = tags.get("tunnel") not in (None, "no")
        if tags.get("bridge") not in (None, "no"):
            return "B" if level >= 1 else "T" if level < 0 else "G"
        # (a covered stretch that is no lower than the ground, between two bridges: the U1 past the Donauinsel)
        if tunnel and layer >= 0 and level >= 0 and tags.get("covered") == "yes" and tags.get("tunnel") == "yes":
            return "G"
        if tunnel or tags.get("cutting") not in (None, "no") or layer < 0 or level < 0:
            return "T"
        # (raised without a bridge: an embankment, a station up on walls as Ottakring)
        return "E" if level >= 1 or (layer >= 1 and "level" not in tags) else "G"
    try:
        layer = int(str(tags.get("layer", "0")).split(";")[0])
    except ValueError:
        layer = 0
    if tags.get("bridge") not in (None, "no"):
        return "B"
    if tags.get("tunnel") not in (None, "no") or tags.get("cutting") not in (None, "no") or layer < 0:
        return "T"
    if tags.get("embankment") not in (None, "no"):
        return "E"
    return "G"


def profile(seq, u6=True):
    """The heights and styles per metre along a run of ways that follow each other."""
    lens = [length(w) for w in seq]
    kinds = [kind_of(w.get("tags") or {}, u6) for w in seq]
    # a short run on the ground between two raised runs: raised (a station on the viaduct)
    i = 0
    while i < len(seq):
        if kinds[i] != "G":
            i += 1
            continue
        j = i
        while j < len(seq) and kinds[j] == "G":
            j += 1
        if 0 < i and j < len(seq) and kinds[i - 1] in "BE" and kinds[j] in "BE" and sum(lens[i:j]) < 350:
            for k in range(i, j):
                kinds[k] = "S"
        i = j
    nom, fixed, style, start = [], [], [], []
    for k, w in enumerate(seq):
        tags = w.get("tags") or {}
        start.append(len(nom))
        n = max(1, round(lens[k]))
        if not u6:
            if kinds[k] == "B":
                h = 7.0 + 4.0 * (num(tags, "level", 1) - 1)
                st = MODERN
                if tags.get("covered") == "yes" and lens[k] > 300:
                    h, st = 9.0, BOX
                elif over_river(w):
                    h, st = max(h, 11.0), SPAN
            elif kinds[k] == "E":
                h, st = BANK, WALL
            elif kinds[k] == "S":
                h, st = None, BOX if tags.get("covered") == "yes" else MODERN
            else:
                h, st = 0.0, WALL
        elif kinds[k] == "B":
            h, st = height(tags), GIRDER if "Donau" in tags.get("bridge:name", "") else ARCH
        elif kinds[k] == "E":
            h, st = BANK, SOLID
        elif kinds[k] == "S":
            h, st = None, ARCH
        else:
            h, st = 0.0, SOLID
        nom += [h] * n; fixed += [kinds[k] == "T"] * n; style += [st] * n
    start.append(len(nom))
    n = len(nom)
    # (a station between two bridges: from the one's height to the other's)
    i = 0
    while i < n:
        if nom[i] is not None:
            i += 1
            continue
        j = i
        while j < n and nom[j] is None:
            j += 1
        a = nom[i - 1] if i else BANK
        b = nom[j] if j < n else a
        for k in range(i, j):
            nom[k] = a + (b - a) * (k - i + 1) / (j - i + 1)
        i = j
    h = nom[:]
    for rng, d in ((range(1, n), 1), (range(n - 2, -1, -1), -1)):          # out onto the ground, and up to a higher bridge
        for i in rng:
            if not fixed[i]:
                h[i] = max(h[i], h[i - d] - RAMP)
    lim = [0.0 if f else 1e9 for f in fixed]                    # down to the portals
    for i in range(1, n):
        lim[i] = min(lim[i], lim[i - 1] + STEEP)
    for i in range(n - 2, -1, -1):
        lim[i] = min(lim[i], lim[i + 1] + STEEP)
    h = [min(a, b) for a, b in zip(h, lim)]
    # the bends of the profile rounded (over 24 m), the ground and the portals kept
    pre = [0.0]
    for v in h:
        pre.append(pre[-1] + v)
    R = 12
    sm = [(pre[min(n, i + R + 1)] - pre[max(0, i - R)]) / (min(n, i + R + 1) - max(0, i - R)) for i in range(n)]
    h = [0.0 if fixed[i] or h[i] <= 0 else min(sm[i], lim[i]) for i in range(n)]
    return h, style, start, lens


def sample(w, hs, st, s0, n, back):
    g = [(q["lon"], q["lat"]) for q in w["geometry"]]
    total = sum(math.hypot((b[0] - a[0]) * KX, (b[1] - a[1]) * KY) for a, b in zip(g, g[1:])) or 1
    out, t = [], 0.0

    def at(t):
        f = t / total
        i = s0 + min(n - 1, max(0, int((1 - f if back else f) * n)))
        return hs[i], st[i]
    for (ax, ay), (bx, by) in zip(g, g[1:]):
        d = math.hypot((bx - ax) * KX, (by - ay) * KY)
        k = max(1, int(d / 2))
        for j in range(k):
            out.append((ax + (bx - ax) * j / k, ay + (by - ay) * j / k) + at(t + d * j / k))
        t += d
    out.append(g[-1] + at(total))
    return out


roofs = set()
for r in els:
    if r["type"] != "relation" or (r.get("tags") or {}).get("route") != "subway":
        continue
    seq = [ways[m["ref"]] for m in r["members"] if m["type"] == "way" and m["ref"] in ways
           and (ways[m["ref"]].get("tags") or {}).get("railway") in ("subway", "construction", "rail")
           and len(ways[m["ref"]].get("nodes") or []) > 1]
    # the runs of ways that follow each other end to end, each way in the route's direction or against it
    i = 0
    while i < len(seq):
        j = i + 1
        while j < len(seq) and {seq[j - 1]["nodes"][0], seq[j - 1]["nodes"][-1]} & {seq[j]["nodes"][0], seq[j]["nodes"][-1]}:
            j += 1
        run = seq[i:j]
        hs, st, start, lens = profile(run, (r.get("tags") or {}).get("ref") == "U6")
        for k, w in enumerate(run):
            if w["id"] in dense:
                continue
            if k + 1 < len(run):
                back = w["nodes"][-1] not in (run[k + 1]["nodes"][0], run[k + 1]["nodes"][-1])
            elif k:
                back = w["nodes"][0] not in (run[k - 1]["nodes"][0], run[k - 1]["nodes"][-1])
            else:
                back = False
            pts = sample(w, hs, st, start[k], start[k + 1] - start[k], back)
            if max(p[2] for p in pts) > 0.03:
                dense[w["id"]] = pts
                # (under a roof: a station's hall on the viaduct, the Reichsbrücke; the trains' courses count these
                # as underground, see covered())
                if (w.get("tags") or {}).get("covered") == "yes" and (r.get("tags") or {}).get("ref") != "U6":
                    roofs.update((round(q[0] * KX / 4), round(q[1] * KY / 4)) for q in pts)
        i = j
up = dense

# the ways joined into whole tracks (OpenStreetMap splits a track at every bridge and station): end to end where
# exactly two of them meet
ends = {}
for wid in up:
    n = ways[wid].get("nodes") or []
    if len(n) > 1:
        for e in (n[0], n[-1]):
            ends.setdefault(e, []).append(wid)
used, chains = set(), []
for wid in sorted(up, key=lambda w: min(len(ends.get(ways[w]["nodes"][0], [])), len(ends.get(ways[w]["nodes"][-1], [])))):
    if wid in used:
        continue
    used.add(wid)
    nodes = list(ways[wid]["nodes"])
    geo = list(up[wid])
    for side in (0, 1):
        while True:
            e = nodes[-1]
            nxt = [w for w in ends.get(e, []) if w not in used]
            if len(ends.get(e, [])) != 2 or not nxt:
                break
            w = nxt[0]; used.add(w)
            wn, wg = list(ways[w]["nodes"]), list(up[w])
            if wn[0] != e:
                wn.reverse(); wg.reverse()
            nodes += wn[1:]; geo += wg[1:]
        nodes.reverse(); geo.reverse()
    chains.append(geo)

tracks = [pts for pts in chains if len(pts) > 1]
tracks.sort(key=lambda t: -len(t))   # the long ones first: a short one beside them adds nothing

# a grid of all track points, to find the other track beside a point
CELL = 0.0002
grid = {}
for ti, pts in enumerate(tracks):
    for x, y, _, _ in pts:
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
# mostly built already (the other track of a pair) adds only the stretches that are not; a stretch ends where the
# track is down on the ground
built = set()
rail = []
for ti, pts in enumerate(tracks):
    mids = []
    for x, y, h, st in pts:
        b = beside(ti, x, y)
        # (a concrete viaduct's track with no other beside it, at an island platform or a siding: a deck of its own,
        # one track wide: its style + 10)
        mids.append(((x + b[1]) / 2, (y + b[2]) / 2, h, st) if b else (x, y, h, st + 10 if st >= MODERN else st))
    keys = [(round(m[0] * KX / 4), round(m[1] * KY / 4)) for m in mids]
    near = [m[2] <= 0.03 or any((kx + dx, ky + dy) in built for dx in (-1, 0, 1) for dy in (-1, 0, 1)) for m, (kx, ky) in zip(mids, keys)]
    run = []
    for m, n in zip(mids + [None], near + [True]):
        if n:
            if len(run) > 12:
                rail.append(run)
            run = []
        else:
            run.append(m)
    for m, k, n in zip(mids, keys, near):
        if not n:
            built.add(k)


def smooth(pts, n=3):
    out = [p[:2] for p in pts]
    for _ in range(n):
        out = [out[0]] + [((a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4) for a, b, c in zip(out, out[1:], out[2:])] + [out[-1]]
    return [o + p[2:] for o, p in zip(out, pts)]


rail = [smooth(p) for p in rail]


def ring(c):
    out, px, py = [], 0, 0
    for i, (x, y) in enumerate(c):
        ix, iy = round(x * 1e6), round(y * 1e6)
        out += [ix, iy] if i == 0 else [ix - px, iy - py]
        px, py = ix, iy
    return out


# the blocks: along each middle, slices 0.8 m long and 9 m wide (on a slope each a few centimetres higher than the
# one before: no step to see). Under a bridge the Gürtel's arches (round, about 8 m, piers of 1.3 m, a deck of 1.2 m
# with a light cornice under it); an embankment, a ramp and a deck under 3.4 m: a solid body; the bridges over the
# Donau: a girder on a pier every 40 m. On top the bed (kind 1), two tracks of two rails (kind 2) and green railings
# along both edges (kind 3)
ARCH_SPAN, PIER, WIDTH, DECK, SLICE = 8.0, 1.3, 9.0, 1.2, 0.8
DEPTH = {MODERN: 1.4, SPAN: 2.2, BOX: 2.2}   # how deep the concrete decks are
parts = []
for pts in rail:
    cum = [0.0]
    for a, b in zip(pts, pts[1:]):
        cum.append(cum[-1] + math.hypot((b[0] - a[0]) * KX, (b[1] - a[1]) * KY))
    total = cum[-1]
    seg = [0]

    def at(s):
        s = max(0.0, min(total, s))
        k = seg[0]
        if cum[k] > s:
            k = 0
        while k < len(cum) - 2 and cum[k + 1] < s:
            k += 1
        seg[0] = k
        t = (s - cum[k]) / ((cum[k + 1] - cum[k]) or 1)
        a, b = pts[k], pts[k + 1]
        dx, dy = (b[0] - a[0]) * KX, (b[1] - a[1]) * KY
        l = math.hypot(dx, dy) or 1
        return a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, dx / l, dy / l, a[2] + (b[2] - a[2]) * t, a[3]

    def wide(st):
        return 5.0 if st >= 10 else WIDTH

    def block(s0, s1, base, top, width=WIDTH, kind=0, off=0.0):
        """A block along the middle from s0 to s1 m, width wide, off metres to the left of the middle."""
        x0, y0, ux0, uy0 = at(s0)[:4]
        x1, y1, ux1, uy1 = at(s1)[:4]
        a, b = off + width / 2, off - width / 2
        c = [(x0 - uy0 * a / KX, y0 + ux0 * a / KY), (x1 - uy1 * a / KX, y1 + ux1 * a / KY),
             (x1 - uy1 * b / KX, y1 + ux1 * b / KY), (x0 - uy0 * b / KX, y0 + ux0 * b / KY)]
        parts.append([round(base, 2), round(top, 2), ring(c)] + ([kind] if kind else []))

    s = 0.0
    while s < total - 0.1:
        h0, st0 = at(s)[4:]
        e = min(total, s + SLICE)
        # (a level solid body or girder in longer pieces, a sloping one in pieces of a metre)
        if st0 != ARCH or h0 < 3.4:
            far = min(total, s + (2.4 if st0 == GIRDER else 12.0 if st0 >= MODERN else 6.0))
            if st0 >= MODERN and at((s + far) / 2)[5] != st0:
                far = s + 1.0
            e = far if abs(at(far)[4] - h0) < 0.02 and at(far)[5] == st0 else min(total, s + 1.0)
        mid = (s + e) / 2
        h, st = at(mid)[4:]
        if h < 0.03:
            s = e
            continue
        if st >= MODERN:
            # concrete: a plain deck (its piers below), a solid wall under a low deck, a ramp and a raised station
            if st % 10 == WALL or h < 3.4:
                block(s, e, 0, h, wide(st), 7)
            else:
                block(s, e, h - DEPTH[st % 10], h, wide(st), 7)
        elif st == GIRDER and h > 5:
            if mid % 40 < 2.4:
                block(s, e, 0, h, 7.0, 6)
            block(s, e, h - 1.8, h, WIDTH, 6)
        elif st == SOLID or h < 3.4:
            block(s, e, 0, h, WIDTH, 5)
        elif (mid % ARCH_SPAN) < PIER:
            block(s, e, 0, h)
        else:
            # a round arch: the underside along a half ellipse between the piers
            a = (mid % ARCH_SPAN - PIER) / (ARCH_SPAN - PIER)
            rise = h - DECK - 1.0          # the arch springs a metre above the ground and reaches up under the deck
            block(s, e, round(1.0 + rise * math.sqrt(max(0.0, 1 - (2 * a - 1) ** 2)), 1), h)
        s = e
    # the concrete viaducts' piers: slim ones every 30 m, broad ones every 60 m under the bridges over the Donau
    s = 6.0
    while s < total - 3:
        h, st = at(s)[4:]
        one, st = st >= 10, st % 10
        if st in DEPTH and h >= 3.4 and at(s + 3)[5] % 10 in DEPTH:
            block(s, s + (2.0 if st == MODERN else 3.5), 0, h - DEPTH[st], (3.4 if st == MODERN else 7.0) * (0.7 if one else 1), 8)
        s += 30.0 if st == MODERN or st not in DEPTH else 60.0
    # the Reichsbrücke's roadway over the U1: a roof on a column at each edge every 6 m
    s = 0.0
    while s < total - 0.1:
        h0, st = at(s)[4:]
        e = min(total, s + 6.0)
        if st % 10 == BOX and at(e)[5] == st and h0 > 2:
            h = max(h0, at(e)[4])
            block(s, e, h + 4.9, h + 5.7, wide(st) + 4.0, 7)
            for side in (-wide(st) / 2 + 0.3, wide(st) / 2 - 0.3):
                block(s, s + 0.6, h0, h + 4.9, 0.6, 8, side)
        s = e
    # on top, the bed of the two tracks (grey ballast, 6.4 m wide, a little raised: kind 1), their four rails
    # (kind 2), the railings along both edges (kind 3) and the light cornice under the deck (kind 4); in pieces of
    # 6 m where the deck is level and of 1 m where it climbs
    s = 0.0
    while s < total - 0.1:
        h0, st = at(s)[4:]
        e = min(total, s + (12.0 if st >= MODERN else 6.0))
        if abs(at(e)[4] - h0) > 0.02 or at(e)[5] != st:
            e = min(total, s + 1.0)
        h = at((s + e) / 2)[4]
        if h < 0.03:
            s = e
            continue
        bed = 0.3 * min(1.0, h)
        block(s, e, h, h + bed, 2.9 if st >= 10 else 6.4, 1)
        for tr in ((0.0,) if st >= 10 else (-1.9, 1.9)):
            for rl in (-0.72, 0.72):
                block(s, e, h + bed, h + bed + 0.15, 0.14, 2, tr + rl)
        if h > 0.8:
            for side in (-wide(st) / 2 + 0.15, wide(st) / 2 - 0.15):
                block(s, e, h, h + 1.0, 0.18, 9 if st >= MODERN else 3, side)
        if st == ARCH and h >= 3.4:
            block(s, e, h - DECK - 0.15, h - DECK + 0.35, WIDTH + 0.5, 4)
        s = e

# the trains' heights in one small file; the blocks per cell of 0.01 degrees (as the buildings, see fetch_bkm.py),
# loaded only where the map shows them close up
base = os.path.join(ROOT, "site", "data", "wien")
cells = {}
for b in parts:
    cells.setdefault((math.floor(b[2][0] / 1e6 / 0.01), math.floor(b[2][1] / 1e6 / 0.01)), []).append(b)
# (with the list of the cells that have blocks: the page asks for no other)
def covered(q):
    """The stretches of a middle under a roof (the U1 in the Reichsbrücke, the halls of the stations on the U2's
    viaduct), as [first, last] of its points: a train is up on the deck there even where its course counts as
    underground."""
    out = []
    for i, m in enumerate(q):
        kx, ky = round(m[0] * KX / 4), round(m[1] * KY / 4)
        if m[3] % 10 == BOX or (m[2] > 0.05 and any((kx + dx, ky + dy) in roofs for dx in (-2, -1, 0, 1, 2) for dy in (-2, -1, 0, 1, 2))):
            if out and out[-1][1] == i - 1:
                out[-1][1] = i
            else:
                out.append([i, i])
    return [out] if out else []


def thin(p):
    return p[::5] + [p[-1]]


json.dump({"rail": [[[round(q[2], 1) for q in thin(p)], ring([q[:2] for q in thin(p)])] + covered(thin(p)) for p in rail], "cells": sorted(f"{cx}_{cy}" for cx, cy in cells)},
          open(os.path.join(base, "viaducts.json"), "w"), separators=(",", ":"))
cdir = os.path.join(base, "viaducts")
os.makedirs(cdir, exist_ok=True)
for f in os.listdir(cdir):
    os.remove(os.path.join(cdir, f))
for (cx, cy), bs in cells.items():
    json.dump({"p": bs}, open(os.path.join(cdir, f"{cx}_{cy}.json"), "w"), separators=(",", ":"))
print(len(rail), "viaducts", round(sum(len(p) for p in rail) * 2 / 1000, 1), "km,", len(parts), "blocks in", len(cells),
      "cells; rail file", os.path.getsize(os.path.join(base, "viaducts.json")) // 1024, "KB")
