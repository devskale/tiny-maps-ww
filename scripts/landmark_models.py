"""The landmark models for scripts/landmarks.py, one function each. Every measure comes from the building model
(Stadt Wien's Baukörpermodell: walls, heights, column positions), from OpenStreetMap (outlines, roof shapes, ramps,
fountains, statues, flagpoles) or from the published facts named next to it; positions are never typed in by hand
but taken from those sources, in each building's own facade frame."""
import math

from landmarks import (BRONZE, COPPER, DARK, FACADE, GLASS, GOLD, MARBLE, PAVING, PLINTH, RED, ROOF, STONE, TILE, TRIM,
                       WATER, WHITE, Frame, Mesh, area2, ccw, centroid, clean, inside, offset_ok, polyline_offset,
                       proto_column, proto_flag, proto_pinnacle, proto_quadriga, proto_seated, proto_statue, proto_tamer,
                       ring_dist, roof_dome, roof_flat, roof_gabled_rect, roof_inset, roof_mansard, roof_pyramid, _figure)


def outline_anchor(typ, i):
    def f(data):
        e = data.by[(typ, i)]
        g = e["geometry"] if typ == "way" else next(m["geometry"] for m in e["members"] if m.get("role") == "outer" and "geometry" in m)
        return (sum(p["lon"] for p in g) / len(g), sum(p["lat"] for p in g) / len(g))
    return f


def bbox_uv(F, ring):
    us, vs = zip(*(F.uv(*p) for p in ring))
    return min(us), max(us), min(vs), max(vs)


def gable_run(M, F, u0, u1, v0, v1, z, rh, mats):
    """a gabled roof over the rectangle u0..u1 x v0..v1 in the frame, its ridge along u; mats: [(u_from, u_to, m)]
    pieces of the slopes in their own material (glass over a hall)."""
    vm = (v0 + v1) / 2
    for a, b, m in mats:
        a, b = max(a, u0), min(b, u1)
        if b <= a:
            continue
        M.quad((*F.p(a, v0), z), (*F.p(b, v0), z), (*F.p(b, vm), z + rh), (*F.p(a, vm), z + rh), m)
        M.quad((*F.p(b, v1), z), (*F.p(a, v1), z), (*F.p(a, vm), z + rh), (*F.p(b, vm), z + rh), m)


def pediment(M, F, u_face, depth, v0, v1, z, rh, face=TRIM, slope=ROOF, cornice=True):
    """a temple front's triangle at u_face (looking out along +u when depth > 0 is behind it), with its sloped top."""
    ub = u_face - depth
    vm = (v0 + v1) / 2
    for u in (u_face, ub):
        M.tri((*F.p(u, v0), z), (*F.p(u, v1), z), (*F.p(u, vm), z + rh), face)
    M.quad((*F.p(ub, v0), z), (*F.p(u_face, v0), z), (*F.p(u_face, vm), z + rh), (*F.p(ub, vm), z + rh), slope)
    M.quad((*F.p(u_face, v1), z), (*F.p(ub, v1), z), (*F.p(ub, vm), z + rh), (*F.p(u_face, vm), z + rh), slope)
    if cornice:
        M.prism([F.rect(ub - 0.2, u_face + 0.45, v0 - 0.45, v1 + 0.45)], z - 0.5, z, TRIM, TRIM)


def balustrade(M, left, right, zf, h=1.0, w=0.35):
    """a parapet along a line (left/right edges given as lines), its height above zf(i)."""
    for i in range(len(left) - 1):
        za, zb = zf(i), zf(i + 1)
        a0, a1, b0, b1 = left[i], left[i + 1], right[i], right[i + 1]
        M.quad((*a0, za), (*a1, zb), (*a1, zb + h), (*a0, za + h), TRIM)
        M.quad((*b1, zb), (*b0, za), (*b0, za + h), (*b1, zb + h), TRIM)
        M.quad((*a0, za + h), (*a1, zb + h), (*b1, zb + h), (*b0, za + h), TRIM)


# ------------------------------------------------------------------------------------------------------------ Parlament
# Theophil Hansen, 1874-1883, Greek Revival; renovated 2017-2022. Published facts used: the portico of eight
# Corinthian columns before the Säulenhalle (24 columns inside, 41 x 25 m, a glass roof), the ramp about four metres
# high with four bronze horse tamers at its lower ends and eight seated marble historians, the Pallas Athene fountain
# (1898-1902, Athene about 4 m, facing away from the house, four river figures, two flagpoles beside it), bronze
# chariot groups with Nike on the corners of the two chamber blocks, 76 marble statues on the attic, flags on the
# central and the side gables, the Nationalrat's chamber in the south block under its new glass roof.
PARL = ("relation", 54286)
RAMP_N, RAMP_S, PODIUM, FOUNTAIN, ATHENE = 28099247, 236748201, 236748205, 309376128, 5952706174
TAMERS = (3918032265, 3918032291, 10148396658, 10148396659)
FLAGS = (3918032272, 3918032278)
H_PODIUM = 4.6


def parlament(L):
    d = L.d
    outer, _ = d.rings(*PARL, L.P)
    outline = [ccw(clean(r)) for r in outer]
    parts = L.bkm_parts(outline, pad=1.5)
    # the portico's columns are parts of their own in the building model: small round ones at the front. Their row
    # gives the facade's direction, the side away from the middle is the front (the Ring)
    cols = []
    for h, b, rl in parts:
        a = abs(area2(rl[0]))
        if 1.5 < a < 3.4 and len(rl[0]) > 30:
            cols.append(centroid(rl[0]))
    cx, cy = sum(p[0] for p in cols) / len(cols), sum(p[1] for p in cols) / len(cols)
    sxx = sum((p[0] - cx) ** 2 for p in cols)
    syy = sum((p[1] - cy) ** 2 for p in cols)
    sxy = sum((p[0] - cx) * (p[1] - cy) for p in cols)
    t = 0.5 * math.atan2(2 * sxy, sxx - syy)          # the row's direction (v)
    ang = t - math.pi / 2
    if math.cos(ang) * cx + math.sin(ang) * cy < 0:
        ang += math.pi
    F = Frame(0, 0, ang)
    cu = [F.uv(*p) for p in cols]
    front_u = max(u for u, v in cu)
    M, N = L.far, L.near

    # the walls: every part of the building model with its own height
    seen = []
    portico = None
    chambers = []
    groups = []
    for h, b, rl in sorted(parts, key=lambda p: -p[0]):
        rl = [ccw(clean(r), k == 0) for k, r in enumerate(rl)]
        if len(rl[0]) < 3:
            continue
        a = abs(area2(rl[0]))
        c = centroid(rl[0])
        u, v = F.uv(*c)
        if a < 3.4 and u > front_u - 8:
            continue                                     # a column: drawn as one below
        if a < 2.0:
            continue                                     # (small bits: chimneys, vents)
        if any(math.hypot(c[0] - s[0], c[1] - s[1]) < 1.0 and abs(a - s[2]) < 0.15 * a for s in seen):
            continue                                     # (the same part twice, a few cm apart)
        seen.append((c[0], c[1], a))
        if b > 15 and a > 100:
            portico = (h, bbox_uv(F, rl[0]))             # the portico's roof slab
            continue
        if a > 1500 and h > 21.5:
            chambers.append((h, rl, bbox_uv(F, rl[0])))
        if 10 < a < 60 and h > 24 and abs(v) > 25:
            groups.append((h, c, a))                     # a sculpture group on a chamber block's roof
            continue
        glass = a > 400 and h > 23.5 and abs(v) > 30     # the Nationalrat's new glass roof (the oval)
        wall = FACADE if h > 9 else STONE
        M.prism(rl, b, h, TRIM if glass else wall, GLASS if glass else ROOF, bottom=b > 0.3)

    # the Säulenhalle's roof: a long gable over the middle block, glass over the hall (41 m behind the portico)
    band = max((p for p in parts if abs(area2(p[2][0])) > 2000), key=lambda p: abs(area2(p[2][0])))
    bu0, bu1, bv0, bv1 = bbox_uv(F, band[2][0])
    pu0 = portico[1][0] if portico else front_u - 9
    rh = (bv1 - bv0) / 2 * math.tan(math.radians(14))
    gable_run(M, F, bu0, pu0, bv0, bv1, band[0], rh, [(bu0, pu0 - 43, ROOF), (pu0 - 43, pu0 - 1.5, GLASS), (pu0 - 1.5, pu0, ROOF)])
    M.tri((*F.p(bu0, bv0), band[0]), (*F.p(bu0, bv1), band[0]), (*F.p(bu0, (bv0 + bv1) / 2), band[0] + rh), TRIM)

    # the portico: podium, eight columns in front and four behind (their places from the building model), the
    # entablature, the pediment with its acroteria
    ph, (u0, u1, v0, v1) = portico
    ent0 = ph - 2.4
    u1 = max(u1, front_u + 1.3)
    M.prism([F.rect(u0, u1 + 0.6, v0 - 0.6, v1 + 0.6)], 0, H_PODIUM, PLINTH, PAVING)
    M.prism([F.rect(u0, u1, v0, v1)], ent0, ph, TRIM, ROOF, bottom=True)
    prh = (v1 - v0) / 2 * math.tan(math.radians(15))
    pediment(M, F, u1 + 0.3, u1 + 0.3 - u0, v0 - 0.2, v1 + 0.2, ph, prh)
    colh = ent0 - H_PODIUM
    for (x, y) in cols:
        L.put(("col", round(colh, 1)), lambda: proto_column(colh, 0.86), x, y, H_PODIUM, 0)
    # (far out the columns are a dark hall behind a light screen)
    for k in range(2):
        pass
    vm = (v0 + v1) / 2
    L.put("acro", lambda: proto_statue(2.6, MARBLE, 0.6), *F.p(u1 + 0.1, vm), ph + prh, F.turn(), 1.3)
    for vv in (v0 + 0.6, v1 - 0.6):
        L.put("acro", lambda: proto_statue(2.6, MARBLE, 0.6), *F.p(u1 + 0.1, vv), ph + 0.1, F.turn(), 1.1)
    L.put(("flag", 9), lambda: proto_flag(9), *F.p(u0 - 2, vm), band[0] + rh, F.turn(90))

    # the two chamber blocks: temple fronts to the Ring and to the back, chariot groups on their corners, a glass
    # ceiling over the old chamber (the new one's oval is a part of its own above)
    for h, rl, (a0, a1, c0, c1) in chambers:
        crh = (c1 - c0) / 2 * math.tan(math.radians(12))
        pediment(M, F, a1 + 0.2, 2.2, c0 + 1.2, c1 - 1.2, h, crh)
        pediment(M, F, a0 - 0.2, -2.2, c0 + 1.2, c1 - 1.2, h, crh)
        if not any(abs(F.uv(*g[1])[1] - (c0 + c1) / 2) < 30 and g[2] > 300 for g in groups):
            M.prism([F.rect(a0 + 9, a1 - 9, c0 + 9, c1 - 9)], h, h + 0.4, TRIM, GLASS)
        L.put(("flag", 8), lambda: proto_flag(8), *F.p(a1 - 1.5, (c0 + c1) / 2), h + crh, F.turn(90))
    for h, c, a in groups:
        u, v = F.uv(*c)
        base = max((ch[0] for ch in chambers if ch[2][2] - 2 < v < ch[2][3] + 2), default=h - 4)
        if a > 30:
            # a quadriga, its horses outward to the front or the back
            s = max(0.8, min(1.3, (h + 0.5 - base) / 4.3))
            L.put("quadriga", proto_quadriga, *c, base, F.turn(0 if u > 0 else 180), s)
            M.prism([[(c[0] + dx, c[1] + dy) for dx, dy in ((-2.4, -1.6), (2.4, -1.6), (2.4, 1.6), (-2.4, 1.6))]], base, base + 2.8, BRONZE, BRONZE)
        else:
            L.put("group", lambda: proto_statue(2.8, BRONZE, 0.8), *c, base, F.turn(), max(0.8, (h - base) / 3.6))

    # the attic statues: along the outer edges of the four wings, about every 4.6 m
    n_stat = 0
    for h, b, rl in parts:
        a = abs(area2(rl[0]))
        if a < 900 or h > 19:
            continue
        r = ccw(clean(rl[0]))
        for i in range(len(r)):
            p0, p1 = r[i - 1], r[i]
            ln = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
            mid = ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2)
            if ln < 6 or min(ring_dist(mid, o) for o in outline) > 1.5:
                continue
            k = max(1, round(ln / 4.6))
            ex, ey = (p1[0] - p0[0]) / ln, (p1[1] - p0[1]) / ln
            nx, ny = -ey, ex                              # (inward, the ring runs counter-clockwise)
            heading = math.degrees(math.atan2(-ny, -nx))
            for j in range(k):
                f = (j + 0.5) / k
                x, y = p0[0] + (p1[0] - p0[0]) * f + nx * 0.7, p0[1] + (p1[1] - p0[1]) * f + ny * 0.7
                L.put("attic", lambda: proto_statue(2.5, MARBLE, 0.4), x, y, h, heading, 1.0)
                n_stat += 1
            # the parapet along that edge
            M.prism([[p0, p1, (p1[0] + nx * 0.5, p1[1] + ny * 0.5), (p0[0] + nx * 0.5, p0[1] + ny * 0.5)]], h, h + 0.9, TRIM, TRIM)
    L.n_attic = n_stat

    # the ramps: from the street at their outer ends up to the podium before the portico, each with a parapet, four
    # seated historians and a horse tamer at its foot
    portico_mid = F.p(front_u, vm)
    cut = list(outline)
    for wid in (RAMP_N, RAMP_S):
        line = d.line(wid, L.P)
        if math.hypot(line[0][0] - portico_mid[0], line[0][1] - portico_mid[1]) < math.hypot(line[-1][0] - portico_mid[0], line[-1][1] - portico_mid[1]):
            line = line[::-1]                               # (from the foot up)
        line = clean(line, 0.3)
        s = [0.0]
        for i in range(1, len(line)):
            s.append(s[-1] + math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
        z = [H_PODIUM * x / s[-1] for x in s]
        hw = 4.2
        lf, rt = polyline_offset(line, hw), polyline_offset(line, -hw)
        for i in range(len(line) - 1):
            M.quad((*lf[i], z[i]), (*lf[i + 1], z[i + 1]), (*rt[i + 1], z[i + 1]), (*rt[i], z[i]), PAVING)
            M.quad((*lf[i + 1], 0), (*lf[i], 0), (*lf[i], z[i]), (*lf[i + 1], z[i + 1]), PLINTH)
            M.quad((*rt[i], 0), (*rt[i + 1], 0), (*rt[i + 1], z[i + 1]), (*rt[i], z[i]), PLINTH)
        for side in (hw, -hw):
            a, bb = polyline_offset(line, side), polyline_offset(line, side - 0.4 if side > 0 else side + 0.4)
            balustrade(N, a, bb, lambda i: z[i])
        for f in (0.3, 0.48, 0.66, 0.84):
            at = f * s[-1]
            i = max(k for k in range(len(s)) if s[k] <= at)
            i = min(i, len(line) - 2)
            g = (at - s[i]) / (s[i + 1] - s[i])
            x = line[i][0] + (line[i + 1][0] - line[i][0]) * g
            y = line[i][1] + (line[i + 1][1] - line[i][1]) * g
            # (on the side away from the house, facing the street)
            pl, pr = polyline_offset(line[i:i + 2], hw - 1.0), polyline_offset(line[i:i + 2], -(hw - 1.0))
            sp = pl if F.uv(*pl[0])[0] > F.uv(*pr[0])[0] else pr
            x2, y2 = sp[0][0] + (sp[1][0] - sp[0][0]) * g, sp[0][1] + (sp[1][1] - sp[0][1]) * g
            L.put("seated", lambda: proto_seated(MARBLE), x2, y2, z[i] + (z[i + 1] - z[i]) * g, F.turn(), 1.0)
        cut.append(ccw(lf + rt[::-1]))
    pod = clean(d.line(PODIUM, L.P), 0.3)
    pl, pr = polyline_offset(pod, 4.5), polyline_offset(pod, -4.5)
    podr = ccw(pl + pr[::-1])
    M.prism([podr], 0, H_PODIUM, PLINTH, PAVING)
    far_side = pl if F.uv(*pl[0])[0] > F.uv(*pr[0])[0] else pr
    inner = polyline_offset(pod, 4.1 if far_side is pl else -4.1)
    balustrade(N, far_side, inner, lambda i: H_PODIUM)
    cut.append(podr)

    # the Pallas Athene fountain: the basin from its outline, the rocks with the four rivers, the pillar, Athene in
    # armour with a gilded helmet, her spear, Nike in her hand; facing the Ring
    fr = ccw(clean(d.rings("way", FOUNTAIN, L.P)[0][0], 0.2))
    M.walls(fr, 0, 0.9, TRIM)
    rim = offset_ok([fr], 0.6)
    if rim:
        M.band(fr, rim[0], 0.9, 0.9, TRIM)
        M.walls(rim[0], 0.55, 0.9, TRIM)
        M.cap(rim, 0.55, WATER)
    ax, ay = d.node(ATHENE, L.P)
    M.cyl(ax, ay, 0.5, 1.7, 3.4, 3.0, TRIM, 8)
    M.cyl(ax, ay, 1.7, 3.2, 2.5, 2.1, TRIM, 8)
    M.cyl(ax, ay, 3.2, 8.2, 1.05, 0.95, TRIM, 8)
    M.cyl(ax, ay, 8.2, 8.7, 1.35, 1.35, TRIM, 8)
    for k in range(4):
        hd = F.angle + k * math.pi / 2 + math.pi / 4
        rx, ry = ax + 3.0 * math.cos(hd), ay + 3.0 * math.sin(hd)
        # a river god lying on the rocks
        N.beam((rx - 0.9 * math.sin(hd), ry + 0.9 * math.cos(hd), 1.9), (rx + 0.9 * math.sin(hd), ry - 0.9 * math.cos(hd), 2.2), 0.8, 0.6, MARBLE)
        N.blob(rx + 1.0 * math.sin(hd), ry - 1.0 * math.cos(hd), 2.3, 0.2, 0.2, 0.22, MARBLE, 6, 3)
    fx, fy = math.cos(F.angle), math.sin(F.angle)
    _figure(M, ax, ay, 8.7, 4.0, MARBLE, arm=0.6, turn=F.angle)
    M.blob(ax, ay, 8.7 + 3.15, 0.27, 0.27, 0.3, GOLD, 7, 3)                         # the helmet
    M.beam((ax - 0.7 * fy - 0.1 * fx, ay + 0.7 * fx - 0.1 * fy, 8.7), (ax - 0.7 * fy, ay + 0.7 * fx, 13.6), 0.09, 0.09, GOLD)  # spear
    N.blob(ax + 0.6 * fx + 0.55 * fy, ay + 0.6 * fy - 0.55 * fx, 8.7 + 2.45, 0.16, 0.16, 0.3, GOLD, 6, 3)  # Nike
    cut.append(fr)

    for nid in TAMERS:
        L.put("tamer", proto_tamer, *d.node(nid, L.P), 0, F.turn(), 1.0)
    for nid in FLAGS:
        L.put(("flag", 18), lambda: proto_flag(18), *d.node(nid, L.P), 0, F.turn(90))

    L.cut = cut
    L.hide_inside(outline)
    L.height = 27


PAL_PARLAMENT = {
    "stone": "#D6D1C5", "facade": "#D6D1C5", "roof": "#8E98A4", "copper": "#6FA58E", "glass": "#6F95B2",
    "bronze": "#55625A", "gold": "#D9B455", "marble": "#EFECE4", "water": "#449FB9", "plinth": "#B8B2A6",
    "paving": "#CCC7BC", "red": "#C8102E", "white": "#F4F4F2", "tile": "#6D6F73", "trim": "#E4DFD3", "dark": "#3E4650",
}
PAL_KEYS = ["stone", "facade", "roof", "copper", "glass", "bronze", "gold", "marble", "water", "plinth", "paving", "red",
            "white", "tile", "trim", "dark"]


def pal(p):
    return [p[k] for k in PAL_KEYS]


LANDMARKS = [
    {"id": "parlament", "name": "Parlament", "anchor": outline_anchor(*PARL), "build": parlament,
     "pal": pal(PAL_PARLAMENT), "addr": "Dr.-Karl-Renner-Ring 3, 1010 Wien",
     # windows: a bay every 4.3 m, 1.7 m wide; the rusticated ground floor up to 5.2 m, then the rows of windows
     "win": {"bay": 4.3, "w": 1.7, "plinth": 5.2, "rows": [[1.6, 3.9], [6.4, 11.0], [12.0, 13.9]], "style": 0}},
]
