#!/usr/bin/env python3
"""Trains by timetable: the feeds of scripts/rail_feeds.py (ÖBB's GTFS Fahrplan, gtfs.de ...) cut down to what the
map draws, in small files per region, so a phone only loads the trains around what it shows (docs/trains-europe.md).

usage: rail.py GTFS_ZIP [WEEK_MONDAY YYYYMMDD]          Austria's feed alone, into site/data/rail (as before)
       rail.py --out DIR [--osm-tracks tracks.json] FEED=ZIP[@WEEK_MONDAY] ...   several feeds into DIR
Reads each feed (its files at the top of the zip or in one folder inside it), keeps the trains (route_type 2 and
100-199; rail replacement buses are left out), puts a train listed by two feeds together (merge), and writes:
  index.json   {v: 2, cell, far: the sizes of a region and of a long-distance tile in degrees, cells / fars: [[cx,
               cy], ...] the regions and tiles with trains, chunks: {"x_y": [first stretch, how many]}, sources: [{id,
               credit, licence, licence_url, source, from, to: the feed's first and last day, week: its reference
               week's Monday}], from, to, coarse: 1 (f/ below), via: {"x_y": [[hx, hy], ...] the l/ files of the
               trains reaching into that tile}}
  r/<cx>_<cy>.json  the regional trains running through that region (one degree)
  l/<cx>_<cy>.json  the long-distance trains (Railjet, Nightjet, IC, EC, ICE ...) whose box's middle lies in that tile
                    (five degrees), each in one file only (index via)
  n/<cx>_<cy>.json  the tracks: {a: the first stretch's number (from 1), c: [stretch: [lon, lat] * 1e5, the first
                    point whole, the rest as differences], u: {index in c: [[from, to] metres of tunnel]}}, the
                    stretches whose first point lies in that region
  f/<fx>_<fy>.json  the long-distance trains' stretches once more, coarse (EPS_FAR), by five-degree tile: {i: their
                    numbers as runs [first, how many], q: 10 (points in 1e-4 degrees), c (a number for one drawn as
                    another stretch of the tile, negative: turned round), u as in n/}; index coarse: 1
  SOURCES.txt       the feeds and licences, for anyone taking the files
Each train file: {stops: [[name, lon, lat], ...], pats: [pattern, ...], nk: [the n/ files its patterns need], fk (the
long-distance files): [the f/ files they need]} with a
pattern as
  id: its number, the same in every file of one build (a trip's key on the map is made from it, see site/rail.mjs)
  l: the line as signed (S45, REX 51, RJX, NJ), c: the train category (S, REX, RJX, NJ ...), d: where it goes (the
  headsign: a trip that leaves the feeds' ground is cut one stop beyond it, and goes on past it)
  s: [stop, ...] (indexes into stops), o: [seconds after the first stop's departure, per stop: the departure],
  w: [seconds it stands at each stop: departure minus arrival], ch: its course as runs of stretches [first, how many]
  (negative: run backwards), sc: [the stretch each stop ends], t: [[first departure in seconds of the day on Vienna's
  clock, weekday mask (bit 0 Monday)], ...] sorted, n: [train number per trip, in the order of t], x: 1 a diesel
  train, e: 1 a train that goes on beyond its last stop here; src: [its feeds, by their place in sources] when not the
  first alone, kr: 1 trains keep right where it runs, rs: the line as the feed names it where it gives no train
  numbers (gtfs.de's "ICE 25", for the type: site/trains.mjs); per trip in the order of t, only where one of the pattern has
  them, 0 for none (see coupled): al: its second number, cp: the trips it runs coupled behind, pt: the card's words
  on its portions; lo: [[stop, metres to the left], ...] where it stands at another platform (see platforms)
The reference week of a feed is the given Monday, else the first one from today whose seven days lie in the feed and
hold no public holiday of its country, else the last such one before today. The map shows a feed's trains only on the
days between its from and to (site/rail.mjs)."""
import csv
import datetime as dt
import gzip
import io
import json
import math
import os
import re
import statistics
import sys
import zipfile
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rail_feeds import FEEDS   # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "site", "data", "rail")
# Austria's box: a trip is kept from the stop before it enters this box to the stop after it leaves it (the corridor
# through Bavaria between Salzburg and Kufstein lies inside it too, as the ÖBB trains run it)
W, S, E, N = 9.45, 46.35, 17.2, 49.05
QS = 1e6   # (the courses' points as integers, to match the same point in two courses)
EPS = float(os.environ.get("RAIL_EPS", "2.5"))   # metres a course may stray when simplified
CELL = 1.0   # the regions: one degree each way (about 75 by 111 km)
FAR = 5.0    # the long-distance trains' tiles, loaded from further out: five degrees each way
EPS_FAR = float(os.environ.get("RAIL_EPS_FAR", "80"))   # metres the coarse stretches for far out may stray (f/)
cell_of_pt = lambda q: (math.floor(q[0] / QS / CELL), math.floor(q[1] / QS / CELL))
LONG = {"RJ", "RJX", "NJ", "EN", "EC", "ECE", "IC", "ICE", "D", "IR", "ECB", "TGV", "FR", "EuroNight", "OUIGO", "ICN", "EST", "PEN", "PYO", "F", "AVE", "AVLO", "AVANT", "EUROMED"}
KX = 111320 * math.cos(math.radians(47.6))
KY = 110540


def kxb(lat):
    """Metres per degree of longitude, the same within a band of 4 degrees of latitude (centred on 47.6, Austria's,
    so its trains come out as built before): close enough for a station's tracks and a stretch's simplification."""
    return 111320 * math.cos(math.radians(47.6 + 4 * round((lat - 47.6) / 4)))


def rows(z, prefix, name):
    with z.open(prefix + name) as f:
        yield from csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))


def secs(t):
    h, m, s = t.split(":")
    return int(h) * 3600 + int(m) * 60 + int(s)


def easter(y):
    a, b, c = y % 19, y // 100, y % 100
    d, e = b // 4, b % 4
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = c // 4, c % 4
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    day = ((h + l - 7 * m + 114) % 31) + 1
    return dt.date(y, month, day)


# the public holidays the whole country keeps (the timetable runs a Sunday's trains on them): fixed (month, day) and
# days after Easter Sunday (-2 Good Friday, 1 Easter Monday, 39 Ascension, 50 Whit Monday, 60 Corpus Christi)
HOLIDAYS = {
    "AUT": ([(1, 1), (1, 6), (5, 1), (8, 15), (10, 26), (11, 1), (12, 8), (12, 25), (12, 26)], (1, 39, 50, 60)),
    "DEU": ([(1, 1), (5, 1), (10, 3), (12, 25), (12, 26)], (-2, 1, 39, 50)),
    "CHE": ([(1, 1), (8, 1), (12, 25), (12, 26)], (-2, 1, 39, 50)),
    "FRA": ([(1, 1), (5, 1), (5, 8), (7, 14), (8, 15), (11, 1), (11, 11), (12, 25)], (1, 39, 50)),
    "FIN": ([(1, 1), (1, 6), (5, 1), (12, 6), (12, 24), (12, 25), (12, 26)], (-2, 1, 39)),
    "NOR": ([(1, 1), (5, 1), (5, 17), (12, 25), (12, 26)], (-3, -2, 1, 39, 50)),
    "LUX": ([(1, 1), (5, 1), (5, 9), (6, 23), (8, 15), (11, 1), (12, 25), (12, 26)], (1, 39, 50)),
    "IRL": ([(1, 1), (3, 17), (12, 25), (12, 26)], (1,)),
    "ESP": ([(1, 1), (1, 6), (5, 1), (8, 15), (10, 12), (11, 1), (12, 6), (12, 8), (12, 25)], (-2,)),
}


def holidays(y, country="AUT"):
    """A country's public holidays in a year."""
    e = easter(y)
    fixed, moving = HOLIDAYS.get(country, HOLIDAYS["DEU"])
    return {dt.date(y, m, d) for m, d in fixed} | {e + dt.timedelta(days=n) for n in moving}


def pick_week(first, last, today, country="AUT"):
    """The first Monday from today whose week lies inside the feed and holds no holiday; else the last before."""
    ok = lambda mon: first <= mon and mon + dt.timedelta(days=6) <= last and not any(
        (mon + dt.timedelta(days=i)) in holidays((mon + dt.timedelta(days=i)).year, country) for i in range(7))
    mon = today - dt.timedelta(days=today.weekday())
    for k in range(60):
        if ok(mon + dt.timedelta(weeks=k)):
            return mon + dt.timedelta(weeks=k)
        if mon + dt.timedelta(weeks=k) > last:
            break
    for k in range(1, 60):
        if ok(mon - dt.timedelta(weeks=k)):
            return mon - dt.timedelta(weeks=k)
    raise SystemExit("no ordinary week inside the feed")


def rdp(pts, eps):
    """Douglas-Peucker on points in metres, iterative (a course may have tens of thousands of points)."""
    if len(pts) < 3:
        return list(range(len(pts)))
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = pts[a], pts[b]
        dx, dy = x2 - x1, y2 - y1
        nrm = math.hypot(dx, dy) or 1e-9
        dmax, idx = 0.0, -1
        for i in range(a + 1, b):
            x, y = pts[i]
            d = abs(dy * (x - x1) - dx * (y - y1)) / nrm if nrm > 1e-6 else math.hypot(x - x1, y - y1)
            if d > dmax:
                dmax, idx = d, i
        if dmax > eps and idx > 0:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [i for i, k in enumerate(keep) if k]


def nice(name):
    """A station's name as the trains announce it: without the feed's "Bahnhof" / "Bahnhst" (a halt) at the end."""
    n = re.sub(r"\s+(Bahnhof|Bahnhst|Bhf|Bahnhaltestelle)$", "", name.strip())
    # (SNCF's halls of one station: "Paris Gare de Lyon Hall 1 - 2")
    n = re.sub(r"\s+Hall\s+\d+(\s*-\s*\d+)?$", "", n)
    return n or name.strip()


def label(cat, route_short):
    """The line as signed: an S-Bahn line as S45, a regional line as REX 51 or R 52 or CJX 9, a long-distance train by
    its category (RJX, NJ, IC): their lines in the feed (A11, D16) are the operator's own numbers, not on any sign."""
    m = re.match(r"^(S|R|REX|CJX)(\d+)$", route_short or "")
    if m and (cat == m.group(1) or cat in ("S", "R", "REX", "CJX", "RB", "SP", "ER", "OS", "RR")):
        return m.group(1) + m.group(2) if m.group(1) == "S" else m.group(1) + " " + m.group(2)
    return cat or "Zug"


def platforms(out, stops, osm=None):
    """No two trains at one platform track at the same time. The timetable names each train's platform (its stop's
    own point; the course runs through it). Several such points of a station can lie on one track (one long platform
    in sectors, a platform's two ends): points less than 3.5 m apart across the track and 400 m along it are one
    track. Where two trains going opposite ways would stand on one track at the same time and so near along it that
    they would touch (a long-distance train taken as 210 m, any other as 150 m), the later one (by its time, then its
    number) moves to the nearest track of the same station that is free then, or with none free, stays on the real
    track with the fewest trains then (its own where it has no other). Trains going the same way may share a track: the one behind stops short of
    the one in front (site/vehicles.mjs, space), so two run as one coupled train end to end. A train turning at its
    terminus shares its track with the trip it becomes. Per pattern "lo": [[stop, metres to the left of its course],
    ...]; trips of one pattern with different moves split into patterns of their own."""
    length = lambda p: 210 if p["cat"] in LONG else 150
    # every stop point of every station, with the way the course runs there
    pts = {}   # point -> (station, x, y, dx, dy)
    for p in out:
        for k in range(len(p["o"])):
            key = (round(p["pts"][k][0]), round(p["pts"][k][1]))
            pts.setdefault(key, (stops[p["sids"][k]][3], p["pts"][k][0], p["pts"][k][1], *p["dirs"][k]))
    # (the tracks OpenStreetMap has beside a stop point, osm: point -> [metres to its left, ...], as points of the same
    # station no train of the timetable stops at: a train moved off its own track goes to a real one)
    for key, offs in (osm or {}).items():
        if key not in pts:
            continue
        st, x, y, dx, dy = pts[key]
        for L in offs:
            pts.setdefault(("osm", key, round(L, 1)), (st, x - dy * L, y + dx * L, dx, dy))
    # the station's tracks: its points joined where they lie on one line
    parent = {k: k for k in pts}

    def find(k):
        while parent[k] != k:
            parent[k] = parent[parent[k]]
            k = parent[k]
        return k
    by_station = {}
    for k, v in pts.items():
        by_station.setdefault(v[0], []).append(k)
    for keys in by_station.values():
        for i, a in enumerate(keys):
            _, ax, ay, dx, dy = pts[a]
            for b in keys[i + 1:]:
                ox, oy = pts[b][1] - ax, pts[b][2] - ay
                if abs(dx * oy - dy * ox) < 3.5 and abs(dx * ox + dy * oy) < 400:
                    parent[find(b)] = find(a)
    track = {k: find(k) for k in pts}
    # (a track's axis: its first point's way, for where along it a train stands)
    along = lambda key: (lambda t, q: (q[1] - pts[t][1]) * pts[t][3] + (q[2] - pts[t][2]) * pts[t][4])(track[key], pts[key])
    runs = []   # (start, end, mask, pattern, trip, stop, point)
    for pi, p in enumerate(out):
        last = len(p["o"]) - 1
        for j, (t0, m) in enumerate(p["t"]):
            for k in range(len(p["o"])):
                dep = t0 + p["o"][k]
                arr = dep - p["w"][k]
                a, b = (dep - 120, dep + 20) if k == 0 else (arr - 20, arr + 90) if k == last else (arr - 30, dep + 20)
                runs.append((a, b, m, pi, j, k, (round(p["pts"][k][0]), round(p["pts"][k][1]))))
    moved = {}   # (pattern, trip) -> {stop: lateral metres}
    taken = {}   # track -> [(run, where along it)]

    def meets(r, at_r, s, at_s, ways=True):
        if not (r[2] & s[2]) or r[1] <= s[0] or s[1] <= r[0]:
            return False
        pr, ps = out[r[3]], out[s[3]]
        if abs(at_r - at_s) >= (length(pr) + length(ps)) / 2:
            return False
        if not ways:
            return True
        dr, ds = pr["dirs"][r[5]], ps["dirs"][s[5]]
        if dr[0] * ds[0] + dr[1] * ds[1] > 0.3:
            return False   # (the same way: one behind the other)
        lr, ls = len(pr["o"]) - 1, len(ps["o"]) - 1
        if pr["lab"] == ps["lab"] and ((r[5] == lr and s[5] == 0) or (s[5] == lr and r[5] == 0)):
            return False   # (turning at the terminus into the next trip)
        return True

    runs.sort(key=lambda r: (r[0], out[r[3]]["n"][r[4]], r[3], r[5]))
    beside, besides = 0, []
    for r in runs:
        key = r[6]
        t, at = track[key], along(key)
        here = taken.setdefault(t, [])
        if not any(meets(r, at, s, a2) for s, a2 in here):
            here.append((r, at))
            continue
        p = out[r[3]]
        _, px, py, dx, dy = pts[key]
        # the station's other tracks, nearest across first; where along each this train would stand
        cands = {}
        for other in by_station[pts[key][0]]:
            ot = track[other]
            if ot == t:
                continue
            ox, oy = pts[other][1] - px, pts[other][2] - py
            lat = dx * oy - dy * ox
            if abs(lat) <= 60 and (ot not in cands or abs(lat) < abs(cands[ot][0])):
                cands[ot] = (lat, other)
        pick = None
        for ot, (lat, other) in sorted(cands.items(), key=lambda c: abs(c[1][0])):
            # (here on that track: its axis from its own first point, this train's stop projected onto it)
            q = pts[ot]
            a2 = (px - q[1]) * q[3] + (py - q[2]) * q[4]
            if not any(meets(r, a2, s, a3, ways=False) for s, a3 in taken.get(ot, [])):
                pick = (lat, ot, a2)
                break
        if pick is None:
            # (no track free: it stays on a real one, the station's track with the fewest trains then, its own where
            # none other is known; it was put on a track of its own 5 m beside the outermost, which is no track at all:
            # a REX drawn on the ballast beside the station)
            busy = lambda tr, a: sum(1 for s, a3 in taken.get(tr, []) if meets(r, a, s, a3, ways=False))
            q = pts[t]
            opts = [(busy(t, (px - q[1]) * q[3] + (py - q[2]) * q[4]), 0, 0.0, t, at)]
            for ot, (lat, other) in cands.items():
                q = pts[ot]
                a2 = (px - q[1]) * q[3] + (py - q[2]) * q[4]
                opts.append((busy(ot, a2), abs(lat), lat, ot, a2))
            _, _, lat, ot, a2 = min(opts, key=lambda o: o[:2])
            beside += 1
            if os.environ.get("RAIL_DEBUG"):
                besides.append(stops[pts[key][0]][0] if pts[key][0] in stops else pts[key][0])
            if ot == t:
                here.append((r, at))
                continue
            pick = (lat, ot, a2)
        taken.setdefault(pick[1], []).append((r, pick[2]))
        moved.setdefault((r[3], r[4]), {})[r[5]] = round(pick[0], 1)
    print(len(moved), "trips moved to another track at", sum(len(v) for v in moved.values()), "stops;", beside, "found no free track (kept on the least busy real one)", flush=True)
    if besides:
        import collections
        print(collections.Counter(besides).most_common(int(os.environ["RAIL_DEBUG"]) if os.environ["RAIL_DEBUG"].isdigit() else 12))
    res = []
    for pi, p in enumerate(out):
        groups = {}
        for j in range(len(p["t"])):
            lo = tuple(sorted(moved.get((pi, j), {}).items()))
            groups.setdefault(lo, []).append(j)
        for lo, js in groups.items():
            q = dict(p)
            for f in ("t", "n", "uid", "al"):
                q[f] = [p[f][j] for j in js]
            q["lo"] = [list(x) for x in lo]
            res.append(q)
    return res


def coupled(out, tinfo, stops):
    """Trains run coupled: two portions of one train going to two places (a "Flügelzug": REX 63 and REX 64 from Wien
    to Neusiedl am See, then one to Pamhagen, the other to Eisenstadt), or coming from two and joined on the way. The
    timetable lists each portion as a trip of its own, with the same times. Found here: two trips on the same day that
    leave the same station at the same platform within a minute of each other and reach the next one so too; their
    run together goes on as long as both keep stopping at the same stations at the same times (within a minute: at
    the first station of the run only their departures need to agree, at the last only their arrivals). Confirmed by
    the same platform at every station of the run, or by the feed's block_id, and both long-distance or both regional
    trains. One train listed twice (two numbers, every stop shown on the map the same, or one number twice, one trip
    inside the other: IR 872 and D 872 from Šentilj to Spielfeld) is kept once, the other number beside its own (al), on the days both run.
    Per trip of a pair the one behind gets "cp": [[pattern, trip, from stop, to stop, the pattern's stop at from], ...]
    of the one in front (several where that runs as different trips on different days), which it follows end to end
    from the stop where they join (or start) to the one where they part (or end). In front: of two joining, the one there first (it stands at the platform, the other comes and couples
    on); of two parting, the one that leaves first. Both get "pt": [["s", own destination, the other's, the station
    where they part], ["j", own origin, the other's, where they join]] for the card (abroad too: a train parting in
    Salzburg after the border is cut at its first stop past it). Changes out in place; returns the pairs."""
    TOL = 60
    at = {}
    for pi, p in enumerate(out):
        for j, u in enumerate(p["uid"]):
            at[u] = (pi, j)
    mask = lambda u: out[at[u][0]]["t"][at[u][1]][1]
    # (one station as two feeds list it, within 400 m: one, so a night train's portion merged with gtfs.de's and its
    # other portion, ÖBB's alone, meet at Freilassing; two feeds' stop points within 150 m one platform)
    feed_of = lambda k: k.split(":", 1)[0]
    dist = lambda a, b: math.hypot((stops[a][1] - stops[b][1]) * kxb(stops[a][2]), (stops[a][2] - stops[b][2]) * KY)
    pos, cpar = {}, {}
    for u in at:
        for par, sk, arr, dep in tinfo[u]["full"]:
            pos.setdefault(par, sk)

    def C(k):
        while cpar.get(k, k) != k:
            k = cpar[k]
        return k
    grid = {}
    for par, sk in pos.items():
        grid.setdefault((round(stops[sk][1] * 200), round(stops[sk][2] * 200)), []).append(par)
    for (gx, gy), lst in grid.items():
        for par in lst:
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for q in grid.get((gx + dx, gy + dy), ()):
                        if feed_of(q) != feed_of(par) and C(q) != C(par) and dist(pos[q], pos[par]) < 400:
                            cpar[C(q)] = C(par)
    # (and one feed's two stop points at the same place, within a metre, one platform: Eurostar gives the same train
    # Bruxelles-Midi's platform 3 and the station itself, both on track 3, under two numbers, 9339 and 9439)
    same_stop = lambda a, b: a == b or dist(a, b) < (150 if feed_of(a) != feed_of(b) else 1)
    idx = {}
    for u in at:
        f = tinfo[u]["full"]
        for k in range(len(f) - 1):
            idx.setdefault((C(f[k][0]), f[k][3] // 60), []).append((u, k))
    runs = {}
    for (par, mnt), lst in idx.items():
        cands = lst + idx.get((par, mnt + 1), [])
        for ua, ka in lst:
            for ub, kb in cands:
                if ua == ub or (ua, ub) in runs or (ub, ua) in runs or not (mask(ua) & mask(ub)):
                    continue
                A, B = tinfo[ua]["full"], tinfo[ub]["full"]
                if abs(A[ka][3] - B[kb][3]) > TOL or C(A[ka + 1][0]) != C(B[kb + 1][0]) or abs(A[ka + 1][2] - B[kb + 1][2]) > TOL:
                    continue
                a0, b0 = ka, kb
                while a0 > 0 and b0 > 0 and C(A[a0 - 1][0]) == C(B[b0 - 1][0]) and abs(A[a0 - 1][3] - B[b0 - 1][3]) <= TOL and abs(A[a0][2] - B[b0][2]) <= TOL:
                    a0 -= 1
                    b0 -= 1
                a1, b1 = ka + 1, kb + 1
                while a1 + 1 < len(A) and b1 + 1 < len(B) and C(A[a1 + 1][0]) == C(B[b1 + 1][0]) and abs(A[a1 + 1][2] - B[b1 + 1][2]) <= TOL and abs(A[a1][3] - B[b1][3]) <= TOL:
                    a1 += 1
                    b1 += 1
                same = [same_stop(A[a0 + i][1], B[b0 + i][1]) for i in range(a1 - a0 + 1)]
                # (where they join or part the feed may give each portion its own track: ÖBB's EC 462 ends at
                # Salzburg on track 6, the EN 40462 behind it leaves from track 7; the stations in between decide, or
                # on a run of two stations the one where both stand together)
                # (only for long-distance trains: two regional trains leaving together are not loosened so)
                both_long = tinfo[ua]["cat"] in LONG and tinfo[ub]["cat"] in LONG
                plat = all(same) or (both_long and ((a1 - a0 >= 2 and all(same[1:-1])) or (a1 - a0 == 1 and any(same))))
                block = tinfo[ua]["block"] and tinfo[ua]["block"] == tinfo[ub]["block"]
                # (a long-distance train with a long-distance one, a regional one with a regional one: an EC and an
                # S-Bahn leaving Wien Hbf together for Meidling run on two tracks the timetable gives as one platform)
                if (plat or block) and (tinfo[ua]["cat"] in LONG) == (tinfo[ub]["cat"] in LONG):
                    runs[(ua, ub)] = (a0, a1, b0, b1)
    name = lambda sid: nice(stops[sid][0])
    pairs, drop, texts = [], {}, {}
    for (ua, ub), (a0, a1, b0, b1) in runs.items():
        TA, TB = tinfo[ua], tinfo[ub]
        A, B = TA["full"], TB["full"]
        shift = b0 - a0
        # (the run as far as both are kept, in A's stops)
        lo, hi = max(a0, TA["a"], TB["a"] - shift), min(a1, TA["a"] + TA["n"] - 1, TB["a"] + TB["n"] - 1 - shift)
        if hi - lo < 1:
            continue
        txt = []
        if (a1 < len(A) - 1 or b1 < len(B) - 1) and TA["head"] != TB["head"]:
            txt.append(("s", TA["head"], TB["head"], name(A[a1][1])))
        if (a0 > 0 or b0 > 0) and name(A[0][1]) != name(B[0][1]):
            txt.append(("j", name(A[0][1]), name(B[0][1]), name(A[a0][1])))
        # (all of a trip's stops on the map inside the run: it is never apart from the other there)
        a_in = lo == TA["a"] and hi == TA["a"] + TA["n"] - 1
        b_in = lo + shift == TB["a"] and hi + shift == TB["a"] + TB["n"] - 1
        same = TA["num"] and TA["num"] == TB["num"]
        if same and not (a_in or b_in):
            continue   # (one train listed in two overlapping pieces: left as it was, one behind the other)
        if (a_in and b_in) or same:
            # one train twice on the map (both all along the run, or one number twice, IR 872 and D 872): kept as
            # the one that covers the other, else that runs further (then the long-distance number)
            if same:
                txt = []
            ka, kb = (not a_in or b_in, len(A), TA["cat"] in LONG, str(ua)), (not b_in or a_in, len(B), TB["cat"] in LONG, str(ub))
            keep, gone = (ua, ub) if ka >= kb else (ub, ua)
            drop[gone] = drop.get(gone, 0) | mask(keep)
            pk, pj = at[keep]
            alias = tinfo[gone]["cat"] + " " + tinfo[gone]["num"]
            was = out[pk]["al"][pj]
            if alias != tinfo[keep]["cat"] + " " + tinfo[keep]["num"] and (not was or alias not in was.split(" / ")):
                out[pk]["al"][pj] = (was + " / " if was else "") + alias
            for t in txt:
                texts.setdefault(keep, []).append(list(t) if keep == ua else [t[0], t[2], t[1], t[3]])
            continue
        # who is in front: of two joining the one there first; of two starting together the one that leaves first
        # where they part (none: it ends there), then the one at its next stop first
        inf = float("inf")
        if a0 > 0 or b0 > 0:
            pres = lambda F, k: F[k][2] if k > 0 else F[k][3] - 120
            first = (pres(A, a0), 0) <= (pres(B, b0), 1)
        else:
            dep = lambda F, k: (F[k][3] if k < len(F) - 1 else inf, F[k + 1][2] if k < len(F) - 1 else inf)
            first = (*dep(A, a1), 0) <= (*dep(B, b1), 1)
        front, rear = (ua, ub) if first else (ub, ua)
        # (the run in each one's kept stops)
        ka0, ka1, kb0 = lo - TA["a"], hi - TA["a"], lo + shift - TB["a"]
        span = ka1 - ka0
        r0, f0 = (kb0, ka0) if rear == ub else (ka0, kb0)
        pairs.append((front, rear, r0, r0 + span, f0))
        for t in txt:
            texts.setdefault(ua, []).append(list(t))
            texts.setdefault(ub, []).append([t[0], t[2], t[1], t[3]])
    # the ones in front of each trip behind another (one per day of the week: the one in front may run as two trips on
    # different days; of three portions the map takes the one that is behind another itself, see vehicles.mjs)
    lead = {}
    for pr in pairs:
        if pr[1] not in drop and pr[0] not in drop:
            lead.setdefault(pr[1], []).append(pr)
    # the twice-listed trips dropped on the days the one kept runs
    for u, m in drop.items():
        pi, j = at[u]
        out[pi]["t"][j][1] &= ~m
    for p in out:
        keep = [j for j in range(len(p["t"])) if p["t"][j][1]]
        if len(keep) < len(p["t"]):
            for f in ("t", "n", "uid", "al"):
                p[f] = [p[f][j] for j in keep]
    out[:] = [p for p in out if p["t"]]
    print(len(runs), "pairs of trips run together;", len(drop), "trips listed twice,", len(lead), "coupled behind another", flush=True)
    return {"lead": lead, "texts": texts}


def read_feed(fid, conf, zpath, week_arg=None):
    """One feed's trains in the reference week: its stops (keyed "<feed>:<stop_id>") and its trips in the order of its
    stop_times, each as a dict (see trip below), the times on Vienna's clock."""
    z = zipfile.ZipFile(zpath)
    names = z.namelist()
    prefix = next((n[: -len("trips.txt")] for n in names if n.endswith("trips.txt")), "")
    print(f"[{fid}] feed:", zpath, "folder:", repr(prefix), flush=True)
    has = lambda name: prefix + name in names
    country = conf.get("country", "AUT")
    # the feed's days
    cal = list(rows(z, prefix, "calendar.txt")) if has("calendar.txt") else []
    if cal:
        first = min(dt.datetime.strptime(r["start_date"], "%Y%m%d").date() for r in cal)
        last = max(dt.datetime.strptime(r["end_date"], "%Y%m%d").date() for r in cal)
    else:
        ds = [r["date"] for r in rows(z, prefix, "calendar_dates.txt")]
        first, last = (dt.datetime.strptime(min(ds), "%Y%m%d").date(), dt.datetime.strptime(max(ds), "%Y%m%d").date())
    monday = dt.datetime.strptime(week_arg, "%Y%m%d").date() if week_arg else pick_week(first, last, dt.date.today(), country)
    week = [monday + dt.timedelta(days=i) for i in range(7)]
    print(f"[{fid}] feed runs", first, "to", last, "- reference week from", monday, flush=True)
    mask = {}
    for r in cal:
        m = 0
        for d in week:
            ds = d.strftime("%Y%m%d")
            if r["start_date"] <= ds <= r["end_date"] and r[d.strftime("%A").lower()] == "1":
                m |= 1 << d.weekday()
        mask[r["service_id"]] = m
    days = {d.strftime("%Y%m%d"): d.weekday() for d in week}
    if has("calendar_dates.txt"):
        for r in rows(z, prefix, "calendar_dates.txt"):
            i = days.get(r["date"])
            if i is None:
                continue
            m = mask.get(r["service_id"], 0)
            mask[r["service_id"]] = m | (1 << i) if r["exception_type"] == "1" else m & ~(1 << i)
    # (the feed's clock against Vienna's, at noon on the week's Wednesday: the same all year within the EU)
    noon = dt.datetime.combine(monday + dt.timedelta(days=2), dt.time(12))
    shift = int((noon.replace(tzinfo=ZoneInfo(conf["tz"])).utcoffset() - noon.replace(tzinfo=ZoneInfo("Europe/Vienna")).utcoffset()).total_seconds())

    stops = {}
    for r in rows(z, prefix, "stops.txt"):
        if not r.get("stop_lon") or not r.get("stop_lat"):
            continue
        k = fid + ":" + r["stop_id"]
        stops[k] = (r["stop_name"], float(r["stop_lon"]), float(r["stop_lat"]), fid + ":" + (r.get("parent_station") or r["stop_id"]), r.get("platform_code") or "")
    routes = {r["route_id"]: r for r in rows(z, prefix, "routes.txt") if r["route_type"] in ("2",) or 100 <= int(r["route_type"]) < 200}
    trips = {}
    for r in rows(z, prefix, "trips.txt"):
        m = mask.get(r["service_id"], 0)
        if m and r["route_id"] in routes:
            head = r.get("trip_headsign") or ""
            line = ""
            if conf["numbers"] == "trip":
                tsn = (r.get("trip_short_name") or "").split()
                # (Finland's commuter trains: "G (HL 8192)", the line G of the category HL)
                cm = re.match(r"^(\w+) \((\w+) (\d+)\)$", (r.get("trip_short_name") or "").strip())
                if cm:
                    tsn, line = [cm.group(2), cm.group(3)], cm.group(1)
                if tsn and tsn[0] in conf.get("rename", {}):
                    tsn[0], line = conf["rename"][tsn[0]]
            elif conf["numbers"] == "desc":
                tsn = [routes[r["route_id"]].get("route_desc") or "", r.get("trip_short_name") or ""]
            elif conf["numbers"] == "head":
                # (SNCF: the number in the headsign; the category by the service, at the first stop below)
                tsn, head = ["", head.strip()], ""
            elif conf["numbers"] == "short":
                tsn = [conf["cat"], (r.get("trip_short_name") or "").strip()]
                if conf.get("cats"):
                    # (Renfe: the product in route_short_name, "AVE", "AVLO", "Intercity"; others left out)
                    cat = conf["cats"].get((routes[r["route_id"]].get("route_short_name") or "").strip())
                    if not cat:
                        continue
                    tsn = [cat, tsn[1].lstrip("0") or tsn[1]]
            elif conf["numbers"] == "line":
                # (Entur: the line as signed in route_short_name, "R14", "F4", "FLY1"; its letters the category; the
                # train number from the trip's id, num_re)
                rsn = (routes[r["route_id"]].get("route_short_name") or "").strip()
                nm = re.search(conf["num_re"], r["trip_id"])
                tsn, line = [re.sub(r"[^A-Z].*$", "", rsn) or rsn, nm.group(1) if nm else ""], rsn
                if tsn[0] in conf.get("rename", {}):
                    tsn[0] = conf["rename"][tsn[0]][0]
            else:
                tsn = (routes[r["route_id"]].get("route_short_name") or "").split()[:1]
            cat = tsn[0] if tsn else ""
            num = tsn[1] if len(tsn) > 1 else ""
            trips[r["trip_id"]] = (r["route_id"], m, r.get("shape_id", ""), cat, num, head, r.get("block_id") or "", line)
    print(f"[{fid}]", len(stops), "stops,", len(routes), "train routes,", len(trips), "trips in the week", flush=True)

    W, S, E, N = conf.get("box") or (-180, -90, 180, 90)
    inside = lambda sid: W <= stops[sid][1] <= E and S <= stops[sid][2] <= N
    out = []

    def flush(tid, seq):
        if tid not in trips or len(seq) < 2:
            return
        seq.sort()
        # (one station twice in a row, as gtfs.de lists Rosenheim for some trains: once, from its arrival at the first
        # to its departure from the second)
        if conf.get("collapse"):
            one = []
            for x in seq:
                if one and x[1] in stops and one[-1][1] in stops and stops[x[1]][3] == stops[one[-1][1]][3]:
                    one[-1] = (one[-1][0], one[-1][1], one[-1][2], x[3], one[-1][4], one[-1][5])
                else:
                    one.append(x)
            seq = one
        ids = [x[1] for x in seq]
        ins = [k for k, i in enumerate(ids) if i in stops and inside(i)]
        if not ins:
            return
        a, b = max(0, ins[0] - 1), min(len(ids) - 1, ins[-1] + 1)
        part = seq[a: b + 1]
        if len(part) < 2:
            return
        rid, m, shape, cat, num, head, block, line = trips[tid]
        rs = routes[rid].get("route_short_name") or "" if conf["numbers"] in ("route", "desc", "line") else ""
        if conf["numbers"] == "head":
            # (the service in the first stop point's id: "...:StopPoint:OCETGV INOUI-87686006"; others left out)
            kind = conf["kinds"].get(re.sub(r"^.*StopPoint:OCE(.+)-[^-]*$", r"\1", ids[0]))
            if not kind:
                return
            cat, rs = kind
            # (its stop headsigns are numbers too: where it ends)
            head = stops[ids[-1]][0] if ids[-1] in stops else ""
        elif conf["numbers"] == "short":
            rs = (routes[rid].get("route_short_name") if conf.get("cats") else routes[rid].get("agency_id")) or ""
            rs = rs.strip()
        if not head:
            # (no headsign: the first stop's own, else where it ends)
            head = seq[0][5] or (stops[ids[-1]][0] if ids[-1] in stops else "")
        lab = line or label(cat, routes[rid]["route_short_name"])
        out.append({"feed": fid, "m": m, "shape": shape, "cat": cat, "num": num, "head": nice(head), "lab": lab, "block": block, "rs": rs,
                    "part": [x[:5] for x in part], "beyond": b < len(ids) - 1,
                    "full": [(stops[x[1]][3], x[1], x[2], x[3]) for x in seq if x[1] in stops], "a": a - sum(1 for x in seq[:a] if x[1] not in stops)})

    cur, seq = None, []
    for r in rows(z, prefix, "stop_times.txt"):
        tid = r["trip_id"]
        if tid != cur:
            if cur is not None:
                flush(cur, seq)
            cur, seq = tid, []
        if tid in trips:
            arr = secs(r["arrival_time"] or r["departure_time"]) - shift
            dep = secs(r["departure_time"] or r["arrival_time"]) - shift
            sd = r.get("shape_dist_traveled")
            seq.append((int(r["stop_sequence"]), "%s:%s" % (fid, r["stop_id"]), arr, dep, float(sd) if sd not in (None, "") else None, r.get("stop_headsign") or ""))
    if cur is not None:
        flush(cur, seq)
    # (a trip starting before midnight on Vienna's clock: the day before, its weekdays one earlier)
    for t in out:
        if t["part"][0][3] < 0:
            t["part"] = [(q, s, a + 86400, d + 86400, sd) for q, s, a, d, sd in t["part"]]
            t["full"] = [(p, s, a + 86400, d + 86400) for p, s, a, d in t["full"]]
            t["m"] = ((t["m"] >> 1) | (t["m"] << 6)) & 127
    print(f"[{fid}]", len(out), "trips kept", flush=True)
    return {"id": fid, "conf": conf, "zip": zpath, "prefix": prefix, "stops": stops, "trips": out,
            "first": first, "last": last, "monday": monday}


def country_test(codes):
    """Which of these countries a point lies in (Natural Earth 1:50m, site/data/welt/land): a function (lon, lat) ->
    the code or None, cached per 0.01 degree."""
    polys = []
    for c in codes:
        path = os.path.join(ROOT, "site", "data", "welt", "land", c + ".json")
        if not os.path.exists(path):
            continue
        for ring in json.load(open(path))["rings"]:
            xs, ys = [p[0] for p in ring], [p[1] for p in ring]
            polys.append((c, min(xs), min(ys), max(xs), max(ys), ring))
    memo = {}

    def inside(x, y, ring):
        n, j, ins = len(ring), len(ring) - 1, False
        for i in range(n):
            xi, yi = ring[i]
            xj, yj = ring[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi:
                ins = not ins
            j = i
        return ins

    def test(x, y):
        k = (round(x * 100), round(y * 100))
        if k not in memo:
            memo[k] = next((c for c, w, s, e, n, ring in polys if w <= x <= e and s <= y <= n and inside(x, y, ring)), None)
        return memo[k]
    return test


def merge(feeds, stops):
    """One train listed by two feeds (ÖBB lists a Railjet to München up to Rosenheim and one stop past the border,
    gtfs.de the whole run) is drawn once: trips of different feeds that stop at two stations one after the other at the
    same times (within two minutes, the stations within 800 m: two feeds place them a little apart) are one train.
    Each station of it comes from the feed that owns the ground it lies on (owner, rail_feeds.py), where that feed
    lists the train; a station only another feed lists is kept where the owner's trip does not reach. The train's
    number and category from a feed that gives train numbers, its weekdays and destination from the trip that runs
    furthest. The course between two stations from a trip that lists both. Returns the trips, merged ones with
    "hops": per stretch between two of its stations the trip whose course it takes."""
    trips = [t for f in feeds for t in f["trips"]]
    if len(feeds) < 2:
        return trips
    conf = {f["id"]: f["conf"] for f in feeds}
    owner_of = {}
    for f in feeds:
        for c in f["conf"].get("owner", []):
            owner_of.setdefault(c, f["id"])
    where = country_test(sorted(owner_of))
    xy = lambda sk: (stops[sk][1], stops[sk][2])
    near = lambda a, b: math.hypot((xy(a)[0] - xy(b)[0]) * kxb(xy(a)[1]), (xy(a)[1] - xy(b)[1]) * KY) < 800
    longc = lambda t: t["cat"] in LONG
    # (a feed no other lists the trains of, Eurostar: never merged, never cut back)
    alone = lambda t: conf[t["feed"]].get("alone", False)
    # (two trips that both carry a train number, and different ones, are two trains: a TGV and a Eurostar leaving
    # Bruxelles-Midi for Lille in the same minute)
    other_number = lambda A, B: bool(A["num"] and B["num"] and A["num"].lstrip("0") != B["num"].lstrip("0"))
    # (the long-distance departures as the feeds list them, for the check at the end)
    before = [((t["feed"], t["lab"], t["num"]), t["m"], [(a[1], a[3], b[1], b[2]) for a, b in zip(t["part"], t["part"][1:])]) for t in trips if longc(t)]
    # every departure by place (0.02 degrees) and minute
    idx = {}
    for ti, t in enumerate(trips):
        for k, (par, sk, arr, dep) in enumerate(t["full"][:-1]):
            x, y = xy(sk)
            idx.setdefault((round(x * 50), round(y * 50), dep // 60), []).append((ti, k))
    parent = list(range(len(trips)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    pairs, cand = 0, {}

    def overlap(fa, fb):
        # (how many stations of one the other stands at at the same time)
        return sum(1 for v in fa if any(abs(w[3] - v[3]) <= 180 and near(w[1], v[1]) for w in fb))
    for (gx, gy, mn), lst in idx.items():
        for ti, k in lst:
            A = trips[ti]
            for ddx in (-1, 0, 1):
                for ddy in (-1, 0, 1):
                    for dm in (-2, -1, 0, 1, 2):
                        for tj, kb in idx.get((gx + ddx, gy + ddy, mn + dm), ()):
                            B = trips[tj]
                            if tj <= ti or B["feed"] == A["feed"] or longc(A) != longc(B) or not A["m"] & B["m"] or (ti, tj) in cand or alone(A) or alone(B) or other_number(A, B):
                                continue
                            fa, fb = A["full"], B["full"]
                            if abs(fa[k][3] - fb[kb][3]) > 120 or not near(fa[k][1], fb[kb][1]):
                                continue
                            # (the next station of one among the other's next three: feeds list stops between
                            # differently, a border point or a halt where it only slows)
                            if any(near(fa[k + 1 + i][1], fb[kb + 1 + j][1]) and abs(fa[k + 1 + i][2] - fb[kb + 1 + j][2]) <= 120
                                   for i, j in ((0, 0), (0, 1), (0, 2), (1, 0), (2, 0)) if k + 1 + i < len(fa) and kb + 1 + j < len(fb)):
                                cand[(ti, tj)] = overlap(fa, fb)
    # (strongest pairs first, and never two trips of one feed on one day in one train: the two portions of a night
    # train both run with ÖBB's one trip through Austria, which is one of them. A feed may list one train as two trips
    # on different days, as ÖBB's EC 1218 on weekdays and on Saturdays: both join gtfs.de's daily one, each on its days)
    days_of = {i: {trips[i]["feed"]: trips[i]["m"]} for i in range(len(trips))}
    for (ti, tj), sc in sorted(cand.items(), key=lambda kv: -kv[1]):
        a, b = find(ti), find(tj)
        if a != b and all(not (m & days_of[a].get(f, 0)) for f, m in days_of[b].items()):
            parent[b] = a
            for f, m in days_of[b].items():
                days_of[a][f] = days_of[a].get(f, 0) | m
            pairs += 1
    groups = {}
    for i in range(len(trips)):
        groups.setdefault(find(i), []).append(i)
    # (a train is merged day by day: on each weekday from the trips of the group that run on it; days with the same
    # trips are one train, a day with one trip alone is that trip as its feed lists it, cut back below like any other)
    subs = []
    for members in groups.values():
        by = {}
        for d in range(7):
            mem = tuple(i for i in members if trips[i]["m"] >> d & 1)
            if mem:
                by[mem] = by.get(mem, 0) | 1 << d
        if len(by) == 1 and len(next(iter(by))) == len(members):
            subs.append((members, None))
        else:
            subs += [(list(mem), m) for mem, m in by.items()]

    def dest_of(G):
        # (where the train ends: of all its feeds' lists the station it reaches last, by the station's own name)
        par = max((T["full"][-1] for T in G), key=lambda v: v[2])[0]
        sk = max((T["full"][-1] for T in G), key=lambda v: v[2])[1]
        return nice((stops.get(par) or stops[sk])[0])
    res, merged, failed = [], 0, 0
    for members, days in subs:
        if len(members) == 1:
            res.append(trips[members[0]] if days is None else {**trips[members[0]], "m": days})
            continue
        merged += 1
        G = [trips[i] if days is None else {**trips[i], "m": days} for i in members]
        prim = max(G, key=lambda t: (len(t["full"]), t["feed"]))
        # the stations of the run: the furthest-running trip's, the others' fitted in by place and time, in order (one
        # feed may give a station a longer stop than the other: arrival or departure within three minutes)
        visits = [{"t": v[3], "a": v[2], "sk": v[1], "m": {id(prim): (prim, k)}} for k, v in enumerate(prim["full"])]
        for T in G:
            if T is prim:
                continue
            after = -1
            for k, v in enumerate(T["full"]):
                hit = next((i for i in range(after + 1, len(visits)) if id(T) not in visits[i]["m"] and near(visits[i]["sk"], v[1])
                            and (abs(visits[i]["t"] - v[3]) <= 180 or abs(visits[i]["a"] - v[2]) <= 180)), None)
                if hit is not None:
                    visits[hit]["m"][id(T)] = (T, k)
                    after = hit
                else:
                    visits.append({"t": v[3], "a": v[2], "sk": v[1], "m": {id(T): (T, k)}})
                    visits.sort(key=lambda u: (u["a"], u["t"]))
                    after = next(i for i, u in enumerate(visits) if id(T) in u["m"] and u["m"][id(T)][1] == k)
        span = {T["feed"]: (T["full"][0][3], T["full"][-1][2]) for T in G}
        feeds_in = {T["feed"] for T in G}
        kept = []
        for u in visits:
            T0, k0 = next(iter(u["m"].values()))
            c = where(*xy(T0["full"][k0][1]))
            own = owner_of.get(c)
            mine = next(((T, k) for T, k in u["m"].values() if T["feed"] == own), None)
            if own in feeds_in and not mine and span[own][0] - 60 <= u["t"] <= span[own][1] + 60:
                continue   # (the owner lists the train here but not this station: not drawn from the other feed)
            # (elsewhere only the furthest-running trip's stations: two feeds name and time a station abroad a little
            # differently, and one of each is enough)
            rep = mine or u["m"].get(id(prim))
            if rep:
                kept.append((rep, u))
        if len(kept) < 2:
            res.append(prim)
            continue
        numbered = next((T for T in G if conf[T["feed"]]["numbers"] != "route" and T["num"]), None)
        attr = numbered or prim
        # (the check: times that never run back, no stretch without a course from either feed, no stretch faster than
        # 350 km/h; a train failing it stays as its feeds list it, and the rule below cuts the leftovers back)
        speed = lambda a, b: math.hypot((xy(a[1])[0] - xy(b[1])[0]) * kxb(xy(a[1])[1]), (xy(a[1])[1] - xy(b[1])[1]) * KY) / max(1, b[2] - a[3]) * 3.6
        dist = lambda a, b: math.hypot((xy(a[1])[0] - xy(b[1])[0]) * kxb(xy(a[1])[1]), (xy(a[1])[1] - xy(b[1])[1]) * KY)

        def build(kept):
            # (a station where the chosen feed's trip starts or ends while the train goes on: its other time from
            # another)
            full = []
            for rep, u in kept:
                par, sk, arr, dep = rep[0]["full"][rep[1]]
                others = [T["full"][k] for T, k in u["m"].values()]
                if rep[1] == len(rep[0]["full"]) - 1:
                    dep = max([dep] + [o[3] for o in others])
                if rep[1] == 0:
                    arr = min([arr] + [o[2] for o in others])
                full.append((par, sk, arr, dep))
            hops = []
            for (ra, ua), (rb, ub) in zip(kept, kept[1:]):
                src = next(((T, ua["m"][id(T)][1], ub["m"][id(T)][1]) for T in [ra[0], rb[0]] + G if id(T) in ua["m"] and id(T) in ub["m"]
                            and ua["m"][id(T)][1] < ub["m"][id(T)][1]), None)
                hops.append(src)
            # (a stretch no trip lists both ends of: only a short one, at a border, drawn straight)
            ok = not (any(b[2] < a[3] - 60 or b[3] < b[2] for a, b in zip(full, full[1:])) or any(h is None and dist(a, b) > 15000 for h, a, b in zip(hops, full, full[1:]))
                      or any(speed(a, b) > 350 for a, b in zip(full, full[1:])))
            return full, hops, ok
        full, hops, ok = build(kept)
        if not ok:
            # (once more without the stations a feed lists on another feed's ground that that feed's trip does not:
            # ÖBB's night train listed to Freilassing, one stop past the border, where gtfs.de's goes on from Salzburg
            # without it)
            own_kept = [(rep, u) for rep, u in kept if owner_of.get(where(*xy(rep[0]["full"][rep[1]][1]))) in (None, rep[0]["feed"])
                        or owner_of.get(where(*xy(rep[0]["full"][rep[1]][1]))) not in feeds_in]
            if 2 <= len(own_kept) < len(kept):
                full2, hops2, ok = build(own_kept)
                if ok:
                    kept, full, hops = own_kept, full2, hops2
        if not ok:
            if os.environ.get("RAIL_DEBUG"):
                print("  left apart:", [(T["feed"], T["lab"], T["num"]) for T in G], [(nice(stops[sk][0]), arr // 60, dep // 60, h is not None) for (par, sk, arr, dep), h in zip(full, hops + [None])], flush=True)
            res.extend(G)
            failed += 1
            continue
        last = kept[-1][0]
        res.append({"feed": prim["feed"], "feeds": sorted(feeds_in), "m": prim["m"], "shape": None, "cat": attr["cat"], "num": attr["num"],
                    "head": dest_of(G), "lab": attr["lab"], "block": "", "rs": next((T["rs"] for T in G if T.get("rs")), ""), "beyond": last[0]["beyond"] and last[1] >= last[0]["a"] + len(last[0]["part"]) - 1,
                    "part": [(i, sk, arr, dep, None) for i, (par, sk, arr, dep) in enumerate(full)], "full": full, "a": 0, "hops": hops})
    # A trip left alone on another feed's ground where that feed has a train of its kind at the same station at the
    # same time (one portion of a night train: the other runs merged with the owner's trip) is cut back to the first
    # station on that ground: the owner's train goes on from there
    # (each a station's departures by feed, kind, place and minute, with the weekdays they run on: a trip is cut back
    # only on the days the other train runs, on the others it runs as its feed lists it)
    ev = {}
    # (a train merged from several feeds counts for each of them)
    for t in res:
        for f in t.get("feeds") or [t["feed"]]:
            if f in owner_of.values():
                for par, sk, arr, dep in t["full"]:
                    x, y = xy(sk)
                    k = (f, longc(t), round(x * 50), round(y * 50), dep // 60)
                    ev[k] = ev.get(k, 0) | t["m"]

    def seen(f, lc, x, y, m, skip=None):
        # (the weekdays f has a train of this kind at this place within two minutes; skip: a trip not to count, the
        # one asking)
        out = 0
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                for c in (-2, -1, 0, 1, 2):
                    out |= ev.get((f, lc, round(x * 50) + a, round(y * 50) + b, m + c), 0)
        return out
    # (and the merged trains' stations: the other portion of a night train runs with a merged one through its own
    # feed's ground, as ÖBB's EN 414 with the NJ 236 from Jesenice to Salzburg; counted only where it stands with it at
    # two stations one after the other, the same train in the same order: one passing the other way, as the ICE 211 to
    # Graz past ÖBB's IR 719 at Hallein and Golling, is not its other portion)
    # (not where it stands at the same stop point: there the two are found coupled and drawn one behind the other)
    evm = {}
    for ri, t in enumerate(res):
        if t.get("hops"):
            for f in t["feeds"]:
                for k, (par, sk, arr, dep) in enumerate(t["full"]):
                    x, y = xy(sk)
                    evm.setdefault((f, longc(t), round(x * 50), round(y * 50), dep // 60), []).append((sk, t["m"], ri, k))

    def seen_m(f, lc, sk, m):
        # (the merged trains there: {(train, its station): weekdays})
        out = {}
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                for c in (-2, -1, 0, 1, 2):
                    for s2, mk, ri, k in evm.get((f, lc, round(xy(sk)[0] * 50) + a, round(xy(sk)[1] * 50) + b, m + c), ()):
                        if s2 != sk:
                            out[(ri, k)] = out.get((ri, k), 0) | mk
        return out

    def trim(t, d):
        """The stations of t's part kept on weekday d: (first, last) or None for none."""
        lc, bit, part = longc(t), 1 << d, t["part"]
        cover = []
        for q, sk, arr, dep, sd in part:
            own = owner_of.get(where(*xy(sk)))
            cover.append(bool(own and own != t["feed"] and seen(own, lc, *xy(sk), dep // 60) & bit))
        # (a station counts as the owner's only beside another of them: one of its trains at a single station at the
        # same minute, in Saarbrücken or Mannheim, is another train, not this one's other portion)
        cover = [c and ((i > 0 and cover[i - 1]) or (i + 1 < len(cover) and cover[i + 1])) for i, c in enumerate(cover)]
        home = [owner_of.get(where(*xy(sk))) in (None, t["feed"]) for q, sk, arr, dep, sd in part]
        ms = [{rk for rk, mk in seen_m(t["feed"], lc, sk, dep // 60).items() if mk & bit} for q, sk, arr, dep, sd in part]
        # (a station and the next with the same merged train, at a later station of it at the next)
        pair = [i + 1 < len(ms) and any((ri, k2) in ms[i + 1] for ri, k in ms[i] for k2 in range(k + 1, k + 4)) for i in range(len(ms))]
        cover = [c or pair[i] or (i > 0 and pair[i - 1]) for i, c in enumerate(cover)]
        i0, i1 = 0, len(part) - 1
        if any(cover):
            # (the longest run of stations not covered, with one covered station at each end)
            best, i = None, 0
            while i < len(cover):
                if cover[i]:
                    i += 1
                    continue
                j = i
                while j + 1 < len(cover) and not cover[j + 1]:
                    j += 1
                # (the run with the most stations on the trip's own ground, then the longest)
                if not best or (sum(home[i: j + 1]), j - i) > (sum(home[best[0]: best[1] + 1]), best[1] - best[0]):
                    best = (i, j)
                i = j + 1
            if not best:
                return None
            i0, i1 = max(0, best[0] - 1), min(len(cover) - 1, best[1] + 1)
            # (the covered station at either end only where the owner has no train of its kind at the run's station
            # beside it at the same time: where it has, its own train runs that stretch, as gtfs.de's from Salzburg
            # to Freilassing where ÖBB's ends one stop past the border. Not on the trip's own ground: there the
            # covered station is where it parts from the other portion, and it leaves from there)
            def hop(i, j):
                own = owner_of.get(where(*xy(part[i][1])))
                return bool(own) and own != t["feed"] and bool(seen(own, lc, *xy(part[j][1]), part[j][3] // 60) & bit)
            if i0 < best[0] and hop(i0, best[0]):
                i0 = best[0]
            if i1 > best[1] and hop(i1, best[1]):
                i1 = best[1]
        # A trip's first or last station on another feed's ground (ÖBB's one stop past the border, Freilassing) where
        # that feed has a train of its kind at the station beside it at the same time (in Salzburg: its own, which
        # goes on through Freilassing without stopping there, or one that stops there too): that stretch is the
        # owner's train's
        if i1 - i0 >= 2:
            for end, inner in ((i1, i1 - 1), (i0, i0 + 1)):
                own = owner_of.get(where(*xy(part[end][1])))
                if own and own != t["feed"] and seen(own, lc, *xy(part[inner][1]), part[inner][3] // 60) & bit:
                    if end == i1:
                        i1 -= 1
                    else:
                        i0 += 1
        return (i0, i1) if i1 > i0 else None

    cut, split, more = 0, 0, []
    for t in res:
        if t.get("hops") or alone(t):
            continue
        ways = {}
        for d in range(7):
            if t["m"] >> d & 1:
                k = trim(t, d)
                ways[k] = ways.get(k, 0) | 1 << d
        if list(ways) == [(0, len(t["part"]) - 1)]:
            continue
        if os.environ.get("RAIL_DEBUG"):
            nm = lambda i: nice(stops[t["part"][i][1]][0])
            print("  cut:", (t["feed"], t["lab"], t["num"]), nm(0), "-", nm(-1), "->", [(nm(k[0]) + " - " + nm(k[1]) if k else None, bin(m)) for k, m in ways.items()], flush=True)
        # (one copy of the trip per way it is cut, each on its own days)
        split += len(ways) > 1
        o, first = dict(t), True
        for k, m in ways.items():
            c = t if first else dict(o)
            first = False
            c["m"] = m
            if k is None:
                c["part"] = []
            elif k != (0, len(o["part"]) - 1):
                i0, i1 = k
                a0 = o["a"]
                c["beyond"] = o["beyond"] or i1 < len(o["part"]) - 1
                c["part"], c["full"], c["a"] = o["part"][i0: i1 + 1], o["full"][a0 + i0: a0 + i1 + 1], 0
                cut += 1
            if c is not t:
                more.append(c)
    res += more
    if split:
        print(" ", split, "trips cut back on some of their days only", flush=True)
    res = [t for t in res if len(t["part"]) >= 2]
    # the check: every long-distance departure of the feeds still has a train leaving there (within a minute or two,
    # about 1.5 km) on each of its days. Missing ones are stations a feed lists that the owner's train of the same run
    # does not (dropped on purpose, see above), else a fault
    after = {}
    for ti, t in enumerate(res):
        if longc(t):
            for q, sk, arr, dep, sd in t["part"][:-1]:
                x, y = xy(sk)
                after.setdefault((round(x * 50), round(y * 50), dep // 60), []).append(ti)
    # (a stand-in counts only where it also reaches the trip's next station within three minutes of it)
    goes_on = lambda ti, sk2, arr2: any(near(s, sk2) and abs(a - arr2) <= 180 for q, s, a, d, sd in res[ti]["part"])
    miss, missed = 0, {}
    for who, m, deps in before:
        for sk, dep, sk2, arr2 in deps:
            x, y = xy(sk)
            got = 0
            for a in (-1, 0, 1):
                for b in (-1, 0, 1):
                    for c in (-2, -1, 0, 1, 2):
                        for ti in after.get((round(x * 50) + a, round(y * 50) + b, dep // 60 + c), ()):
                            if res[ti]["m"] & m & ~got and goes_on(ti, sk2, arr2):
                                got |= res[ti]["m"]
            if m & ~got:
                miss += 1
                own = owner_of.get(where(x, y))
                missed[(nice(stops[sk][0]), own == who[0])] = missed.get((nice(stops[sk][0]), own == who[0]), 0) + 1
                if os.environ.get("RAIL_DEBUG"):
                    print("  no train after the merge:", who, nice(stops[sk][0]), "own ground" if own == who[0] else "owner " + str(own), "at %d:%02d" % (dep // 3600, dep // 60 % 60), "days", bin(m & ~got), flush=True)
    print(" ", miss, "long-distance departures (of", sum(len(d) for _, _, d in before), ") without a train after the merge on some of their days", sorted(missed.items(), key=lambda kv: -kv[1])[:int(os.environ.get("RAIL_DEBUG") or 8)], flush=True)
    print(len(trips), "trips of", len(feeds), "feeds:", pairs, "pairs the same train,", merged - failed, "trains merged from several feeds,", failed, "left apart (their merge did not hold),", cut, "cut back where the owner draws them,", len(res), "trips", flush=True)
    return res


def main():
    args = sys.argv[1:]
    out_dir, feeds_arg, osm_tracks = OUT, [], None
    if args and args[0].endswith(".zip"):
        # (as before: rail.py GTFS_ZIP [WEEK_MONDAY], Austria's feed alone, into site/data/rail)
        feeds_arg = [("at", args[0], args[1] if len(args) > 1 else None)]
    else:
        while args:
            a = args.pop(0)
            if a == "--out":
                out_dir = args.pop(0)
            elif a == "--osm-tracks":
                osm_tracks = args.pop(0)
            else:
                fid, rest = a.split("=", 1)
                zp, _, wk = rest.partition("@")
                feeds_arg.append((fid, zp, wk or None))
    if not feeds_arg:
        raise SystemExit(__doc__)
    # (OpenStreetMap's running tracks, for the tracks beside a stop point a train moves to (platforms): by default the
    # extract beside the tunnels (RAIL_DATA/tracks.json, rail_europe.py's). No build passed them, so a train moved off
    # its platform went onto a made-up track 5 m beside the station, often on no track at all)
    if osm_tracks is None and os.environ.get("RAIL_DATA") and os.path.exists(os.path.join(os.environ["RAIL_DATA"], "tracks.json")):
        osm_tracks = os.path.join(os.environ["RAIL_DATA"], "tracks.json")
    feeds = [read_feed(fid, FEEDS[fid], zp, wk) for fid, zp, wk in feeds_arg]
    stops = {k: v for f in feeds for k, v in f["stops"].items()}
    trips = merge(feeds, stops)
    shift_box = {f["id"]: f["conf"].get("box") for f in feeds}
    src_of = {f["id"]: i for i, f in enumerate(feeds)}
    side_of = {f["id"]: f["conf"].get("side", "left") for f in feeds}
    by_feed = {f["id"]: f for f in feeds}

    # the patterns: trips with the same stations (platforms) and times after the first, their departures together
    patterns, tinfo = {}, {}
    for t in trips:
        part = t["part"]
        lab, cat, head, num = t["lab"], t["cat"], t["head"], t["num"]
        key = (lab, cat, head, tuple(x[1] for x in part))
        t0 = part[0][3]
        uid = (key, t0, num)
        if uid in tinfo:
            tinfo[uid]["m"] |= t["m"]
        else:
            tinfo[uid] = {"m": t["m"], "full": t["full"], "a": t["a"], "n": len(part), "block": t["block"], "lab": lab, "cat": cat, "num": num, "head": head}
        p = patterns.setdefault(key, {"trips": {}, "offs": [], "dwell": [], "shape": t["shape"], "dists": None, "sids": [x[1] for x in part],
                                      "feed": t["feed"], "feeds": t.get("feeds") or [t["feed"]], "hops": t.get("hops")})
        p["beyond"] = p.get("beyond", False) or t["beyond"]
        p["rs"] = p.get("rs") or t.get("rs") or ""
        k2 = (t0, num)
        p["trips"][k2] = p["trips"].get(k2, 0) | t["m"]
        p["offs"].append([x[3] - t0 for x in part])
        p["dwell"].append([max(0, x[3] - x[2]) for x in part])
        if p["dists"] is None and t["shape"] and all(x[4] is not None for x in part):
            p["dists"] = [x[4] for x in part]
            p["shape"] = t["shape"]
    print(len(patterns), "patterns", flush=True)

    # the courses each pattern needs, per feed (a merged train's stretches from the trips it was made of)
    need = {}
    for p in patterns.values():
        if p["dists"]:
            need.setdefault(p["feed"], set()).add(p["shape"])
        for h in p["hops"] or ():
            if h and h[0]["shape"]:
                need.setdefault(h[0]["feed"], set()).add(h[0]["shape"])
    shapes = {}
    for fid, want in need.items():
        f = by_feed[fid]
        z = zipfile.ZipFile(f["zip"])
        if f["prefix"] + "shapes.txt" not in z.namelist():
            continue
        for r in rows(z, f["prefix"], "shapes.txt"):
            sid = r["shape_id"]
            if sid in want:
                sd = r.get("shape_dist_traveled")
                shapes.setdefault((fid, sid), []).append((int(r["shape_pt_sequence"]), float(r["shape_pt_lon"]), float(r["shape_pt_lat"]), float(sd) if sd else None))
    for v in shapes.values():
        v.sort()
    print(len(shapes), "courses read", flush=True)

    # from OpenStreetMap (fetch_rail.py), each as a grid of its ways' segments: the railway tunnels, and the lines
    # without overhead wire (a train running mostly on those is a diesel one)
    TC = 0.002
    folder = os.environ.get("RAIL_DATA") or os.path.join(ROOT, "data", "rail")

    def grid_of(name):
        grid, path = {}, os.path.join(folder, name)
        if os.path.exists(path):
            for w in json.load(open(path)).get("elements", []):
                g = w.get("geometry") or []
                for a, b in zip(g, g[1:]):
                    seg = (a["lon"], a["lat"], b["lon"], b["lat"])
                    for gx in range(int(min(seg[0], seg[2]) / TC), int(max(seg[0], seg[2]) / TC) + 1):
                        for gy in range(int(min(seg[1], seg[3]) / TC), int(max(seg[1], seg[3]) / TC) + 1):
                            grid.setdefault((gx, gy), []).append(seg)
            print(name + ":", sum(len(v) for v in grid.values()), "segment cells", flush=True)
        return grid

    def near(grid, x, y, within):
        kx = kxb(y)
        for ax, ay, bx, by in grid.get((int(x / TC), int(y / TC)), ()):
            dx, dy = (bx - ax) * kx, (by - ay) * KY
            px, py = (x - ax) * kx, (y - ay) * KY
            l2 = dx * dx + dy * dy
            t = max(0.0, min(1.0, (px * dx + py * dy) / l2)) if l2 else 0.0
            if math.hypot(px - dx * t, py - dy * t) < within:
                return True
        return False

    tgrid, dgrid = grid_of("tunnels.osm.json"), grid_of("diesel.osm.json")
    in_tunnel = lambda x, y: near(tgrid, x, y, 12)

    def slice_course(fid, shape, dists):
        """A course's points from the first stop's distance to the last's, and each stop's distance."""
        sh = shapes.get((fid, shape))
        if not sh:
            return None
        d0, d1 = dists[0], dists[-1]
        pts = [(x, y, d) for _, x, y, d in sh if d is not None and d0 - 1 <= d <= d1 + 1]
        return pts if len(pts) >= 2 else None

    # Every course of the feed is routed on one network of tracks: of its ten million points about 200,000 differ. So
    # the courses are kept once, as the network's stretches between junctions (and stations, and where a course
    # begins or ends: every stop sits where one stretch ends), each simplified once (Douglas-Peucker, EPS), and a
    # pattern is the list of the stretches it runs along. The stretches are files per region (n/), the patterns too.
    Q = lambda x, y: (round(x * QS), round(y * QS))
    courses = []   # per pattern: its points (as integer keys) and the index of each stop among them
    # (a train given a track of its own at a big station (rail_osm.py assign, its stop "<id>~<track>"): its course
    # there along the tracks into that one, rail_osm.Throats. Where no way is found, the course as matched and the
    # station's own stop)
    throats = None
    gpath = os.path.join(folder, "station_graph.json")
    if any("~" in k for k in stops) and os.path.exists(gpath):
        import rail_osm
        throats = rail_osm.Throats(gpath)
    for key, p in patterns.items():
        sids = p["sids"]
        line = None
        if p["dists"] and p["shape"]:
            pts = slice_course(p["feed"], p["shape"], p["dists"])
            if pts:
                line, dists = pts, p["dists"]
        if line is None and p["hops"]:
            # (a merged train: stretch by stretch from the trip it comes from, else straight)
            line, dists = [], []
            for k, h in enumerate(p["hops"]):
                piece = None
                if h and h[0]["shape"]:
                    T, ka, kb = h
                    pa = [x for x in T["part"]]
                    da = db = None
                    # (the trip's own distances at the two stations, where it lists them in its kept part)
                    ia, ib = ka - T["a"], kb - T["a"]
                    if 0 <= ia < len(pa) and 0 <= ib < len(pa) and pa[ia][4] is not None and pa[ib][4] is not None:
                        da, db = pa[ia][4], pa[ib][4]
                        piece = slice_course(T["feed"], T["shape"], [da, db])
                a, b = stops[sids[k]], stops[sids[k + 1]]
                if not piece:
                    piece = [(a[1], a[2], 0.0), (b[1], b[2], 1.0)]
                base = (dists[-1] + 1000.0) if dists else 0.0
                d0 = piece[0][2]
                if not dists:
                    dists.append(base)
                for x, y, d in piece:
                    line.append((x, y, base + (d - d0)))
                dists.append(base + (piece[-1][2] - d0))
        if line is None:
            # no course: straight from stop to stop
            line = [(stops[s][1], stops[s][2], i) for i, s in enumerate(sids)]
            dists = list(range(len(sids)))
        elif throats and any("~" in s for s in sids):
            line, dists, ok = throats.splice(line, dists, [(stops[s][1], stops[s][2]) if "~" in s else None for s in sids], [stops[s][0] for s in sids])
            if not all(ok_ is not False for ok_ in ok):
                p["sids"] = sids = [s.split("~")[0] if ok_ is False else s for s, ok_ in zip(sids, ok)]
        nodes, at = [], []
        for x, y, d in line:
            q = Q(x, y)
            if not nodes or nodes[-1] != q:
                nodes.append(q)
                at.append(d)
        gi, j = [], 0
        for d in dists:
            while j < len(nodes) - 1 and abs(at[j + 1] - d) <= abs(at[j] - d):
                j += 1
            gi.append(j)
        courses.append((nodes, gi))
    if throats:
        print(sum(throats.failed.values()), "stops at big stations without a way into their track", throats.why, sorted(throats.failed.items(), key=lambda kv: -kv[1])[:12], flush=True)
        if throats.samples:
            json.dump(throats.samples, open(os.path.abspath(out_dir).rstrip("/") + "-throats.json", "w"))
    # (the stretches end at stations: every point where some pattern stops, and where a course begins or ends. Two
    # courses between the same two stations are one stretch; the feed's courses also share most of their points
    # elsewhere, but not all: one may have a point the other skips, so between stations the tracks cannot be told
    # apart from a fork)
    # (tried 2026-12-07: breaking them also where courses meet or part, so a line into a big station's tracks is kept
    # once and not once per track; it halved the points but split the courses into three times the stretches, and the
    # long-distance files, which list them, doubled)
    breaks = set()
    for nodes, gi in courses:
        breaks.add(nodes[0]); breaks.add(nodes[-1])
        breaks.update(nodes[i] for i in gi)
    chains, chain_of = [], {}

    def chain(piece):
        k = (piece[0], piece[1], piece[-1])
        if k in chain_of:
            return chain_of[k]
        c = len(chains)
        chains.append(piece)
        chain_of[k] = c + 1
        chain_of[(piece[-1], piece[-2], piece[0])] = -(c + 1)
        return c + 1

    out = []
    for (key, p), (nodes, gi) in zip(patterns.items(), courses):
        lab, cat, head, _ = key
        refs, sc, piece = [], [], [nodes[0]]
        stop_at = {}
        for k, i in enumerate(gi):
            stop_at.setdefault(i, []).append(k)
        sc = [0] * len(gi)
        for k in stop_at.get(0, ()):
            sc[k] = 0
        for i in range(1, len(nodes)):
            piece.append(nodes[i])
            if nodes[i] in breaks:
                refs.append(chain(piece))
                piece = [nodes[i]]
            for k in stop_at.get(i, ()):
                sc[k] = len(refs)
        offs = [int(statistics.median(c)) for c in zip(*p["offs"])]
        dwell = [int(statistics.median(c)) for c in zip(*p["dwell"])]
        dwell[0] = dwell[-1] = 0
        for k in range(1, len(offs)):
            offs[k] = max(offs[k], offs[k - 1])
        trips_sorted = sorted(((t0, m, num) for (t0, num), m in p["trips"].items()), key=lambda t: (t[0], t[1]))
        xs = [n[0] / QS for n in nodes]
        ys = [n[1] / QS for n in nodes]
        # (each stop's point on the course and the way the course runs there, in metres: for the platforms below)
        pts, dirs = [], []
        for i in gi:
            # (the way it comes in over the last 50 m, or at its first stop the way it leaves over the first: where
            # a train turns back at a terminus, the points either side of the stop lie on the same side of it)
            kx = kxb(nodes[i][1] / QS)
            far = lambda j: math.hypot((nodes[j][0] - nodes[i][0]) / QS * kx, (nodes[j][1] - nodes[i][1]) / QS * KY) >= 50
            j = i - 1
            while j > 0 and not far(j):
                j -= 1
            if i > 0:
                a, b = nodes[max(0, j)], nodes[i]
            else:
                j = 1
                while j < len(nodes) - 1 and not far(j):
                    j += 1
                a, b = nodes[i], nodes[min(len(nodes) - 1, j)]
            dx, dy = (b[0] - a[0]) / QS * kx, (b[1] - a[1]) / QS * KY
            ln = math.hypot(dx, dy) or 1
            pts.append((nodes[i][0] / QS * kx, nodes[i][1] / QS * KY))
            dirs.append((dx / ln, dy / ln))
        out.append({"lab": lab, "cat": cat, "head": head, "rs": p.get("rs") or "", "sids": p["sids"], "beyond": p.get("beyond", False), "o": offs, "w": dwell, "ch": refs, "sc": sc, "pts": pts, "dirs": dirs,
                    "box": (min(xs), min(ys), max(xs), max(ys)), "feed": p["feed"], "feeds": p["feeds"],
                    "t": [[t0, m] for t0, m, _ in trips_sorted], "n": [num for _, _, num in trips_sorted],
                    "uid": [(key, t0, num) for t0, _, num in trips_sorted], "al": [0] * len(trips_sorted)})
    couples = coupled(out, tinfo, {k: v[:4] for k, v in stops.items()})
    osm = None
    if osm_tracks:
        import rail_osm
        osm = rail_osm.offsets(osm_tracks, out, stops)
    out = platforms(out, {k: v[:4] for k, v in stops.items()}, osm)
    # a number per pattern, the same in every file of this build: in a fixed order
    out.sort(key=lambda p: (p["lab"], p["head"], p["t"][0][0], p["sids"][0]))
    for i, p in enumerate(out):
        p["id"] = i
    # the coupled trains by these numbers (see coupled)
    where = {u: (p["id"], j) for p in out for j, u in enumerate(p["uid"])}
    for p in out:
        p["cp"], p["pt"] = [0] * len(p["t"]), [0] * len(p["t"])
    # (only where the map draws them so: a pattern's times are the median of its trips, which for a few differ from
    # the trip found coupled; the two must stand at the same stations at the same times within a minute and a half)
    by_id = {p["id"]: p for p in out}

    def together(ri, rj, fi, fj, r0, r1, f0):
        R, F = by_id[ri], by_id[fi]
        for i in range(r1 - r0 + 1):
            rd, fd = R["t"][rj][0] + R["o"][r0 + i], F["t"][fj][0] + F["o"][f0 + i]
            if i < r1 - r0 and abs(rd - fd) > 90:
                return False
            if i > 0 and abs((rd - R["w"][r0 + i]) - (fd - F["w"][f0 + i])) > 90:
                return False
        return True
    for r, prs in couples["lead"].items():
        if r in where:
            ri, rj = where[r]
            cps = [[*where[f], r0, r1, f0] for f, _, r0, r1, f0 in prs if f in where and together(ri, rj, *where[f], r0, r1, f0)]
            if cps:
                out[ri]["cp"][rj] = cps
    for u, ts in couples["texts"].items():
        if u in where:
            i, j = where[u]
            seen = []
            for t in ts:
                if t not in seen:
                    seen.append(t)
            out[i]["pt"][j] = seen
    print(sum(1 for p in out for c in p["cp"] if c), "trips drawn coupled behind another,", sum(1 for p in out for a in p["al"] if a), "with a second number", flush=True)
    # the stretches numbered along the lines (the longest patterns first, each stretch turned the way it is first run):
    # a pattern's list of stretches is then mostly runs of numbers one after another, kept as [first, how many] (a
    # negative count: the numbers going down, a line run the other way). Then grouped by the region (CELL) their first
    # point lies in, the lines' order kept inside each: a region's file of stretches holds numbers one after another
    order, new = [], {}
    for p in sorted(out, key=lambda p: -len(p["ch"])):
        for r in p["ch"]:
            c = abs(r) - 1
            if c not in new:
                new[c] = (len(order), 1 if r > 0 else -1)
                order.append(c)
    turned = lambda c: chains[c] if new[c][1] > 0 else chains[c][::-1]
    cell_of = lambda c: cell_of_pt(turned(c)[0])
    order.sort(key=lambda c: cell_of(c))   # (stable: the lines' order inside a region)
    new = {c: (i, new[c][1]) for i, c in enumerate(order)}
    chains = [turned(c) for c in order]
    chunk_cells = [cell_of_pt(piece[0]) for piece in chains]
    for p in out:
        refs = [(new[abs(r) - 1][0] + 1) * (1 if (r > 0) == (new[abs(r) - 1][1] > 0) else -1) for r in p["ch"]]
        p["nk"] = sorted({chunk_cells[abs(r) - 1] for r in refs})
        runs, i = [], 0
        while i < len(refs):
            j, step = i, 0
            if i + 1 < len(refs) and abs(refs[i + 1] - refs[i]) == 1 and (refs[i + 1] > 0) == (refs[i] > 0):
                step = refs[i + 1] - refs[i]
                while j + 1 < len(refs) and refs[j + 1] - refs[j] == step and (refs[j + 1] > 0) == (refs[j] > 0):
                    j += 1
            runs += [refs[i], (j - i + 1) * (step or 1)]
            i = j + 1
        p["ch"] = runs
    # each stretch simplified, its tunnels (runs within 12 m of an OSM railway tunnel, checked every 20 m: gaps under
    # 200 m closed, runs under 60 m dropped) as metres from its start
    net, tun, npts, dsl = [], {}, 0, {}
    for c, piece in enumerate(chains):
        x0, y0 = piece[0]
        kx = kxb(y0 / QS)
        m = [((x - x0) / QS * kx, (y - y0) / QS * KY) for x, y in piece]
        keep = rdp(m, EPS)
        # (stored to 1e-5 degrees, about a metre: finer would only grow the file)
        pts = [(round(piece[i][0] * 1e5 / QS), round(piece[i][1] * 1e5 / QS)) for i in keep]
        npts += len(pts)
        f, px, py = [], 0, 0
        for i, (X, Y) in enumerate(pts):
            f += [X, Y] if i == 0 else [X - px, Y - py]
            px, py = X, Y
        net.append(f)
        if tgrid:
            g = [(X / 1e5, Y / 1e5) for X, Y in pts]
            cum = [0.0]
            for (ax, ay), (bx, by) in zip(g, g[1:]):
                cum.append(cum[-1] + math.hypot((bx - ax) * kx, (by - ay) * KY))
            runs, run, i, dd = [], None, 0, 0.0
            while dd <= cum[-1] + 1e-6:
                while i < len(g) - 2 and cum[i + 1] < dd:
                    i += 1
                j2 = min(i + 1, len(g) - 1)
                f2 = (dd - cum[i]) / max(1e-6, cum[j2] - cum[i]) if j2 > i else 0
                if in_tunnel(g[i][0] + (g[j2][0] - g[i][0]) * f2, g[i][1] + (g[j2][1] - g[i][1]) * f2):
                    if run and dd - run[1] < 200:
                        run[1] = dd
                    else:
                        run = [dd, dd]
                        runs.append(run)
                dd += 20
            runs = [[max(0, round(a - 10)), min(round(cum[-1]), round(b + 10))] for a, b in runs if b - a >= 40 or (a <= 0 and b >= cum[-1] - 1)]
            if runs:
                tun[c] = runs
        if dgrid:
            # (how much of it runs without overhead wire, looked at every 50 m)
            g = [(X / 1e5, Y / 1e5) for X, Y in pts]
            n = d = 0
            for (ax, ay), (bx, by) in zip(g, g[1:]):
                L = math.hypot((bx - ax) * kx, (by - ay) * KY)
                steps = max(1, int(L / 50))
                for k in range(steps):
                    f2 = (k + 0.5) / steps
                    n += 1
                    d += near(dgrid, ax + (bx - ax) * f2, ay + (by - ay) * f2, 6)
            dsl[c] = (d, n)
    # a diesel train: one whose course runs mostly (over 60 %) on lines without wire
    for p in out:
        d = n = 0
        for i in range(0, len(p["ch"]), 2):
            r, cnt = p["ch"][i], p["ch"][i + 1]
            for k in range(abs(cnt)):
                a, b = dsl.get(abs(r + k * (1 if cnt > 0 else -1)) - 1, (0, 0))
                d += a
                n += b
        p["diesel"] = n > 0 and d / n > 0.6
    print(sum(p["diesel"] for p in out), "diesel patterns", flush=True)
    print(len(out), "patterns on", len(chains), "stretches of", npts, "points;", len(tun), "stretches with tunnels", flush=True)
    # the long-distance trains' stretches once more, coarse, for the view from far out (f/<x>_<y>.json, by the
    # five-degree tile their first point lies in): simplified to EPS_FAR metres and stored to 1e-4 degrees, about 10 m
    # (a pixel is 100 m and more below zoom 9, where the map uses them; from there on it loads the fine ones in view)
    used = set()
    for p in out:
        if p["cat"] in LONG:
            for i in range(0, len(p["ch"]), 2):
                r, cnt = p["ch"][i], p["ch"][i + 1]
                for k in range(abs(cnt)):
                    used.add(abs(r + k * (1 if cnt > 0 else -1)) - 1)
    # A stretch that runs within 120 m of another one of its tile all along (the same line from another track of a big
    # station, or another feed's course of it) is kept as that one's number (negative: run the other way)
    coarse, tile_of, cpts, alias, firsts = {}, {}, 0, 0, {}

    def probe(m, L):
        # (the points at a quarter, half and three quarters of its length and its ends, in metres)
        out, cum, i = [], 0.0, 0
        for f in (0.0, 0.25, 0.5, 0.75, 1.0):
            want = f * L
            while i < len(m) - 2 and cum + math.hypot(m[i + 1][0] - m[i][0], m[i + 1][1] - m[i][1]) < want:
                cum += math.hypot(m[i + 1][0] - m[i][0], m[i + 1][1] - m[i][1])
                i += 1
            seg = math.hypot(m[i + 1][0] - m[i][0], m[i + 1][1] - m[i][1]) if len(m) > 1 else 0
            t = min(1.0, (want - cum) / seg) if seg > 1e-9 else 0
            out.append((m[i][0] + (m[min(i + 1, len(m) - 1)][0] - m[i][0]) * t, m[i][1] + (m[min(i + 1, len(m) - 1)][1] - m[i][1]) * t))
        return out
    for c in sorted(used):
        f, X, Y, pts = net[c], 0, 0, []
        for i in range(0, len(f), 2):
            X, Y = (f[i], f[i + 1]) if i == 0 else (X + f[i], Y + f[i + 1])
            pts.append((X, Y))
        kx = kxb(pts[0][1] / 1e5)
        tile_of[c] = (math.floor(pts[0][0] / 1e5 / FAR), math.floor(pts[0][1] / 1e5 / FAR))
        # (in metres from the tile's corner)
        ox, oy = tile_of[c][0] * FAR * 1e5, tile_of[c][1] * FAR * 1e5
        mm = [((x - ox) / 1e5 * kx, (y - oy) / 1e5 * KY) for x, y in pts]
        L = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(mm, mm[1:]))
        pr = probe(mm, L)
        same = None
        for end, sign in ((pr[0], 1), (pr[-1], -1)):
            gx, gy = int(end[0] // 200), int(end[1] // 200)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for o, oL, opr in firsts.get((tile_of[c], gx + dx, gy + dy), ()):
                        q2 = opr if sign > 0 else opr[::-1]
                        if abs(oL - L) < 0.02 * L + 50 and all(math.hypot(a[0] - b[0], a[1] - b[1]) < 120 for a, b in zip(pr, q2)):
                            same = sign * (o + 1)
                            break
                    if same:
                        break
                if same:
                    break
            if same:
                break
        if same:
            coarse.setdefault(tile_of[c], []).append((c, same))
            alias += 1
            continue
        firsts.setdefault((tile_of[c], int(pr[0][0] // 200), int(pr[0][1] // 200)), []).append((c, L, pr))
        keep = rdp([((x - pts[0][0]) / 1e5 * kx, (y - pts[0][1]) / 1e5 * KY) for x, y in pts], EPS_FAR)
        q, px, py = [], 0, 0
        for i, k in enumerate(keep):
            Xq, Yq = round(pts[k][0] / 10), round(pts[k][1] / 10)
            q += [Xq, Yq] if i == 0 else [Xq - px, Yq - py]
            px, py = Xq, Yq
        cpts += len(keep)
        coarse.setdefault(tile_of[c], []).append((c, q))
    for p in out:
        if p["cat"] in LONG:
            p["fk"] = sorted({tile_of[abs(p["ch"][i] + k * (1 if p["ch"][i + 1] > 0 else -1)) - 1] for i in range(0, len(p["ch"]), 2) for k in range(abs(p["ch"][i + 1]))})
    print(len(used), "long-distance stretches, coarse", cpts, "points,", alias, "kept as another one along the same line", flush=True)

    def pack(pats):
        st, sidx, res, nk, fk = [], {}, [], set(), set()
        for p in pats:
            si = []
            for sid in p["sids"]:
                name, x, y = stops[sid][:3]
                k = (nice(name), round(x, 4), round(y, 4))
                if k not in sidx:
                    sidx[k] = len(st)
                    st.append([k[0], round(x, 5), round(y, 5)])
                si.append(sidx[k])
            nk.update(p["nk"])
            fk.update(p.get("fk", ()))
            extra = {"lo": p["lo"]} if p.get("lo") else {}
            # (per trip, in the order of t, 0 for none: the second number, the one it runs coupled behind, the card's
            # words on its portions; only where a trip of the pattern has one)
            for f in ("al", "cp", "pt"):
                if any(p.get(f) or ()):
                    extra[f] = p[f]
            # (its sources, by their place in the index's list, when not the first alone; keeps right: "kr")
            srcs = sorted({src_of[f] for f in p["feeds"]})
            if srcs != [0]:
                extra["src"] = srcs
            if side_of[p["feed"]] == "right":
                extra["kr"] = 1
            if p.get("rs") and p["rs"] != p["lab"]:
                extra["rs"] = p["rs"]
            res.append({**extra, "id": p["id"], "l": p["lab"], "c": p["cat"], "d": p["head"], "s": si, "o": p["o"], "w": p["w"], "ch": p["ch"], "sc": p["sc"], "t": p["t"], "n": p["n"], **({"x": 1} if p["diesel"] else {}), **({"e": 1} if p["beyond"] else {})})
        return {"stops": st, "pats": res, "nk": ["%d_%d" % c for c in sorted(nk)], **({"fk": ["%d_%d" % c for c in sorted(fk)]} if fk else {})}

    for sub in ("r", "l", "n", "f"):
        os.makedirs(os.path.join(out_dir, sub), exist_ok=True)
    # (a long-distance train in one file only, its home tile's, where the middle of its box lies; via: per tile the
    # home tiles of the trains whose boxes reach into it, so a view loads each of its trains once)
    reg, far, via = {}, {}, {}
    for p in out:
        w_, s_, e_, n_ = p["box"]
        if p["cat"] in LONG:
            home = (math.floor((w_ + e_) / 2 / FAR), math.floor((s_ + n_) / 2 / FAR))
            far.setdefault(home, []).append(p)
            for cx in range(math.floor(w_ / FAR), math.floor(e_ / FAR) + 1):
                for cy in range(math.floor(s_ / FAR), math.floor(n_ / FAR) + 1):
                    via.setdefault("%d_%d" % (cx, cy), set()).add(home)
            continue
        b = shift_box.get(p["feed"]) if len(p["feeds"]) == 1 else None
        bw, bs, be, bn = b if b else (-1e9, -1e9, 1e9, 1e9)
        for cx in range(math.floor(max(w_, bw - 1) / CELL), math.floor(min(e_, be + 1) / CELL) + 1):
            for cy in range(math.floor(max(s_, bs - 1) / CELL), math.floor(min(n_, bn + 1) / CELL) + 1):
                reg.setdefault((cx, cy), []).append(p)
    sizes = {}

    def write(path, obj):
        body = json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode()
        open(path, "wb").write(body)
        sizes[os.path.relpath(path, out_dir)] = (len(body), len(gzip.compress(body, 9)))

    # the stretches by region: n/<x>_<y>.json {a: the first one's number (from 1), c: [...], u: {its index in c: tunnels}}
    chunks, first_of = {}, {}
    for c, cc in enumerate(chunk_cells):
        chunks.setdefault(cc, []).append(c)
    for cc, cs in sorted(chunks.items()):
        a = cs[0]
        assert cs == list(range(a, a + len(cs)))
        first_of["%d_%d" % cc] = [a + 1, len(cs)]
        write(os.path.join(out_dir, "n", "%d_%d.json" % cc), {"a": a + 1, "c": [net[c] for c in cs], "u": {str(c - a): tun[c] for c in cs if c in tun}})
    # the coarse stretches: f/<x>_<y>.json {i: their numbers as runs [first, how many, ...], q: 10 (the points in
    # 1e-4 degrees, the first whole, the rest as differences), c: [...], u: {index in c: tunnels, as in n/}}
    for (fx, fy), lst in sorted(coarse.items()):
        runs = []
        for c, _ in lst:
            if runs and runs[-2] + runs[-1] == c + 1:
                runs[-1] += 1
            else:
                runs += [c + 1, 1]
        write(os.path.join(out_dir, "f", f"{fx}_{fy}.json"), {"i": runs, "q": 10, "c": [q for _, q in lst], "u": {str(i): tun[c] for i, (c, _) in enumerate(lst) if c in tun}})
    for (cx, cy), pats in sorted(far.items()):
        write(os.path.join(out_dir, "l", f"{cx}_{cy}.json"), pack(pats))
    for (cx, cy), pats in sorted(reg.items()):
        write(os.path.join(out_dir, "r", f"{cx}_{cy}.json"), pack(pats))
    sources = []
    for f in feeds:
        c = f["conf"]
        sources.append({"id": f["id"], "credit": c["credit"], "licence": c["licence"], "licence_url": c["licence_url"], "source": c["source"],
                        "from": f["first"].strftime("%Y%m%d"), "to": f["last"].strftime("%Y%m%d"), "week": f["monday"].strftime("%Y%m%d")})
    index = {"v": 2, "cell": CELL, "far": FAR, "cells": [[cx, cy] for cx, cy in sorted(reg)], "fars": [[cx, cy] for cx, cy in sorted(far)],
             "chunks": first_of, "patterns": len(out), "sources": sources, "coarse": 1,
             "via": {k: [list(h) for h in sorted(v)] for k, v in sorted(via.items())},
             # (the whole: from the earliest feed's first day to the latest's last)
             "from": min(s["from"] for s in sources), "to": max(s["to"] for s in sources)}
    write(os.path.join(out_dir, "index.json"), index)
    # the licences, beside the data (docs/trains-europe.md): each feed's, and the courses matched onto OpenStreetMap
    lines = ["Trains by timetable for maps.nenaj.at (tiny maps), built by scripts/rail.py from these timetables:", ""]
    for f in feeds:
        c = f["conf"]
        lines.append(f"- {c['credit']}: {c['source']} ({c['licence']}, {c['licence_url']}), timetable {f['first']} to {f['last']}")
    if any(f["conf"]["shapes"] == "match" for f in feeds):
        lines += ["", "The courses of the timetables without their own (" + ", ".join(f["conf"]["credit"] for f in feeds if f["conf"]["shapes"] == "match")
                  + ") are matched onto OpenStreetMap's railways (pfaedle): (c) OpenStreetMap contributors, ODbL 1.0,",
                  "https://www.openstreetmap.org/copyright. These files, a database derived from OpenStreetMap, are available under the ODbL 1.0."]
    if any(f["conf"].get("share") for f in feeds):
        lines += ["", "Built from timetables whose licence asks to share alike (" + ", ".join(f"{f['conf']['credit']}, {f['conf']['licence']}" for f in feeds if f["conf"].get("share"))
                  + "): these files are available under the same licence."]
    open(os.path.join(out_dir, "SOURCES.txt"), "w").write("\n".join(lines) + "\n")
    raw = sum(a for a, _ in sizes.values())
    gz = sum(b for _, b in sizes.values())
    print(f"{len(sizes)} files, {raw / 1e6:.2f} MB, {gz / 1e6:.2f} MB gzipped")
    for k, (a, b) in sorted(sizes.items(), key=lambda kv: -kv[1][1])[:6]:
        print(f"  {k}: {a / 1e3:.0f} KB, {b / 1e3:.0f} KB gzipped")


if __name__ == "__main__":
    main()
