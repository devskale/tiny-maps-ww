"""Colours of the public transport lines, from OpenStreetMap route relations (their colour tag), for the line badges
in departures and trips. Wien and its surroundings (VOR area). Writes site/data/line-colours.json:
{"U6": "#9D6830", "D": "#E3000F", "S7": "#...", ...}; the most common colour wins where a name repeats.

usage: python3 -I scripts/line_colours.py
"""
import collections, json, pathlib, sys, time, urllib.parse, urllib.request

URL = "https://overpass-api.de/api/interpreter"
BBOX = "47.75,15.70,48.45,17.10"     # Wien and the S-Bahn area around it
Q = f'[out:json][timeout:180];relation["type"="route"]["route"~"^(subway|tram|bus|trolleybus|train|light_rail)$"]["ref"]({BBOX});out tags;'
ROOT = pathlib.Path(__file__).resolve().parent.parent

for attempt in range(4):
    try:
        req = urllib.request.Request(URL, data=urllib.parse.urlencode({"data": Q}).encode(), headers={"User-Agent": "tiny-maps build"})
        data = json.load(urllib.request.urlopen(req, timeout=240))
        break
    except Exception as e:
        print("overpass:", e, file=sys.stderr); time.sleep(20)
else:
    raise SystemExit("overpass kept failing")

# the same name means different lines in different towns (tram 1 in Wien, bus 1 in Baden): the Wiener Linien and the
# Wiener Lokalbahnen first, then the ÖBB, then the rest
def rank(t):
    who = " ".join(t.get(k, "") for k in ("network", "operator", "network:short")).lower()
    return 0 if "wiener linien" in who or "wiener lokalbahn" in who else 1 if "öbb" in who or "s-bahn" in who else 2
seen = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))
for r in data["elements"]:
    t = r.get("tags", {})
    col = (t.get("colour") or "").strip()
    if not col.startswith("#") or len(col) not in (4, 7):
        continue
    if len(col) == 4:
        col = "#" + "".join(c * 2 for c in col[1:])
    for ref in t["ref"].split(";"):
        seen[ref.strip()][rank(t)][col.upper()] += 1
out = {ref: by[min(by)].most_common(1)[0][0] for ref, by in sorted(seen.items()) if ref}
# the U-Bahn in the colours of the Wiener Linien, whatever OSM says
out.update({"U1": "#E3000F", "U2": "#A862A4", "U3": "#EF7C00", "U4": "#00963F", "U5": "#008F95", "U6": "#9D6830"})
(ROOT / "site/data/line-colours.json").write_text(json.dumps(out, separators=(",", ":"), sort_keys=True))
print(len(data["elements"]), "routes,", len(out), "line colours")
