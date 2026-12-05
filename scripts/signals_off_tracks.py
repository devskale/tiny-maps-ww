#!/usr/bin/env python3
"""Traffic lights off the tram tracks (run after fetch_signals.py; it calls this at its end).

fetch_signals.py moves each light from the road's centre line to the kerb by the road's width. Where a tram runs in
the street, a light can still come to stand on its track: one that could not be moved (not on a road way), one on a
street whose tracks lie at the side, or one at a junction whose corner is a tram stop. On the map it then stands, or
lies, on the tram line, and the tram drives through it.

Each light within TRACK metres of a tram or light-rail track (OpenStreetMap railway=tram|light_rail, ODbL) is pushed
straight away from the nearest track to TRACK metres, on the side it already is; one right on the track (under
ON_TRACK metres, no side to tell) is left out.

Rewrites site/data/at/signals.json in place: [[lon, lat], ...] at five decimals."""
import json, math, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRACK, ON_TRACK = 3.2, 0.6
Q = ('[out:json][timeout:300];area["ISO3166-1"="AT"]["admin_level"="2"]->.at;'
     'way(area.at)["railway"~"^(tram|light_rail)$"];out geom qt;')
SERVERS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
           "https://overpass.private.coffee/api/interpreter"]


def fetch():
    for attempt in range(4):
        for url in SERVERS:
            try:
                req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": Q}).encode(), headers={"User-Agent": "tiny-maps-build/1.0"})
                return json.loads(urllib.request.urlopen(req, timeout=360).read())["elements"]
            except Exception as e:
                print("overpass:", url, e, file=sys.stderr)
        time.sleep(15 * (attempt + 1))
    raise SystemExit("overpass kept failing")


def main():
    path = os.path.join(ROOT, "site", "data", "at", "signals.json")
    pts = json.load(open(path))
    ways = [w.get("geometry") or [] for w in fetch() if w.get("type") == "way"]
    KX, KY = 111320 * math.cos(math.radians(47.6)), 110540
    # track segments in metres around a fixed point, in a 50 m grid
    lon0, lat0, cell = 13.3, 47.6, 50.0
    xy = lambda lon, lat: ((lon - lon0) * KX, (lat - lat0) * KY)
    grid = {}
    for g in ways:
        for a, b in zip(g, g[1:]):
            (ax, ay), (bx, by) = xy(a["lon"], a["lat"]), xy(b["lon"], b["lat"])
            for gx in range(int(math.floor(min(ax, bx) / cell)) - 1, int(math.floor(max(ax, bx) / cell)) + 2):
                for gy in range(int(math.floor(min(ay, by) / cell)) - 1, int(math.floor(max(ay, by) / cell)) + 2):
                    grid.setdefault((gx, gy), []).append((ax, ay, bx, by))
    def nearest(px, py):
        best = None
        for seg in grid.get((int(math.floor(px / cell)), int(math.floor(py / cell))), ()):
            ax, ay, bx, by = seg
            dx, dy = bx - ax, by - ay
            L = dx * dx + dy * dy
            t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
            cx, cy = ax + t * dx, ay + t * dy
            d = math.hypot(px - cx, py - cy)
            if best is None or d < best[0]:
                best = (d, cx, cy)
        return best

    out, moved, dropped = [], 0, 0
    for lon, lat in pts:
        px, py = xy(lon, lat)
        ok, pushed = False, False
        # (a few times: pushed off one track a light between two can land on the other; then it goes on the same way.
        # The target has a margin, so rounding to five decimals, about 0.7 m, does not put it back within TRACK)
        for _ in range(4):
            best = nearest(px, py)
            if best is None or best[0] >= TRACK:
                ok = True
                break
            d, cx, cy = best
            if d < ON_TRACK:
                break
            k = (TRACK + 0.8) / d
            px, py = cx + (px - cx) * k, cy + (py - cy) * k
            pushed = True
        if not ok:
            dropped += 1
            continue
        out.append([round(px / KX + lon0, 5), round(py / KY + lat0, 5)] if pushed else [lon, lat])
        moved += pushed
    json.dump(out, open(path, "w"), separators=(",", ":"))
    print(path, len(ways), "track ways;", len(out), "lights;", moved, "pushed off a track,", dropped, "left out (right on it)")


if __name__ == "__main__":
    main()
