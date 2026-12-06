#!/usr/bin/env python3
"""Codes and addresses of the world map's countries, in site/data/welt/laender.json:
- "a2": the two-letter code (ISO 3166-1 alpha-2, from Natural Earth, public domain), so maps.nenaj.at/ can open over
  the country its visitor is in: Cloudflare names that country with every request in those two letters (worker.js),
  the map's countries go by three ("id"). Not for Kashmir, Somaliland, Northern Cyprus; where two of the map's
  countries share a code (Australia and the Ashmore and Cartier Islands), the larger keeps it.
- "s": the country's own address, maps.nenaj.at/<s>, from its German name (maps.nenaj.at/deutschland shows Germany as
  an island), and "al": the other addresses that lead there (the English name, maps.nenaj.at/germany, and a few short
  forms people type). scripts/pages.py writes the pages and the redirects from these.
And the same addresses for the capitals in site/data/welt/staedte.json ("cap": 1): maps.nenaj.at/rom opens the world
over Rome, maps.nenaj.at/rome leads there. A capital named like its country (Luxemburg, Kuwait, Dschibuti) is
/luxemburg-stadt; a city state's capital (Monaco, Singapur, San Marino, Vatikanstadt) is its country's page and has
none of its own. Wien, London, Oslo and Helsinki keep the pages they have (scripts/pages.py), with the other name
leading there (maps.nenaj.at/vienna).

usage: python3 -I scripts/country_codes.py <ne_50m_admin_0_countries.geojson>"""
import json, os, re, sys, unicodedata
PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "data", "welt", "laender.json")
CITIES = os.path.join(os.path.dirname(PATH), "staedte.json")


def slug(name):
    """Österreich -> oesterreich, São Tomé und Príncipe -> sao-tome-und-principe, St. Lucia -> st-lucia"""
    s = name.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss").replace("'", "").replace("’", "")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


# the address by which a country is known where its full name is not (the full name leads there too)
OWN = {"CHN": "china", "TWN": "taiwan"}
# short forms people type, leading to the country's address (CITY_SHORT: to the capital's)
SHORT = {"USA": ["usa", "amerika", "united-states"], "GBR": ["uk", "grossbritannien", "great-britain", "britain"], "NLD": ["holland"],
         "CZE": ["czechia"], "ARE": ["vae", "uae"], "COD": ["kongo-kinshasa"], "COG": ["kongo-brazzaville"], "CIV": ["cote-d-ivoire"],
         "KOR": ["korea"], "MKD": ["mazedonien", "macedonia"], "VAT": ["vatikan", "vatican"], "TLS": ["timor-leste"], "BIH": ["bosnien", "bosnia"]}
CITY_SHORT = {"Nur-Sultan": ["astana"], "Kiew": ["kiev"], "Neu-Delhi": ["delhi"], "Washington": ["washington-dc"]}
# the city states: their capital is the country
CITY_STATES = {"VAT", "SMR", "MCO", "SGP"}

if __name__ == "__main__":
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
        for k in ("a2", "s", "al"):
            c.pop(k, None)
    for a2, c in best.items():
        c["a2"] = a2
    for c in land:
        own = OWN.get(c["id"], slug(c["de"]))
        others = [x for x in [slug(c["de"]), slug(c["en"]), *SHORT.get(c["id"], [])] if x != own]
        c["s"] = own
        if others:
            c["al"] = list(dict.fromkeys(others))
    # one country per address
    seen = {}
    for c in land:
        for x in [c["s"], *c.get("al", [])]:
            assert x not in seen or seen[x] == c["id"], f"/{x}: {seen.get(x)} and {c['id']}"
            seen[x] = c["id"]
    json.dump(land, open(PATH, "w"), ensure_ascii=False, separators=(",", ":"))
    print(len(best), "codes,", len(seen), "addresses for", len(land), "countries")
    cities = json.load(open(CITIES))
    n = 0
    for c in cities:
        for k in ("s", "al"):
            c.pop(k, None)
        if not c.get("cap") or c.get("c") in CITY_STATES:
            continue
        own, en = slug(c["de"]), slug(c["en"])
        # (named like its country: the city's own word, in each language)
        if own in seen:
            own = own + "-stadt"
        if en in seen:
            en = en + "-city"
        others = [x for x in dict.fromkeys([en, *CITY_SHORT.get(c["de"], [])]) if x != own]
        for x in [own, *others]:
            assert x not in seen, f"/{x}: {seen[x]} and {c['de']}"
            seen[x] = c["de"]
        c["s"] = own
        if others:
            c["al"] = others
        n += 1
    json.dump(cities, open(CITIES, "w"), ensure_ascii=False, separators=(",", ":"))
    print(n, "capitals,", len(seen), "addresses in all")
