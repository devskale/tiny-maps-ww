#!/usr/bin/env python3
"""The names of each Austrian city page for the search's matching on the device (site/match.mjs: a misheard or
misspelt "Weiringergasse" is still the Weyringergasse): places (the city's own set and Austria's cells inside its
bounds), stops (Wien's timetable), streets (every address, site/data/at/a), lines. Written to
site/data/<city>/names.json on every deploy (scripts/deploy.sh), not kept in git.

  python3 -I scripts/names.py            all cities
  ADDRESSES=/other/site/data/at/a python3 -I scripts/names.py wien

{"k": kinds, "c": categories, "n": [[name, kind, category or -1, lon * 1e5, lat * 1e5], ...]}; one row per place
(a chain's every branch, for "the nearest Billa"), one per stop name, one per street (where its first address is)."""
import glob, gzip, json, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")
D = os.path.join(ROOT, "data")
ADR = os.environ.get("ADDRESSES") or os.path.join(D, "at", "a")
KINDS = ["place", "stop", "street", "line"]
cities = json.load(open(os.path.join(D, "cities.json")))
meta = json.load(open(os.path.join(D, "at", "meta.json")))
at_cats = [c["key"] for c in meta["cats"]]


def build(slug, c):
    (w, s), (e, n) = c["bounds"]
    inside = lambda x, y: w <= x <= e and s <= y <= n
    cats, rows, seen = [], [], set()
    def cat(k):
        if k not in cats: cats.append(k)
        return cats.index(k)
    def add(name, kind, ck, x, y):
        if not name: return
        key = (name, kind, round(x, 4), round(y, 4)) if kind == 0 else (name, kind)
        if key in seen: return
        seen.add(key)
        rows.append([name, kind, cat(ck) if ck else -1, round(x * 1e5), round(y * 1e5)])
    pois = os.path.join(D, slug, "pois.json")
    if os.path.exists(pois):
        p = json.load(open(pois)); pc = [x["key"] for x in p["cats"]]
        for ci, x, y, name, _ in p["pts"]:
            if name and inside(x, y): add(name, 0, pc[ci], x, y)
    for f in sorted(glob.glob(os.path.join(D, "at", "c", "*.json"))) + [os.path.join(D, "at", "top.json")]:
        if not os.path.exists(f): continue
        for ci, x, y, name, _ in json.load(open(f))["p"]:
            if name and inside(x, y): add(name, 0, at_cats[ci], x, y)
    # (the timetable the page reads, transit2.json; a city still in the form before it, transit.json)
    tr = next((f for f in (os.path.join(D, slug, n) for n in ("transit2.json", "transit.json")) if os.path.exists(f)), None)
    if tr:
        t = json.load(open(tr))
        for name, x, y in t["stops"]: add(name, 1, None, x, y)
        for name, *_ in t["routes"]: add(name, 3, None, 0, 0)
    li = os.path.join(D, slug, "lines.json")
    if os.path.exists(li):
        for f in json.load(open(li))["features"]:
            ref = f["properties"].get("ref")
            if ref: add(ref, 3, None, 0, 0)
    streets = 0
    for f in sorted(glob.glob(os.path.join(ADR, "*.json"))):
        if f.endswith("index.json"): continue
        a = json.load(open(f))
        for si, pi, nrs, cc in a["a"]:
            x, y = cc[0] / 1e6, cc[1] / 1e6
            if inside(x, y) and (a["s"][si], 2) not in seen: add(a["s"][si], 2, None, x, y); streets += 1
    out = os.path.join(D, slug, "names.json")
    raw = json.dumps({"k": KINDS, "c": cats, "n": rows}, ensure_ascii=False, separators=(",", ":"))
    open(out, "w").write(raw)
    print(f"names {slug}: {len(rows)} ({streets} streets), {len(raw) / 1e6:.2f} MB, gzip {len(gzip.compress(raw.encode())) / 1e6:.2f} MB")
    return streets


want = sys.argv[1:] or [k for k, c in cities.items() if not c.get("mode") and os.path.isdir(os.path.join(D, k))]
if not os.path.exists(os.path.join(ADR, "index.json")): sys.exit(f"no address files in {ADR}: run python3 -I scripts/addresses.py first (or ADDRESSES=)")
for slug in want: build(slug, cities[slug])
