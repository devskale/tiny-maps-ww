#!/usr/bin/env python3
"""Austria's trains by timetable: the ÖBB GTFS feed (data.oebb.at, "GTFS Fahrplan", CC BY 4.0, ÖBB-Personenverkehr AG)
cut down to what the map draws, in small files per region, so a phone only loads the trains around what it shows.

usage: rail.py GTFS_ZIP [WEEK_MONDAY YYYYMMDD]
Reads the feed (its files at the top of the zip or in one folder inside it, as the 2026 file has them), keeps the
trains (route_type 2; the rail replacement buses of route_type 3 are left out) and writes:
  site/data/rail/index.json   {from, to: the feed's first and last day (YYYYMMDD), week: the reference week's Monday,
                               cell: the size of a region in degrees, cells: [[cx, cy], ...] the regions with trains,
                               long: the regions' file of the long-distance trains, credit}
  site/data/rail/r/<cx>_<cy>.json  the regional trains (S-Bahn, R, REX, CJX, ...) running through that region
  site/data/rail/long.json    the long-distance trains (Railjet, Nightjet, IC, EC, ICE, D, EN, IR): few patterns
                               across the whole country, one file, loaded with the first region
Each file: {stops: [[name, lon, lat], ...], pats: [pattern, ...]} with a pattern as
  id: its number, the same in every file of one build (a trip's key on the map is made from it, see site/rail.mjs)
  l: the line as signed (S45, REX 51, RJX, NJ), c: the train category (S, REX, RJX, NJ ...), d: where it goes (the
  headsign: a trip that leaves Austria is cut one stop beyond the border, and goes on past it)
  s: [stop, ...] (indexes into stops), o: [seconds after the first stop's departure, per stop: the departure],
  w: [seconds it stands at each stop: departure minus arrival], g: its course as [lon, lat] * 1e6, the first point
  whole and the rest as differences, gi: [the course's point at each stop], u: [[from point, to point], ...] where it
  runs in a tunnel (OpenStreetMap's railway tunnels, data/rail/tunnels.osm.json when it is there, see fetch_rail.py),
  t: [[first departure in seconds of the day, weekday mask (bit 0 Monday)], ...] sorted, n: [train number per trip, in
  the order of t], x: 1 a diesel train, e: 1 a train that goes on beyond its last stop here (abroad); per trip in the
  order of t, only where one of the pattern has them, 0 for none (see coupled): al: its second number, cp: the trips
  it runs coupled behind, pt: the card's words on its portions
The reference week is the given Monday, else the first one from today whose seven days lie in the feed and hold no
Austrian public holiday, else the last such one before today. The map shows trains only on the days between from and
to (site/rail.mjs): after the feed's last day none, with a quiet note, until the next year's feed is built."""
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

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "site", "data", "rail")
# Austria's box: a trip is kept from the stop before it enters this box to the stop after it leaves it (the corridor
# through Bavaria between Salzburg and Kufstein lies inside it too, as the ÖBB trains run it)
W, S, E, N = 9.45, 46.35, 17.2, 49.05
QS = 1e6   # (the courses' points as integers, to match the same point in two courses)
EPS = float(os.environ.get("RAIL_EPS", "2.5"))   # metres a course may stray when simplified
CELL = 1.0   # the regions: one degree each way (about 75 by 111 km)
LONG = {"RJ", "RJX", "NJ", "EN", "EC", "IC", "ICE", "D", "IR", "ECB", "TGV", "FR", "EuroNight"}
KX = 111320 * math.cos(math.radians(47.6))
KY = 110540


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


def holidays(y):
    """Austria's public holidays in a year (the timetable runs a Sunday's trains on them)."""
    e = easter(y)
    fixed = [(1, 1), (1, 6), (5, 1), (8, 15), (10, 26), (11, 1), (12, 8), (12, 25), (12, 26)]
    return {dt.date(y, m, d) for m, d in fixed} | {e + dt.timedelta(days=n) for n in (1, 39, 50, 60)}


def pick_week(first, last, today):
    """The first Monday from today whose week lies inside the feed and holds no holiday; else the last before."""
    ok = lambda mon: first <= mon and mon + dt.timedelta(days=6) <= last and not any(
        (mon + dt.timedelta(days=i)) in holidays((mon + dt.timedelta(days=i)).year) for i in range(7))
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
    return n or name.strip()


def label(cat, route_short):
    """The line as signed: an S-Bahn line as S45, a regional line as REX 51 or R 52 or CJX 9, a long-distance train by
    its category (RJX, NJ, IC): their lines in the feed (A11, D16) are the operator's own numbers, not on any sign."""
    m = re.match(r"^(S|R|REX|CJX)(\d+)$", route_short or "")
    if m and (cat == m.group(1) or cat in ("S", "R", "REX", "CJX", "RB", "SP", "ER", "OS", "RR")):
        return m.group(1) + m.group(2) if m.group(1) == "S" else m.group(1) + " " + m.group(2)
    return cat or "Zug"


def platforms(out, stops):
    """No two trains at one platform track at the same time. The timetable names each train's platform (its stop's
    own point; the course runs through it). Several such points of a station can lie on one track (one long platform
    in sectors, a platform's two ends): points less than 3.5 m apart across the track and 400 m along it are one
    track. Where two trains going opposite ways would stand on one track at the same time and so near along it that
    they would touch (a long-distance train taken as 210 m, any other as 150 m), the later one (by its time, then its
    number) moves to the nearest track of the same station that is free then, or with none free, to a track of its
    own 5 m beside the station's outermost. Trains going the same way may share a track: the one behind stops short of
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
            lats = [c[0] for c in cands.values()] + [0]
            n = 1
            while any(meets(r, 0, s, a3, ways=False) for s, a3 in taken.get(("beside", t, n), [])):
                n += 1
            pick = (max(lats) + 5 * n, ("beside", t, n), 0)
        taken.setdefault(pick[1], []).append((r, pick[2]))
        moved.setdefault((r[3], r[4]), {})[r[5]] = round(pick[0], 1)
    print(len(moved), "trips moved to another track at", sum(len(v) for v in moved.values()), "stops", flush=True)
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
    idx = {}
    for u in at:
        f = tinfo[u]["full"]
        for k in range(len(f) - 1):
            idx.setdefault((f[k][0], f[k][3] // 60), []).append((u, k))
    runs = {}
    for (par, mnt), lst in idx.items():
        cands = lst + idx.get((par, mnt + 1), [])
        for ua, ka in lst:
            for ub, kb in cands:
                if ua == ub or (ua, ub) in runs or (ub, ua) in runs or not (mask(ua) & mask(ub)):
                    continue
                A, B = tinfo[ua]["full"], tinfo[ub]["full"]
                if abs(A[ka][3] - B[kb][3]) > TOL or A[ka + 1][0] != B[kb + 1][0] or abs(A[ka + 1][2] - B[kb + 1][2]) > TOL:
                    continue
                a0, b0 = ka, kb
                while a0 > 0 and b0 > 0 and A[a0 - 1][0] == B[b0 - 1][0] and abs(A[a0 - 1][3] - B[b0 - 1][3]) <= TOL and abs(A[a0][2] - B[b0][2]) <= TOL:
                    a0 -= 1
                    b0 -= 1
                a1, b1 = ka + 1, kb + 1
                while a1 + 1 < len(A) and b1 + 1 < len(B) and A[a1 + 1][0] == B[b1 + 1][0] and abs(A[a1 + 1][2] - B[b1 + 1][2]) <= TOL and abs(A[a1][3] - B[b1][3]) <= TOL:
                    a1 += 1
                    b1 += 1
                plat = all(A[a0 + i][1] == B[b0 + i][1] for i in range(a1 - a0 + 1))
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


def main():
    args = sys.argv[1:]
    zpath = args[0]
    z = zipfile.ZipFile(zpath)
    names = z.namelist()
    prefix = next((n[: -len("trips.txt")] for n in names if n.endswith("trips.txt")), "")
    print("feed:", zpath, "folder:", repr(prefix), flush=True)

    # the feed's days
    cal = list(rows(z, prefix, "calendar.txt")) if prefix + "calendar.txt" in names else []
    first = min(dt.datetime.strptime(r["start_date"], "%Y%m%d").date() for r in cal)
    last = max(dt.datetime.strptime(r["end_date"], "%Y%m%d").date() for r in cal)
    monday = dt.datetime.strptime(args[1], "%Y%m%d").date() if len(args) > 1 else pick_week(first, last, dt.date.today())
    week = [monday + dt.timedelta(days=i) for i in range(7)]
    print("feed runs", first, "to", last, "- reference week from", monday, flush=True)
    mask = {}
    for r in cal:
        m = 0
        for d in week:
            ds = d.strftime("%Y%m%d")
            if r["start_date"] <= ds <= r["end_date"] and r[d.strftime("%A").lower()] == "1":
                m |= 1 << d.weekday()
        mask[r["service_id"]] = m
    days = {d.strftime("%Y%m%d"): d.weekday() for d in week}
    for r in rows(z, prefix, "calendar_dates.txt"):
        i = days.get(r["date"])
        if i is None:
            continue
        m = mask.get(r["service_id"], 0)
        mask[r["service_id"]] = m | (1 << i) if r["exception_type"] == "1" else m & ~(1 << i)

    stops = {}
    for r in rows(z, prefix, "stops.txt"):
        stops[r["stop_id"]] = (r["stop_name"], float(r["stop_lon"]), float(r["stop_lat"]), r.get("parent_station") or r["stop_id"])
    routes = {r["route_id"]: r for r in rows(z, prefix, "routes.txt") if r["route_type"] in ("2",) or 100 <= int(r["route_type"]) < 200}
    trips = {}
    for r in rows(z, prefix, "trips.txt"):
        m = mask.get(r["service_id"], 0)
        if m and r["route_id"] in routes:
            tsn = (r.get("trip_short_name") or "").split()
            cat = tsn[0] if tsn else ""
            num = tsn[1] if len(tsn) > 1 else ""
            trips[r["trip_id"]] = (r["route_id"], m, r.get("shape_id", ""), cat, num, r.get("trip_headsign") or "", r.get("block_id") or "")
    print(len(stops), "stops,", len(routes), "train routes,", len(trips), "trips in the week", flush=True)

    inside = lambda sid: W <= stops[sid][1] <= E and S <= stops[sid][2] <= N
    patterns, shapes_needed, tinfo = {}, set(), {}

    def flush(tid, seq):
        if tid not in trips or len(seq) < 2:
            return
        seq.sort()
        ids = [x[1] for x in seq]
        ins = [k for k, i in enumerate(ids) if i in stops and inside(i)]
        if not ins:
            return
        a, b = max(0, ins[0] - 1), min(len(ids) - 1, ins[-1] + 1)
        part = seq[a: b + 1]
        if len(part) < 2:
            return
        rid, m, shape, cat, num, head, block = trips[tid]
        lab = label(cat, routes[rid]["route_short_name"])
        # (by the platforms the timetable gives, not only the stations: a train stands at its own platform)
        key = (lab, cat, nice(head), tuple(x[1] for x in part))
        t0 = part[0][3]
        # (each trip whole, abroad too, for the coupled trains below: its stops, times, where it is cut)
        uid = (key, t0, num)
        if uid in tinfo:
            tinfo[uid]["m"] |= m
        else:
            tinfo[uid] = {"m": m, "full": [(stops[x[1]][3], x[1], x[2], x[3]) for x in seq if x[1] in stops], "a": a - sum(1 for x in seq[:a] if x[1] not in stops),
                          "n": len(part), "block": block, "lab": lab, "cat": cat, "num": num, "head": nice(head)}
        p = patterns.setdefault(key, {"trips": {}, "offs": [], "dwell": [], "shape": shape, "dists": None, "sids": [x[1] for x in part]})
        # (a trip that goes on past its last kept stop, abroad: it does not end there, see "e")
        p["beyond"] = p.get("beyond", False) or b < len(ids) - 1
        # (the same train twice on one day, the feed lists some twice: one trip, its days together)
        k2 = (t0, num)
        p["trips"][k2] = p["trips"].get(k2, 0) | m
        p["offs"].append([x[3] - t0 for x in part])
        p["dwell"].append([max(0, x[3] - x[2]) for x in part])
        if p["dists"] is None and shape and all(x[4] is not None for x in part):
            p["dists"] = [x[4] for x in part]
            p["shape"] = shape
            shapes_needed.add(shape)

    cur, seq = None, []
    for r in rows(z, prefix, "stop_times.txt"):
        tid = r["trip_id"]
        if tid != cur:
            if cur is not None:
                flush(cur, seq)
            cur, seq = tid, []
        if tid in trips:
            arr = secs(r["arrival_time"] or r["departure_time"])
            dep = secs(r["departure_time"] or r["arrival_time"])
            sd = r.get("shape_dist_traveled")
            seq.append((int(r["stop_sequence"]), r["stop_id"], arr, dep, float(sd) if sd not in (None, "") else None))
    if cur is not None:
        flush(cur, seq)
    print(len(patterns), "patterns,", len(shapes_needed), "courses needed", flush=True)

    shapes = {}
    for r in rows(z, prefix, "shapes.txt"):
        sid = r["shape_id"]
        if sid in shapes_needed:
            sd = r.get("shape_dist_traveled")
            shapes.setdefault(sid, []).append((int(r["shape_pt_sequence"]), float(r["shape_pt_lon"]), float(r["shape_pt_lat"]), float(sd) if sd else None))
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
        for ax, ay, bx, by in grid.get((int(x / TC), int(y / TC)), ()):
            dx, dy = (bx - ax) * KX, (by - ay) * KY
            px, py = (x - ax) * KX, (y - ay) * KY
            l2 = dx * dx + dy * dy
            t = max(0.0, min(1.0, (px * dx + py * dy) / l2)) if l2 else 0.0
            if math.hypot(px - dx * t, py - dy * t) < within:
                return True
        return False

    tgrid, dgrid = grid_of("tunnels.osm.json"), grid_of("diesel.osm.json")
    in_tunnel = lambda x, y: near(tgrid, x, y, 12)

    # Every course of the feed is routed on one network of tracks: of its ten million points about 200,000 differ. So
    # the courses are kept once, as the network's stretches between junctions (and stations, and where a course
    # begins or ends: every stop sits where one stretch ends), each simplified once (Douglas-Peucker, EPS), and a
    # pattern is the list of the stretches it runs along. The stretches are one file (net.json, loaded with the first
    # trains), the patterns small files per region.
    Q = lambda x, y: (round(x * QS), round(y * QS))
    courses = []   # per pattern: its points (as integer keys) and the index of each stop among them
    for key, p in patterns.items():
        sids = p["sids"]
        sh = shapes.get(p["shape"])
        line = None
        if sh and p["dists"]:
            d0, d1 = p["dists"][0], p["dists"][-1]
            pts = [(x, y, d) for _, x, y, d in sh if d is not None and d0 - 1 <= d <= d1 + 1]
            if len(pts) >= 2:
                line, dists = pts, p["dists"]
        if line is None:
            # no course: straight from stop to stop
            line = [(stops[s][1], stops[s][2], i) for i, s in enumerate(sids)]
            dists = list(range(len(sids)))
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
    # (the stretches end at stations: every point where some pattern stops, and where a course begins or ends. Two
    # courses between the same two stations are one stretch; the feed's courses also share most of their points
    # elsewhere, but not all: one may have a point the other skips, so between stations the tracks cannot be told
    # apart from a fork)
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
            a, b = nodes[max(0, i - 1)], nodes[min(len(nodes) - 1, i + 1)]
            dx, dy = (b[0] - a[0]) / QS * KX, (b[1] - a[1]) / QS * KY
            ln = math.hypot(dx, dy) or 1
            pts.append((nodes[i][0] / QS * KX, nodes[i][1] / QS * KY))
            dirs.append((dx / ln, dy / ln))
        out.append({"lab": lab, "cat": cat, "head": head, "sids": p["sids"], "beyond": p.get("beyond", False), "o": offs, "w": dwell, "ch": refs, "sc": sc, "pts": pts, "dirs": dirs,
                    "box": (min(xs), min(ys), max(xs), max(ys)),
                    "t": [[t0, m] for t0, m, _ in trips_sorted], "n": [num for _, _, num in trips_sorted],
                    "uid": [(key, t0, num) for t0, _, num in trips_sorted], "al": [0] * len(trips_sorted)})
    couples = coupled(out, tinfo, stops)
    out = platforms(out, stops)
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
    # negative count: the numbers going down, a line run the other way)
    order, new = [], {}
    for p in sorted(out, key=lambda p: -len(p["ch"])):
        for r in p["ch"]:
            c = abs(r) - 1
            if c not in new:
                new[c] = (len(order), 1 if r > 0 else -1)
                order.append(c)
    chains = [chains[c] if new[c][1] > 0 else chains[c][::-1] for c in order]
    for p in out:
        refs = [(new[abs(r) - 1][0] + 1) * (1 if (r > 0) == (new[abs(r) - 1][1] > 0) else -1) for r in p["ch"]]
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
        m = [((x - x0) / QS * KX, (y - y0) / QS * KY) for x, y in piece]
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
                cum.append(cum[-1] + math.hypot((bx - ax) * KX, (by - ay) * KY))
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
                L = math.hypot((bx - ax) * KX, (by - ay) * KY)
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

    def pack(pats):
        st, sidx, res = [], {}, []
        for p in pats:
            si = []
            for sid in p["sids"]:
                name, x, y, _ = stops[sid]
                k = (nice(name), round(x, 4), round(y, 4))
                if k not in sidx:
                    sidx[k] = len(st)
                    st.append([k[0], round(x, 5), round(y, 5)])
                si.append(sidx[k])
            extra = {"lo": p["lo"]} if p.get("lo") else {}
            # (per trip, in the order of t, 0 for none: the second number, the one it runs coupled behind, the card's
            # words on its portions; only where a trip of the pattern has one)
            for f in ("al", "cp", "pt"):
                if any(p.get(f) or ()):
                    extra[f] = p[f]
            res.append({**extra, "id": p["id"], "l": p["lab"], "c": p["cat"], "d": p["head"], "s": si, "o": p["o"], "w": p["w"], "ch": p["ch"], "sc": p["sc"], "t": p["t"], "n": p["n"], **({"x": 1} if p["diesel"] else {}), **({"e": 1} if p["beyond"] else {})})
        return {"stops": st, "pats": res}

    os.makedirs(os.path.join(OUT, "r"), exist_ok=True)
    long_pats = [p for p in out if p["cat"] in LONG]
    reg = {}
    for p in out:
        if p["cat"] in LONG:
            continue
        w_, s_, e_, n_ = p["box"]
        for cx in range(math.floor(max(w_, W - 1) / CELL), math.floor(min(e_, E + 1) / CELL) + 1):
            for cy in range(math.floor(max(s_, S - 1) / CELL), math.floor(min(n_, N + 1) / CELL) + 1):
                reg.setdefault((cx, cy), []).append(p)
    sizes = {}

    def write(path, obj):
        body = json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode()
        open(path, "wb").write(body)
        sizes[os.path.relpath(path, OUT)] = (len(body), len(gzip.compress(body, 9)))

    write(os.path.join(OUT, "net.json"), {"c": net, "u": {str(k): v for k, v in tun.items()}})
    write(os.path.join(OUT, "long.json"), pack(long_pats))
    for (cx, cy), pats in sorted(reg.items()):
        write(os.path.join(OUT, "r", f"{cx}_{cy}.json"), pack(pats))
    index = {"from": first.strftime("%Y%m%d"), "to": last.strftime("%Y%m%d"), "week": monday.strftime("%Y%m%d"), "cell": CELL,
             "cells": [[cx, cy] for cx, cy in sorted(reg)], "patterns": len(out),
             "credit": "ÖBB-Personenverkehr AG", "licence": "CC BY 4.0", "source": "https://data.oebb.at/de/datensaetze~soll-fahrplan-gtfs~"}
    write(os.path.join(OUT, "index.json"), index)
    raw = sum(a for a, _ in sizes.values())
    gz = sum(b for _, b in sizes.values())
    print(f"{len(sizes)} files, {raw / 1e6:.2f} MB, {gz / 1e6:.2f} MB gzipped")
    for k, (a, b) in sorted(sizes.items(), key=lambda kv: -kv[1][1])[:6]:
        print(f"  {k}: {a / 1e3:.0f} KB, {b / 1e3:.0f} KB gzipped")


if __name__ == "__main__":
    main()
