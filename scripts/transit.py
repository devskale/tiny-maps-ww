#!/usr/bin/env python3
"""Cut a GTFS feed down to one city and write the compact timetable the in-browser planner (RAPTOR) reads.

usage: transit.py GTFS_ZIP SLUG WEEK_MONDAY(YYYYMMDD) [GTFS_ZIP ...]
The city's box comes from site/data/cities.json, or from site/data/feeds.json for a city outside Austria (its feed
table: which kinds of vehicle to keep, the latitude its metres are measured at). Its OpenStreetMap downloads
(roads.osm.json, routes.osm.json, the bus matcher's answers) are read from data/<slug>/, or from the folder in
TRANSIT_DATA when that is set (big downloads live outside the repository).
Writes site/data/<slug>/transit2.json (transit.json was the form before compact trips):
  stops:    [[name, lon, lat], ...]
  routes:   [[short name, type, colour], ...]
  patterns: [{r: route, s: [stop...], o: [seconds from first stop...], g: [[lon,lat]...] shape, gi: [shape index per stop],
              t: [[first departure seconds, weekday mask], ...]}]
  foot:     [[stop, stop, seconds], ...] transfers on foot between nearby stops
Trips are grouped into patterns (same route, same stops); a pattern keeps the median running time between stops.
The weekday mask comes from one ordinary week (WEEK_MONDAY, pick one without public holidays): bit 0 Monday. The
seven days may also begin on another day (each date sets its own weekday's bit): a city matched to its operator's
real time is best built from today on, as some feeds give a trip another id or course from one week to the next.
For a city whose real time is matched to the timetable in the browser (feeds.json, rt kind other than "wl") it also
writes site/data/<slug>/rt-index.json, loaded only when its vehicles are shown:
  sid:  [GTFS stop_id, ...] every stop id once;  pre: the prefix all trip ids share (cut off below)
  p:    per pattern (in the order of transit2.json's patterns)
        {r: GTFS route_id, d: direction_id, s: [index into sid per stop], t: [first start, then steps, ...],
         o: [the trip's own GTFS start minus its start here, per trip, in the order of t] (where they differ),
         i: [trip id without pre, per trip, in the order of t] (only for feeds that name trips)}
  A trip's start here is its departure at the first stop inside the city (a trip from outside is cut there), after
  the shift for stretches faster than the vehicle can go; its own GTFS start is what HSL's positions name.
"""
import csv
import hashlib
import datetime as dt
import io
import json
import math
import os
import statistics
import sys
import time
import urllib.request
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
    feeds = json.load(open(os.path.join(ROOT, "site", "data", "feeds.json")))
    feed = feeds.get(slug, {})
    (w, s), (e, n) = (cities.get(slug) or feed)["bounds"]
    # the metres per degree of longitude at the city's latitude (Wien keeps the 48.2 it was always built with)
    LAT = feed.get("lat") or (s + n) / 2
    DATA = os.environ.get("TRANSIT_DATA") or os.path.join(ROOT, "data", slug)
    MODES = set(feed["modes"]) if feed.get("modes") else None
    SKIP_AGENCIES = set(feed.get("excludeAgencies") or ())
    KIND_RT = (feed.get("rt") or {}).get("kind", "wl")
    WANT_IDS = KIND_RT != "wl"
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
                for d in week:
                    ds = d.strftime("%Y%m%d")
                    if r["start_date"] <= ds <= r["end_date"] and r[d.strftime("%A").lower()] == "1":
                        m |= 1 << d.weekday()
                mask[r["service_id"]] = m
        if "calendar_dates.txt" in z.namelist():
            days = {d.strftime("%Y%m%d"): d.weekday() for d in week}
            for r in rows(z, "calendar_dates.txt"):
                i = days.get(r["date"])
                if i is None:
                    continue
                m = mask.get(r["service_id"], 0)
                mask[r["service_id"]] = m | (1 << i) if r["exception_type"] == "1" else m & ~(1 << i)
        # for the real-time index also the trips of the week before and the two after: a feed may give the same
        # trip another id on another date (Ruter's trams do), and the index must know today's
        around = {}
        if KIND_RT.startswith("gtfsrt"):
            win = [week[0] + dt.timedelta(days=i) for i in range(-7, 21)]
            if "calendar.txt" in z.namelist():
                for r in rows(z, "calendar.txt"):
                    for i, d in enumerate(win):
                        ds = d.strftime("%Y%m%d")
                        if r["start_date"] <= ds <= r["end_date"] and r[d.strftime("%A").lower()] == "1":
                            around.setdefault(r["service_id"], set()).add(i)
            if "calendar_dates.txt" in z.namelist():
                wdays = {d.strftime("%Y%m%d"): i for i, d in enumerate(win)}
                for r in rows(z, "calendar_dates.txt"):
                    i = wdays.get(r["date"])
                    if i is not None:
                        (around.setdefault(r["service_id"], set()).add if r["exception_type"] == "1" else around.setdefault(r["service_id"], set()).discard)(i)
        # a feed whose calendar names none of its trips' days (ZET's of 8 Dec 2026: calendar.txt with every day 0,
        # calendar_dates.txt empty, the trips on services named nowhere else): the days per service from the feed
        # table (feeds.json "serviceDays": service -> weekdays, 0 Monday; an empty list: a service of other days, its
        # trip ids only for the real-time index). Only when the feed itself gives the week nothing; a service of the
        # feed not in the table stops the build (a new feed names its services anew: the table is written again)
        if feed.get("serviceDays") and not any(mask.values()):
            sd = feed["serviceDays"]
            unknown = sorted({r["service_id"] for r in rows(z, "trips.txt")} - set(sd))
            if unknown:
                raise SystemExit(f"{tag} services {unknown} not in feeds.json serviceDays: see which day each runs (docs/zagreb.md) and add them")
            mask = {s: sum(1 << d for d in days) for s, days in sd.items()}
            around = {s: {0} for s, days in sd.items() if not days}
            print(tag, "no calendar of its own: the days of feeds.json serviceDays", flush=True)
        gstops = {}
        for r in rows(z, "stops.txt"):
            if not r.get("stop_lon") or not r.get("stop_lat"):
                continue
            x, y = float(r["stop_lon"]), float(r["stop_lat"])
            gstops[r["stop_id"]] = (r["stop_name"], x, y)
        groutes = {}
        agencies = {r.get("agency_id", ""): r.get("agency_name", "") for r in rows(z, "agency.txt")} if "agency.txt" in z.namelist() else {}
        for r in rows(z, "routes.txt"):
            # the extended route types (HSL's 700 for a bus, 900 for a tram, BODS's 200 for a coach) as the basic ones;
            # only the kinds the city's feed table keeps (no ferries, coaches or cable cars on the streets)
            kind = basic_type(int(r["route_type"]))
            if (MODES is not None and kind not in MODES) or agencies.get(r.get("agency_id", "")) in SKIP_AGENCIES:
                continue
            # (a feed that gives every line the same placeholder colour, ZET's white: none, the kind's colour instead)
            groutes[r["route_id"]] = (r["route_short_name"] or r["route_long_name"][:12], kind,
                                      ("#" + r["route_color"]) if r.get("route_color") and not feed.get("noRouteColours") else "")
        trips = {}
        for r in rows(z, "trips.txt"):
            m = mask.get(r["service_id"], 0)
            if (m or around.get(r["service_id"])) and r["route_id"] in groutes:
                trips[r["trip_id"]] = (r["route_id"], m, r.get("shape_id", ""), r.get("direction_id") or "0")
        print(tag, len(gstops), "stops", len(trips), "trips running in the week", flush=True)

        # stream stop_times; a feed lists each trip's stops together
        cur, seq = None, []
        shapes_needed, extra, missing = {}, {}, [0]

        def flush(tid, seq):
            if tid not in trips or len(seq) < 2:
                return
            seq.sort()
            # (a stop the feed's stops.txt does not know, as ten of ZET's of 8 Dec 2026: left out of the trip)
            if any(x[1] not in gstops for x in seq):
                missing[0] += 1
                seq = [x for x in seq if x[1] in gstops]
                if len(seq) < 2:
                    return
            ids = [sid for _, sid, _ in seq]
            if not any(inside(gstops[i][1], gstops[i][2]) for i in ids if i in gstops):
                return
            # keep the part of the trip inside the city, plus one stop either side
            ins = [k for k, i in enumerate(ids) if i in gstops and inside(gstops[i][1], gstops[i][2])]
            a, b = max(0, ins[0] - 1), min(len(ids) - 1, ins[-1] + 1)
            part = seq[a:b + 1]
            if len(part) < 2:
                return
            rid, m, shape, direction = trips[tid]
            key = (tag + rid, tuple(sid for _, sid, _ in part))
            t0 = part[0][2]
            # (a trip only of the weeks around: its id for the index, if its pattern runs this week too)
            if not m:
                extra.setdefault(key, []).append([t0, tid, seq[0][2]])
                return
            offs = [t - t0 for _, _, t in part]
            p = patterns.setdefault(key, {"offs": [], "trips": [], "shape": tag + shape if shape else "", "ids": [], "dir": direction})
            p["offs"].append(offs)
            p["trips"].append((t0, m))
            # (for the real-time index: the trip's id and its own start, the first stop's departure in the feed)
            if WANT_IDS:
                p["ids"].append([t0, tid, seq[0][2]])
            if shape:
                shapes_needed[shape] = True

        # (a feed whose stop_times are not grouped by trip, HSL's: each trip's rows gathered first, then all at once)
        if feed.get("ungrouped"):
            acc = {}
            for r in rows(z, "stop_times.txt"):
                tid = r["trip_id"]
                if tid in trips:
                    acc.setdefault(tid, []).append((int(r["stop_sequence"]), sys.intern(r["stop_id"]), secs(r["departure_time"] or r["arrival_time"])))
            for tid, seq in acc.items():
                flush(tid, seq)
            acc = None
        else:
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

        if missing[0]:
            print(tag, missing[0], "trips with stops unknown to stops.txt (left out of them)", flush=True)
        for key, ids in extra.items():
            if key in patterns:
                patterns[key]["ids"] += ids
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
            p.update(done=True, r=route_idx[rid], s=si, line=line, key_sids=sids, route_id=rid[len(tag):])

    # buses keep to the street: the feed's course lies a few metres beside it in places, so each point of a bus line
    # moves onto the nearest street axis from OpenStreetMap when one is within 9 m (data/<slug>/roads.osm.json, the
    # street download of fetch_city.py); further away it stays, so nothing jumps onto a street nearby
    road_grid, RC = {}, 0.0003
    roads_path = os.path.join(DATA, "roads.osm.json")
    if os.path.exists(roads_path):
        for w in json.load(open(roads_path)).get("elements", []):
            g, t = w.get("geometry") or [], w.get("tags", {})
            ow = t.get("oneway") if t.get("oneway:bus") != "no" and t.get("oneway:psv") != "no" else "no"
            flag = 1 if ow in ("yes", "true", "1") else -1 if ow == "-1" else 0
            for a, b in zip(g, g[1:]):
                seg = (a["lon"], a["lat"], b["lon"], b["lat"], flag)
                for gx in range(int(min(seg[0], seg[2]) / RC), int(max(seg[0], seg[2]) / RC) + 1):
                    for gy in range(int(min(seg[1], seg[3]) / RC), int(max(seg[1], seg[3]) / RC) + 1):
                        road_grid.setdefault((gx, gy), []).append(seg)
    skx, sky = 111320 * math.cos(math.radians(LAT)), 110540

    # the street network itself, for stretches the feed draws as one straight line across the blocks: such a stretch
    # is driven again on the streets (shortest way, one-way streets kept, a bus lane against one counts)
    import heapq
    gnode, gadj, ngrid, NC = {}, {}, {}, 0.0005
    if os.path.exists(roads_path):
        for w in json.load(open(roads_path)).get("elements", []):
            ids, g, t = w.get("nodes") or [], w.get("geometry") or [], w.get("tags", {})
            if len(ids) != len(g):
                continue
            ow = t.get("oneway") if t.get("oneway:bus") != "no" and t.get("oneway:psv") != "no" else "no"
            for i, nid in enumerate(ids):
                if nid not in gnode:
                    gnode[nid] = (g[i]["lon"], g[i]["lat"])
                    ngrid.setdefault((int(g[i]["lon"] / NC), int(g[i]["lat"] / NC)), []).append(nid)
            for a, b in zip(ids, ids[1:]):
                (ax, ay), (bx, by) = gnode[a], gnode[b]
                d = math.hypot((bx - ax) * skx, (by - ay) * sky)
                if ow != "-1":
                    gadj.setdefault(a, []).append((b, d))
                if ow not in ("yes", "true", "1"):
                    gadj.setdefault(b, []).append((a, d))

    def fits(nid, heading):
        """A node the bus can leave in its own direction: some street from it runs roughly that way and may be
        driven that way (a node only on the other carriageway of a divided road does not fit)."""
        hx, hy = heading
        hl = math.hypot(hx, hy) or 1
        x0, y0 = gnode[nid]
        for v, _ in gadj.get(nid, ()):
            vx, vy = (gnode[v][0] - x0) * skx, (gnode[v][1] - y0) * sky
            vl = math.hypot(vx, vy) or 1
            if (vx * hx + vy * hy) / (vl * hl) > 0.3:
                return True
        return False

    def near_node(x, y, within=35.0, heading=None):
        best, bd = None, within
        cx, cy = int(x / NC), int(y / NC)
        for gx in (cx - 1, cx, cx + 1):
            for gy in (cy - 1, cy, cy + 1):
                for nid in ngrid.get((gx, gy), ()):
                    nx, ny = gnode[nid]
                    d = math.hypot((nx - x) * skx, (ny - y) * sky)
                    if d < bd and heading is not None and not fits(nid, heading):
                        continue
                    if d < bd:
                        bd, best = d, nid
        return best

    def street_way(a, b, s0=None, s1=None, limit=None):
        straight = math.hypot((b[0] - a[0]) * skx, (b[1] - a[1]) * sky)
        s0 = s0 if s0 is not None else near_node(*a)
        s1 = s1 if s1 is not None else near_node(*b)
        if s0 is None or s1 is None or s0 == s1:
            return None
        limit = limit if limit is not None else straight * 2.5 + 300
        dist, prev, heap = {s0: 0.0}, {}, [(0.0, s0)]
        while heap:
            d, u = heapq.heappop(heap)
            if u == s1:
                break
            if d > dist.get(u, 1e18) or d > limit:
                continue
            for v, w in gadj.get(u, ()):
                nd = d + w
                if nd < dist.get(v, 1e18):
                    dist[v], prev[v] = nd, u
                    heapq.heappush(heap, (nd, v))
        if s1 not in prev:
            return None
        if dist[s1] > limit:
            return None
        path, u = [s1], s1
        while u != s0:
            u = prev[u]
            path.append(u)
        return list(reversed(path))

    def off_street(x, y, limit=15.0):
        cx, cy = int(x / RC), int(y / RC)
        for gx in (cx - 1, cx, cx + 1):
            for gy in (cy - 1, cy, cy + 1):
                for ax, ay, bx, by, ow in road_grid.get((gx, gy), ()):
                    dx, dy = (bx - ax) * skx, (by - ay) * sky
                    px, py = (x - ax) * skx, (y - ay) * sky
                    l2 = dx * dx + dy * dy
                    t = max(0.0, min(1.0, (px * dx + py * dy) / l2)) if l2 else 0.0
                    if math.hypot(px - dx * t, py - dy * t) < limit:
                        return False
        return True

    def follow_streets(line):
        """The whole line on the street axes: a waypoint on the feed's course every 120 m keeps the bus on its own
        streets, and between two the shortest way on the network connects them. Where that way is much longer than
        the course (a one-way loop, a gap in the network), the course stays as it is for that stretch."""
        if not gadj or len(line) < 2:
            return line
        cum = [0.0]
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            cum.append(cum[-1] + math.hypot((bx - ax) * skx, (by - ay) * sky))
        total = cum[-1]
        marks, k = [], 0
        for i in range(int(total // 120) + 1):
            d = min(total, i * 120)
            while k < len(line) - 2 and cum[k + 1] < d:
                k += 1
            seg = cum[k + 1] - cum[k]
            f = (d - cum[k]) / seg if seg else 0
            marks.append((d, k, (line[k][0] + (line[k + 1][0] - line[k][0]) * f, line[k][1] + (line[k + 1][1] - line[k][1]) * f)))
        if marks[-1][0] < total:
            marks.append((total, len(line) - 2, line[-1]))
        def heading_at(k):
            a, b = line[k], line[min(k + 1, len(line) - 1)]
            return ((b[0] - a[0]) * skx, (b[1] - a[1]) * sky)
        nodes = [near_node(*m[2], within=25.0, heading=heading_at(m[1])) for m in marks]
        out_nodes, out = [], [line[0]]
        for (d0, k0, p0), (d1, k1, p1), n0, n1 in zip(marks, marks[1:], nodes, nodes[1:]):
            way = street_way(p0, p1, n0, n1, limit=(d1 - d0) * 1.6 + 60) if n0 is not None and n1 is not None and n0 != n1 else None
            if way:
                out += [gnode[n] for n in way]
            else:
                out += line[k0 + 1:k1 + 1] + [p1]
        out.append(line[-1])
        # spurs: a way into a side street and straight back out (a waypoint fell on the cross street) is cut off
        changed = True
        while changed:
            changed = False
            for i in range(1, len(out) - 1):
                if abs(out[i - 1][0] - out[i + 1][0]) < 1e-7 and abs(out[i - 1][1] - out[i + 1][1]) < 1e-7:
                    del out[i:i + 2]
                    changed = True
                    break
        # loops: back at a point it passed less than 400 m before (round a block to reach a waypoint): cut out
        seen_at, looped, run = {}, [], 0.0
        for q in out:
            if looped:
                run += math.hypot((q[0] - looped[-1][0]) * skx, (q[1] - looped[-1][1]) * sky)
            key = (round(q[0], 6), round(q[1], 6))
            j = seen_at.get(key)
            if j is not None and run - j[1] < 400:
                del looped[j[0] + 1:]
                run = j[1]
                seen_at = {k: v for k, v in seen_at.items() if v[0] <= j[0]}
                continue
            seen_at[key] = (len(looped), run)
            looped.append(q)
        out = looped
        # repeated points out
        clean = [out[0]]
        for q in out[1:]:
            if abs(q[0] - clean[-1][0]) > 1e-7 or abs(q[1] - clean[-1][1]) > 1e-7:
                clean.append(q)
        return clean

    def wrong_way(ow, dx, dy, heading):
        """A one-way carriageway that runs against the bus's direction of travel (the other side of a divided road)."""
        if not ow or heading is None:
            return False
        return (dx * heading[0] + dy * heading[1]) * ow < 0

    def snap_pt(x, y, within=12.0, heading=None):
        best, bd = (x, y), within
        cx, cy = int(x / RC), int(y / RC)
        for gx in (cx - 1, cx, cx + 1):
            for gy in (cy - 1, cy, cy + 1):
                for ax, ay, bx, by, ow in road_grid.get((gx, gy), ()):
                    dx, dy = (bx - ax) * skx, (by - ay) * sky
                    if wrong_way(ow, dx, dy, heading):
                        continue
                    px, py = (x - ax) * skx, (y - ay) * sky
                    l2 = dx * dx + dy * dy
                    t = max(0.0, min(1.0, (px * dx + py * dy) / l2)) if l2 else 0.0
                    d = math.hypot(px - dx * t, py - dy * t)
                    if d < bd:
                        bd, best = d, (ax + (bx - ax) * t, ay + (by - ay) * t)
        return best

    def on_street(line):
        if not road_grid or len(line) < 2:
            return line
        line = follow_streets(line)
        # straight stretches over 40 m that leave the streets: driven on the streets instead
        routed = [line[0]]
        for a, b in zip(line, line[1:]):
            L = math.hypot((b[0] - a[0]) * skx, (b[1] - a[1]) * sky)
            if L > 40 and gadj and any(off_street(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) for f in (0.25, 0.5, 0.75)):
                way = street_way(a, b)
                if way:
                    routed += [gnode[n] for n in way]
                    routes_fixed[0] += 1
            routed.append(b)
        line = routed
        dense = [line[0]]
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            n = max(1, int(math.hypot((bx - ax) * skx, (by - ay) * sky) / 6))
            dense += [(ax + (bx - ax) * k / n, ay + (by - ay) * k / n) for k in range(1, n + 1)]
        out = []
        for n, (x, y) in enumerate(dense):
            # the way the bus goes here, so a point never lands on the carriageway for the other direction
            q0, q1 = dense[max(0, n - 2)], dense[min(len(dense) - 1, n + 2)]
            heading = ((q1[0] - q0[0]) * skx, (q1[1] - q0[1]) * sky)
            best, bd = (x, y), 9.0
            cx, cy = int(x / RC), int(y / RC)
            for gx in (cx - 1, cx, cx + 1):
                for gy in (cy - 1, cy, cy + 1):
                    for ax, ay, bx, by, ow in road_grid.get((gx, gy), ()):
                        dx, dy = (bx - ax) * skx, (by - ay) * sky
                        if wrong_way(ow, dx, dy, heading):
                            continue
                        px, py = (x - ax) * skx, (y - ay) * sky
                        l2 = dx * dx + dy * dy
                        t = max(0.0, min(1.0, (px * dx + py * dy) / l2)) if l2 else 0.0
                        d = math.hypot(px - dx * t, py - dy * t)
                        if d < bd:
                            bd, best = d, (ax + (bx - ax) * t, ay + (by - ay) * t)
            out.append(best)
        return out

    # a bus line laid on the street network by a map matcher: Valhalla (valhalla1.openstreetmap.de, OpenStreetMap
    # data) follows the feed's course on the streets a bus may take (bus lanes, one-way streets, the carriageway of
    # its own direction, roundabouts, bus station drives). Asked once per course and kept in data/<slug>/busmatch.json;
    # it asks only when run with MATCH=1, else the kept answers serve and an unknown course takes the older way
    cache_path = os.path.join(DATA, "busmatch.json")
    match_cache = json.load(open(cache_path)) if os.path.exists(cache_path) else {}
    asked = [0]

    def unpoly6(enc):
        out, i, lat, lon = [], 0, 0, 0
        while i < len(enc):
            vals = []
            for _ in range(2):
                shift = result = 0
                while True:
                    b = ord(enc[i]) - 63
                    i += 1
                    result |= (b & 0x1F) << shift
                    shift += 5
                    if b < 0x20:
                        break
                vals.append(~(result >> 1) if result & 1 else result >> 1)
            lat += vals[0]
            lon += vals[1]
            out.append((lon / 1e6, lat / 1e6))
        return out

    def length(line):
        return sum(math.hypot((b[0] - a[0]) * skx, (b[1] - a[1]) * sky) for a, b in zip(line, line[1:]))

    def matched(line):
        key = hashlib.sha1(json.dumps([[round(x, 5), round(y, 5)] for x, y in line]).encode()).hexdigest()[:20]
        if key not in match_cache:
            if not os.environ.get("MATCH"):
                return None
            # the course every 25 m at most (the matcher wants the way, not only its corners)
            pts = [line[0]]
            for (ax, ay), (bx, by) in zip(line, line[1:]):
                n = max(1, int(math.hypot((bx - ax) * skx, (by - ay) * sky) / 25))
                pts += [(ax + (bx - ax) * k / n, ay + (by - ay) * k / n) for k in range(1, n + 1)]
            body = json.dumps({"shape": [{"lat": round(y, 6), "lon": round(x, 6)} for x, y in pts], "costing": "bus",
                               "shape_match": "map_snap", "directions_type": "none", "trace_options": {"search_radius": 30}}).encode()
            res = None
            for attempt in range(3):
                try:
                    req = urllib.request.Request("https://valhalla1.openstreetmap.de/trace_route", data=body,
                                                 headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (compatible; tiny-maps-build/1.0)"})
                    res = json.loads(urllib.request.urlopen(req, timeout=90).read())
                    break
                except urllib.error.HTTPError as e:
                    res = None
                    if e.code == 400:
                        break   # the matcher found no way along it: kept as such, not asked again
                    time.sleep(5 * (attempt + 1))
                except Exception:  # noqa: BLE001
                    time.sleep(5 * (attempt + 1))
            time.sleep(1.1)   # one question a second to a shared server
            asked[0] += 1
            way = []
            for leg in ((res or {}).get("trip") or {}).get("legs", []):
                part = unpoly6(leg.get("shape", ""))
                way += part[1:] if way else part
            # a way much longer or shorter than the course, or ending far from it, is not this bus's way
            ok = len(way) > 1 and 0.75 < length(way) / max(1, length(line)) < 1.35 \
                and math.hypot((way[0][0] - line[0][0]) * skx, (way[0][1] - line[0][1]) * sky) < 60 \
                and math.hypot((way[-1][0] - line[-1][0]) * skx, (way[-1][1] - line[-1][1]) * sky) < 60
            match_cache[key] = [[round(x, 6), round(y, 6)] for x, y in way] if ok else 0
            if asked[0] % 25 == 0:
                json.dump(match_cache, open(cache_path, "w"), separators=(",", ":"))
                print("matched", asked[0], "courses", flush=True)
        got = match_cache.get(key)
        return [tuple(q) for q in got] if got else None

    def round_corners(line, radius=15.0):
        """Every corner a bend: the corner point gives way to an arc of up to 15 m radius (a bus turning), smaller
        where the pieces either side are short, so the line has no corners and stays on its street; a turn back on
        itself keeps its point."""
        out = [line[0]]
        for i in range(1, len(line) - 1):
            (ax, ay), (bx, by), (cx2, cy2) = line[i - 1], line[i], line[i + 1]
            ux, uy, vx, vy = (bx - ax) * skx, (by - ay) * sky, (cx2 - bx) * skx, (cy2 - by) * sky
            la, lb = math.hypot(ux, uy), math.hypot(vx, vy)
            if la < 0.5 or lb < 0.5:
                continue
            cos = max(-1.0, min(1.0, (ux * vx + uy * vy) / (la * lb)))
            turn = math.acos(cos)
            if turn < math.radians(4) or turn > math.radians(160):
                out.append(line[i])
                continue
            t = min(radius * math.tan(turn / 2), la / 2, lb / 2)   # how far from the corner the bend starts
            if t < 1.5:
                out.append(line[i])   # a bend under a metre and a half: not to be seen
                continue
            p1 = (bx - ux / la * t / skx, by - uy / la * t / sky)
            p2 = (bx + vx / lb * t / skx, by + vy / lb * t / sky)
            arc = t / math.tan(turn / 2) * turn   # its length: a point every 3 m or so
            n = max(2, min(12, math.ceil(arc / 3)))
            for k in range(n + 1):
                f = k / n
                out.append(((1 - f) ** 2 * p1[0] + 2 * (1 - f) * f * bx + f * f * p2[0], (1 - f) ** 2 * p1[1] + 2 * (1 - f) * f * by + f * f * p2[1]))
        out.append(line[-1])
        return out

    def smooth_line(pts, gi, half):
        """A line without corners: every point becomes the mean of the line `half` metres either side of it (less
        towards the line's ends, which stay). A corner turns into a bend that begins `half` before it and ends
        `half` after it and passes at most a quarter of `half` beside the street's or the track's axis, whatever the
        angle and however many short pieces the corner is drawn with (an arc set into each corner cannot round a
        junction mapped as three points 4 m apart); a straight stays as it is, a wide curve moves by centimetres.
        The stops keep their place along the line, so each still lies on it. Gives the line and the stops' point
        numbers, simplified to a third of a metre."""
        from bisect import bisect_right
        xs, ys, at, where = [pts[0][0]], [pts[0][1]], [0.0], [0]
        for q in pts[1:]:
            d = math.hypot((q[0] - xs[-1]) * skx, (q[1] - ys[-1]) * sky)
            if d > 0.05:
                xs.append(q[0]); ys.append(q[1]); at.append(at[-1] + d)
            where.append(len(xs) - 1)
        total, n = at[-1], len(xs)
        if n < 3 or total < 4:
            return pts, gi
        # the line's integral along its length, so the mean over any stretch is two look-ups
        ix, iy = [0.0], [0.0]
        for k in range(1, n):
            ix.append(ix[-1] + (xs[k - 1] + xs[k]) / 2 * (at[k] - at[k - 1]))
            iy.append(iy[-1] + (ys[k - 1] + ys[k]) / 2 * (at[k] - at[k - 1]))

        def upto(d):
            k = min(n - 2, bisect_right(at, d) - 1)
            f = (d - at[k]) / (at[k + 1] - at[k])
            x, y = xs[k] + (xs[k + 1] - xs[k]) * f, ys[k] + (ys[k + 1] - ys[k]) * f
            return ix[k] + (xs[k] + x) / 2 * (d - at[k]), iy[k] + (ys[k] + y) / 2 * (d - at[k]), x, y

        # where to take the mean: every `step` near a point where the line turns, and at every point and stop
        step, spots = max(1.5, half / 5), set(at)
        for k in range(1, n - 1):
            ux, uy, vx, vy = (xs[k] - xs[k - 1]) * skx, (ys[k] - ys[k - 1]) * sky, (xs[k + 1] - xs[k]) * skx, (ys[k + 1] - ys[k]) * sky
            if abs(ux * vy - uy * vx) > 0.005 * math.hypot(ux, uy) * math.hypot(vx, vy) or ux * vx + uy * vy < 0:
                m = int(half / step) + 1
                spots.update(min(total, max(0.0, round((at[k] + j * step) / step) * step)) for j in range(-m, m + 1))
        stop_at = [at[where[g]] for g in gi]
        order = sorted(spots)
        out, index = [], {}
        for d in order:
            h = min(half, d, total - d)
            if h < 0.5:
                _, _, x, y = upto(d)
            else:
                ax, ay, _, _ = upto(d - h)
                bx, by, _, _ = upto(d + h)
                x, y = (bx - ax) / (2 * h), (by - ay) / (2 * h)
            index[d] = len(out)
            out.append([x, y])
        cut = sorted({0, len(out) - 1} | {index[d] for d in stop_at})
        thin, new = [out[0]], {0: 0}
        for a, b in zip(cut, cut[1:]):
            thin += rdp(out[a:b + 1], 0.000003)[1:]
            new[b] = len(thin) - 1
        return thin, [new[index[d]] for d in stop_at]

    # OpenStreetMap's own line of every route and direction (scripts/fetch_routes.py): its ways in order make one line,
    # through roundabouts (a way that loops is left where the next way leaves it). A trip whose stops all lie along such
    # a line, in their order, takes that line: the bus on its carriageway, the tram and the U-Bahn on their track
    osm_path = os.path.join(DATA, "routes.osm.json")
    osm_lines = {}
    if os.path.exists(osm_path):
        els = json.load(open(osm_path))["elements"]
        ways = {e["id"]: e for e in els if e["type"] == "way"}
        # the points of track and road that lie underground (a way in a tunnel, by its own tag): a line's own tunnels,
        # not another line's crossing beneath it
        # (and covered: through a building, a station hall over the track; drawn as in a tunnel, not through its walls)
        # What counts: U-Bahn and railway track in a tunnel or under a station hall; tram track and streets only in
        # a real tunnel, 150 m of tunnel ways in a row at least (the underground tram stretches, a covered road). A
        # street or tram track under a railway bridge is mapped as a tunnel of 20 to 110 m, a way through a house as
        # a building passage, a bus station's roof as covered: none of these is underground
        def low_way(w):
            t = w.get("tags") or {}
            heavy = t.get("railway") in ("subway", "light_rail", "rail", "narrow_gauge")
            if t.get("tunnel") not in (None, "no", "building_passage", "avalanche_protector") or t.get("location") == "underground":
                return 1 if heavy else 2
            return 1 if heavy and (t.get("covered") == "yes" or t.get("tunnel") == "building_passage") else 0

        low_ways, at_node = {w["id"]: low_way(w) for w in ways.values()}, {}
        for i, k in low_ways.items():
            if k == 2:
                for n in ((ways[i].get("nodes") or [0])[0], (ways[i].get("nodes") or [0])[-1]):
                    at_node.setdefault(n, []).append(i)
        seen = set()
        for i, k in list(low_ways.items()):
            if k != 2 or i in seen:
                continue
            group, todo, total = [], [i], 0.0
            seen.add(i)
            while todo:
                j = todo.pop()
                group.append(j)
                g = ways[j].get("geometry") or []
                total += sum(math.hypot((b["lon"] - a["lon"]) * skx, (b["lat"] - a["lat"]) * sky) for a, b in zip(g, g[1:]))
                for n in ((ways[j].get("nodes") or [0])[0], (ways[j].get("nodes") or [0])[-1]):
                    for o in at_node.get(n, ()):
                        if o not in seen:
                            seen.add(o)
                            todo.append(o)
            for j in group:
                low_ways[j] = 1 if total >= 150 else 0
        under_nodes = {n for i, k in low_ways.items() if k for n in ways[i].get("nodes") or []}
        for r in (e for e in els if e["type"] == "relation"):
            ref = (r.get("tags") or {}).get("ref")
            if not ref:
                continue
            out, loop_from, first_len = [], None, 0
            for m in r.get("members", []):
                if m.get("type") != "way" or m.get("role", "") not in ("", "forward", "backward") or m.get("ref") not in ways:
                    continue
                w = ways[m["ref"]]
                ids, g = w.get("nodes") or [], w.get("geometry") or []
                if len(ids) != len(g) or len(ids) < 2:
                    continue
                seq = list(zip(ids, [(q["lon"], q["lat"]) for q in g]))
                if not out:
                    out, first_len = seq[:], len(seq)
                    continue
                ends = (seq[0][0], seq[-1][0])
                # the first way the other way round: turned when the second meets its start, not its end
                if len(out) == first_len and out[-1][0] not in ends and out[0][0] in ends:
                    out.reverse()
                end, closed = out[-1][0], seq[0][0] == seq[-1][0]
                if not closed and seq[0][0] == end:
                    out += seq[1:]; loop_from = None
                elif not closed and seq[-1][0] == end:
                    out += seq[::-1][1:]; loop_from = None
                elif closed and end in [n for n, _ in seq]:
                    # a roundabout as one closed way: round from where it was entered; cut where the next way leaves
                    k = [n for n, _ in seq].index(end)
                    seq = seq[k:-1] + seq[:k + 1]
                    loop_from = len(out)
                    out += seq[1:]
                elif loop_from is not None and any(n in ends for n, _ in out[loop_from:]):
                    j = next(j for j in range(loop_from, len(out)) if out[j][0] in ends)
                    del out[j + 1:]
                    if seq[0][0] != out[-1][0]:
                        seq.reverse()
                    out += seq[1:]; loop_from = None
                else:
                    # a gap in the relation: on from the nearer end
                    ex, ey = out[-1][1]
                    if math.hypot(seq[-1][1][0] - ex, seq[-1][1][1] - ey) < math.hypot(seq[0][1][0] - ex, seq[0][1][1] - ey):
                        seq.reverse()
                    out += seq; loop_from = None
            if len(out) > 1:
                osm_lines.setdefault(ref, []).append(([xy for _, xy in out], [n in under_nodes for n, _ in out]))
        print("OpenStreetMap routes:", sum(len(v) for v in osm_lines.values()), "lines for", len(osm_lines), "line names", flush=True)

    def along_fit(line, pts):
        """How the stops lie along a line, in order: the mean distance to it and how many are within 40 m."""
        cum = [0.0]
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            cum.append(cum[-1] + math.hypot((bx - ax) * skx, (by - ay) * sky))
        def seg_dist(k, x, y, tmin=0.0):
            (ax, ay), (bx, by) = line[k], line[k + 1]
            dx, dy = (bx - ax) * skx, (by - ay) * sky
            l2 = dx * dx + dy * dy
            t = max(tmin, min(1.0, ((x - ax) * skx * dx + (y - ay) * sky * dy) / l2)) if l2 else tmin
            return math.hypot((ax + (bx - ax) * t - x) * skx, (ay + (by - ay) * t - y) * sky), k, t

        def run(first):
            k0, t0, ds, projs = 0, 0.0, [], []
            for n, (x, y) in enumerate(pts):
                best = first if n == 0 else None
                reach = cum[k0] + 6000
                for k in range(k0, len(line) - 1) if best is None else ():
                    if cum[k] > reach:
                        break
                    d, _, t = seg_dist(k, x, y, t0 if k == k0 else 0.0)
                    if best is None or d < best[0] - 0.5:
                        best = (d, k, t)
                    if best[0] < 8 and d > 60:
                        break   # the first good pass is it
                if best is None:
                    return 1e9, 0, []
                ds.append(best[0])
                k0, t0 = best[1], best[2]
                (ax, ay), (bx, by) = line[k0], line[k0 + 1]
                projs.append((k0, t0, (ax + (bx - ax) * t0, ay + (by - ay) * t0)))
            return sum(min(d, 300) for d in ds) / len(ds), sum(1 for d in ds if d <= 50), projs

        # the first stop anywhere along the line: a short run begins far down it, further than the search from the
        # line's start reaches. A line can pass it more than once (a loop, a way out and back). So the fit is made
        # as before, searching from the line's start, and again from every pass of the first stop (within 50 m):
        # a pass counts only when the stops fit clearly better from it
        passes, cur = [], None
        for k in range(len(line) - 1):
            c = seg_dist(k, *pts[0])
            if c[0] < 50:
                cur = c if cur is None or c[0] < cur[0] else cur
            elif cur:
                passes.append(cur)
                cur = None
        if cur:
            passes.append(cur)
        best_run = None
        for first in [None] + passes:
            r = run(first)
            if best_run is None or r[0] < best_run[0] - 2:
                best_run = r
        return best_run

    osm_used = [0]

    def hybrid_line(shape, line, flags, proj, far, pts):
        """OpenStreetMap's line between the first and the last stop along it, the timetable's course (shape) before
        and after; only when the stops off the line are all at the start and the end. None when it does not fit."""
        n = len(pts)
        a = next(i for i in range(n) if i not in far) if len(far) < n else None
        if a is None:
            return None
        b = max(i for i in range(n) if i not in far)
        if b - a < 2 or any(a < i < b for i in far):
            return None
        (ka, ta, pa), (kb, tb, pb) = proj[a], proj[b]
        if (kb, tb) <= (ka, ta):
            return None
        mid = [pa] + [line[k] for k in range(ka + 1, kb + 1)] + [pb]
        mid_f = [flags[ka]] + [flags[k] for k in range(ka + 1, kb + 1)] + [flags[min(kb + 1, len(flags) - 1)]]
        d2 = lambda q, r: ((q[0] - r[0]) * skx) ** 2 + ((q[1] - r[1]) * sky) ** 2
        head, tail = [], []
        ia = 0
        if a > 0:
            ia = min(range(len(shape)), key=lambda k: d2(shape[k], pa))
            if d2(shape[ia], pa) > 30 ** 2:
                return None
            head = [tuple(q) for q in shape[:ia]]
        if b < n - 1:
            ib = min(range(ia, len(shape)), key=lambda k: d2(shape[k], pb))
            if d2(shape[ib], pb) > 30 ** 2:
                return None
            tail = [tuple(q) for q in shape[ib + 1:]]
        out = head + mid + tail
        out_f = [False] * len(head) + mid_f + [False] * len(tail)
        m2, near2, proj2 = along_fit(out, pts)
        if m2 >= 25 or near2 < n:
            return None
        return out, out_f, proj2

    def under_runs(pts, gi, line, flags):
        """Which stretches of a line lie underground, as runs [first, last] of point numbers. A point is underground
        when the nearest stretch of OpenStreetMap's line it was made from is (the stretch, not its end points: a
        tunnel drawn with two points 300 m apart has none of them near its middle). Where the line goes under or
        comes out between two of its points (a portal on a straight track, a station hall), a point is set in
        there, so a run begins and ends at the portal and not at the next bend. Gives the line with these points,
        the stops' point numbers in it and the runs."""
        cell, grid, lowcells = 0.0003, {}, set()
        for n, ((ax, ay), (bx, by)) in enumerate(zip(line, line[1:])):
            m = max(1, int(max(abs(bx - ax), abs(by - ay)) / cell * 2))
            for k in range(m + 1):
                c = (int((ax + (bx - ax) * k / m) / cell), int((ay + (by - ay) * k / m) / cell))
                grid.setdefault(c, set()).add(n)
                if flags[n] and flags[n + 1]:
                    lowcells.update((c[0] + i, c[1] + j) for i in (-1, 0, 1) for j in (-1, 0, 1))

        def low(x, y):
            cx, cy, best = int(x / cell), int(y / cell), None
            if (cx, cy) not in lowcells:
                return False   # nothing underground near here
            for n in {n for gx in (cx - 1, cx, cx + 1) for gy in (cy - 1, cy, cy + 1) for n in grid.get((gx, gy), ())}:
                (ax, ay), (bx, by) = line[n], line[n + 1]
                dx, dy = (bx - ax) * skx, (by - ay) * sky
                l2 = dx * dx + dy * dy
                t = max(0.0, min(1.0, ((x - ax) * skx * dx + (y - ay) * sky * dy) / l2)) if l2 else 0.0
                d = math.hypot((ax + (bx - ax) * t - x) * skx, (ay + (by - ay) * t - y) * sky)
                if best is None or d < best[0]:
                    best = (d, flags[n] and flags[n + 1])
            return bool(best and best[1])

        out, lows, moved = [pts[0]], [low(*pts[0])], [0]
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            m = max(1, int(math.hypot((bx - ax) * skx, (by - ay) * sky) / 25))
            f0, was = 0.0, lows[-1]
            for k in range(1, m + 1):
                f1 = k / m
                now = low(ax + (bx - ax) * f1, ay + (by - ay) * f1)
                if now != was:
                    lo, hi = f0, f1   # the portal lies between: found to a metre or two
                    for _ in range(5):
                        mid = (lo + hi) / 2
                        lo, hi = (mid, hi) if low(ax + (bx - ax) * mid, ay + (by - ay) * mid) == was else (lo, mid)
                    if 0.0 < hi < 1.0:
                        out.append([ax + (bx - ax) * hi, ay + (by - ay) * hi])
                        lows.append(now)
                f0, was = f1, now
            out.append([bx, by])
            lows.append(was)
            moved.append(len(out) - 1)
        runs = []
        for i, f in enumerate(lows):
            if f and runs and runs[-1][1] == i - 1:
                runs[-1][1] = i
            elif f:
                runs.append([i, i])
        return out, [moved[g] for g in gi], [r for r in runs if r[1] > r[0]]

    def enc_trips(trips):
        """A pattern's trips compact: per set of days one list, [days, first start, then the step to each next
        start] (a line every 5 minutes is a row of 300s, which packs to almost nothing; the page turns it back into
        [start, days] in order of start, see wienTransit). A third of the file was these pairs."""
        by = {}
        for start, days in sorted(set(tuple(t) for t in trips)):
            by.setdefault(days, []).append(start)
        return [[days, starts[0]] + [b - a for a, b in zip(starts, starts[1:])] for days, starts in by.items()]

    def enc_line(pts):
        """A line compact: whole tenths of a metre (micro-degrees), the first point as it is, every other as the step
        from the one before, all in one flat list (the page turns it back, see wienTransit)."""
        out, px, py = [], 0, 0
        for n, (x, y) in enumerate(pts):
            ix, iy = round(x * 1e6), round(y * 1e6)
            out += [ix, iy] if n == 0 else [ix - px, iy - py]
            px, py = ix, iy
        return out

    routes_fixed = [0]
    out_patterns, rt_index = [], []
    for p in patterns.values():
        offs = [int(statistics.median(col)) for col in zip(*p["offs"])]
        line = p["line"] or [(stops[i][1], stops[i][2]) for i in p["s"]]
        osm = None
        # (a line under another name in OpenStreetMap: the Badner Bahn is BB in the timetable, WLB there)
        cands = osm_lines.get(routes[p["r"]][0], []) or osm_lines.get({"BB": "WLB"}.get(routes[p["r"]][0], ""), [])
        if cands:
            pts = [(stops[i][1], stops[i][2]) for i in p["s"]]
            scored = sorted(((along_fit(c[0], pts), c) for c in cands), key=lambda x: x[0][0])
            # two lines that fit the stops alike (a line and its variant round another block): the one as long as
            # the feed's course between the first stop and the last
            if p["line"] and len(scored) > 1 and scored[1][0][0] < scored[0][0][0] + 2:
                def span(sc):
                    pr, c = sc[0][2], sc[1][0]
                    return pr[0][1] * -math.hypot((c[pr[0][0] + 1][0] - c[pr[0][0]][0]) * skx, (c[pr[0][0] + 1][1] - c[pr[0][0]][1]) * sky) \
                        + pr[-1][1] * math.hypot((c[pr[-1][0] + 1][0] - c[pr[-1][0]][0]) * skx, (c[pr[-1][0] + 1][1] - c[pr[-1][0]][1]) * sky) \
                        + length(c[pr[0][0]:pr[-1][0] + 1])
                course, alike = length(p["line"]), scored[0][0][0] + 2
                scored.sort(key=lambda sc: abs(span(sc) - course) if sc[0][0] < alike and sc[0][2] else 1e9)
            (mean, near, osm_proj), (best_line, best_flags) = scored[0]
            # every stop along it; at a terminus where OpenStreetMap's route ends a little before the stop (it maps
            # the platform's end, not the stop's point) up to 300 m off: the train ends there
            far = [i for i, (x, y) in enumerate(pts) if osm_proj and
                   math.hypot((osm_proj[i][2][0] - x) * skx, (osm_proj[i][2][1] - y) * sky) > 50] if osm_proj else [0]
            ends_ok = all(i in (0, len(pts) - 1) and math.hypot((osm_proj[i][2][0] - pts[i][0]) * skx, (osm_proj[i][2][1] - pts[i][1]) * sky) < 300
                          for i in far)
            if os.environ.get("DEBUG_OSM") == routes[p["r"]][0]:
                print("fit", routes[p["r"]][0], len(pts), "stops:", [(round(m), n) for (m, n, _), _ in scored], "far", far, flush=True)
            kind = str(routes[p["r"]][1])
            # a tram or train trip that leaves its route's line only at its ends (from or to a depot, a short turn
            # by another loop): on OpenStreetMap's line in between, on the timetable's own course at the ends
            if far and kind in ("0", "1", "2") and not (kind == "1" and ends_ok) and p["line"] and len(p["line"]) > 1:
                hybrid = hybrid_line(p["line"], best_line, best_flags, osm_proj, far, pts)
                if hybrid:
                    best_line, best_flags, osm_proj = hybrid
                    far, ends_ok, mean = [], True, 0
            if far and kind != "1":
                ends_ok = False   # only the U-Bahn (a bus keeps to streets, a tram to its loops at the ends)
            if mean < 25 and ends_ok:
                # the line reaches on to such a terminus, along the track's own direction
                if far:
                    def onward(end, back, stop):
                        # the point abreast of the stop on the track's straight continuation (not the stop's own
                        # point: that lies between the two tracks, and both would bend to meet in it)
                        ux, uy = (end[0] - back[0]) * skx, (end[1] - back[1]) * sky
                        ul = math.hypot(ux, uy) or 1.0
                        along = max(0.0, ((stop[0] - end[0]) * skx * ux + (stop[1] - end[1]) * sky * uy) / ul)
                        return (end[0] + ux / ul * along / skx, end[1] + uy / ul * along / sky)

                    def some_way_in(c):
                        return next((q for q in c[1:] if math.hypot((q[0] - c[0][0]) * skx, (q[1] - c[0][1]) * sky) > 15), c[-1])

                    best_line = ([onward(best_line[0], some_way_in(best_line), pts[0])] if 0 in far else []) + list(best_line) \
                        + ([onward(best_line[-1], some_way_in(best_line[::-1]), pts[-1])] if len(pts) - 1 in far else [])
                    best_flags = ([best_flags[0]] if 0 in far else []) + list(best_flags) + ([best_flags[-1]] if len(pts) - 1 in far else [])
                    osm_proj = along_fit(best_line, pts)[2]
                osm, osm_flags = best_line, best_flags
                line = osm
                osm_used[0] += 1
        bus = str(routes[p["r"]][1]) == "3"
        way = matched(line) if bus and not osm and line and len(line) > 1 else None
        if way:
            line = round_corners(way)
        # where each stop sits on the shape: its projection onto the nearest stretch of the line (not the nearest
        # corner), searched forward from the stop before and not much further than the way there, so a loop's way
        # back is not taken. The stops become corners of the line themselves, so simplifying it cannot move them
        kx, ky = 111320 * math.cos(math.radians(LAT)), 110540
        seg_len = [math.hypot((line[k + 1][0] - line[k][0]) * kx, (line[k + 1][1] - line[k][1]) * ky) for k in range(len(line) - 1)]
        cum = [0.0]
        for d in seg_len:
            cum.append(cum[-1] + d)
        proj, last_k, last_t, last_at, last_xy = [], 0, 0.0, 0.0, None
        # on OpenStreetMap's line the stops sit where the fit found them (the same search that accepted the line)
        for i in ([] if osm else p["s"]):
            x, y = stops[i][1], stops[i][2]
            if len(line) < 2:
                proj.append((0, 0.0, (x, y)))
                continue
            # (the first stop anywhere along the course: the feed's course is the whole trip's, also where the trip
            # was cut to the city and begins far down it)
            reach = last_at + 3 * math.hypot((x - last_xy[0]) * kx, (y - last_xy[1]) * ky) + 800 if last_xy else cum[-1]
            cands = []
            for k in range(last_k, len(line) - 1):
                if cum[k] > reach:
                    break
                (ax, ay), (bx, by) = line[k], line[k + 1]
                dx, dy = (bx - ax) * kx, (by - ay) * ky
                l2 = dx * dx + dy * dy
                t = max(0.0, min(1.0, ((x - ax) * kx * dx + (y - ay) * ky * dy) / l2)) if l2 else 0.0
                if k == last_k:
                    t = max(t, last_t)
                px, py = ax + (bx - ax) * t, ay + (by - ay) * t
                cands.append((math.hypot((px - x) * kx, (py - y) * ky), k, t, (px, py)))
            if not cands:
                k = len(line) - 2
                cands = [(0.0, k, 1.0, line[-1])]
            best = min(c[0] for c in cands)
            # the first pass close to the stop (a later one only if it is clearly nearer)
            d, k, t, xy = next(c for c in cands if c[0] <= best + 15)
            # a bus stop's point on the street axis too, so the line does not step aside to it and back
            head = ((line[k + 1][0] - line[k][0]) * skx, (line[k + 1][1] - line[k][1]) * sky) if len(line) > 1 else None
            proj.append((k, t, snap_pt(*xy, heading=head) if bus and road_grid and not way and not osm else xy))
            last_k, last_t, last_at, last_xy = k, t, cum[k] + seg_len[k] * t, (x, y)
        if osm:
            proj = list(osm_proj)
        pts, gi2 = [], []
        for n, (k, t, xy) in enumerate(proj):
            if n == 0:
                pts.append(list(xy)); gi2.append(0)
                continue
            k0, t0, xy0 = proj[n - 1]
            piece = [list(xy0)] + [list(line[j]) for j in range(k0 + 1, k + 1)] + [list(xy)]
            # a bus between two stops on the streets; the stops themselves stay fixed points, so a real way into a
            # side street to a stop and back out is kept
            if bus and not way and not osm:
                piece = [list(q) for q in on_street([tuple(q) for q in piece])]
                piece[0], piece[-1] = list(xy0), list(xy)
            # OpenStreetMap's lines keep their curves (finer); the others as before, a bus line's corners rounded
            piece = rdp(piece, 0.000012 if osm else 0.00002 if bus else 0.00004) if len(piece) > 2 else piece
            # no line has corners: every bend an arc, as wide as the vehicle needs (track for the U-Bahn and trains,
            # tighter for trams, a bus turning); after simplifying, which would cut the arcs off again
            kind = str(routes[p["r"]][1])
            piece = [list(q) for q in round_corners([tuple(q) for q in piece], radius=60.0 if kind in ("1", "2") else 20.0 if kind == "0" else 15.0)]
            pts.extend(piece[1:]); gi2.append(len(pts) - 1)
        keep = pts
        # a bus line once more without turns back on itself (the stops' points and the simplifying can leave some);
        # the stops' own points stay where they are
        if str(routes[p["r"]][1]) == "3" and not osm:
            stopset, changed = set(gi2), True
            while changed:
                changed = False
                for i in range(1, len(keep) - 1):
                    ax, ay = (keep[i][0] - keep[i - 1][0]) * kx, (keep[i][1] - keep[i - 1][1]) * ky
                    bx, by = (keep[i + 1][0] - keep[i][0]) * kx, (keep[i + 1][1] - keep[i][1]) * ky
                    la, lb = math.hypot(ax, ay), math.hypot(bx, by)
                    if not (la < 0.5 or lb < 0.5 or ((ax * bx + ay * by) / (la * lb) < -0.5 and min(la, lb) < 40)):
                        continue
                    # the corner goes; at a stop the stop stays and the near end of its short leg goes instead
                    drop = i if i not in stopset else (i - 1 if la <= lb else i + 1)
                    if drop in stopset or drop <= 0 or drop >= len(keep) - 1:
                        continue
                    del keep[drop]
                    gi2 = [g - 1 if g > drop else g for g in gi2]
                    stopset, changed = set(gi2), True
                    break
        # what the arcs leave: a corner drawn with several points a few metres apart (a junction, a small roundabout:
        # an arc set into each fits only a metre or two), a corner at a stop (the arcs are set from stop to stop and
        # never at one), the join of two ways at a switch. The whole line is smoothed once more, over the stops too:
        # U-Bahn over 30 m of track, a tram over 12 m, a bus over 16 m of street
        kind = str(routes[p["r"]][1])
        if len(keep) > 2:
            keep, gi2 = smooth_line(keep, gi2, 15.0 if kind in ("1", "2") else 6.0 if kind == "0" else 8.0)
        # the timetable says minutes only, so several stops in a row share one: the times in between are spread by the
        # way, from where the minute changes to where it changes next (no vehicle covers a stretch in no time)
        at = [0.0]
        for n in range(1, len(keep)):
            at.append(at[-1] + math.hypot((keep[n][0] - keep[n - 1][0]) * kx, (keep[n][1] - keep[n - 1][1]) * ky))
        sd = [at[g] for g in gi2]
        anchors = [0] + [n for n in range(1, len(offs)) if offs[n] > offs[n - 1]]
        if anchors[-1] != len(offs) - 1:
            anchors.append(len(offs) - 1)
        smooth = list(offs)
        for a, b in zip(anchors, anchors[1:]):
            span = sd[b] - sd[a]
            for n in range(a + 1, b):
                f = (sd[n] - sd[a]) / span if span > 0 else (n - a) / (b - a)
                smooth[n] = int(round(offs[a] + (offs[b] - offs[a]) * f))
        offs = smooth
        # a stretch faster than the vehicle can go (a bus said to cover 2 km in a minute after five minutes at a stop):
        # it leaves earlier, the time taken from the slack before it, so it arrives when the timetable says
        vmax = {0: 50, 1: 80, 2: 120, 3: 55}.get(int(routes[p["r"]][1]), 60) / 3.6
        for k in range(len(offs) - 1):
            deficit = (sd[k + 1] - sd[k]) / vmax - (offs[k + 1] - offs[k])
            for j in range(k, 0, -1):
                if deficit <= 0.5:
                    break
                slack = (offs[j] - offs[j - 1]) - (sd[j] - sd[j - 1]) / vmax
                if slack <= 0:
                    continue
                take = int(math.ceil(min(slack, deficit)))
                for m in range(j, k + 1):
                    offs[m] -= take
                deficit -= take
            # the first stretch has nothing before it: the trip starts that much earlier instead
            if k == 0 and deficit > 0.5:
                early = int(math.ceil(deficit))
                offs = [0] + [o + early for o in offs[1:]]
                p["trips"] = [(t[0] - early,) + tuple(t[1:]) for t in p["trips"]]
                for t in p["ids"]:
                    t[0] -= early
        runs = []
        if osm and any(osm_flags):
            keep, gi2, runs = under_runs(keep, gi2, osm, osm_flags)
        out_patterns.append({"r": p["r"], "s": p["s"], "o": offs,
                             "g": enc_line(keep), "gi": gi2, **({"m": 1} if osm else {}), **({"u": runs} if runs else {}),
                             "t": enc_trips(p["trips"])})
        rt_index.append(p)
    print("trips on OpenStreetMap's own lines:", osm_used[0], "of", len(out_patterns))
    print("bus stretches driven on the streets instead of straight across:", routes_fixed[0])
    if asked[0]:
        json.dump(match_cache, open(cache_path, "w"), separators=(",", ":"))
    print("bus courses matched to the streets:", sum(1 for v in match_cache.values() if v), "of", len(match_cache))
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
    out = {"week": monday, "stops": stops, "routes": routes, "patterns": out_patterns, "foot": foot, "enc": 2}
    # (a new name for the new format: a page still open with the code before reads transit.json as it was)
    path = os.path.join(ROOT, "site", "data", slug, "transit2.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    json.dump(out, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
    print(slug, len(stops), "stops", len(routes), "routes", len(out_patterns), "patterns",
          sum(len(t) - 1 for p in out_patterns for t in p["t"]), "trips", len(foot), "footpaths", os.path.getsize(path) // 1024, "KB")
    if KIND_RT != "wl":
        write_rt_index(slug, rt_index, KIND_RT.startswith("gtfsrt"), KIND_RT == "hfp")


def basic_type(t):
    """A GTFS route type, extended ones (Google's list: 100-117 rail, 200 coach, 400-405 urban rail, 700-716 bus,
    800 trolleybus, 900-906 tram, 1000 water, 1300 aerial, 1400 funicular) as the basic kind: 0 tram, 1 metro,
    2 rail, 3 bus (a trolleybus too), else what it was (dropped unless the feed table asks for it)."""
    if t < 100:
        return 3 if t == 11 else t
    if 100 <= t < 200:
        return 2
    if 400 <= t < 500:
        return 1
    if 700 <= t <= 800:
        return 3
    if 900 <= t < 1000:
        return 0
    return t   # (200 a coach, 1000 a ferry, 1300 a cable car ...)


def write_rt_index(slug, pats, with_ids, with_starts):
    """The real-time index (see the module's doc): which trip is which in the operator's own words."""
    sid, sidx, out = [], {}, []
    all_ids = [t[1] for p in pats for t in p["ids"]]
    pre = os.path.commonprefix(all_ids) if with_ids and len(all_ids) > 1 else ""
    for p in pats:
        s = []
        for g in p["key_sids"]:
            if g not in sidx:
                sidx[g] = len(sid)
                sid.append(g)
            s.append(sidx[g])
        # one entry per trip and start here (the same trip on several days of the week: once)
        seen, ts = set(), []
        for t0, tid, own in sorted(p["ids"]):
            if (t0, tid) in seen:
                continue
            seen.add((t0, tid))
            ts.append((t0, tid, own))
        e = {"r": p["route_id"], "d": int(p["dir"] or 0), "s": s}
        if with_ids or with_starts:
            starts = [t[0] for t in ts]
            e["t"] = [starts[0]] + [b - a for a, b in zip(starts, starts[1:])] if starts else []
        if with_starts:
            own = [t[2] - t[0] for t in ts]
            if any(own):
                e["o"] = own
        if with_ids:
            e["i"] = [t[1][len(pre):] for t in ts]
        out.append(e)
    path = os.path.join(ROOT, "site", "data", slug, "rt-index.json")
    json.dump({"sid": sid, "pre": pre, "p": out}, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
    print("rt-index", len(sid), "stop ids", sum(len(e.get("t", [])) for e in out), "trips", os.path.getsize(path) // 1024, "KB")


if __name__ == "__main__":
    main()
