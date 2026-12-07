#!/usr/bin/env python3
"""OpenStreetMap's railway tracks for the trains' build (scripts/rail.py), from a GeoJSON-lines export of the railway
ways (osmium export, see scripts/fetch_rail.py):

  rail_osm.py extract TRACKS.geojsonseq W S E N OUTDIR
      writes OUTDIR/tunnels.osm.json and OUTDIR/diesel.osm.json (the railway tunnels, and the lines without overhead
      wire, in Overpass's form as rail.py reads them) and OUTDIR/tracks.json (every running track in the box, its
      points to 1e-5 degrees, for the platforms below)

offsets(tracks.json, patterns, stops), from rail.py: per stop point of the trains, the other tracks beside it (metres
to its left, measured across the way the course runs there, within 40 m and running alongside, the stop's own track
left out): the tracks a train moved off its own goes to (rail.py platforms), so it stands on a real one.

  rail_osm.py stations TRACKS.geojsonseq PLATFORMS.geojsonseq OUT.json
      the numbered tracks beside a platform ("Gleis 7": railway:track_ref on the track, railway=platform beside it,
      from an osmium export of the platforms, see scripts/rail_europe.py): per track, where a train stands on it

  rail_osm.py assign GTFS_FOLDER station_tracks.json
      see assign: before a feed without platforms is matched onto the railways (scripts/rail_europe.py), at the big
      stations each train is given a track of its own while it stands there, so pfaedle routes it into that track"""
import csv, datetime as dt, json, math, os, sys

KY = 110540


def kxb(lat):
    return 111320 * math.cos(math.radians(47.6 + 4 * round((lat - 47.6) / 4)))


def extract(src, W, S, E, N, out):
    os.makedirs(out, exist_ok=True)
    tun, dsl, trk = [], [], []
    inside = lambda c: W <= c[0] <= E and S <= c[1] <= N
    with open(src, encoding="utf-8") as f:
        for line in f:
            line = line.lstrip("\x1e").strip()
            if not line:
                continue
            g = json.loads(line)
            coords = g["geometry"]["coordinates"]
            if not any(inside(c) for c in coords):
                continue
            p = g["properties"]
            geom = [{"lat": round(c[1], 6), "lon": round(c[0], 6)} for c in coords]
            if p.get("tunnel") in ("yes", "building_passage", "culvert"):
                tun.append({"type": "way", "geometry": geom})
            if p.get("railway") == "rail" and p.get("electrified") == "no" and not any(x in (p.get("usage") or "") for x in ("industrial", "military", "tourism")) and not p.get("service"):
                dsl.append({"type": "way", "geometry": geom})
            # (running and station tracks: not yards, sidings for parking, spurs to works or crossovers)
            if p.get("service") in (None, "siding") and p.get("usage") not in ("industrial", "military"):
                trk.append([v for c in coords for v in (round(c[0] * 1e5), round(c[1] * 1e5))])
    json.dump({"elements": tun}, open(os.path.join(out, "tunnels.osm.json"), "w"), separators=(",", ":"))
    json.dump({"elements": dsl}, open(os.path.join(out, "diesel.osm.json"), "w"), separators=(",", ":"))
    json.dump(trk, open(os.path.join(out, "tracks.json"), "w"), separators=(",", ":"))
    print(len(tun), "tunnels,", len(dsl), "lines without wire,", len(trk), "tracks", flush=True)


def offsets(path, out, stops):
    """{stop point key: [metres to the left, ...]} for rail.py platforms (its points: (round(x), round(y)) in metres)."""
    C = 0.003   # (the grid: about 300 m)
    want = {}
    for p in out:
        for k in range(len(p["pts"])):
            x, y = p["pts"][k]
            key = (round(x), round(y))
            if key in want:
                continue
            lat = y / KY
            lon = x / kxb(lat)
            want[key] = (lon, lat, p["dirs"][k])
    cells = {}
    for key, (lon, lat, d) in want.items():
        cells.setdefault((int(lon / C), int(lat / C)), []).append(key)
    segs = {}
    for t in json.load(open(path)):
        pts = [(t[i] / 1e5, t[i + 1] / 1e5) for i in range(0, len(t), 2)]
        for a, b in zip(pts, pts[1:]):
            for gx in range(int(min(a[0], b[0]) / C), int(max(a[0], b[0]) / C) + 1):
                for gy in range(int(min(a[1], b[1]) / C), int(max(a[1], b[1]) / C) + 1):
                    if (gx, gy) in cells:
                        segs.setdefault((gx, gy), []).append((a, b))
    res = {}
    for key, (lon, lat, (dx, dy)) in want.items():
        kx = kxb(lat)
        found = []
        seen = set()
        for gx in (int(lon / C) - 1, int(lon / C), int(lon / C) + 1):
            for gy in (int(lat / C) - 1, int(lat / C), int(lat / C) + 1):
                for a, b in segs.get((gx, gy), ()):
                    if (a, b) in seen:
                        continue
                    seen.add((a, b))
                    ax, ay = (a[0] - lon) * kx, (a[1] - lat) * KY
                    bx, by = (b[0] - lon) * kx, (b[1] - lat) * KY
                    sx, sy = bx - ax, by - ay
                    L = math.hypot(sx, sy)
                    if L < 1 or abs((sx * dx + sy * dy) / L) < 0.94:
                        continue   # (not alongside)
                    # (where the line across the stop meets it: along the course 0)
                    den = sx * dx + sy * dy
                    t = -(ax * dx + ay * dy) / den
                    if not 0 <= t <= 1:
                        continue
                    px, py = ax + sx * t, ay + sy * t
                    off = dx * py - dy * px
                    if 3.2 < abs(off) <= 40:
                        found.append(off)
        found.sort()
        merged = []
        for o in found:
            if not merged or o - merged[-1] > 3.6:
                merged.append(o)
        if merged:
            res[key] = [round(o, 1) for o in merged]
    print(len(res), "of", len(want), "stop points with tracks beside them from OpenStreetMap", flush=True)
    return res


def _segs_grid(segs, C):
    grid = {}
    for a, b in segs:
        for gx in range(int(math.floor(min(a[0], b[0]) / C)), int(math.floor(max(a[0], b[0]) / C)) + 1):
            for gy in range(int(math.floor(min(a[1], b[1]) / C)), int(math.floor(max(a[1], b[1]) / C)) + 1):
                grid.setdefault((gx, gy), []).append((a, b))
    return grid


def stations(tracks_src, platforms_src, out_path):
    """OUT.json: [[ref, lon, lat, dx, dy, metres beside the platform, under ground (0/1), third rail (0/1)], ...]: every
    numbered running track where it runs beside a platform (within 12 m of its outline or edge, looked at every 5 m),
    at the middle of its longest such run, with the way it runs there (east, north, unit length)."""
    C = 0.0005
    segs = []
    with open(platforms_src, encoding="utf-8") as f:
        for line in f:
            if '"Point"' in line[:90]:
                continue
            g = json.loads(line.lstrip("\x1e"))
            p = g["properties"]
            if not (p.get("railway") in ("platform", "platform_edge") or (p.get("public_transport") == "platform" and p.get("train") == "yes")):
                continue
            geo = g["geometry"]
            if geo["type"] == "LineString":
                rings = [geo["coordinates"]]
            elif geo["type"] == "Polygon":
                rings = geo["coordinates"]
            elif geo["type"] == "MultiPolygon":
                rings = [r for poly in geo["coordinates"] for r in poly]
            else:
                rings = []
            for r in rings:
                segs += list(zip(r, r[1:]))
    grid = _segs_grid(segs, C)
    print(len(segs), "platform segments", flush=True)

    def near(x, y):
        kx = 111320 * math.cos(math.radians(y))
        best = 1e9
        for gx in (int(math.floor(x / C)) - 1, int(math.floor(x / C)), int(math.floor(x / C)) + 1):
            for gy in (int(math.floor(y / C)) - 1, int(math.floor(y / C)), int(math.floor(y / C)) + 1):
                for a, b in grid.get((gx, gy), ()):
                    ax, ay, bx, by = (a[0] - x) * kx, (a[1] - y) * KY, (b[0] - x) * kx, (b[1] - y) * KY
                    dx, dy = bx - ax, by - ay
                    l2 = dx * dx + dy * dy
                    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / l2)) if l2 else 0.0
                    best = min(best, math.hypot(ax + dx * t, ay + dy * t))
        return best
    res = []
    with open(tracks_src, encoding="utf-8") as f:
        for line in f:
            if "railway:track_ref" not in line:
                continue
            g = json.loads(line.lstrip("\x1e"))
            p = g["properties"]
            ref = (p.get("railway:track_ref") or "").strip()
            if p.get("railway") != "rail" or not ref or ";" in ref or p.get("service") in ("yard", "spur", "crossover"):
                continue
            c = g["geometry"]["coordinates"]
            # (every 5 m along it: beside a platform or not)
            samp = []
            for a, b in zip(c, c[1:]):
                kx = 111320 * math.cos(math.radians(a[1]))
                L = math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * KY)
                n = max(1, int(L / 5))
                for k in range(n):
                    u = k / n
                    samp.append((a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) * kx / (L or 1), (b[1] - a[1]) * KY / (L or 1), L / n))
            best, run = None, []
            for q in samp + [None]:
                if q and near(q[0], q[1]) <= 12:
                    run.append(q)
                    continue
                if run and (not best or sum(r[4] for r in run) > sum(r[4] for r in best)):
                    best = run
                run = []
            if not best:
                continue
            L = sum(r[4] for r in best)
            if L < 40:
                continue
            m = best[len(best) // 2]
            # (under ground: in a tunnel, as Berlin Hbf's lower tracks; Hamburg Hbf's lie below the street, level -1,
            # but under its hall)
            under = p.get("tunnel") == "yes"
            res.append([ref, round(m[0], 6), round(m[1], 6), round(m[2], 3), round(m[3], 3), round(L), int(under), int(p.get("electrified") == "rail")])
    json.dump(res, open(out_path, "w"), separators=(",", ":"))
    print(len(res), "numbered tracks beside a platform", flush=True)
    # the tracks around them, crossovers and yards too (the throats a train takes into its track), each way's points
    # to 1e-7 degrees, OSM's own, so ways meet where they share a node: station_graph.json beside OUT.json
    G = 0.02
    near_st = {(int(math.floor(t[1] / G)), int(math.floor(t[2] / G))) for t in res}
    ways = []
    with open(tracks_src, encoding="utf-8") as f:
        for line in f:
            g = json.loads(line.lstrip("\x1e"))
            p = g["properties"]
            if p.get("railway") != "rail" or p.get("service") == "spur" or p.get("usage") in ("industrial", "military", "test"):
                continue
            c = g["geometry"]["coordinates"]
            if not any((int(math.floor(x / G)) + i, int(math.floor(y / G)) + j) in near_st for x, y in c for i in (-1, 0, 1) for j in (-1, 0, 1)):
                continue
            ways.append([v for x, y in c for v in (round(x * 1e7), round(y * 1e7))])
    json.dump(ways, open(os.path.join(os.path.dirname(out_path), "station_graph.json"), "w"), separators=(",", ":"))
    print(len(ways), "railway ways around them", flush=True)


def assign(folder, tracks_path, graph_path=None, min_tracks=6, radius=500):
    """A feed's stops.txt and stop_times.txt in folder rewritten: at every station with at least min_tracks numbered
    tracks beside platforms (station_tracks.json) within radius metres, each stop of a train there moved to a stop of
    its own on one of them ("<stop_id>~<track>", the station's name, platform_code the track): the one its timetable
    names, else one free while it stands there (from 3 minutes before it leaves its first stop, until 3 minutes after
    it reaches its last, half a minute either side elsewhere; on the same days), first the one its line took in
    the same direction before, then the one nearest the station's own point. A track under ground only for a stop
    whose name says so ("(tief)"), never one with a third rail (the S-Bahn's). With the tracks around the station
    (graph_path, station_graph.json) and the feed's courses (as matched), only a track the train can reach along
    the tracks from its course 900 m before the station and leave for its course 900 m after (Throats.reach), one it
    runs through ahead of one it has to turn back in; with none such, its stop stays as it was. Returns {station name: [stops, on a
    track shared at the time]} for the log."""
    C = 0.01
    grid = {}
    for t in json.load(open(tracks_path)):
        grid.setdefault((int(math.floor(t[1] / C)), int(math.floor(t[2] / C))), []).append(t)
    rd = lambda name: list(csv.DictReader(open(os.path.join(folder, name), encoding="utf-8-sig", newline="")))
    stops = rd("stops.txt")
    by_id = {r["stop_id"]: r for r in stops}

    def cands(r):
        x, y = float(r["stop_lon"]), float(r["stop_lat"])
        kx = 111320 * math.cos(math.radians(y))
        tief = "tief" in r["stop_name"].lower()
        out = {}
        for gx in (int(math.floor(x / C)) - 1, int(math.floor(x / C)), int(math.floor(x / C)) + 1):
            for gy in (int(math.floor(y / C)) - 1, int(math.floor(y / C)), int(math.floor(y / C)) + 1):
                for t in grid.get((gx, gy), ()):
                    d = math.hypot((t[1] - x) * kx, (t[2] - y) * KY)
                    if d > radius or t[7] or bool(t[6]) != tief:
                        continue
                    if t[0] not in out or t[5] > out[t[0]][1][5]:
                        out[t[0]] = (d, t)
        # (one track under two numbers, as Frankfurt's 102 and 102/112 on its two ways: the longer run beside a
        # platform kept, the other dropped where it lies within 2.5 m across)
        keep = {}
        for ref, (d, t) in sorted(out.items(), key=lambda kv: -kv[1][1][5]):
            if not any(abs(((t[1] - u[1]) * kx) * u[4] - ((t[2] - u[2]) * KY) * u[3]) < 2.5 and abs(t[3] * u[3] + t[4] * u[4]) > 0.9 for _, u in keep.values()):
                keep[ref] = (d, t)
        return keep
    cache = {}

    def tracks_of(sid):
        if sid not in cache:
            r = by_id.get(sid)
            cache[sid] = cands(r) if r and r.get("stop_lon") else {}
        return cache[sid]
    # the days each service runs on, as bits from the feed's first day (calendar.txt and calendar_dates.txt): a train
    # listed once per stretch of dates meets only the trains of its own days
    on = {}
    cal = rd("calendar.txt") if os.path.exists(os.path.join(folder, "calendar.txt")) else []
    exc = rd("calendar_dates.txt") if os.path.exists(os.path.join(folder, "calendar_dates.txt")) else []
    ymd = lambda v: dt.date(int(v[:4]), int(v[4:6]), int(v[6:8]))
    day0 = min([ymd(r["start_date"]) for r in cal] + [ymd(r["date"]) for r in exc] or [dt.date.today()])
    wd = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
    for r in cal:
        d, end, m = ymd(r["start_date"]), ymd(r["end_date"]), 0
        while d <= end:
            if r.get(wd[d.weekday()]) == "1":
                m |= 1 << (d - day0).days
            d += dt.timedelta(days=1)
        on[r["service_id"]] = m
    for r in exc:
        bit = 1 << (ymd(r["date"]) - day0).days
        on[r["service_id"]] = (on.get(r["service_id"], 0) | bit) if r["exception_type"] == "1" else (on.get(r["service_id"], 0) & ~bit)
    trips = {r["trip_id"]: (r["route_id"], on.get(r["service_id"]) or -1) for r in rd("trips.txt")}
    st_path = os.path.join(folder, "stop_times.txt")
    with open(st_path, encoding="utf-8-sig", newline="") as f:
        rdr = csv.DictReader(f)
        fields = rdr.fieldnames
        times = list(rdr)

    def sec(v):
        h, m, s = map(int, v.split(":"))
        return h * 3600 + m * 60 + s
    by_trip = {}
    for i, r in enumerate(times):
        by_trip.setdefault(r["trip_id"], []).append(i)
    station = lambda sid: (by_id.get(sid) or {}).get("parent_station") or sid
    # (the courses, for which tracks a train can reach: per trip its course's points and metres along it)
    TH = Throats(graph_path) if graph_path and os.path.exists(graph_path) and os.path.exists(os.path.join(folder, "shapes.txt")) else None
    shapes, shape_of = {}, {r["trip_id"]: r.get("shape_id") for r in rd("trips.txt")}
    if TH:
        for r in csv.DictReader(open(os.path.join(folder, "shapes.txt"), encoding="utf-8-sig", newline="")):
            shapes.setdefault(r["shape_id"], []).append((int(r["shape_pt_sequence"]), float(r["shape_pt_lon"]), float(r["shape_pt_lat"]), float(r["shape_dist_traveled"] or 0)))
        for v in shapes.values():
            v.sort()
    feas_cache, track_seg = {}, {}

    def course_at(sh, d, kx):
        i = 1
        while i < len(sh) - 1 and sh[i][3] < d:
            i += 1
        a, b = sh[i - 1], sh[i]
        u = 0 if b[3] == a[3] else max(0.0, min(1.0, (d - a[3]) / (b[3] - a[3])))
        dx, dy = (b[1] - a[1]) * kx, (b[2] - a[2]) * KY
        L = math.hypot(dx, dy) or 1
        return a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, (dx / L, dy / L)

    def feasible(sid, tr, sh, d0, dprev, dnext):
        """{track: runs through it (else turns back in it)} for the tracks of tr this train can take; None: not known"""
        y = float(by_id[sid]["stop_lat"])
        kx = 111320 * math.cos(math.radians(y))
        s = g = None
        if dprev is not None:
            x0, y0, h = course_at(sh, d0 - min(900, 0.45 * (d0 - dprev)), kx)
            s = TH.snap(x0, y0, h, 8)
            if not s:
                return None
        if dnext is not None:
            x0, y0, h = course_at(sh, d0 + min(900, 0.45 * (dnext - d0)), kx)
            g = TH.snap(x0, y0, h, 8)
            if not g:
                return None
        key = (sid, s and s[:2], g and g[:2])
        if key in feas_cache:
            return feas_cache[key]
        fwd = TH.reach(s, kx) if s else None
        # (backwards from the course after it: the tracks from which that is reached)
        rev = TH.reach((g[1], g[0], g[2]), kx) if g else None
        res = {}
        for ref, (_, t) in tr.items():
            if (t[1], t[2]) not in track_seg:
                ts = TH.snap(t[1], t[2], None, 3)
                track_seg[(t[1], t[2])] = ts and frozenset(ts[:2])
            K = track_seg[(t[1], t[2])]
            ua = fwd.get(K) if K and fwd is not None else None
            ur = rev.get(K) if K and rev is not None else None
            if not K or (fwd is not None and ua is None) or (rev is not None and ur is None):
                continue
            res[ref] = not (ua and ur) or ua[0] * -ur[0] + ua[1] * -ur[1] > 0
        feas_cache[key] = res
        return res
    jobs = []
    for tid, idx in by_trip.items():
        idx.sort(key=lambda i: int(times[i]["stop_sequence"]))
        for k, i in enumerate(idx):
            r = times[i]
            if len(tracks_of(r["stop_id"])) < min_tracks:
                continue
            arr, dep = sec(r["arrival_time"] or r["departure_time"]), sec(r["departure_time"] or r["arrival_time"])
            a, b = (dep - 180, dep + 30) if k == 0 else (arr - 30, arr + 180) if k == len(idx) - 1 else (arr - 30, dep + 30)
            prev = station(times[idx[k - 1]]["stop_id"]) if k else ""
            nxt = station(times[idx[k + 1]]["stop_id"]) if k + 1 < len(idx) else ""
            fz, sh = None, shapes.get(shape_of.get(tid))
            if TH and sh and r.get("shape_dist_traveled"):
                dd = lambda j: float(times[idx[j]]["shape_dist_traveled"] or 0)
                fz = feasible(r["stop_id"], tracks_of(r["stop_id"]), sh, dd(k), dd(k - 1) if k else None, dd(k + 1) if k + 1 < len(idx) else None)
            jobs.append((a, b, i, tid, (trips.get(tid, ("", -1))[0], prev, nxt), arr if k else None, dep if k < len(idx) - 1 else None, fz))
    jobs.sort()
    taken, liked, new_stops, stats = {}, {}, {}, {}
    unreached, left = {}, {}
    for a, b, i, tid, group, arr, dep, fz in jobs:
        r = times[i]
        sid = r["stop_id"]
        tr = tracks_of(sid)
        m = trips.get(tid, ("", -1))[1]
        st = station(sid)
        # (two trips arriving or leaving at the same minute on the same days: the two portions of one train, coupled,
        # on one track, or both left as they were)
        twin = lambda e: (m & e[2]) and ((arr is not None and arr == e[3]) or (dep is not None and dep == e[4]))

        def clash(ref):
            return sum(1 for e in taken.get((st, ref), ()) if a < e[1] and e[0] < b and (m & e[2]) and not twin(e))
        code = (by_id[sid].get("platform_code") or "").strip()
        coupled = next((ref for ref in tr if any(twin(e) for e in taken.get((st, ref), ()))), None)
        if not coupled and fz is not None:
            tr = {ref: v for ref, v in tr.items() if ref in fz}
        if not coupled and (not tr or any(twin(e) for e in left.get(st, ()))):
            unreached[by_id[sid]["stop_name"]] = unreached.get(by_id[sid]["stop_name"], 0) + 1
            left.setdefault(st, []).append((a, b, m, arr, dep))
            continue
        if code in tr:
            pick = code
        elif coupled:
            pick = coupled
        else:
            order = sorted(tr, key=lambda ref: (fz is not None and not fz[ref], liked.get((st, group)) != ref, tr[ref][0]))
            pick = next((ref for ref in order if not clash(ref)), None) or min(order, key=clash)
        n = stats.setdefault(by_id[sid]["stop_name"], [0, 0])
        n[0] += 1
        n[1] += clash(pick) > 0
        taken.setdefault((st, pick), []).append((a, b, m, arr, dep))
        liked[(st, group)] = pick
        t = tr[pick][1]
        nid = f"{sid}~{pick}"
        if nid not in new_stops:
            row = {k: "" for k in stops[0]}
            row.update({"stop_id": nid, "stop_name": by_id[sid]["stop_name"], "stop_lat": str(t[2]), "stop_lon": str(t[1]), "parent_station": station(sid), "platform_code": pick})
            new_stops[nid] = row
        r["stop_id"] = nid
    fields_s = list(stops[0].keys())
    for k in ("parent_station", "platform_code"):
        if k not in fields_s:
            fields_s.append(k)
    with open(os.path.join(folder, "stops.txt"), "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields_s, extrasaction="ignore")
        w.writeheader()
        w.writerows(stops + list(new_stops.values()))
    with open(st_path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(times)
    print(len(jobs), "stops at", len(stats), "big stations given a track of their own;",
          sum(v[1] for v in stats.values()), "on one shared with another at the time;", sum(unreached.values()), "left as they were (no track reached):",
          sorted(unreached.items(), key=lambda kv: -kv[1])[:8], flush=True)
    return stats


class Throats:
    """The tracks around the big stations (station_graph.json, see stations) as a graph, for rail.py: splice puts a
    course onto the track its train was given at a station (assign) along the tracks it would take there, its
    switches and crossovers (no turn sharper than 40 degrees from one piece of track to the next), instead of the
    one the matching took."""
    C = 0.002
    TURN = math.cos(math.radians(40))

    def __init__(self, path):
        self.adj, self.grid = {}, {}
        for w in json.load(open(path)):
            pts = [(w[i], w[i + 1]) for i in range(0, len(w), 2)]
            for a, b in zip(pts, pts[1:]):
                if a == b:
                    continue
                self.adj.setdefault(a, set()).add(b)
                self.adj.setdefault(b, set()).add(a)
                for gx in range(int(math.floor(min(a[0], b[0]) / 1e7 / self.C)), int(math.floor(max(a[0], b[0]) / 1e7 / self.C)) + 1):
                    for gy in range(int(math.floor(min(a[1], b[1]) / 1e7 / self.C)), int(math.floor(max(a[1], b[1]) / 1e7 / self.C)) + 1):
                        self.grid.setdefault((gx, gy), []).append((a, b))
        self.failed, self.why, self.samples = {}, {}, []

    def snap(self, x, y, h, tol):
        """The piece of track nearest a point (degrees) within tol metres, running along h (a unit vector in metres,
        or None for any way): (a, b, the point on it in 1e-7 degrees), a to b the way h runs."""
        kx = 111320 * math.cos(math.radians(y))
        best = None
        cx, cy = int(math.floor(x / self.C)), int(math.floor(y / self.C))
        for gx in (cx - 1, cx, cx + 1):
            for gy in (cy - 1, cy, cy + 1):
                for a, b in self.grid.get((gx, gy), ()):
                    ax, ay = (a[0] / 1e7 - x) * kx, (a[1] / 1e7 - y) * KY
                    bx, by = (b[0] / 1e7 - x) * kx, (b[1] / 1e7 - y) * KY
                    dx, dy = bx - ax, by - ay
                    L = math.hypot(dx, dy)
                    if L < 1e-6:
                        continue
                    if h and abs((dx * h[0] + dy * h[1]) / L) < 0.9:
                        continue
                    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / (L * L)))
                    d = math.hypot(ax + dx * t, ay + dy * t)
                    if d <= tol and (best is None or d < best[0]):
                        P = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
                        best = (d, (a, b, P) if not h or dx * h[0] + dy * h[1] > 0 else (b, a, P))
        return best and best[1]

    def reach(self, start, kx, limit=2000):
        """Every piece of track reachable from start (a, b, P: at P heading to b) going forward, within limit metres:
        {frozenset of its two ends: the way it is run (unit, metres)}, as first reached (the shortest way)."""
        import heapq
        m = lambda p, q: math.hypot((q[0] - p[0]) / 1e7 * kx, (q[1] - p[1]) / 1e7 * KY)
        unit = lambda p, q: (lambda dx, dy: (dx / (math.hypot(dx, dy) or 1), dy / (math.hypot(dx, dy) or 1)))((q[0] - p[0]) / 1e7 * kx, (q[1] - p[1]) / 1e7 * KY)
        sa, sb, P = start
        out = {frozenset((sa, sb)): unit(sa, sb)}
        heap, seen = [(m(P, sb), sb, sa)], {(sb, sa)}
        while heap:
            c, n, pr = heapq.heappop(heap)
            if c > limit:
                break
            u0 = unit(pr, n)
            for q in self.adj.get(n, ()):
                if q == pr:
                    continue
                u1 = unit(n, q)
                if u0[0] * u1[0] + u0[1] * u1[1] < self.TURN:
                    continue
                out.setdefault(frozenset((n, q)), u1)
                if (q, n) not in seen:
                    seen.add((q, n))
                    heapq.heappush(heap, (c + m(n, q), q, n))
        return out

    def leg(self, start, goal, goal_dir, kx, limit=2500):
        """The shortest way along the tracks from start (a, b, P: at P heading to b) to the point on goal (a piece of
        track and the point on it), arriving the way goal_dir runs (or any): [points in 1e-7 degrees], the way it
        arrives (unit, metres), its length; None where there is none within limit metres."""
        import heapq
        m = lambda p, q: math.hypot((q[0] - p[0]) / 1e7 * kx, (q[1] - p[1]) / 1e7 * KY)
        unit = lambda p, q: (lambda dx, dy: (dx / (math.hypot(dx, dy) or 1), dy / (math.hypot(dx, dy) or 1)))((q[0] - p[0]) / 1e7 * kx, (q[1] - p[1]) / 1e7 * KY)
        sa, sb, P = start
        ga, gb, G = goal
        gset = {ga, gb}

        def ends_here(p, q):
            # (the piece p to q is the goal's, run the right way, and the goal lies ahead on it)
            if {p, q} != gset:
                return False
            u = unit(p, q)
            return not goal_dir or u[0] * goal_dir[0] + u[1] * goal_dir[1] > 0
        # (start and goal on one piece of track, the goal ahead)
        if {sa, sb} == gset:
            u, w = unit(sa, sb), unit(P, G)
            if m(P, G) < 0.5 or (u[0] * w[0] + u[1] * w[1] > 0.99 and (not goal_dir or u[0] * goal_dir[0] + u[1] * goal_dir[1] > 0)):
                return [P, G], u, m(P, G)
        heap = [(m(P, sb), sb, sa)]
        prev = {(sb, sa): None}
        best = None
        while heap:
            c, n, pr = heapq.heappop(heap)
            if best and c >= best[0]:
                break
            if c > limit:
                break
            u0 = unit(pr, n)
            for q in self.adj.get(n, ()):
                if q == pr:
                    continue
                u1 = unit(n, q)
                if u0[0] * u1[0] + u0[1] * u1[1] < self.TURN:
                    continue
                if ends_here(n, q):
                    cost = c + m(n, G)
                    if not best or cost < best[0]:
                        best = (cost, (n, pr), u1)
                    continue
                if (q, n) in prev:
                    continue
                prev[(q, n)] = (n, pr)
                heapq.heappush(heap, (c + m(n, q), q, n))
        if not best:
            return None
        cost, st, u = best
        pts = []
        while st:
            pts.append(st[0])
            st = prev.get(st)
        return [P] + pts[::-1] + [G], u, cost

    def splice(self, line, dists, targets, names):
        """line: [(lon, lat, metres along)], dists: each stop's metres along, targets: per stop the point of its track
        (lon, lat) or None. Each stop with one: the course from up to 900 m before it (less than half the way to the
        stop before) to as far after it, replaced by the way along the tracks through that point (a train ending or
        turning there: into its track and back out). Returns line, dists, and per stop whether that worked (None:
        nothing to do)."""
        ok = [None] * len(dists)
        for k, T in enumerate(targets):
            if not T:
                continue
            d0, last = dists[k], len(dists) - 1
            lo = d0 - (min(900, 0.45 * (d0 - dists[k - 1])) if k > 0 else 0)
            hi = d0 + (min(900, 0.45 * (dists[k + 1] - d0)) if k < last else 0)
            kx = 111320 * math.cos(math.radians(T[1]))

            def at(d):
                # (the point on the line at d, and the way it runs there)
                i = 1
                while i < len(line) - 1 and line[i][2] < d:
                    i += 1
                a, b = line[i - 1], line[i]
                u = 0 if b[2] == a[2] else max(0, min(1, (d - a[2]) / (b[2] - a[2])))
                dx, dy = (b[0] - a[0]) * kx, (b[1] - a[1]) * KY
                L = math.hypot(dx, dy) or 1
                return a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (dx / L, dy / L)
            t = self.snap(T[0], T[1], None, 3)
            res = s = leg1 = g = None
            if t:
                if k > 0:
                    ex, ey, hin = at(lo)
                    s = self.snap(ex, ey, hin, 8)
                    leg1 = s and self.leg(s, t, None, kx)
                else:
                    leg1 = ([t[2]], None, 0)
                if leg1:
                    if k < last:
                        xx, xy, hout = at(hi)
                        g = self.snap(xx, xy, hout, 8)
                        legs = []
                        if g:
                            ha = leg1[1]
                            # (on through the way it came, else turning back: a terminus)
                            dot = ((t[1][0] - t[0][0]) * ha[0] / 1e7 * kx + (t[1][1] - t[0][1]) * ha[1] / 1e7 * KY) if ha else 1
                            for sgn, pen in ((1, 0), (-1, 3000)) if ha else ((1, 0), (-1, 0)):
                                a, b = (t[0], t[1]) if dot * sgn > 0 else (t[1], t[0])
                                l2 = self.leg((a, b, t[2]), g, hout, kx)
                                if l2:
                                    legs.append((l2[2] + pen, l2))
                        leg2 = min(legs, key=lambda v: v[0])[1] if legs else None
                    else:
                        leg2 = ([t[2]], None, 0)
                    if leg2:
                        res = leg1[0] + leg2[0][1:]
            if not res:
                ok[k] = False
                self.failed[names[k]] = self.failed.get(names[k], 0) + 1
                why = "track" if not t else "in-snap" if k > 0 and not s else "in-way" if not leg1 else "out-snap" if not g else "out-way"
                self.why[why] = self.why.get(why, 0) + 1
                if os.environ.get("RAIL_DEBUG") and len(self.samples) < 400:
                    self.samples.append((names[k], why, s, t, g, k, T))
                continue
            ok[k] = True
            pts = [(x / 1e7, y / 1e7) for x, y in res]
            new, d, iT = [], lo, None
            for i, (x, y) in enumerate(pts):
                if new:
                    d += math.hypot((x - new[-1][0]) * kx, (y - new[-1][1]) * KY)
                new.append((x, y, d))
                if iT is None and i >= len(leg1[0]) - 1:
                    iT = len(new) - 1
            delta = d - hi
            line = [q for q in line if q[2] < lo] + new + [(x, y, dd + delta) for x, y, dd in line if dd > hi]
            dists = dists[:k] + [new[iT][2]] + [dd + delta for dd in dists[k + 1:]]
        return line, dists, ok


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] == "extract":
        extract(a[1], *map(float, a[2:6]), a[6])
    elif a and a[0] == "stations":
        stations(a[1], a[2], a[3])
    elif a and a[0] == "assign":
        for k, v in sorted(assign(a[1], a[2], a[3] if len(a) > 3 else None).items(), key=lambda kv: -kv[1][0])[:30]:
            print(f"  {k}: {v[0]} stops, {v[1]} shared")
    else:
        raise SystemExit(__doc__)
