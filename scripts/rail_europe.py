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
import datetime as dt, json, os, shlex, subprocess, sys, time, urllib.error, urllib.request, zipfile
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


def download(url, out):
    out.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=900) as r, open(str(out) + ".part", "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)
    os.replace(str(out) + ".part", out)
    log("downloaded", url, out.stat().st_size // 1000, "KB")


def fetch(fid, conf):
    out = HOME / fid / "gtfs.zip"
    if "{year}" in conf["url"]:
        # (one file a timetable year, named by it: next year's first, from the timetable change in December)
        y = dt.date.today().year
        for year in (y + 1, y):
            try:
                download(conf["url"].format(year=year), out)
                return out
            except urllib.error.HTTPError as e:
                log(fid, year, e.code)
        raise RuntimeError(f"{fid}: no timetable file")
    download(conf["url"], out)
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


def rail_only(gz, out, kinds=None):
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
        routes = {r["route_id"] for r in rows("routes.txt") if rail(r["route_type"])}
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


def match(fid, gz):
    """A feed without courses, matched onto the railways by pfaedle (unpacked into its folder, the files written over
    each time, and packed again)."""
    work = HOME / fid / "match"
    (work / "in").mkdir(parents=True, exist_ok=True)
    if FEEDS[fid].get("filter") == "rail":
        rail_only(gz, work / "in", FEEDS[fid].get("kinds"))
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
