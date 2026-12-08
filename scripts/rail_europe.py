#!/usr/bin/env python3
"""Europe's trains by timetable, in one command (docs/trains-europe.md): every feed of scripts/rail_feeds.py
downloaded, the ones without courses matched onto OpenStreetMap's railways (pfaedle), the build (scripts/rail.py) into
a fresh folder, checked against the last good one, and only then site/data/rail-eu linked to it. A failed step or a
build that looks wrong keeps the old data in place and sends an ntfy note (the network monitor's settings,
~/.config/network-monitor/config.json, when there; else only the log). Never deploys: scripts/rail_update.sh does.

  RAIL_HOME=/mnt/linux-data/tiny-maps/rail-eu python3 -I scripts/rail_europe.py

RAIL_HOME holds everything (keep it off a worn disk): <feed>/gtfs.zip and its matched copy, osm/ (the railway extract
and what rail_osm.py makes of it, refreshed when older than OSM_DAYS, 30), site/<build>/ (each build in a folder of
its own; old ones are not deleted, see the docs), last-good.json. Tools: PFAEDLE (the pfaedle binary and pfaedle.cfg
beside it, default RAIL_HOME/../tools/pfaedle/build/pfaedle), OSMIUM (default the osmium container "podman run --rm
-v RAIL_HOME/..:RAIL_HOME/.. localhost/osmium osmium"), the Geofabrik extract europe-latest.osm.pbf in RAIL_HOME/../osm.
FEEDS=at,de-fv picks feeds (default: all but those marked draft in rail_feeds.py); WEEK_<feed>=YYYYMMDD fixes a feed's
reference week."""
import datetime as dt, json, math, os, shlex, subprocess, sys, time, urllib.error, urllib.request, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from rail_feeds import FEEDS   # noqa: E402

HOME = Path(os.environ.get("RAIL_HOME", "/mnt/linux-data/tiny-maps/rail-eu"))
TOOLS = HOME.parent / "tools"
PFAEDLE = Path(os.environ.get("PFAEDLE", TOOLS / "pfaedle" / "build" / "pfaedle"))
OSM_DIR = HOME.parent / "osm"
OSMIUM = shlex.split(os.environ.get("OSMIUM", f"podman run --rm -v {HOME.parent}:{HOME.parent} localhost/osmium osmium"))
LINK = ROOT / "site" / "data" / "rail-eu"
UA = {"User-Agent": "tiny-maps-build/1.0 (+https://github.com/marselnenaj/tiny-maps)"}
# a build is not taken when a feed brings fewer than this share of its trains of the last good build
SHRINK = 0.8


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def note(title, message):
    """An ntfy push, as the other monitors send them (network monitor settings); without them only the log."""
    log("NOTE", title, "-", message)
    try:
        cfg = json.loads((Path.home() / ".config" / "network-monitor" / "config.json").read_text())["ntfy"]
        tok = Path(cfg["token_file"]).read_text().strip()
        data = {"topic": cfg.get("topic", "pi"), "title": title, "message": message, "priority": 4}
        req = urllib.request.Request(cfg["url"], data=json.dumps(data).encode(), method="POST",
                                     headers={"Authorization": "Bearer " + tok, "Content-Type": "application/json"})
        urllib.request.urlopen(req, timeout=10).read()
    except Exception as e:
        log("ntfy:", e)


def download(url, out, headers=None):
    out.parent.mkdir(parents=True, exist_ok=True)
    # (asked only whether it changed, when the last copy is still here: the server's ETag and Last-Modified of that copy
    # are kept beside it, a 304 leaves it as it is and nothing is sent; the feeds' servers are spared a full download
    # twice a week of a file that changes far less often)
    meta = Path(str(out) + ".http.json")
    cond = {}
    if out.exists() and meta.exists():
        try:
            m = json.loads(meta.read_text())
            if m.get("url") == url:
                if m.get("etag"): cond["If-None-Match"] = m["etag"]
                if m.get("modified"): cond["If-Modified-Since"] = m["modified"]
        except ValueError:
            pass
    req = urllib.request.Request(url, headers={**UA, **(headers or {}), **cond})
    try:
        r = urllib.request.urlopen(req, timeout=900)
    except urllib.error.HTTPError as e:
        if e.code == 304:
            log("unchanged", url)
            return
        raise
    with r, open(str(out) + ".part", "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
        tag = {"url": url, "etag": r.headers.get("ETag"), "modified": r.headers.get("Last-Modified")}
    os.replace(str(out) + ".part", out)
    meta.write_text(json.dumps(tag))
    log("downloaded", url, out.stat().st_size // 1000, "KB")


def fetch(fid, conf):
    out = HOME / fid / "gtfs.zip"
    if "{year}" in conf.get("url", ""):
        # (one file a timetable year, named by it: next year's first, from the timetable change in December)
        y = dt.date.today().year
        for year in (y + 1, y):
            try:
                download(conf["url"].format(year=year), out)
                return out
            except urllib.error.HTTPError as e:
                log(fid, year, e.code)
        raise RuntimeError(f"{fid}: no timetable file")
    if conf.get("api"):
        # (a dataset whose file changes its address with every upload, data.public.lu's: the newest zip it lists)
        meta = json.loads(urllib.request.urlopen(urllib.request.Request(conf["api"], headers=UA), timeout=60).read())
        res = sorted((r for r in meta["resources"] if (r.get("url") or "").endswith(".zip")), key=lambda r: r.get("last_modified") or "", reverse=True)
        download(res[0]["url"], out)
        return out
    if conf.get("parts"):
        # (one feed from several files of the same publisher, Entur's per operator: their rows put together, a row
        # two of them share (a stop, a calendar day) once)
        import csv, io
        files = []
        for i, url in enumerate(conf["parts"]):
            p = HOME / fid / "parts" / f"{i}.zip"
            download(url, p, conf.get("headers"))
            files.append(zipfile.ZipFile(p))
        names = sorted({os.path.basename(n) for z in files for n in z.namelist() if n.endswith(".txt")})
        with zipfile.ZipFile(str(out) + ".part", "w", zipfile.ZIP_DEFLATED, compresslevel=1) as w:
            for name in names:
                heads, seen = [], set()
                for z in files:
                    n = next((m for m in z.namelist() if os.path.basename(m) == name), None)
                    if n:
                        with z.open(n) as f:
                            heads += [h for h in next(csv.reader(io.TextIOWrapper(f, "utf-8-sig"))) if h not in heads]
                with w.open(name, "w") as raw, io.TextIOWrapper(raw, "utf-8", newline="") as o:
                    cw = csv.DictWriter(o, fieldnames=heads)
                    cw.writeheader()
                    for z in files:
                        n = next((m for m in z.namelist() if os.path.basename(m) == name), None)
                        if not n:
                            continue
                        with z.open(n) as f:
                            for r in csv.DictReader(io.TextIOWrapper(f, "utf-8-sig")):
                                if name in ("stops.txt", "agency.txt", "calendar_dates.txt", "calendar.txt", "feed_info.txt", "transfers.txt"):
                                    k = tuple(r.values())
                                    if k in seen:
                                        continue
                                    seen.add(k)
                                cw.writerow(r)
        os.replace(str(out) + ".part", out)
        log(fid, "put together from", len(files), "files")
        return out
    download(conf["url"], out, conf.get("headers"))
    return out


def osm():
    """OpenStreetMap's railways for the build: tunnels, lines without wire, tracks (rail_osm.py), refreshed monthly."""
    tracks = HOME / "osm" / "station_graph.json"
    days = float(os.environ.get("OSM_DAYS", "30"))
    if tracks.exists() and time.time() - tracks.stat().st_mtime < days * 86400:
        return
    src = OSM_DIR / "europe-latest.osm.pbf"
    if not src.exists() or time.time() - src.stat().st_mtime > days * 86400:
        OSM_DIR.mkdir(parents=True, exist_ok=True)
        subprocess.run(["aria2c", "-x", "4", "-s", "4", "--file-allocation=none", "--allow-overwrite=true", "--console-log-level=warn",
                        "-d", str(OSM_DIR), "-o", "europe-latest.osm.pbf", "https://download.geofabrik.de/europe-latest.osm.pbf"], check=True)
    rail = OSM_DIR / "europe-rail.osm.pbf"
    subprocess.run(OSMIUM + ["tags-filter", str(src), "nwr/railway", "nwr/public_transport=stop_position,platform,station,stop_area",
                             "r/route=train,railway,tracks,light_rail", "-o", str(rail), "--overwrite"], check=True)
    trk = OSM_DIR / "tracks.osm.pbf"
    subprocess.run(OSMIUM + ["tags-filter", str(rail), "w/railway=rail,narrow_gauge,light_rail", "-o", str(trk), "--overwrite"], check=True)
    seq = OSM_DIR / "tracks.geojsonseq"
    subprocess.run(OSMIUM + ["export", str(trk), "-f", "geojsonseq", "--geometry-types=linestring", "-a", "type,id", "-o", str(seq), "--overwrite"], check=True)
    subprocess.run([sys.executable, "-I", str(ROOT / "scripts" / "rail_osm.py"), "extract", str(seq), "-11", "34", "42", "72", str(HOME / "osm")], check=True)
    # the platforms, for the tracks a train stands on in a big station (rail_osm.py stations: station_tracks.json and
    # station_graph.json, the tracks around them)
    plat = OSM_DIR / "platforms.osm.pbf"
    subprocess.run(OSMIUM + ["tags-filter", str(rail), "nwr/railway=platform,platform_edge", "nwr/public_transport=platform", "-o", str(plat), "--overwrite"], check=True)
    pseq = OSM_DIR / "platforms.geojsonseq"
    subprocess.run(OSMIUM + ["export", str(plat), "-f", "geojsonseq", "-a", "type,id", "-o", str(pseq), "--overwrite"], check=True)
    subprocess.run([sys.executable, "-I", str(ROOT / "scripts" / "rail_osm.py"), "stations", str(seq), str(pseq), str(HOME / "osm" / "station_tracks.json")], check=True)


def rail_only(gz, out, kinds=None, conf_routes=None):
    """A feed of all public transport (Switzerland's: 1.5 GB of stop times) cut to its trains (route_type 2 and 100 to
    199) before pfaedle: their routes, trips, stop times and stops (with their stations), the calendars and agencies
    whole; with kinds (SNCF's) only the trips whose first stop point names one of those services. Written into out,
    streamed."""
    import csv, io, re
    with zipfile.ZipFile(gz) as z:
        names = {os.path.basename(n): n for n in z.namelist() if n.endswith(".txt")}
        def rows(name):
            return csv.DictReader(io.TextIOWrapper(z.open(names[name]), "utf-8-sig"))
        def write(name, keep):
            src = rows(name)
            with open(out / name, "w", newline="", encoding="utf-8") as f:
                w = csv.DictWriter(f, fieldnames=src.fieldnames)
                w.writeheader()
                n = 0
                for r in src:
                    if keep(r):
                        w.writerow(r)
                        n += 1
            return n
        rail = lambda t: t == "2" or (t.isdigit() and 100 <= int(t) < 200)
        wanted = conf_routes or None
        routes = {r["route_id"] for r in rows("routes.txt") if rail(r["route_type"]) and (wanted is None or (r.get("route_short_name") or "").strip() in wanted)}
        want = None
        if kinds:
            # (the service of each trip by its first stop: one pass over the stop times first)
            want, seen = set(), set()
            for r in rows("stop_times.txt"):
                if r["trip_id"] not in seen:
                    seen.add(r["trip_id"])
                    if re.sub(r"^.*StopPoint:OCE(.+)-[^-]*$", r"\1", r["stop_id"]) in kinds:
                        want.add(r["trip_id"])
        trips = set()
        write("trips.txt", lambda r: r["route_id"] in routes and (want is None or r["trip_id"] in want) and not trips.add(r["trip_id"]))
        used = {r["route_id"] for r in rows("trips.txt") if r["trip_id"] in trips}
        write("routes.txt", lambda r: r["route_id"] in used)
        stops = set()
        n = write("stop_times.txt", lambda r: r["trip_id"] in trips and not stops.add(r["stop_id"]))
        parents = {r.get("parent_station") for r in rows("stops.txt") if r["stop_id"] in stops} - {None, ""}
        write("stops.txt", lambda r: r["stop_id"] in stops or r["stop_id"] in parents)
        for name in ("agency.txt", "calendar.txt", "calendar_dates.txt", "feed_info.txt"):
            if name in names:
                write(name, lambda r: True)
    log("kept the trains:", len(routes), "routes,", len(trips), "trips,", n, "stop times,", len(stops), "stops")


def measure(fid, gz):
    """A feed with its own courses but no distances along them (Fintraffic's): each course's points measured from its
    start (shape_dist_traveled, metres), each trip's stops placed on its course in order (the nearest point of the
    course from where the last stop lay on, within 300 m where it can), written into measured.zip beside it."""
    import csv, io
    out = HOME / fid / "measured.zip"
    with zipfile.ZipFile(gz) as z:
        names = {os.path.basename(n): n for n in z.namelist() if n.endswith(".txt")}

        def rows(name):
            return csv.DictReader(io.TextIOWrapper(z.open(names[name]), "utf-8-sig"))
        pts = {}
        for r in rows("shapes.txt"):
            pts.setdefault(r["shape_id"], []).append((int(r["shape_pt_sequence"]), float(r["shape_pt_lon"]), float(r["shape_pt_lat"])))
        meas = {}
        for sid, p in pts.items():
            p.sort()
            kx = 111320 * math.cos(math.radians(p[0][2]))
            xy = [(x * kx, y * 110540) for _, x, y in p]
            d = [0.0]
            for (x0, y0), (x1, y1) in zip(xy, xy[1:]):
                d.append(d[-1] + math.hypot(x1 - x0, y1 - y0))
            meas[sid] = (p, xy, d, kx)
        stop_xy = {r["stop_id"]: (float(r["stop_lon"]), float(r["stop_lat"])) for r in rows("stops.txt") if r.get("stop_lon")}
        shape_of = {r["trip_id"]: r.get("shape_id") or "" for r in rows("trips.txt")}
        tmp = str(out) + ".part"
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as w:
            for base, n in names.items():
                if base in ("shapes.txt", "stop_times.txt"):
                    continue
                w.writestr(base, z.read(n))
            buf = io.StringIO()
            cw = csv.writer(buf)
            cw.writerow(["shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence", "shape_dist_traveled"])
            for sid, (p, xy, d, kx) in meas.items():
                for (q, x, y), dd in zip(p, d):
                    cw.writerow([sid, y, x, q, round(dd, 1)])
            w.writestr("shapes.txt", buf.getvalue())
            src = rows("stop_times.txt")
            buf = io.StringIO()
            cw = csv.DictWriter(buf, fieldnames=[f for f in src.fieldnames if f != "shape_dist_traveled"] + ["shape_dist_traveled"])
            cw.writeheader()
            cur, at, far = None, 0, 0
            for r in src:
                if r["trip_id"] != cur:
                    cur, at = r["trip_id"], 0
                m = meas.get(shape_of.get(cur, ""))
                s = stop_xy.get(r["stop_id"])
                sd = ""
                if m and s:
                    p, xy, d, kx = m
                    sx, sy = s[0] * kx, s[1] * 110540
                    best, bi, bt = None, at, 0.0
                    for i in range(at, len(xy) - 1):
                        (x0, y0), (x1, y1) = xy[i], xy[i + 1]
                        dx, dy = x1 - x0, y1 - y0
                        l2 = dx * dx + dy * dy
                        t = max(0.0, min(1.0, ((sx - x0) * dx + (sy - y0) * dy) / l2)) if l2 else 0.0
                        e = math.hypot(x0 + dx * t - sx, y0 + dy * t - sy)
                        if best is None or e < best:
                            best, bi, bt = e, i, t
                        # (the first close pass is the stop's: a course may come by the same station again later)
                        if best < 300 and e > best + 3000:
                            break
                    if best is not None:
                        at = bi
                        sd = round(d[bi] + (d[bi + 1] - d[bi]) * bt, 1) if bi + 1 < len(d) else round(d[-1], 1)
                        far += best > 300
                r["shape_dist_traveled"] = sd
                cw.writerow(r)
            w.writestr("stop_times.txt", buf.getvalue())
    os.replace(tmp, out)
    log(fid, "measured", len(meas), "courses;", far, "stops over 300 m from their course")
    return out


def match(fid, gz):
    """A feed without courses, matched onto the railways by pfaedle (unpacked into its folder, the files written over
    each time, and packed again)."""
    work = HOME / fid / "match"
    (work / "in").mkdir(parents=True, exist_ok=True)
    if FEEDS[fid].get("filter") == "rail":
        rail_only(gz, work / "in", FEEDS[fid].get("kinds"), FEEDS[fid].get("cats"))
    else:
        with zipfile.ZipFile(gz) as z:
            for n in z.namelist():
                base = os.path.basename(n)
                # (pfaedle checks pathways strictly; the trains need none)
                if base.endswith(".txt") and base not in ("pathways.txt",):
                    (work / "in" / base).write_bytes(z.read(n))
    t = time.time()
    # (redraw: the feed's own courses dropped and matched again)
    subprocess.run([str(PFAEDLE), "-c", str(PFAEDLE.parent.parent / "pfaedle.cfg"), "-x", str(OSM_DIR / "europe-rail.osm.pbf"), "-m", "rail",
                    *(["-D"] if FEEDS[fid].get("redraw") else []),
                    "-o", str(work / "out"), str(work / "in")], check=True, stdout=open(work / "pfaedle.log", "w"), stderr=subprocess.STDOUT)
    # the big stations' tracks: each train given one of its own there (rail_osm.assign; rail.py takes its course into it)
    import rail_osm
    st = rail_osm.assign(str(work / "out"), str(HOME / "osm" / "station_tracks.json"), str(HOME / "osm" / "station_graph.json"))
    log(fid, "tracks at", len(st), "big stations")
    out = HOME / fid / "matched.zip"
    with zipfile.ZipFile(str(out) + ".part", "w", zipfile.ZIP_DEFLATED, compresslevel=1) as z:
        for f in sorted((work / "out").iterdir()):
            z.write(f, f.name)
    os.replace(str(out) + ".part", out)
    log(fid, "matched in", int(time.time() - t), "s")
    return out


def main():
    want = [f for f in os.environ.get("FEEDS", ",".join(k for k, c in FEEDS.items() if not c.get("draft"))).split(",") if f]
    try:
        osm()
        args = []
        for fid in want:
            conf = FEEDS[fid]
            z = fetch(fid, conf)
            if conf["shapes"] == "match":
                z = match(fid, z)
            elif conf["shapes"] == "measure":
                z = measure(fid, z)
            wk = os.environ.get("WEEK_" + fid.replace("-", "_"))
            args.append(f"{fid}={z}" + (f"@{wk}" if wk else ""))
        build = HOME / "site" / time.strftime("%Y%m%d%H%M%S")
        build.mkdir(parents=True)
        env = {**os.environ, "RAIL_DATA": str(HOME / "osm")}
        with open(build.parent / (build.name + ".log"), "w") as lf:
            subprocess.run([sys.executable, "-I", str(ROOT / "scripts" / "rail.py"), "--out", str(build), *args], check=True, env=env, stdout=lf, stderr=subprocess.STDOUT)
    except Exception as e:
        note("Züge Europa: Build fehlgeschlagen", f"{type(e).__name__}: {e}. Die alten Daten bleiben.")
        raise SystemExit(1)
    # the check: every feed there, none with far fewer trains than in the last good build, every file in its limits
    idx = json.loads((build / "index.json").read_text())
    counts = {}
    for sub in ("r", "l"):
        for f in (build / sub).glob("*.json"):
            for q in json.loads(f.read_text())["pats"]:
                for i in q.get("src", [0]):
                    counts.setdefault(idx["sources"][i]["id"], set()).add(q["id"])
    counts = {k: len(v) for k, v in counts.items()}
    good_path = HOME / "last-good.json"
    good = json.loads(good_path.read_text()) if good_path.exists() else {}
    problems = [f"{fid}: keine Züge" for fid in want if not counts.get(fid)]
    problems += [f"{fid}: {counts.get(fid, 0)} statt {n} Muster" for fid, n in good.get("counts", {}).items() if fid in want and counts.get(fid, 0) < n * SHRINK]
    big = [p.name for p in build.rglob("*.json") if p.stat().st_size > 20 * 1024 * 1024]
    problems += [f"Datei zu groß: {b}" for b in big]
    if problems:
        note("Züge Europa: neuer Build verworfen", "; ".join(problems) + f". Die alten Daten bleiben ({build.name} liegt zur Prüfung da).")
        raise SystemExit(2)
    # switch: the link made beside and moved over the old one in one step
    tmp = LINK.with_name("rail-eu.new")
    if tmp.is_symlink():
        tmp.unlink()
    tmp.symlink_to(build)
    os.replace(tmp, LINK)
    good_path.write_text(json.dumps({"build": build.name, "counts": counts, "at": time.strftime("%Y-%m-%d %H:%M")}))
    log("site/data/rail-eu ->", build, counts)


if __name__ == "__main__":
    if sys.argv[1:2] == ["note"]:
        # (rail_update.sh's notes: rail_europe.py note TITLE MESSAGE)
        note(sys.argv[2], sys.argv[3])
    else:
        main()
