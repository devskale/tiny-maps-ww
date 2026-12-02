#!/usr/bin/env python3
"""Cut a GTFS feed down to one city and write the compact timetable the in-browser planner (RAPTOR) reads.

usage: transit.py GTFS_ZIP SLUG WEEK_MONDAY(YYYYMMDD) [GTFS_ZIP ...]
Writes site/data/<slug>/transit.json:
  stops:    [[name, lon, lat], ...]
  routes:   [[short name, type, colour], ...]
  patterns: [{r: route, s: [stop...], o: [seconds from first stop...], g: [[lon,lat]...] shape, gi: [shape index per stop],
              t: [[first departure seconds, weekday mask], ...]}]
  foot:     [[stop, stop, seconds], ...] transfers on foot between nearby stops
Trips are grouped into patterns (same route, same stops); a pattern keeps the median running time between stops.
The weekday mask comes from one ordinary week (WEEK_MONDAY, pick one without public holidays): bit 0 Monday.
"""
import csv
import datetime as dt
import io
import json
import math
import os
import statistics
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def rows(z, name):
    with z.open(name) as f:
        yield from csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))


def secs(t):
    h, m, s = t.split(":")
    return int(h) * 3600 + int(m) * 60 + int(s)


def rdp(points, eps):
    if len(points) < 3:
        return points
    (x1, y1), (x2, y2) = points[0], points[-1]
    dx, dy = x2 - x1, y2 - y1
    norm = math.hypot(dx, dy) or 1e-12
    dmax, idx = 0.0, 0
    for i in range(1, len(points) - 1):
        x, y = points[i]
        d = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / norm
        if d > dmax:
            dmax, idx = d, i
    if dmax > eps:
        return rdp(points[: idx + 1], eps)[:-1] + rdp(points[idx:], eps)
    return [points[0], points[-1]]


def main():
    sys.setrecursionlimit(100000)
    zips, slug, monday = [sys.argv[1]] + sys.argv[4:], sys.argv[2], sys.argv[3]
    cities = json.load(open(os.path.join(ROOT, "site", "data", "cities.json")))
    (w, s), (e, n) = cities[slug]["bounds"]
    inside = lambda x, y: w <= x <= e and s <= y <= n
    week = [dt.datetime.strptime(monday, "%Y%m%d").date() + dt.timedelta(days=i) for i in range(7)]
    kx = 111320 * math.cos(math.radians((s + n) / 2))

    stops, stop_idx, routes, route_idx, patterns = [], {}, [], {}, {}
    for zpath in zips:
        z = zipfile.ZipFile(zpath)
        tag = os.path.basename(zpath) + ":"
        # service days in the reference week
        mask = {}
        if "calendar.txt" in z.namelist():
            for r in rows(z, "calendar.txt"):
                m = 0
                for i, d in enumerate(week):
                    ds = d.strftime("%Y%m%d")
                    if r["start_date"] <= ds <= r["end_date"] and r[d.strftime("%A").lower()] == "1":
                        m |= 1 << i
                mask[r["service_id"]] = m
        if "calendar_dates.txt" in z.namelist():
            days = {d.strftime("%Y%m%d"): i for i, d in enumerate(week)}
            for r in rows(z, "calendar_dates.txt"):
                i = days.get(r["date"])
                if i is None:
                    continue
                m = mask.get(r["service_id"], 0)
                mask[r["service_id"]] = m | (1 << i) if r["exception_type"] == "1" else m & ~(1 << i)
        gstops = {}
        for r in rows(z, "stops.txt"):
            x, y = float(r["stop_lon"]), float(r["stop_lat"])
            gstops[r["stop_id"]] = (r["stop_name"], x, y)
        groutes = {}
        for r in rows(z, "routes.txt"):
            groutes[r["route_id"]] = (r["route_short_name"] or r["route_long_name"][:12], int(r["route_type"]),
                                      ("#" + r["route_color"]) if r.get("route_color") else "")
        trips = {}
        for r in rows(z, "trips.txt"):
            m = mask.get(r["service_id"], 0)
            if m:
                trips[r["trip_id"]] = (r["route_id"], m, r.get("shape_id", ""))
        print(tag, len(gstops), "stops", len(trips), "trips running in the week", flush=True)

        # stream stop_times; a feed lists each trip's stops together
        cur, seq = None, []
        shapes_needed = {}

        def flush(tid, seq):
            if tid not in trips or len(seq) < 2:
                return
            seq.sort()
            ids = [sid for _, sid, _ in seq]
            if not any(inside(gstops[i][1], gstops[i][2]) for i in ids if i in gstops):
                return
            # keep the part of the trip inside the city, plus one stop either side
            ins = [k for k, i in enumerate(ids) if i in gstops and inside(gstops[i][1], gstops[i][2])]
            a, b = max(0, ins[0] - 1), min(len(ids) - 1, ins[-1] + 1)
            part = seq[a:b + 1]
            if len(part) < 2:
                return
            rid, m, shape = trips[tid]
            key = (tag + rid, tuple(sid for _, sid, _ in part))
            t0 = part[0][2]
            offs = [t - t0 for _, _, t in part]
            p = patterns.setdefault(key, {"offs": [], "trips": [], "shape": tag + shape if shape else ""})
            p["offs"].append(offs)
            p["trips"].append((t0, m))
            if shape:
                shapes_needed[shape] = True

        for r in rows(z, "stop_times.txt"):
            tid = r["trip_id"]
            if tid != cur:
                if cur is not None:
                    flush(cur, seq)
                cur, seq = tid, []
            if tid in trips:
                seq.append((int(r["stop_sequence"]), r["stop_id"], secs(r["departure_time"] or r["arrival_time"])))
        if cur is not None:
            flush(cur, seq)

        shapes = {}
        if shapes_needed and "shapes.txt" in z.namelist():
            for r in rows(z, "shapes.txt"):
                if r["shape_id"] in shapes_needed:
                    shapes.setdefault(tag + r["shape_id"], []).append((int(r["shape_pt_sequence"]), float(r["shape_pt_lon"]), float(r["shape_pt_lat"])))
        for k, v in shapes.items():
            v.sort()
        # resolve ids into compact indexes
        for (rid, sids), p in list(patterns.items()):
            if "done" in p:
                continue
            r = groutes.get(rid[len(tag):])
            if r is None:
                del patterns[(rid, sids)]
                continue
            if rid not in route_idx:
                route_idx[rid] = len(routes)
                routes.append(list(r))
            si = []
            for sid in sids:
                name, x, y = gstops[sid]
                k = (name, round(x, 4), round(y, 4))
                if k not in stop_idx:
                    stop_idx[k] = len(stops)
                    stops.append([name, round(x, 5), round(y, 5)])
                si.append(stop_idx[k])
            line = [(x, y) for _, x, y in shapes.get(p["shape"], [])]
            p.update(done=True, r=route_idx[rid], s=si, line=line)

    out_patterns = []
    for p in patterns.values():
        offs = [int(statistics.median(col)) for col in zip(*p["offs"])]
        line = p["line"] or [(stops[i][1], stops[i][2]) for i in p["s"]]
        # cut the shape to the stops and simplify; remember where each stop sits on it
        gi, last = [], 0
        for i in p["s"]:
            x, y = stops[i][1], stops[i][2]
            best = min(range(last, len(line)), key=lambda k: (line[k][0] - x) ** 2 + (line[k][1] - y) ** 2) if line else 0
            gi.append(best)
            last = best
        part = line[gi[0]:gi[-1] + 1] if line else []
        keep = rdp([list(q) for q in part], 0.00004) if len(part) > 2 else [list(q) for q in part]
        # map stop positions onto the simplified line
        kept_idx = []
        j = 0
        for k, q in enumerate(part):
            if j < len(keep) and list(q) == keep[j]:
                kept_idx.append(k)
                j += 1
        gi2 = []
        for g in gi:
            rel = g - gi[0]
            gi2.append(max(0, sum(1 for k in kept_idx if k <= rel) - 1))
        out_patterns.append({"r": p["r"], "s": p["s"], "o": offs,
                             "g": [[round(x, 5), round(y, 5)] for x, y in keep], "gi": gi2,
                             "t": sorted(set(p["trips"]))})
    # foot transfers between stops up to 300 m apart, at 1.25 m/s on a path 1.3 times the straight distance
    foot = []
    grid = {}
    for i, (_, x, y) in enumerate(stops):
        grid.setdefault((int(x * 300), int(y * 300)), []).append(i)
    for i, (_, x, y) in enumerate(stops):
        gx, gy = int(x * 300), int(y * 300)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for j in grid.get((gx + dx, gy + dy), []):
                    if j <= i:
                        continue
                    d = math.hypot((stops[j][1] - x) * kx, (stops[j][2] - y) * 110540)
                    if d <= 300:
                        foot.append([i, j, int(d * 1.3 / 1.25) + 30])
    out = {"week": monday, "stops": stops, "routes": routes, "patterns": out_patterns, "foot": foot}
    path = os.path.join(ROOT, "site", "data", slug, "transit.json")
    json.dump(out, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
    print(slug, len(stops), "stops", len(routes), "routes", len(out_patterns), "patterns",
          sum(len(p["t"]) for p in out_patterns), "trips", len(foot), "footpaths", os.path.getsize(path) // 1024, "KB")


if __name__ == "__main__":
    main()
