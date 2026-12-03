#!/usr/bin/env python3
"""The Wiener Linien timetable (GTFS, open data, CC BY 4.0) for the Öffis moving on the map and the in-browser planner.

usage: fetch_transit.py [WEEK_MONDAY YYYYMMDD]
Downloads the feed to data/wien/gtfs.zip (about 100 MB, not in the repository) and runs transit.py for Wien. The week
is this week's Monday unless given; pick one without a public holiday on a weekday, or Tuesday runs a Sunday timetable
for the whole year. The feed covers one timetable year (to mid December): fetch again after each change of timetable."""
import datetime as dt, os, subprocess, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://www.wienerlinien.at/ogd_realtime/doku/ogd/gtfs/gtfs.zip"
out = os.path.join(ROOT, "data", "wien", "gtfs.zip")
os.makedirs(os.path.dirname(out), exist_ok=True)
req = urllib.request.Request(URL, headers={"User-Agent": "tiny-maps-build/1.0"})
with urllib.request.urlopen(req, timeout=300) as r, open(out + ".part", "wb") as f:
    while chunk := r.read(1 << 20):
        f.write(chunk)
os.replace(out + ".part", out)
today = dt.date.today()
monday = sys.argv[1] if len(sys.argv) > 1 else (today - dt.timedelta(days=today.weekday())).strftime("%Y%m%d")
subprocess.run([sys.executable, "-I", os.path.join(ROOT, "scripts", "transit.py"), out, "wien", monday], check=True)
