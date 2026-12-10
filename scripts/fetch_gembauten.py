#!/usr/bin/env python3
"""Wiens Gemeindebauten: die Flächen jeder Anlage aus dem Stadt Wien OGD-Katalog (Wiener Wohnen, CC BY 4.0),
written to data/wien/gemeindebauten.ogd.json by scripts/build.py.

The WFS answers GetFeature in pages (maxFeatures/startIndex) and now and then a 500 under load: small pages, a pause
between them, and patience. What is there is kept, so a broken run goes on where it stopped.
usage: fetch_gembauten.py [--force]
"""
import json
import os
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "wien", "gemeindebauten.ogd.json")
URL = ("https://data.wien.gv.at/daten/geo?service=WFS&request=GetFeature&version=1.1.0&typeName=ogdwien:GEMBAUTENFLOGD"
       "&outputFormat=application/json&srsName=EPSG:4326")
STEP = 60   # features per page: more and the server times out (its answer is a 500 without a body)


def page(start):
    for attempt in range(12):
        try:
            req = urllib.request.Request(URL + f"&maxFeatures={STEP}&startIndex={start}",
                                         headers={"User-Agent": "nenaj-maps-build/1.0 (+https://maps.nenaj.at)"})
            with urllib.request.urlopen(req, timeout=240) as r:
                return json.loads(r.read()).get("features", [])
        except Exception as err:  # a 500 under load, or a cut connection: wait longer each time
            print("  retry", attempt + 1, type(err).__name__, getattr(err, "code", ""), flush=True)
            time.sleep(20 + 15 * attempt)
    raise SystemExit("the WFS kept failing")


def main():
    if os.path.exists(OUT) and "--force" not in sys.argv:
        return
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    feats = []
    if os.path.exists(OUT):  # (a broken run: go on where it stopped)
        try:
            feats = json.load(open(OUT))["features"]
        except (OSError, ValueError):
            feats = []
    start = len(feats)
    print("gemeindebauten", start, "so far", flush=True)
    while True:
        got = page(start)
        if not got:
            break
        feats += got
        start += len(got)
        json.dump({"type": "FeatureCollection", "features": feats}, open(OUT, "w"), ensure_ascii=False)
        print(" ", start, flush=True)
        time.sleep(1)
    print("gemeindebauten", len(feats), "anlagen", flush=True)


if __name__ == "__main__":
    main()
