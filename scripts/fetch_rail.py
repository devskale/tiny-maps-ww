#!/usr/bin/env python3
"""Austria's trains by timetable, in one command: the ÖBB timetable (GTFS) from data.oebb.at, the railway tunnels
from OpenStreetMap, then rail.py, which writes site/data/rail/ (see there).

usage: fetch_rail.py [YEAR] [WEEK_MONDAY YYYYMMDD]
The timetable: "GTFS Fahrplan" of ÖBB-Personenverkehr AG (https://data.oebb.at/de/datensaetze~soll-fahrplan-gtfs~),
licence CC BY 4.0. Its download page asks to accept the portal's terms of use (CC BY 4.0; no unlawful, racist,
discriminatory or pornographic use; ÖBB trademarks only with permission), which the map's owner did; the file itself
lies at a fixed address per timetable year: GTFS_Fahrplan_<year>.zip, the year the timetable period mostly runs in
(the 2026 file runs from 14 Dec 2025 to 12 Dec 2026). One file a year, published around the change of timetable in
mid-December: without YEAR the next year's file is tried first, then this year's. The download goes to
data/rail/gtfs.zip, or into the folder in RAIL_DATA (it is about 175 MB; keep it off a worn disk), OpenStreetMap's railway tunnels and
lines without overhead wire to tunnels.osm.json and diesel.osm.json beside it (fetched once; delete them to fetch
them again)."""
import datetime as dt, json, os, subprocess, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://static.web.oebb.at/open-data/soll-fahrplan-gtfs/GTFS_Fahrplan_{year}.zip"
OVERPASS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
# every railway tunnel in Austria's box (rail.py's box, with the corridor through Bavaria and the lines just beyond
# the borders): way geometry only
QUERIES = {
    "tunnels.osm.json": """[out:json][timeout:300];
way["railway"~"^(rail|light_rail|narrow_gauge)$"]["tunnel"~"^(yes|building_passage|culvert)$"](46.2,9.3,49.2,17.3);
out geom qt;""",
    # (the lines without overhead wire: a train that runs mostly on them is drawn as a diesel one)
    "diesel.osm.json": """[out:json][timeout:300];
way["railway"="rail"]["electrified"="no"]["usage"!~"industrial|military|tourism"]["service"!~"."](46.2,9.3,49.2,17.3);
out geom qt;""",
}

args = sys.argv[1:]
folder = os.environ.get("RAIL_DATA") or os.path.join(ROOT, "data", "rail")
os.makedirs(folder, exist_ok=True)
out = os.path.join(folder, "gtfs.zip")
year = args.pop(0) if args and len(args[0]) == 4 else None
years = [year] if year else [str(dt.date.today().year + 1), str(dt.date.today().year)]
for y in years:
    req = urllib.request.Request(URL.format(year=y), headers={"User-Agent": "tiny-maps-build/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=900) as r, open(out + ".part", "wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
    except urllib.error.HTTPError as e:
        print("timetable", y, e.code, file=sys.stderr)
        continue
    os.replace(out + ".part", out)
    print("timetable", y, os.path.getsize(out) // 1000000, "MB")
    break
else:
    raise SystemExit("no timetable file found for " + ", ".join(years))

for name, query in QUERIES.items():
    tpath = os.path.join(folder, name)
    if os.path.exists(tpath):
        continue
    for attempt in range(6):
        try:
            req = urllib.request.Request(OVERPASS[attempt % 2], data=urllib.parse.urlencode({"data": query}).encode(), headers={"User-Agent": "tiny-maps-build/1.0"})
            with urllib.request.urlopen(req, timeout=330) as r:
                body = r.read()
            n = len(json.loads(body)["elements"])
            open(tpath, "wb").write(body)
            print(name, n, "ways")
            break
        except Exception as e:
            print("overpass:", e, file=sys.stderr)
            time.sleep(15 * (attempt + 1))
subprocess.run([sys.executable, "-I", os.path.join(ROOT, "scripts", "rail.py"), out, *args], check=True, env={**os.environ, "RAIL_DATA": folder})
