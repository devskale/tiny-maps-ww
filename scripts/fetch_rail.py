#!/usr/bin/env python3
"""Austria's trains by timetable, in one command: the ÖBB timetable (GTFS) from data.oebb.at, the railway tunnels
from OpenStreetMap, then rail.py, which writes site/data/rail/ (see there).

usage: fetch_rail.py [YEAR | URL] [WEEK_MONDAY YYYYMMDD]
The timetable: "GTFS Fahrplan" of ÖBB-Personenverkehr AG (https://data.oebb.at/de/datensaetze~soll-fahrplan-gtfs~),
licence CC BY 4.0. Its download page asks to accept the portal's terms of use (CC BY 4.0; no unlawful, racist,
discriminatory or pornographic use; ÖBB trademarks only with permission), which the map's owner did; the file itself
lies at a fixed address per timetable year: GTFS_Fahrplan_<year>.zip, the year the timetable period mostly runs in
(the 2026 file runs from 14 Dec 2025 to 12 Dec 2026). One file a year, published around the change of timetable in
mid-December: without YEAR the next year's file is tried first, then this year's, then the address the dataset
page's download button holds (ÖBB has named the file otherwise before); a URL takes that file. The download goes to
data/rail/gtfs.zip, or into the folder in RAIL_DATA (it is about 175 MB; keep it off a worn disk), OpenStreetMap's railway tunnels and
lines without overhead wire to tunnels.osm.json and diesel.osm.json beside it (fetched once; delete them to fetch
them again)."""
import datetime as dt, json, os, re, subprocess, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://static.web.oebb.at/open-data/soll-fahrplan-gtfs/GTFS_Fahrplan_{year}.zip"
PAGE = "https://data.oebb.at/de/datensaetze~soll-fahrplan-gtfs~"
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
# (YEAR, or the file's whole address when ÖBB names it otherwise: the 2024 file was GTFS_OP_2024_obb.zip)
given = args.pop(0) if args and (len(args[0]) == 4 or args[0].startswith("https://")) else None
year = given if given and len(given) == 4 else None
urls = [given] if given and given.startswith("https://") else [URL.format(year=y) for y in ([year] if year else [str(dt.date.today().year + 1), str(dt.date.today().year)])]


def dataset_url():
    """The address the dataset page's download button holds (data-download), when the file is named otherwise."""
    req = urllib.request.Request(PAGE, headers={"User-Agent": "tiny-maps-build/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        m = re.search(r'data-download="(https://[^"]+\.zip)"', r.read().decode("utf-8", "replace"))
    return m.group(1) if m else None


def download(url):
    # (asked only whether it changed when the last copy is still here, see scripts/rail_europe.py download: a 304 keeps it)
    meta, cond = out + ".http.json", {}
    if os.path.exists(out) and os.path.exists(meta):
        try:
            m = json.load(open(meta))
            if m.get("url") == url:
                if m.get("etag"): cond["If-None-Match"] = m["etag"]
                if m.get("modified"): cond["If-Modified-Since"] = m["modified"]
        except ValueError:
            pass
    req = urllib.request.Request(url, headers={"User-Agent": "tiny-maps-build/1.0", **cond})
    try:
        with urllib.request.urlopen(req, timeout=900) as r, open(out + ".part", "wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)
            tag = {"url": url, "etag": r.headers.get("ETag"), "modified": r.headers.get("Last-Modified")}
    except urllib.error.HTTPError as e:
        if e.code == 304:
            print("timetable", url, "unchanged")
            return True
        print("timetable", url, e.code, file=sys.stderr)
        return False
    os.replace(out + ".part", out)
    json.dump(tag, open(meta, "w"))
    print("timetable", url, os.path.getsize(out) // 1000000, "MB")
    return True


if not any(download(u) for u in urls):
    found = None if given else dataset_url()
    if not found or found in urls or not download(found):
        raise SystemExit("no timetable file found: " + ", ".join(urls + ([found] if found else [])))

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
