#!/usr/bin/env python3
"""The aircraft relay's world airports (relay/world-airports.json): every large and medium airport with scheduled
service and an IATA code, from OurAirports (public domain, https://ourairports.com/data/). The relay uses it to name
the airport an aircraft took off from or landed at anywhere in the world (an earlier leg of the day, the usual times
it learns), without asking any service. Run now and then; the relay only reads the file.

  python3 -I scripts/air_airports.py [airports.csv]

Rows: [ICAO, IATA, name, city, lat, lon, field height ft]
"""
import csv
import io
import json
import os
import sys
import urllib.request

URL = "https://davidmegginson.github.io/ourairports-data/airports.csv"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    if len(sys.argv) > 1:
        text = open(sys.argv[1], encoding="utf-8").read()
    else:
        req = urllib.request.Request(URL, headers={"User-Agent": "tiny-maps-air-relay/1 (+https://github.com/marselnenaj/tiny-maps)"})
        text = urllib.request.urlopen(req, timeout=60).read().decode("utf-8")
    out = []
    for r in csv.DictReader(io.StringIO(text)):
        if r["type"] not in ("large_airport", "medium_airport") or r["scheduled_service"] != "yes" or not r["iata_code"]:
            continue
        icao = r["icao_code"] or r["gps_code"] or r["ident"]
        if len(icao) != 4:
            continue
        try:
            lat, lon = round(float(r["latitude_deg"]), 4), round(float(r["longitude_deg"]), 4)
        except ValueError:
            continue
        ft = int(float(r["elevation_ft"])) if r["elevation_ft"] else 0
        out.append([icao, r["iata_code"], r["name"], r["municipality"], lat, lon, ft])
    out.sort()
    path = os.path.join(ROOT, "relay", "world-airports.json")
    with open(path, "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join(json.dumps(a, ensure_ascii=False, separators=(",", ":")) for a in out) + "\n]\n")
    print(f"{len(out)} airports -> {path}")


if __name__ == "__main__":
    main()
