#!/usr/bin/env python3
"""3D models of Vienna's landmarks (the Parlament first; the Rathaus, the Hofburg and the federal government's
buildings), built from open data and published facts, for the landmark layer (site/landmarks.mjs).

Sources (see docs/landmarks.md): the walls and their heights from Stadt Wien's building body model (Baukörpermodell,
data.wien.gv.at, CC BY 4.0: site/data/wien/bkm/, scripts/fetch_bkm.py), outlines, building parts, roof shapes,
fountains, statues, flagpoles and ramps from OpenStreetMap (ODbL: data/wien/landmarks.osm.json,
scripts/fetch_landmarks.py), the rest (columns, pediments, sculpture groups, the tower's details) modelled by hand
after published dimensions. No other model or photogrammetry is used.

Writes site/data/wien/landmarks.json (the index: where each landmark stands, its footprint to keep other buildings
out of, the map tiles' buildings it stands in for) and site/data/wien/landmarks/<id>.bin (its model):

  "TML1", u32 length of a JSON header, the header (padded to 4 bytes), then the arrays it points to:
  far / near / lo   meshes: vertices as int16 east, north, up in 1/32 m from the landmark's anchor, a material byte
               and a spare byte (8 bytes); triangles as uint16 or uint32 corner indices. "far" is drawn from city
               zoom, "near" (columns, statues, balustrades) only close up, "lo" (simple stand-ins for those) only
               further out
  protos       small shapes drawn many times (a column, a statue, a quadriga), int16 in 1/256 m
  inst         float32 [proto, east, north, up, turn in degrees, scale] per copy (close up only)

The surfaces carry no normals: the shader lights each face flat, as the map's own extruded houses are lit.

usage: landmarks.py [ids]   (BKM=<dir> for the building model when it is not in site/data/wien/bkm)"""
import json, math, os, struct, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from earcut import earcut  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OSM = os.path.join(ROOT, "data", "wien", "landmarks.osm.json")
BKM = os.environ.get("BKM") or os.path.join(ROOT, "site", "data", "wien", "bkm")
OUT = os.path.join(ROOT, "site", "data", "wien")

# materials (the shader's palette slots; each landmark brings its own colours for them)
STONE, FACADE, ROOF, COPPER, GLASS, BRONZE, GOLD, MARBLE, WATER, PLINTH, PAVING, RED, WHITE, TILE, TRIM, DARK = range(16)
Q_MAIN, Q_PROTO = 32, 256


# ---------------------------------------------------------------------------------------------------- plane geometry
def area2(r):
    return sum(r[i - 1][0] * r[i][1] - r[i][0] * r[i - 1][1] for i in range(len(r))) / 2


def ccw(r, want=True):
    return r if (area2(r) > 0) == want else r[::-1]


def centroid(r):
    a = area2(r)
    if abs(a) < 1e-9:
        return sum(p[0] for p in r) / len(r), sum(p[1] for p in r) / len(r)
    cx = cy = 0
    for i in range(len(r)):
        x0, y0 = r[i - 1]
        x1, y1 = r[i]
        f = x0 * y1 - x1 * y0
        cx += (x0 + x1) * f
        cy += (y0 + y1) * f
    return cx / (6 * a), cy / (6 * a)


def inside(pt, r):
    x, y = pt
    c = False
    for i in range(len(r)):
        x1, y1 = r[i - 1]
        x2, y2 = r[i]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def seg_dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)


def ring_dist(p, r):
    return min(seg_dist(p, r[i - 1], r[i]) for i in range(len(r)))


def clean(r, tol=0.05):
    """drops repeated corners and corners on a straight line (within tol metres)."""
    out = []
    for p in r:
        if not out or math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) > tol:
            out.append(p)
    if len(out) > 1 and math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) <= tol:
        out.pop()
    changed = True
    while changed and len(out) > 3:
        changed = False
        for i in range(len(out)):
            a, b, c = out[i - 1], out[i], out[(i + 1) % len(out)]
            if seg_dist(b, a, c) < tol:
                out.pop(i)
                changed = True
                break
    return out


def _cross(a, b, c, d):
    def o(p, q, r):
        v = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
        return (v > 1e-12) - (v < -1e-12)
    return o(a, b, c) * o(a, b, d) < 0 and o(c, d, a) * o(c, d, b) < 0


def simple(r):
    n = len(r)
    for i in range(n):
        for j in range(i + 2, n):
            if i == 0 and j == n - 1:
                continue
            if _cross(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n]):
                return False
    return True


def offset(r, d):
    """the ring moved d metres to the left of its direction (inward for a counter-clockwise outer ring, into the solid
    for a clockwise hole), corners mitred (at most 3 d out)."""
    n = len(r)
    out = []
    for i in range(n):
        p0, p1, p2 = r[i - 1], r[i], r[(i + 1) % n]
        e1 = (p1[0] - p0[0], p1[1] - p0[1])
        e2 = (p2[0] - p1[0], p2[1] - p1[1])
        l1, l2 = math.hypot(*e1) or 1, math.hypot(*e2) or 1
        n1 = (-e1[1] / l1, e1[0] / l1)
        n2 = (-e2[1] / l2, e2[0] / l2)
        m = (n1[0] + n2[0], n1[1] + n2[1])
        ml = math.hypot(*m)
        if ml < 1e-6:
            out.append((p1[0] + n1[0] * d, p1[1] + n1[1] * d))
            continue
        m = (m[0] / ml, m[1] / ml)
        k = d / max(1 / 3, m[0] * n1[0] + m[1] * n1[1])
        out.append((p1[0] + m[0] * k, p1[1] + m[1] * k))
    return out


def offset_ok(rings, d):
    """rings moved d into the solid, or None where that turns any of them inside out or over itself."""
    out = []
    for k, r in enumerate(rings):
        o = offset(r, d)
        a0, a1 = area2(r), area2(o)
        if (a0 > 0) != (a1 > 0) or abs(a1) < 0.5 or not simple(o):
            return None
        # (an outer ring shrinks, a hole grows)
        if (k == 0 and abs(a1) >= abs(a0)) or (k > 0 and abs(a1) <= abs(a0)):
            return None
        out.append(o)
    # a hole that grew past the outer ring
    for h in out[1:]:
        if not all(inside(p, out[0]) for p in h):
            return None
    return out


def polyline_offset(line, d):
    """a line moved d metres to its left, corners mitred."""
    out = []
    n = len(line)
    for i in range(n):
        if i == 0:
            e = (line[1][0] - line[0][0], line[1][1] - line[0][1])
            l = math.hypot(*e)
            out.append((line[0][0] - e[1] / l * d, line[0][1] + e[0] / l * d))
        elif i == n - 1:
            e = (line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
            l = math.hypot(*e)
            out.append((line[i][0] - e[1] / l * d, line[i][1] + e[0] / l * d))
        else:
            out.append(offset([line[i - 1], line[i], line[i + 1]], d)[1])
    return out


# ------------------------------------------------------------------------------------------------------------ meshes
class Mesh:
    """triangles with a material per corner; corners at the same spot with the same material are shared (the faces
    are lit flat in the shader, so a shared corner costs nothing in looks). The material of a triangle is that of
    its last corner (the provoking vertex of a flat varying)."""

    def __init__(self, q=Q_MAIN):
        self.q = q
        self.v = []
        self.at = {}
        self.t = []

    def vert(self, x, y, z, m):
        k = (round(x * self.q), round(y * self.q), round(z * self.q), m)
        i = self.at.get(k)
        if i is None:
            i = self.at[k] = len(self.v)
            self.v.append(k)
        return i

    def tri(self, a, b, c, m):
        ia, ib, ic = self.vert(*a, m), self.vert(*b, m), self.vert(*c, m)
        if ia != ib and ib != ic and ia != ic:
            self.t.append((ia, ib, ic))

    def quad(self, a, b, c, d, m):
        self.tri(a, b, c, m)
        self.tri(a, c, d, m)

    def cap(self, rings, z, m, zf=None):
        """a flat face over rings (outer first, then holes); zf(x, y) for a sloped one."""
        flat, holes = [], []
        for k, r in enumerate(rings):
            if k:
                holes.append(len(flat) // 2)
            for p in r:
                flat += [p[0], p[1]]
        idx = earcut(flat, holes)
        pts = [(flat[2 * i], flat[2 * i + 1]) for i in range(len(flat) // 2)]
        for k in range(0, len(idx), 3):
            a, b, c = (pts[idx[k + j]] for j in range(3))
            za, zb, zc = (z if zf is None else zf(*p) for p in (a, b, c))
            self.tri((*a, za), (*b, zb), (*c, zc), m)

    def walls(self, r, z0, z1, m, closed=True):
        n = len(r)
        for i in range(n if closed else n - 1):
            a, b = r[i], r[(i + 1) % n]
            self.quad((*a, z0), (*b, z0), (*b, z1), (*a, z1), m)

    def band(self, r0, r1, z0, z1, m):
        """the sloped faces between two rings of the same corners (a roof's eaves to its top)."""
        n = len(r0)
        for i in range(n):
            j = (i + 1) % n
            self.quad((*r0[i], z0), (*r0[j], z0), (*r1[j], z1), (*r1[i], z1), m)

    def prism(self, rings, z0, z1, wall, top, bottom=False):
        for r in rings:
            self.walls(r, z0, z1, wall)
        if top is not None:
            self.cap(rings, z1, top)
        if bottom:
            self.cap(rings, z0, wall)

    def box(self, cx, cy, z0, sx, sy, sz, m, turn=0.0, top=None):
        c, s = math.cos(turn), math.sin(turn)
        r = [(cx + c * x - s * y, cy + s * x + c * y) for x, y in ((-sx / 2, -sy / 2), (sx / 2, -sy / 2), (sx / 2, sy / 2), (-sx / 2, sy / 2))]
        self.prism([r], z0, z0 + sz, m, m if top is None else top)
        return r

    def cyl(self, cx, cy, z0, z1, r0, r1, m, n=12, top=True):
        a = [(cx + r0 * math.cos(2 * math.pi * k / n), cy + r0 * math.sin(2 * math.pi * k / n)) for k in range(n)]
        b = [(cx + r1 * math.cos(2 * math.pi * k / n), cy + r1 * math.sin(2 * math.pi * k / n)) for k in range(n)]
        self.band(a, b, z0, z1, m)
        if top:
            self.cap([b], z1, m)

    def blob(self, cx, cy, z0, rx, ry, rz, m, n=8, rows=4):
        """a rounded lump (a head, a horse's body) from stacked rings."""
        prev = None
        for k in range(rows + 1):
            t = -math.pi / 2 + math.pi * k / rows
            s, z = math.cos(t), z0 + rz * (1 + math.sin(t))
            ring = [(cx + rx * s * math.cos(2 * math.pi * j / n), cy + ry * s * math.sin(2 * math.pi * j / n)) for j in range(n)]
            if prev is not None:
                self.band(prev[0], ring, prev[1], z, m)
            prev = (ring, z)

    def beam(self, p0, p1, w, h, m):
        """a bar of w x h from p0 to p1 (3D points): legs, arms, a spear."""
        dx, dy, dz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
        L = math.sqrt(dx * dx + dy * dy + dz * dz) or 1
        d = (dx / L, dy / L, dz / L)
        up = (0, 0, 1) if abs(d[2]) < 0.9 else (1, 0, 0)
        sx = (d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0])
        sl = math.sqrt(sum(c * c for c in sx))
        sx = tuple(c / sl for c in sx)
        sy = (d[1] * sx[2] - d[2] * sx[1], d[2] * sx[0] - d[0] * sx[2], d[0] * sx[1] - d[1] * sx[0])
        cs = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
        ring = lambda p: [tuple(p[i] + a * sx[i] + b * sy[i] for i in range(3)) for a, b in cs]  # noqa: E731
        A, B = ring(p0), ring(p1)
        for i in range(4):
            j = (i + 1) % 4
            self.quad(A[i], A[j], B[j], B[i], m)
        self.quad(B[0], B[1], B[2], B[3], m)
        self.quad(A[3], A[2], A[1], A[0], m)

    def add(self, other, f=lambda p: p):
        for a, b, c in other.t:
            pa, pb, pc = (other.v[i] for i in (a, b, c))
            m = pc[3]
            self.tri(f(tuple(x / other.q for x in pa[:3])), f(tuple(x / other.q for x in pb[:3])), f(tuple(x / other.q for x in pc[:3])), m)


# ------------------------------------------------------------------------------------------------------------- roofs
def roof_flat(M, rings, z, m):
    M.cap(rings, z, m)


def simplify(r, tol):
    """a closed ring with its corners thinned (Douglas-Peucker, tol metres): small notches go, the shape stays."""
    if len(r) < 5:
        return r
    # (split at the corner furthest from the first)
    far = max(range(len(r)), key=lambda i: (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2)

    def dp(pts):
        if len(pts) < 3:
            return pts
        i, dm = 0, 0
        for k in range(1, len(pts) - 1):
            dd = seg_dist(pts[k], pts[0], pts[-1])
            if dd > dm:
                i, dm = k, dd
        if dm <= tol:
            return [pts[0], pts[-1]]
        return dp(pts[:i + 1])[:-1] + dp(pts[i:])

    out = dp(r[:far + 1])[:-1] + dp(r[far:] + [r[0]])[:-1]
    return out if len(out) >= 3 and abs(area2(out)) > 0.5 * abs(area2(r)) else r


def roof_inset(M, rings, z, rh, m, pitch=40, cap=None):
    """a hipped roof for any footprint (courtyards too): the eaves stepped in, up to a flat ridge where the step no
    longer fits. Where the outline's small notches get in the way, a smoother outline (the roof then overhangs the
    walls a little, over a flat cap); then a lower roof, and a flat one."""
    run = rh / math.tan(math.radians(pitch))
    for tol in (0, 0.8, 1.6, 3.0):
        rr = rings if tol == 0 else [ccw(simplify(r, tol), k == 0) for k, r in enumerate(rings)]
        if tol and any(not simple(r) for r in rr):
            continue
        for f in (1, 0.7, 0.5, 0.35):
            o = offset_ok(rr, run * f)
            if o:
                if tol:
                    M.cap(rings, z, m if cap is None else cap)
                top = z + rh * f
                for r0, r1 in zip(rr, o):
                    M.band(r0, r1, z, top, m)
                M.cap(o, top, m if cap is None else cap)
                return o, top
    M.cap(rings, z, m)
    return rings, z


def roof_mansard(M, rings, z, rh, m, upper=None):
    for tol in (0, 0.8, 1.6, 3.0):
        rr = rings if tol == 0 else [ccw(simplify(r, tol), k == 0) for k, r in enumerate(rings)]
        o = offset_ok(rr, min(1.2, rh * 0.25)) if all(simple(r) for r in rr) else None
        if o:
            if tol:
                M.cap(rings, z, m)
            for r0, r1 in zip(rr, o):
                M.band(r0, r1, z, z + rh * 0.7, m)
            return roof_inset(M, o, z + rh * 0.7, rh * 0.3, upper if upper is not None else m, pitch=25)
    return roof_inset(M, rings, z, rh, m)


def roof_pyramid(M, r, z, rh, m, apex=None):
    cx, cy = apex or centroid(r)
    for i in range(len(r)):
        a, b = r[i - 1], r[i]
        M.tri((*a, z), (*b, z), (cx, cy, z + rh), m)


def roof_dome(M, r, z, rh, m, rows=6):
    cx, cy = centroid(r)
    prev = (r, z)
    for k in range(1, rows + 1):
        t = math.pi / 2 * k / rows
        s = math.cos(t)
        ring = [(cx + (p[0] - cx) * s, cy + (p[1] - cy) * s) for p in r]
        zz = z + rh * math.sin(t)
        M.band(prev[0], ring, prev[1], zz, m)
        prev = (ring, zz)


def roof_gabled_rect(M, r, z, rh, m, gable_m, across=False):
    """a gabled roof on a four-cornered footprint, the ridge along its long sides (across: along the short ones)."""
    a, b, c, d = r
    la = math.hypot(b[0] - a[0], b[1] - a[1])
    lb = math.hypot(c[0] - b[0], c[1] - b[1])
    if (la < lb) != across:
        a, b, c, d = b, c, d, a
    # ridge from the middle of d-a to the middle of b-c... along a-b
    m0 = ((a[0] + d[0]) / 2, (a[1] + d[1]) / 2)
    m1 = ((b[0] + c[0]) / 2, (b[1] + c[1]) / 2)
    top = z + rh
    M.quad((*a, z), (*b, z), (*m1, top), (*m0, top), m)
    M.quad((*c, z), (*d, z), (*m0, top), (*m1, top), m)
    M.tri((*d, z), (*a, z), (*m0, top), gable_m)
    M.tri((*b, z), (*c, z), (*m1, top), gable_m)


# --------------------------------------------------------------------------------------------------------- the frame
class Frame:
    """a facade's own axes: u out of the front, v along it (to the left looking at the building), z up."""

    def __init__(self, ox, oy, angle):
        self.ox, self.oy, self.c, self.s, self.angle = ox, oy, math.cos(angle), math.sin(angle), angle

    def p(self, u, v):
        return (self.ox + self.c * u - self.s * v, self.oy + self.s * u + self.c * v)

    def uv(self, x, y):
        dx, dy = x - self.ox, y - self.oy
        return (self.c * dx + self.s * dy, -self.s * dx + self.c * dy)

    def rect(self, u0, u1, v0, v1):
        return [self.p(u0, v0), self.p(u1, v0), self.p(u1, v1), self.p(u0, v1)]

    def turn(self, deg=0):
        """a heading in degrees (east = 0, counter-clockwise) for a proto facing +u turned by deg."""
        return math.degrees(self.angle) + deg


# -------------------------------------------------------------------------------------------------------- the protos
def proto_column(h=12.0, r=0.85, gilded=False):
    """a Corinthian column, 1 m of it per metre of h: base, a tapering shaft with entasis, a bell of acanthus and the
    abacus on top."""
    M = Mesh(Q_PROTO)
    k = h / 12.0
    M.box(0, 0, 0, 2.3 * r, 2.3 * r, 0.35 * k, TRIM)
    M.cyl(0, 0, 0.35 * k, 0.7 * k, 1.12 * r, 1.0 * r, TRIM, 16, False)
    zs = [0.7, 4.5, 8.0, 10.4]
    rs = [1.0, 0.97, 0.9, 0.84]
    for i in range(3):
        M.cyl(0, 0, zs[i] * k, zs[i + 1] * k, rs[i] * r, rs[i + 1] * r, MARBLE, 16, False)
    cap = GOLD if gilded else TRIM
    M.cyl(0, 0, 10.4 * k, 10.55 * k, 0.9 * r, 0.9 * r, cap, 16, False)
    M.cyl(0, 0, 10.55 * k, 11.5 * k, 0.86 * r, 1.25 * r, cap, 8, False)
    for t in range(4):
        a = math.pi / 4 + t * math.pi / 2
        M.beam((0.9 * r * math.cos(a), 0.9 * r * math.sin(a), 10.9 * k), (1.45 * r * math.cos(a), 1.45 * r * math.sin(a), 11.5 * k), 0.35 * r, 0.35 * r, cap)
    M.box(0, 0, 11.5 * k, 2.7 * r, 2.7 * r, 0.5 * k, TRIM)
    return M


def _figure(M, x, y, z, h, m, arm=0.0, turn=0.0, robe=True):
    """a standing figure h metres tall at (x, y, z), facing +x turned by turn: a robe, the body, a head, an arm."""
    c, s = math.cos(turn), math.sin(turn)
    P = lambda u, v, w: (x + c * u - s * v, y + s * u + c * v, z + w)  # noqa: E731
    k = h / 2.6
    if robe:
        M.cyl(x, y, z, z + 1.45 * k, 0.42 * k, 0.27 * k, m, 7, False)
    else:
        M.beam(P(0, 0.12 * k, 0), P(0, 0.12 * k, 1.4 * k), 0.2 * k, 0.2 * k, m)
        M.beam(P(0, -0.12 * k, 0), P(0, -0.12 * k, 1.4 * k), 0.2 * k, 0.2 * k, m)
    M.cyl(x, y, z + 1.45 * k, z + 2.15 * k, 0.27 * k, 0.24 * k, m, 7, False)
    M.blob(x, y, z + 2.12 * k, 0.15 * k, 0.15 * k, 0.17 * k, m, 6, 3)
    M.beam(P(0, 0.27 * k, 2.05 * k), P(0.15 * k, 0.33 * k, 1.35 * k), 0.13 * k, 0.13 * k, m)
    M.beam(P(0, -0.27 * k, 2.05 * k), P(0.3 * k * (1 - arm) + 0.2 * k * arm, -0.4 * k, (1.4 + 1.3 * arm) * k), 0.13 * k, 0.13 * k, m)


def proto_statue(h=2.6, m=MARBLE, plinth=0.5):
    M = Mesh(Q_PROTO)
    M.box(0, 0, 0, 0.9, 0.9, plinth, TRIM)
    _figure(M, 0, 0, plinth, h, m)
    return M


def proto_seated(m=MARBLE):
    """a seated figure on a block: the ramps' historians."""
    M = Mesh(Q_PROTO)
    M.box(0, 0, 0, 1.6, 1.3, 1.0, TRIM)
    M.box(-0.2, 0, 1.0, 0.8, 0.9, 0.55, m)          # seat and lap
    M.box(0.25, 0, 1.0, 0.5, 0.75, 0.55, m)
    M.cyl(-0.3, 0, 1.55, 2.25, 0.3, 0.26, m, 7, False)
    M.blob(-0.3, 0, 2.22, 0.15, 0.15, 0.17, m, 6, 3)
    M.box(0.45, 0, 0.1, 0.3, 0.7, 0.9, m)           # shins
    return M


def _horse(M, x, y, z, turn, m, rear=0.0, k=1.0):
    """a horse facing +x turned by turn, hooves at z; rear lifts its front (0..1)."""
    c, s = math.cos(turn), math.sin(turn)
    lift = rear * 0.6

    def P(u, v, w):
        # (rearing: the body turns up about the hind legs)
        a = rear * 0.55
        uu, ww = u * math.cos(a) - (w - 1.0) * math.sin(a), u * math.sin(a) + (w - 1.0) * math.cos(a) + 1.0
        uu, ww = (u, w) if u < -0.6 else (uu, ww)
        return (x + (c * uu - s * v) * k, y + (s * uu + c * v) * k, z + ww * k)

    def B(p0, p1, w, h):
        M.beam(P(*p0), P(*p1), w * k, h * k, m)

    B((-0.85, 0, 1.25), (0.75, 0, 1.3), 0.62, 0.62)          # body
    B((0.6, 0, 1.45), (1.05, 0, 2.1), 0.32, 0.42)            # neck
    B((0.95, 0, 2.05), (1.5, 0, 1.75), 0.26, 0.3)            # head
    B((-0.85, 0, 1.3), (-1.2, 0, 0.75), 0.12, 0.2)           # tail
    for sv in (0.2, -0.2):
        B((-0.65, sv, 1.05), (-0.75, sv, 0.0), 0.15, 0.15)   # hind legs
        if rear > 0.3:
            B((0.6, sv, 1.1), (1.0, sv, 0.55 + lift), 0.15, 0.15)
        else:
            B((0.6, sv, 1.05), (0.65 + 0.15 * (sv > 0), sv, 0.0), 0.15, 0.15)


def proto_quadriga():
    """Nike in her chariot behind four horses (the Parlament's bronze groups, larger than life), on a stone base;
    about 4.3 m high."""
    M = Mesh(Q_PROTO)
    M.box(0, 0, 0, 5.8, 4.4, 0.7, TRIM)
    for v in (-1.5, -0.5, 0.5, 1.5):
        _horse(M, 0.9, v, 0.7, 0, BRONZE, rear=0.3, k=1.35)
    M.box(-1.7, 0, 1.2, 1.2, 1.7, 1.0, BRONZE)                   # the chariot
    for v in (-0.95, 0.95):
        M.box(-1.7, v, 0.7, 1.2, 0.14, 1.2, BRONZE)                  # (its wheels)
    _figure(M, -1.8, 0, 1.5, 2.8, BRONZE, arm=1.0)
    M.blob(-1.55, -0.5, 4.3, 0.24, 0.24, 0.1, GOLD, 6, 2)        # the wreath held up
    return M


def proto_tamer():
    """a horse tamer: a rearing horse held by a man, bronze, on a high stone pedestal."""
    M = Mesh(Q_PROTO)
    M.box(0, 0, 0, 4.4, 2.6, 0.5, PLINTH)
    M.box(0, 0, 0.5, 3.9, 2.1, 2.4, TRIM)
    M.box(0, 0, 2.9, 4.3, 2.5, 0.35, TRIM)
    _horse(M, 0.4, 0.25, 3.25, 0, BRONZE, rear=1.0, k=1.25)
    _figure(M, -0.4, -0.6, 3.25, 2.4, BRONZE, arm=1.0, turn=0.5, robe=False)
    return M


def proto_flag(h=16.0):
    """a flagpole with the red-white-red flag."""
    M = Mesh(Q_PROTO)
    M.cyl(0, 0, 0, h, 0.12, 0.06, TRIM, 6, True)
    M.blob(0, 0, h, 0.12, 0.12, 0.1, GOLD, 6, 2)
    fw, fh = 3.6, 2.4
    for i, m in enumerate((RED, WHITE, RED)):
        z1 = h - 0.2 - i * fh / 3
        M.quad((0.05, 0, z1), (0.05 + fw, -0.4, z1), (0.05 + fw, -0.4, z1 - fh / 3), (0.05, 0, z1 - fh / 3), m)
    return M


def proto_pinnacle(h=6.0, m=STONE):
    """a Gothic pinnacle: a slender square shaft with a pointed cap."""
    M = Mesh(Q_PROTO)
    M.box(0, 0, 0, 0.9, 0.9, h * 0.45, m)
    r = [(-0.45, -0.45), (0.45, -0.45), (0.45, 0.45), (-0.45, 0.45)]
    roof_pyramid(M, r, h * 0.45, h * 0.55, m)
    return M


# ---------------------------------------------------------------------------------------------------------- the data
class Data:
    def __init__(self):
        self.els = json.load(open(OSM))["elements"]
        self.by = {(e["type"], e["id"]): e for e in self.els}
        self.bkm = {}

    def rings(self, typ, i, P):
        e = self.by[(typ, i)]
        if typ == "way":
            g = [P(p["lon"], p["lat"]) for p in e["geometry"]]
            return [g], []
        outer, inner = [], []
        for m in e.get("members", []):
            if "geometry" in m and m.get("role") in ("outer", "inner"):
                (outer if m["role"] == "outer" else inner).append([P(p["lon"], p["lat"]) for p in m["geometry"]])
        return _join(outer), _join(inner)

    def line(self, i, P):
        return [P(p["lon"], p["lat"]) for p in self.by[("way", i)]["geometry"]]

    def node(self, i, P):
        e = self.by[("node", i)]
        return P(e["lon"], e["lat"])

    def bkm_cells(self, lon0, lat0, r):
        out = []
        for cx in range(math.floor((lon0 - r) / 0.01), math.floor((lon0 + r) / 0.01) + 1):
            for cy in range(math.floor((lat0 - r) / 0.01), math.floor((lat0 + r) / 0.01) + 1):
                k = f"{cx}_{cy}"
                if k not in self.bkm:
                    p = os.path.join(BKM, k + ".json")
                    self.bkm[k] = json.load(open(p))["p"] if os.path.exists(p) else []
                out += self.bkm[k]
        return out


def _join(ways):
    """ways of a multipolygon joined into closed rings."""
    rings, open_ = [], []
    for w in ways:
        if w[0] == w[-1]:
            rings.append(w)
        else:
            open_.append(list(w))
    while open_:
        cur = open_.pop(0)
        grew = True
        while cur[0] != cur[-1] and grew:
            grew = False
            for k, w in enumerate(open_):
                if w[0] == cur[-1]:
                    cur += w[1:]
                elif w[-1] == cur[-1]:
                    cur += w[::-1][1:]
                elif w[-1] == cur[0]:
                    cur = w[:-1] + cur
                elif w[0] == cur[0]:
                    cur = w[::-1][:-1] + cur
                else:
                    continue
                open_.pop(k)
                grew = True
                break
        rings.append(cur)
    return rings


class Landmark:
    """one model: an anchor (lon, lat), local metres east/north/up around it, the far and near meshes, protos and
    their copies."""

    def __init__(self, data, lid, name, anchor):
        self.d, self.id, self.name = data, lid, name
        self.lon0, self.lat0 = anchor
        self.kx = 111320 * math.cos(math.radians(self.lat0))
        self.ky = 110540
        self.far, self.near, self.lo = Mesh(), Mesh(), Mesh()   # (lo: far out only, stand-ins for the details)
        self.protos, self.proto_ix, self.inst = [], {}, []
        self.cut = []         # footprints (local) where other buildings are left out
        self.hide = set()     # OSM ways/relations the map tiles draw here
        self.height = 0

    def P(self, lon, lat):
        return ((lon - self.lon0) * self.kx, (lat - self.lat0) * self.ky)

    def lonlat(self, x, y):
        return (self.lon0 + x / self.kx, self.lat0 + y / self.ky)

    def proto(self, key, make):
        if key not in self.proto_ix:
            self.proto_ix[key] = len(self.protos)
            self.protos.append(make())
        return self.proto_ix[key]

    def put(self, key, make, x, y, z, heading=0.0, scale=1.0):
        self.inst.append((self.proto(key, make), x, y, z, heading, scale))

    def bkm_parts(self, rings, pad=1.0, r=0.004):
        """the building model's parts whose middle lies in rings (local), or within pad metres of their edge."""
        out = []
        for h, b, *rr in self.d.bkm_cells(self.lon0, self.lat0, r):
            rl = []
            for ring in rr:
                pts, x, y = [], 0, 0
                for i in range(0, len(ring), 2):
                    x = ring[i] if i == 0 else x + ring[i]
                    y = ring[i + 1] if i == 0 else y + ring[i + 1]
                    pts.append(self.P(x / 1e6, y / 1e6))
                rl.append(pts)
            c = centroid(rl[0])
            if any(inside(c, o) or ring_dist(c, o) < pad for o in rings):
                out.append((h, b, rl))
        return out

    def hide_inside(self, rings):
        """the OSM buildings and parts whose middle lies in rings: the map tiles' houses this model stands in for."""
        for e in self.d.els:
            t = e.get("tags", {})
            if not ("building" in t or "building:part" in t):
                continue
            if e["type"] == "way":
                g = e.get("geometry")
                if not g:
                    continue
                pts = [self.P(p["lon"], p["lat"]) for p in g]
            else:
                outer, _ = self.d.rings(e["type"], e["id"], self.P)
                if not outer:
                    continue
                pts = outer[0]
            c = centroid(pts)
            if any(inside(c, r) for r in rings):
                self.hide.add(e["id"])


# ------------------------------------------------------------------------------------------------------ the writing
def mesh_bytes(M):
    v = bytearray()
    for x, y, z, m in M.v:
        v += struct.pack("<hhhBB", x, y, z, m, 0)
    wide = len(M.v) > 65535
    i = bytearray()
    for t in M.t:
        i += struct.pack("<III" if wide else "<HHH", *t)
    return bytes(v), bytes(i), 4 if wide else 2


def write(L, lm):
    head, blobs, off = {"q": Q_MAIN, "qp": Q_PROTO}, [], 0

    def push(b):
        nonlocal off
        pad = (-len(b)) % 4
        blobs.append(b + b"\0" * pad)
        at = off
        off += len(b) + pad
        return at

    def mesh(M):
        vb, ib, w = mesh_bytes(M)
        return {"v": [push(vb), len(M.v)], "i": [push(ib), len(M.t) * 3, w]}

    head["far"] = mesh(L.far)
    head["near"] = mesh(L.near)
    head["lo"] = mesh(L.lo)
    head["protos"] = [mesh(p) for p in L.protos]
    ib = b"".join(struct.pack("<6f", *x) for x in L.inst)
    head["inst"] = [push(ib), len(L.inst)]
    hj = json.dumps(head, separators=(",", ":")).encode()
    hj += b" " * ((-len(hj)) % 4)
    data = b"TML1" + struct.pack("<I", len(hj)) + hj + b"".join(blobs)
    os.makedirs(os.path.join(OUT, "landmarks"), exist_ok=True)
    open(os.path.join(OUT, "landmarks", L.id + ".bin"), "wb").write(data)
    tris = len(L.far.t) + len(L.near.t) + sum(len(L.protos[p].t) for p, *_ in L.inst)
    print(f"{L.id}: {len(data) / 1024:.0f} KB, far {len(L.far.t)} triangles, near {len(L.near.t)}, "
          f"{len(L.inst)} copies of {len(L.protos)} shapes, {tris} triangles drawn close up")
    return len(data)


def index_entry(L, lm):
    xs = [p[0] for r in L.cut for p in r]
    ys = [p[1] for r in L.cut for p in r]
    w, s = L.lonlat(min(xs), min(ys))
    e, n = L.lonlat(max(xs), max(ys))
    ll = lambda r: [[round(c, 7) for c in L.lonlat(*p)] for p in r]  # noqa: E731
    return {"id": L.id, "name": L.name, "kind": lm.get("kind", "sehenswert"), "at": [round(L.lon0, 7), round(L.lat0, 7)],
            "box": [round(w, 6), round(s, 6), round(e, 6), round(n, 6)], "h": round(L.height, 1),
            "cut": [ll(r) for r in L.cut], "hide": sorted(i * 10 + k for i in L.hide for k in (0, 1, 2)),
            "pal": lm["pal"], "win": lm["win"], "addr": lm.get("addr")}





def main():
    from landmark_models import LANDMARKS  # (the models themselves, one function each)
    want = set(sys.argv[1:])
    data = Data()
    path = os.path.join(OUT, "landmarks.json")
    old = {e["id"]: e for e in json.load(open(path))["items"]} if os.path.exists(path) else {}
    items = []
    for lm in LANDMARKS:
        if want and lm["id"] not in want:
            if lm["id"] in old:
                items.append(old[lm["id"]])
            continue
        L = Landmark(data, lm["id"], lm["name"], lm["anchor"](data))
        lm["build"](L)
        write(L, lm)
        items.append(index_entry(L, lm))
    json.dump({"v": 1, "items": items}, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
    print(len(items), "landmarks ->", path)


if __name__ == "__main__":
    main()
