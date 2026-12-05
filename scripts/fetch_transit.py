#!/usr/bin/env python3
"""A city's timetable (GTFS) for the Öffis moving on the map and the in-browser planner: Wien from the Wiener Linien
(open data, CC BY 4.0), the capitals from their own feeds (site/data/feeds.json: URL, licence, credit, real time).

usage: fetch_transit.py [SLUG] [WEEK_MONDAY YYYYMMDD]
Downloads the feed to data/<slug>/gtfs.zip, or into the folder in TRANSIT_DATA when that is set (they are 40 to 330
MB, not in the repository; keep them off a worn disk), and runs transit.py for the city. A city whose feed has no
course of its own for its buses (feeds.json "osmRoutes", London's) gets OpenStreetMap's route lines first
(fetch_routes.py). The week is this week's Monday unless given; pick one without a public holiday on a weekday, or
Tuesday runs a Sunday timetable for the whole year, and one inside the feed's dates (a feed published today often
begins today: next week's Monday is safe). The feed covers one timetable period: fetch again after each change."""
import datetime as dt, json, os, subprocess, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
slug = args.pop(0) if args and not args[0].isdigit() else "wien"
feed = json.load(open(os.path.join(ROOT, "site", "data", "feeds.json")))[slug]
folder = os.environ.get("TRANSIT_DATA") or os.path.join(ROOT, "data", slug)
out = os.path.join(folder, "gtfs.zip")
os.makedirs(folder, exist_ok=True)
req = urllib.request.Request(feed["gtfs"], headers={"User-Agent": "tiny-maps-build/1.0"})
with urllib.request.urlopen(req, timeout=900) as r, open(out + ".part", "wb") as f:
    while chunk := r.read(1 << 20):
        f.write(chunk)
os.replace(out + ".part", out)
if feed.get("osmRoutes") and not os.path.exists(os.path.join(folder, "routes.osm.json")):
    subprocess.run([sys.executable, "-I", os.path.join(ROOT, "scripts", "fetch_routes.py"), slug], check=True, env={**os.environ, "TRANSIT_DATA": folder})
today = dt.date.today()
monday = args[0] if args else (today - dt.timedelta(days=today.weekday())).strftime("%Y%m%d")
os.makedirs(os.path.join(ROOT, "site", "data", slug), exist_ok=True)
subprocess.run([sys.executable, "-I", os.path.join(ROOT, "scripts", "transit.py"), out, slug, monday], check=True, env={**os.environ, "TRANSIT_DATA": folder})
