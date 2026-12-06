#!/usr/bin/env python3
"""The two-letter code of every country of the world map (ISO 3166-1 alpha-2, from Natural Earth, public domain), so
maps.nenaj.at/ can open over the country its visitor is in: Cloudflare names that country with every request in
those two letters (worker.js), the map's countries go by three (site/data/welt/laender.json, "id").

usage: python3 -I scripts/country_codes.py <ne_50m_admin_0_countries.geojson>
Adds "a2" to each country of site/data/welt/laender.json that has one (not Kashmir, Somaliland, Northern Cyprus).
Where two of the map's countries share a code (Australia and the Ashmore and Cartier Islands), the larger keeps it."""
import json, os, sys
PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "data", "welt", "laender.json")
codes = {}
for f in json.load(open(sys.argv[1]))["features"]:
    p = f["properties"]
    cid = p.get("ADM0_A3") or p.get("ISO_A3")
    a2 = p.get("ISO_A2_EH") if p.get("ISO_A2_EH") not in (None, "-99") else p.get("ISO_A2")
    if cid and a2 and a2 != "-99":
        codes[cid] = a2
land = json.load(open(PATH))
area = lambda c: (c["bbox"][2] - c["bbox"][0]) * (c["bbox"][3] - c["bbox"][1])
best = {}
for c in land:
    a2 = codes.get(c["id"])
    if a2 and (a2 not in best or area(c) > area(best[a2])):
        best[a2] = c
for c in land:
    c.pop("a2", None)
for a2, c in best.items():
    c["a2"] = a2
json.dump(land, open(PATH, "w"), ensure_ascii=False, separators=(",", ":"))
print(len(best), "codes for", len(land), "countries")
