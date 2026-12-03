#!/usr/bin/env python3
"""Fixed speed cameras, red light cameras and section controls in Austria from OpenStreetMap (ODbL), for the map and
the optional warning while navigating. Only places that stand still: OpenStreetMap holds no mobile checks, and none
are added from anywhere else.

  speed cameras   highway=speed_camera, and the devices of type=enforcement + enforcement=maxspeed relations
  red light       the devices of enforcement=traffic_signals / red_light_camera relations
  section control enforcement=average_speed relations: their first "from" and last "to" node and the limit

Writes site/data/at/blitzer.json: {"stand": date, "lizenz": ..., "pts": [[lon, lat, limit km/h or 0, kind], ...],
"sections": [[from lon, from lat, to lon, to lat, limit or 0], ...]}, kind 0 speed, 1 red light; five decimals
(about a metre), cut at the Austrian border (site/data/at/outline.json). The file is a database derived from
OpenStreetMap and stays under the ODbL; this script is how it is made."""
import datetime, json, os, re, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Q = ('[out:json][timeout:300];area["ISO3166-1"="AT"]["admin_level"="2"]->.at;'
     'rel(area.at)["type"="enforcement"]->.r;.r out body;node(r.r);out body;'
     'node(area.at)["highway"="speed_camera"];out body;')
SERVERS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
           "https://overpass.private.coffee/api/interpreter"]
els = None
for attempt in range(6):
    for url in SERVERS:
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": Q}).encode(), headers={"User-Agent": "tiny-maps-build/1.0"})
            els = json.loads(urllib.request.urlopen(req, timeout=330).read())["elements"]
            break
        except Exception as e:
            print("overpass:", url, e, file=sys.stderr)
    if els is not None: break
    time.sleep(20 * (attempt + 1))
else:
    raise SystemExit("overpass kept failing")

def limit(tags):
    m = re.match(r"^\s*(\d{2,3})\s*$", tags.get("maxspeed", ""))
    return int(m.group(1)) if m and 10 <= int(m.group(1)) <= 160 else 0

nodes = {e["id"]: e for e in els if e["type"] == "node" and "lon" in e}
rels = [e for e in els if e["type"] == "relation"]
kind_of = {"maxspeed": 0, "traffic_signals": 1, "red_light_camera": 1}
in_section, cams, sections = set(), {}, []
for r in rels:
    t = r.get("tags", {})
    if t.get("enforcement") == "average_speed":
        frm = [m["ref"] for m in r["members"] if m["type"] == "node" and m["role"] == "from"]
        to = [m["ref"] for m in r["members"] if m["type"] == "node" and m["role"] == "to"]
        in_section.update(m["ref"] for m in r["members"] if m["type"] == "node")
        if frm and to and frm[0] in nodes and to[-1] in nodes:
            a, b = nodes[frm[0]], nodes[to[-1]]
            sections.append([round(a["lon"], 5), round(a["lat"], 5), round(b["lon"], 5), round(b["lat"], 5), limit(t)])
def add(n, lim, kind):
    key = (round(n["lon"], 5), round(n["lat"], 5))
    old = cams.get(key)
    cams[key] = (max(lim, old[0] if old else 0), min(kind, old[1]) if old else kind)
for r in rels:
    t = r.get("tags", {}); k = kind_of.get(t.get("enforcement"))
    if k is None: continue
    for m in r["members"]:
        if m["type"] == "node" and m["role"] == "device" and m["ref"] in nodes and m["ref"] not in in_section:
            add(nodes[m["ref"]], limit(t) or limit(nodes[m["ref"]].get("tags", {})), k)
for n in nodes.values():
    if n.get("tags", {}).get("highway") == "speed_camera" and n["id"] not in in_section:
        add(n, limit(n["tags"]), 0)

ring = json.load(open(os.path.join(ROOT, "site", "data", "at", "outline.json")))["features"][0]["geometry"]["coordinates"][0]
def inside(x, y):
    hit = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: hit = not hit
    return hit
pts = sorted([k[0], k[1], v[0], v[1]] for k, v in cams.items() if inside(*k))
sections = sorted(s for s in sections if inside(s[0], s[1]) and inside(s[2], s[3]))
out = os.path.join(ROOT, "site", "data", "at", "blitzer.json")
json.dump({"stand": datetime.date.today().isoformat(), "lizenz": "ODbL 1.0, OpenStreetMap-Mitwirkende, openstreetmap.org/copyright",
           "pts": pts, "sections": sections}, open(out, "w"), separators=(",", ":"), ensure_ascii=False)
print(out, len(pts), "cameras,", sum(1 for p in pts if p[3] == 1), "red light,", sum(1 for p in pts if p[2]), "with a limit,",
      len(sections), "section controls,", os.path.getsize(out) // 1024, "KB")
