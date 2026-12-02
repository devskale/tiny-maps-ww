#!/usr/bin/env python3
"""Country and city names of the world map in more languages, from Natural Earth (public domain).

usage: python3 -I scripts/world_names.py <ne_50m_admin_0_countries.geojson> <ne_10m_populated_places.geojson>
Writes site/data/welt/names/<lang>.json = {"countries": {id: name}, "cities": {index in staedte.json: name}}, one
small file per language, which the page loads only for that language. German and English live in the lists."""
import json, os, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "data", "welt")
FIELDS = {"ar": "AR", "bn": "BN", "el": "EL", "es-MX": "ES", "fa": "FA", "fr": "FR", "he": "HE", "hi": "HI", "hu": "HU", "id": "ID",
          "it": "IT", "ja": "JA", "ko": "KO", "nl": "NL", "pl": "PL", "pt": "PT", "pt-BR": "PT", "ru": "RU", "sv": "SV", "tr": "TR",
          "uk": "UK", "ur": "UR", "vi": "VI", "zh-CN": "ZH", "zh-TW": "ZHT"}
countries = {}
for f in json.load(open(sys.argv[1]))["features"]:
    p = f["properties"]
    for key in (p.get("ADM0_A3"), p.get("ISO_A3"), p.get("SOV_A3")):
        if key and key not in countries: countries[key] = p
places = {}
for f in json.load(open(sys.argv[2]))["features"]:
    p = f["properties"]
    places.setdefault((p.get("NAME_EN") or p.get("NAME"), p.get("ADM0_A3")), p)
    places.setdefault((p.get("NAME_EN") or p.get("NAME"), None), p)
land = json.load(open(os.path.join(ROOT, "laender.json")))
cities = json.load(open(os.path.join(ROOT, "staedte.json")))
os.makedirs(os.path.join(ROOT, "names"), exist_ok=True)
for lang, field in FIELDS.items():
    out = {"countries": {}, "cities": {}}
    for c in land:
        p = countries.get(c["id"])
        n = p and p.get("NAME_" + field)
        if n and n != c["en"]: out["countries"][c["id"]] = n
    for i, c in enumerate(cities):
        p = places.get((c["en"], c.get("c"))) or places.get((c["en"], None))
        n = p and p.get("NAME_" + field)
        if n and n != c["en"]: out["cities"][str(i)] = n
    json.dump(out, open(os.path.join(ROOT, "names", f"{lang}.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print(lang, len(out["countries"]), "countries", len(out["cities"]), "cities")
