#!/usr/bin/env python3
"""Plain HTML pages search engines and answer engines can read: one per place and kind of place, German and English.

maps.nenaj.at holds them all (one address for Austria and its cities):
  /orte/, /orte/<city or town>/, /orte/<city or town>/<kind>/              German, places by district or postcode
  /en/places/, /en/places/<city or town>/, /en/places/<city or town>/<kind>/   English
Written to site/orte/... and site/en/places/... (plain files, no Worker), plus sitemap.xml, robots.txt and llms.txt
per host in site/p/<host>/, which the Worker serves.
Data: OpenStreetMap (ODbL); towns and populations from data/towns.osm.json (Overpass, place=city|town).
"""
import datetime as dt
import html
import json
import math
import os
import re
import unicodedata

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")
# Cloudflare Web Analytics (analytics.json): cookieless, described in site/datenschutz.html; empty token = no script
_tok = json.load(open(os.path.join(ROOT, "..", "analytics.json"))).get("cfBeaconToken", "")
BEACON = ('<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'' + json.dumps({"token": _tok, "spa": False}) + '\'></script>\n') if _tok else ""
DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
# "as of" is the date of the data, not of the build, so a deploy without new data changes no page
TODAY = dt.date.fromtimestamp(max(os.path.getmtime(os.path.join(ROOT, "data", f)) for f in ("cities.json", "at/meta.json")))
MONTHS_DE = ["Jänner", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"]
MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
STAND = {"de": f"{TODAY.day}. {MONTHS_DE[TODAY.month - 1]} {TODAY.year}", "en": f"{TODAY.day} {MONTHS_EN[TODAY.month - 1]} {TODAY.year}"}
MIN_TOWN = 8000   # towns on maps.nenaj.at: at least this many people
e = html.escape

# schema.org type per kind, for the structured data
SCHEMA = {"restaurant": "Restaurant", "wirtshaus": "Restaurant", "kaffeehaus": "CafeOrCoffeeShop", "heuriger": "Winery", "wuerstel": "FastFoodRestaurant",
          "kebab": "FastFoodRestaurant", "pizza": "Restaurant", "fastfood": "FastFoodRestaurant", "eis": "IceCreamShop", "baeckerei": "Bakery",
          "vegan": "Restaurant", "vegetarisch": "Restaurant", "koscher": "Restaurant", "halal": "Restaurant", "bar": "BarOrPub", "club": "NightClub",
          "theater": "PerformingArtsTheater", "kino": "MovieTheater", "museum": "Museum", "bibliothek": "Library", "kirche": "PlaceOfWorship",
          "markt": "Store", "supermarkt": "GroceryStore", "trafik": "Store", "buch": "BookStore", "mode": "ClothingStore", "friseur": "HairSalon",
          "tattoo": "TattooParlor", "hotel": "Hotel", "trinkbrunnen": "Place", "wc": "PublicToilet", "bankomat": "AutomatedTeller", "apotheke": "Pharmacy",
          "post": "PostOffice", "citybike": "Place", "laden": "Place", "tanke": "GasStation", "spital": "Hospital", "polizei": "PoliceStation",
          "uni": "CollegeOrUniversity", "bad": "PublicSwimmingPool", "spielplatz": "Playground", "hundezone": "Park", "fitness": "HealthClub",
          "stadion": "StadiumOrArena", "werkstatt": "AutoRepair", "waschanlage": "AutoWash", "sehenswert": "TouristAttraction", "aussicht": "TouristAttraction", "ubahn": "SubwayStation",
          "bahnhof": "TrainStation", "fernbahnhof": "TrainStation", "tram": "BusOrTramStop", "bus": "BusStop", "flughafen": "Airport", "taxi": "TaxiStand"}
# how a page names a kind: "Vegane Lokale in Linz", "Vegan restaurants in Linz"
TITLE = {
    "de": {"vegan": "Vegane Lokale", "vegetarisch": "Vegetarische Lokale", "koscher": "Koschere Lokale", "halal": "Halal-Lokale",
           "sehenswert": "Sehenswürdigkeiten", "ubahn": "U-Bahn-Stationen", "bahnhof": "S-Bahn-Stationen und Bahnhöfe", "fernbahnhof": "Fernbahnhöfe", "tram": "Straßenbahn-Haltestellen", "bus": "Bushaltestellen", "flughafen": "Flughäfen", "taxi": "Taxistandplätze",
           "wc": "Öffentliche WCs", "laden": "E-Ladestationen", "citybike": "Leihräder", "fastfood": "Fast Food", "bad": "Bäder und Badeplätze"},
    "en": {"sehenswert": "Sights", "aussicht": "Viewpoints", "ubahn": "U-Bahn stations", "bahnhof": "S-Bahn and train stations", "fernbahnhof": "Long-distance train stations", "tram": "Tram stops", "bus": "Bus stops", "flughafen": "Airports", "taxi": "Taxi ranks",
           "restaurant": "Restaurants", "wirtshaus": "Taverns (Wirtshaus)", "kaffeehaus": "Coffee houses", "heuriger": "Wine taverns (Heuriger)",
           "wuerstel": "Sausage stands", "kebab": "Kebab", "pizza": "Pizza", "fastfood": "Fast food", "eis": "Ice cream", "baeckerei": "Bakeries",
           "vegan": "Vegan restaurants", "vegetarisch": "Vegetarian restaurants", "koscher": "Kosher restaurants", "halal": "Halal restaurants",
           "bar": "Bars and pubs", "club": "Clubs", "theater": "Theatre and opera", "kino": "Cinemas", "museum": "Museums", "bibliothek": "Libraries",
           "kirche": "Places of worship", "markt": "Markets", "supermarkt": "Supermarkets", "trafik": "Tobacconists (Trafik)", "buch": "Bookshops",
           "mode": "Fashion", "friseur": "Hairdressers", "tattoo": "Tattoo", "hotel": "Hotels", "trinkbrunnen": "Drinking fountains",
           "wc": "Public toilets", "bankomat": "ATMs", "apotheke": "Pharmacies", "post": "Post offices", "citybike": "Bike rental",
           "laden": "EV charging stations", "tanke": "Petrol stations", "werkstatt": "Car repair (workshops)", "waschanlage": "Car washes", "spital": "Hospitals", "polizei": "Police stations", "uni": "Universities",
           "bad": "Pools and bathing spots", "spielplatz": "Playgrounds", "hundezone": "Dog zones", "fitness": "Fitness", "stadion": "Stadiums"},
}
PLACE_EN = {"Wien": "Vienna", "Österreich": "Austria"}
T = {
    "de": {"lang": "de-AT", "list": "orte", "show": "Auf der Karte zeigen", "places": "Orte", "more": "Mehr in {p}", "elsewhere": "{k} anderswo",
           "title": "{k} in {p}: Karte und Liste mit {n} Orten",
           "desc": "Alle {n} {k} in {p} auf einer Karte im Videospiel-Look, mit Adressen und Öffnungszeiten. Route mit Auto, Rad, zu Fuß oder Öffis.",
           "lead": "{n} {k} in {p}{how}. Auf der <a href=\"{map}\">Karte</a> siehst du alle auf einen Blick und planst den Weg dorthin.",
           "byd": ", nach Bezirken", "bys": ", nach Stadtteilen", "byplz": ", nach Postleitzahl",
           "hub_h": "Orte in {p}", "hub_t": "Orte in {p}: Lokale, vegan, Bankomaten, Trafiken und mehr auf einer Karte",
           "hub_d": "Alle Orte in {p} nach Kategorien: Restaurants, vegane und vegetarische Lokale, Bankomaten, Trafiken, Apotheken, WCs, Trinkbrunnen und mehr, mit Karte.",
           "hub_lead": "Was es in {p} gibt, Kategorie für Kategorie: von Lokalen und veganem Essen bis zu Bankomaten, Trafiken, Trinkbrunnen und WCs. Jede Liste öffnet sich auch auf der <a href=\"{map}\">Karte</a>.",
           "at_h": "Orte in Österreich", "at_t": "Orte in Österreich: Lokale, Bankomaten, Trafiken und mehr in {n} Städten und Orten",
           "at_d": "Lokale, vegane und vegetarische Lokale, Bankomaten, Trafiken, Apotheken, WCs und mehr in den Städten und größeren Orten Österreichs, auf einer Karte im Videospiel-Look.",
           "at_lead": "Die großen Städte haben eine eigene Karte, die größeren Orte ihre Listen hier. Alles zusammen auf der <a href=\"{map}\">Österreich-Karte</a>.",
           "cities": "Städte mit eigener Karte", "towns": "Weitere Orte", "other": "Weitere Orte", "near": " und Umgebung",
           "foot": "Daten von <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap-Mitwirkenden</a> (ODbL), Stand {s}. Fehlt etwas? <a href=\"https://www.openstreetmap.org/fixthemap\">In OpenStreetMap ergänzen</a>. <a href=\"/impressum\">Impressum</a>, <a href=\"/datenschutz\">Datenschutz</a>",
           "llm": "Karte von {p} im Videospiel-Look mit {n} Orten aus OpenStreetMap: Lokale (auch vegan, vegetarisch, koscher, halal), Kaffeehäuser, Bankomaten, Trafiken, Apotheken, WCs, Trinkbrunnen, Öffi-Stationen und mehr, mit Adressen, Öffnungszeiten und Routen (Auto, Rad, zu Fuß, Öffis).",
           "lists": "Listen", "n_places": "{n} Orte", "switch": "English"},
    "en": {"lang": "en", "list": "en/places", "show": "Show on the map", "places": "Places", "more": "More in {p}", "elsewhere": "{k} elsewhere",
           "title": "{k} in {p}: map and list of {n} places",
           "desc": "All {n} {k} in {p} on a map with a video game look, with addresses and opening hours. Routes by car, bike, on foot or by public transport.",
           "lead": "{n} {k} in {p}{how}. The <a href=\"{map}\">map</a> shows them all at a glance and plans your way there.",
           "byd": ", by district", "bys": ", by district", "byplz": ", by postcode",
           "hub_h": "Places in {p}", "hub_t": "Places in {p}: restaurants, vegan food, ATMs, tobacconists and more on one map",
           "hub_d": "Every place in {p} by category: restaurants, vegan and vegetarian food, ATMs, tobacconists, pharmacies, toilets, drinking fountains and more, with a map.",
           "hub_lead": "What {p} has, category by category: from restaurants and vegan food to ATMs, tobacconists, drinking fountains and toilets. Every list also opens on the <a href=\"{map}\">map</a>.",
           "at_h": "Places in Austria", "at_t": "Places in Austria: restaurants, ATMs, tobacconists and more in {n} cities and towns",
           "at_d": "Restaurants, vegan and vegetarian food, ATMs, tobacconists, pharmacies, toilets and more in Austria's cities and larger towns, on a map with a video game look.",
           "at_lead": "The big cities have a map of their own, the larger towns their lists here. Everything together on the <a href=\"{map}\">map of Austria</a>.",
           "cities": "Cities with their own map", "towns": "More towns", "other": "Other places", "near": " and around",
           "foot": "Data from <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap contributors</a> (ODbL), as of {s}. Something missing? <a href=\"https://www.openstreetmap.org/fixthemap\">Add it to OpenStreetMap</a>. <a href=\"/legal\">Legal notice</a>, <a href=\"/privacy\">Privacy</a>",
           "llm": "Map of {p} with a video game look and {n} places from OpenStreetMap: restaurants (also vegan, vegetarian, kosher, halal), coffee houses, ATMs, tobacconists, pharmacies, toilets, drinking fountains, transit stations and more, with addresses, opening hours and routes (car, bike, walking, public transport).",
           "lists": "Lists", "n_places": "{n} places", "switch": "Deutsch"},
}
# no legal pages of its own (a fork): no links to them, see pages.py
if not all(os.path.exists(os.path.join(ROOT, f)) for f in ("impressum.html", "datenschutz.html", "legal.html", "privacy.html")):
    for _t in T.values():
        _t["foot"] = re.sub(r'\s*<a href="/(?:impressum|datenschutz|legal|privacy)">[^<]*</a>,?', "", _t["foot"])
DAY_DE = {"Mo": "Mo", "Tu": "Di", "We": "Mi", "Th": "Do", "Fr": "Fr", "Sa": "Sa", "Su": "So", "PH": "Feiertag"}


def hours(h, lang):
    if lang == "de":
        h = re.sub(r"\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b", lambda m: DAY_DE[m.group(1)], h).replace("off", "geschlossen").replace("24/7", "immer offen")
    else:
        h = h.replace("off", "closed").replace("24/7", "always open").replace("PH", "public holidays")
    return "; ".join(x.strip() for x in h.split(";") if x.strip())


def inring(x, y, ring):
    inside = False
    for i in range(len(ring)):
        x1, y1 = ring[i - 1]
        x2, y2 = ring[i]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def slugify(name):
    s = name.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


PAGE = """<!doctype html>
<html lang="{htmllang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="de" href="{url_de}">
<link rel="alternate" hreflang="en" href="{url_en}">
<link rel="alternate" hreflang="x-default" href="{url_de}">
<meta property="og:type" content="website">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{og}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/seo.css">
<script type="application/ld+json">{ld}</script>
<script src="/seo.js" defer></script>
{beacon}</head>
<body>
<header class="top"><a class="brand" href="{home}">{brand}<span>{maptag}</span></a><span class="grow"></span><a class="open map" href="{maplink}">{show}</a><a class="open" href="{other}" hreflang="{otherlang}">{switch}</a></header>
<div class="wrap">
{aside}
<main>
{body}
</main>
</div>
<footer>{foot}</footer>
</body>
</html>
"""


class Site:
    """One host: collects its pages for the sitemap and llms.txt."""

    def __init__(self, slug, host, name):
        self.slug, self.host, self.name, self.urls, self.llm = slug, f"https://{host}.nenaj.at", name, [f"https://{host}.nenaj.at/"], {"de": [], "en": []}
        self.dir = f"{host}.nenaj.at"  # site/p/<host name>/: a rewrite rule maps <host name>/<path> straight onto these files

    def write(self, lang, path, *, title, desc, body, ld, maplink, brand, path_other, aside="", mappath="/", og=None):
        """path: the part after the language prefix, e.g. "vegan/" or "moedling/vegan/" ("" for the hub)."""
        t = T[lang]
        url = f"{self.host}/{t['list']}/{path}"
        url_de, url_en = (url, f"{self.host}/en/places/{path_other}") if lang == "de" else (f"{self.host}/orte/{path_other}", url)
        mapq = mappath + ("?lang=en" if lang == "en" else "")
        page = PAGE.format(htmllang=t["lang"], title=e(title), desc=e(desc[:300]), url=url, url_de=url_de, url_en=url_en,
                           og=f"{self.host}/og-{og or self.slug}.jpg", ld=json.dumps(ld, ensure_ascii=False).replace("<", "\\u003c"),
                           home=mapq, brand=e(brand), maplink=mapq + maplink, show=t["show"], other=url_en if lang == "de" else url_de,
                           otherlang="en" if lang == "de" else "de", switch=t["switch"], body="\n".join(body), foot=t["foot"].format(s=STAND[lang]), aside=aside, maptag="Karte" if lang == "de" else "Map", beacon=BEACON)
        # (the lists are plain files at their own address, /orte/... and /en/places/..., served without the Worker: crawlers
        # read thousands of them, and every Worker request counts against the day's limit; only sitemap, robots and
        # llms.txt differ per host and stay in site/p/<host name>/)
        out = os.path.join(ROOT, t["list"], path)
        os.makedirs(out, exist_ok=True)
        open(os.path.join(out, "index.html"), "w").write(page)
        self.urls.append(url)
        return url

    def finish(self, total):
        base = os.path.join(ROOT, "p", self.dir)
        os.makedirs(base, exist_ok=True)
        open(os.path.join(base, "sitemap.xml"), "w").write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            + "".join(f"<url><loc>{u}</loc><lastmod>{TODAY.isoformat()}</lastmod></url>\n" for u in self.urls) + "</urlset>\n")
        open(os.path.join(base, "robots.txt"), "w").write(f"User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: {self.host}/sitemap.xml\n")
        name_en = PLACE_EN.get(self.name, self.name)
        txt = f"# {self.name}, Karte\n\n> {T['de']['llm'].format(p=self.name, n=total)} Stand {STAND['de']}.\n\n"
        txt += f"English: {T['en']['llm'].format(p=name_en, n=total)}\n\n"
        txt += "## Karten / Maps\n\n" + "".join(f"- [{n}]({u}): {d}\n" for n, u, d in MAPS) + "\n"
        for lang in ("de", "en"):
            txt += f"## {T[lang]['lists']}{' (English)' if lang == 'en' else ''}\n\n" + "".join(f"- [{a}]({u}): {T[lang]['n_places'].format(n=n)}\n" for a, u, n in self.llm[lang][:400]) + "\n"
        open(os.path.join(base, "llms.txt"), "w").write(txt)


# the interactive maps themselves, listed first in every llms.txt
MAPS = [("Welt / World", "https://maps.nenaj.at/", "the whole world, opening over the visitor's country; in Austria every place, routes; picked countries become one island"),
        ("Wien / Vienna", "https://maps.nenaj.at/wien", "Vienna with live departures and public transport trips")] + [
        (n, f"https://maps.nenaj.at/{s}", f"{n} with all its places") for s, n in (("graz", "Graz"), ("linz", "Linz"), ("salzburg", "Salzburg"),
        ("innsbruck", "Innsbruck"), ("klagenfurt", "Klagenfurt"), ("stpoelten", "St. Pölten"), ("bregenz", "Bregenz"), ("eisenstadt", "Eisenstadt"))] + [
        (n, f"https://maps.nenaj.at/{s}", d) for s, n, d in (("helsinki", "Helsinki", "Helsinki's trams, metro, local trains and buses live from HSL's open data"),
        ("oslo", "Oslo", "Oslo's T-bane, trams and buses by their real-time delays from Entur"), ("london", "London", "central London's buses by TfL's live arrival predictions"),
        ("zagreb", "Zagreb", "Zagreb's trams and buses live from ZET's open data"),
        ("krefeld", "Krefeld", "Krefeld's trams and buses by their real-time delays from Transitous, else by the timetable"),
        ("berlin", "Berlin", "Berlin's U-Bahn, S-Bahn, trams and buses by their real-time delays from VBB's open data"),
        ("amsterdam", "Amsterdam", "Amsterdam's trams, metro, trains and buses live from OVapi's open data"),
        ("rom", "Rom", "Rome's trams, metro and buses live from Roma Mobilità's open data"),
        ("boston", "Boston", "Boston's T subway, Green Line, commuter rail and buses live from MBTA's open data"),
        ("philadelphia", "Philadelphia", "Philadelphia's subways, trolleys and buses live from SEPTA's open data"),
        ("denver", "Denver", "Denver's light rail, commuter trains and buses live from RTD's open data"),
        ("seattle", "Seattle", "Seattle's buses and streetcars live from King County Metro's open data"),
        ("atlanta", "Atlanta", "Atlanta's buses, streetcars and trains live from MARTA's open data"),
        ("kuala-lumpur", "Kuala Lumpur", "Kuala Lumpur's Rapid KL buses live from Malaysia's open data"))]


def kind_label(lang, cat):
    return TITLE[lang].get(cat["key"], cat["label"])


def sort_key(text):
    return text.lower().replace("ä", "a").replace("ö", "o").replace("ü", "u").replace("ß", "ss")


def legend(lang, prefix, kinds, current=None):
    """The map's legend as navigation: every kind of this place A to Z, with its blip and count, the current one marked.
    Desktop: a panel beside the list with a letter rail; phones: a strip to swipe through."""
    t = T[lang]
    rows = sorted(((kind_label(lang, c), k, n) for k, c, n in kinds), key=lambda r: sort_key(r[0]))
    letters, items = [], []
    for label, k, n in rows:
        L = sort_key(label)[:1].upper()
        if not letters or letters[-1] != L:
            letters.append(L)
            items.append(f'<li class="letter" id="az-{L}" data-l="{L}">{L}</li>')
        cur = ' class="cur" aria-current="page"' if k == current else ""
        items.append(f'<li data-l="{L}"><a href="/{t["list"]}/{prefix}{k}/"{cur}><svg class="blip" aria-hidden="true"><use href="/blips.svg#{k}"/></svg>'
                     f'<span>{e(label)}</span><em>{n}</em></a></li>')
    all_ = "Alle" if lang == "de" else "All"
    rail = f'<a href="#" data-l="" class="on">{all_}</a>' + "".join(f'<a href="#az-{L}" data-l="{L}">{L}</a>' for L in letters)
    head = "Kategorien" if lang == "de" else "Categories"
    return (f'<aside class="legend" aria-label="{head}"><p class="legend-head">{head} <span>A-Z</span></p>'
            f'<p class="rail">{rail}</p><ul>{"".join(items)}</ul></aside>')


def place_lists(site, place, place_en, prefix, cats, points, details, group_of, how, other_hubs, extra_ld=None, mappath="/", brand=None, og=None):
    """The pages of one place: a hub and one page per kind with at least three places. prefix: "" or "<place>/".
    mappath: the map this place opens in ("/" all Austria, "/wien" a city); brand: the name in the header."""
    q = lambda lang: mappath + ("?lang=en" if lang == "en" else "")
    head = lambda lang, pl: brand(lang) if brand else (pl if not prefix else (site.name if lang == "de" else PLACE_EN.get(site.name, site.name)))
    made = []
    counts = {ci: sum(1 for p in points if p[0] == ci) for ci in range(len(cats))}
    kinds_here = [(c["key"], c, counts[ci]) for ci, c in enumerate(cats) if counts[ci] >= 3]
    for ci, cat in enumerate(cats):
        pts = [p for p in points if p[0] == ci]
        if len(pts) < 3:
            continue
        key = cat["key"]
        for lang in ("de", "en"):
            t, pl, label = T[lang], (place if lang == "de" else place_en), kind_label(lang, cat)
            groups = {}
            for _, x, y, name, d in pts:
                info = details[d] if d >= 0 else ["", "", "", "", "", ""]
                groups.setdefault(group_of(x, y, info, lang), []).append((name or cat["label"], info, x, y))
            mp = f"#show={key}" if (not prefix or mappath != "/") else f"#map=14/{pts[0][2]:.4f}/{pts[0][1]:.4f}/0/0&show={key}"
            body = [f"<h1>{e(label)} in {e(pl)}</h1>", "<p class=\"lead\">" + t["lead"].format(n=len(pts), k=e(label), p=e(pl), how=t[how] if how else "",
                    map=q(lang) + mp) + "</p>"]
            items_ld = []
            ordered = sorted(groups.items())
            if len(ordered) > 1:
                body.append('<nav class="jump" aria-label="' + ("Bezirke filtern" if lang == "de" else "Filter by district") + '">'
                    + f'<a href="#" data-g="" class="on">{"Alle" if lang == "de" else "All"}</a>' + "".join(
                    f'<a href="#g{i}" data-g="{i}">{e(g[1])}</a>' for i, (g, _) in enumerate(ordered)) + "</nav>")
            for gi, ((_, gname), items) in enumerate(ordered):
                body.append(f"<section class=\"group\" data-g=\"{gi}\"><h2 id=\"g{gi}\">{e(gname)} <span>{len(items)}</span></h2><ul class=\"places\">")
                for name, info, x, y in sorted(items, key=lambda q: q[0].lower()):
                    hrs, addr, web = info[0], info[1], info[2]
                    li = f"<li><a class=\"pname\" href=\"{q(lang)}#map=18/{y:.5f}/{x:.5f}/0/50&amp;show={key}\">{e(name)}</a>"
                    if addr:
                        li += f"<span class=\"addr\">{e(addr)}</span>"
                    if hrs:
                        li += f"<span class=\"hours\">{e(hours(hrs, lang))}</span>"
                    body.append(li + "</li>")
                    if len(items_ld) < 300:
                        it = {"@type": SCHEMA.get(key, "Place"), "name": name, "geo": {"@type": "GeoCoordinates", "latitude": round(y, 5), "longitude": round(x, 5)}}
                        if addr:
                            street, _, plz = addr.partition(", ")
                            it["address"] = {"@type": "PostalAddress", "streetAddress": street, "postalCode": plz, "addressLocality": place, "addressCountry": "AT"}
                        if hrs:
                            it["openingHours"] = hrs
                        if web.startswith("http"):
                            it["url"] = web
                        items_ld.append({"@type": "ListItem", "position": len(items_ld) + 1, "item": it})
                body.append("</ul></section>")
            if other_hubs:
                body.append(f"<h2>{e(t['elsewhere'].format(k=label))}</h2><p class=\"more\">" + " ".join(
                    f"<a href=\"{fn(lang, key)}\">{e(n if lang == 'de' else PLACE_EN.get(n, n))}</a>" for n, fn in other_hubs) + "</p>")
            ld = {"@context": "https://schema.org", "@type": "ItemList", "name": f"{label} in {pl}", "numberOfItems": len(pts), "itemListElement": items_ld}
            url = site.write(lang, f"{prefix}{key}/", title=t["title"].format(k=label, p=pl, n=len(pts)), desc=t["desc"].format(n=len(pts), k=label, p=pl),
                             body=body, ld=ld, maplink=mp, brand=head(lang, pl), mappath=mappath, og=og,
                             path_other=f"{prefix}{key}/", aside=legend(lang, prefix, kinds_here, key))
            site.llm[lang].append((f"{label} in {pl}", url, len(pts)))
        made.append((key, cat, len(pts)))
    for lang in ("de", "en"):
        t, pl = T[lang], (place if lang == "de" else place_en)
        body = [f"<h1>{e(t['hub_h'].format(p=pl))}</h1>", "<p class=\"lead\">" + t["hub_lead"].format(p=e(pl), map=q(lang)) + "</p><ul class=\"kinds\">"]
        body += [f"<li><a href=\"/{t['list']}/{prefix}{k}/\"><svg class=\"blip\" aria-hidden=\"true\"><use href=\"/blips.svg#{k}\"/></svg>{e(kind_label(lang, c))}</a><span>{n}</span></li>" for k, c, n in sorted(made, key=lambda q: -q[2])]
        body.append("</ul>")
        site.write(lang, prefix, title=t["hub_t"].format(p=pl), desc=t["hub_d"].format(p=pl), body=body,
                   ld={"@context": "https://schema.org", "@type": "CollectionPage", "name": t["hub_h"].format(p=pl), "url": f"{site.host}/{t['list']}/{prefix}"},
                   maplink="", brand=head(lang, pl), path_other=prefix, mappath=mappath, og=og,
                   aside=legend(lang, prefix, kinds_here))
    return made


def main():
    cities = json.load(open(os.path.join(ROOT, "data", "cities.json")))
    others = {s: c for s, c in cities.items() if c.get("mode") != "tiles"}
    data = {}
    for slug, c in others.items():
        p = os.path.join(ROOT, "data", slug, "pois.json")
        if os.path.exists(p):
            data[slug] = (json.load(open(p)), json.load(open(os.path.join(ROOT, "data", slug, "details.json"))),
                          json.load(open(os.path.join(ROOT, "data", slug, "districts.json")))["features"])
    city_hub = lambda o: (lambda lang, key: f"https://maps.nenaj.at/{T[lang]['list']}/{o['slug']}/{key}/")
    # one site: maps.nenaj.at holds Austria, its towns and the cities (/orte/wien/...)
    site = Site("oesterreich", "maps", "Österreich")
    for slug, (pois, det, districts) in data.items():
        c = others[slug]
        if c.get("mode") == "world":
            continue
        site.urls.append(f"https://maps.nenaj.at/{slug}")

        def group_of(x, y, info, lang, districts=districts):
            for f in districts:
                for poly in f["geometry"]["coordinates"]:
                    if inring(x, y, poly[0]):
                        nr = f["properties"].get("nr")
                        return (nr or 99, f"{nr}. {f['properties']['name']}" if nr else f["properties"]["name"])
            return (100, T[lang]["other"])

        hubs = [(o["name"], city_hub(o)) for s2, o in others.items() if s2 != slug and s2 in data]
        made = place_lists(site, c["name"], PLACE_EN.get(c["name"], c["name"]), f"{slug}/", pois["cats"], pois["pts"], det, group_of,
                           "byd" if c.get("areaWord") == "Bezirk" else "bys", hubs, mappath=f"/{slug}",
                           brand=lambda lang, n=c["name"]: n if lang == "de" else PLACE_EN.get(n, n), og=slug)
        c["listed"] = sum(n for _, _, n in made)
        print(slug, len(made), "kinds,", len(site.urls), "pages so far")
    # the capitals with live Öffis and the countries as islands, on the same address (the world is maps.nenaj.at/ itself)
    site.urls += [f"https://maps.nenaj.at/{s}" for s, F in json.load(open(os.path.join(ROOT, "data", "feeds.json"))).items() if F.get("page") == "world"]
    site.urls += [f"https://maps.nenaj.at/{L['s']}" for L in json.load(open(os.path.join(ROOT, "data", "welt", "laender.json")))]
    # and the other capitals (the ones with a page of their own: scripts/pages.py)
    site.urls += [u for u in (f"https://maps.nenaj.at/{c['s']}" for c in json.load(open(os.path.join(ROOT, "data", "welt", "staedte.json"))) if c.get("s")) if u not in site.urls]
    austria(cities, others, city_hub, site)


def austria(cities, others, city_hub, site):
    """maps.nenaj.at: the larger towns without a site of their own, places within a radius that grows with the town."""
    at = cities.get("oesterreich")
    towns_path = os.path.join(DATA, "towns.osm.json")
    if not at or not os.path.exists(towns_path):
        return
    meta = json.load(open(os.path.join(ROOT, "data", "at", "meta.json")))
    cats, C = meta["cats"], meta["cell"]
    own = {c["name"] for c in others.values()}

    def pop(t):
        try:
            return int(re.sub(r"[^0-9]", "", str(t.get("population", "0")).split(";")[0]) or 0)
        except ValueError:
            return 0
    towns = sorted((t for t in json.load(open(towns_path))["elements"] if pop(t["tags"]) >= MIN_TOWN and t["tags"].get("name") not in own),
                   key=lambda t: -pop(t["tags"]))
    cell_cache = {}

    def cell(k):
        if k not in cell_cache:
            p = os.path.join(ROOT, "data", "at", "c", f"{k}.json")
            d = os.path.join(ROOT, "data", "at", "d", f"{k}.json")
            cell_cache[k] = {"p": json.load(open(p))["p"], "d": json.load(open(d)) if os.path.exists(d) else []} if os.path.exists(p) else {"p": [], "d": []}
        return cell_cache[k]
    top = json.load(open(os.path.join(ROOT, "data", "at", "top.json")))
    used = set(others)  # a town never takes a city's address
    listed = []
    for tn in towns:
        name, lat, lon = tn["tags"]["name"], tn["lat"], tn["lon"]
        r = min(4.5, max(2.0, math.sqrt(pop(tn["tags"])) / 55))   # km
        dlat, dlon = r / 111.0, r / (111.0 * math.cos(math.radians(lat)))
        pts, det = [], []
        packs = [top] + [cell(f"{x}_{y}") for x in range(math.floor((lon - dlon) / C), math.floor((lon + dlon) / C) + 1)
                         for y in range(math.floor((lat - dlat) / C), math.floor((lat + dlat) / C) + 1)]
        for pack in packs:
            for c, x, y, nm, d in pack["p"]:
                if ((x - lon) / dlon) ** 2 + ((y - lat) / dlat) ** 2 <= 1:
                    di = -1
                    if d >= 0:
                        det.append(pack["d"][d])
                        di = len(det) - 1
                    pts.append([c, x, y, nm, di])
        slug = slugify(name)
        if not pts or slug in used:
            continue
        used.add(slug)

        def group_of(x, y, info, lang):
            plz = (info[1].rpartition(", ")[2] if info[1] else "").strip()
            return (plz or "9999", plz or T[lang]["other"])
        towns_links = []  # same kind in the next towns, filled below
        made = place_lists(site, name, name, f"{slug}/", cats, pts, det, group_of, "byplz", towns_links)
        listed.append((name, slug, sum(n for _, _, n in made), pop(tn["tags"])))
    # the overview on maps.nenaj.at
    for lang in ("de", "en"):
        t = T[lang]
        body = [f"<h1>{e(t['at_h'])}</h1>", "<p class=\"lead\">" + t["at_lead"].format(map="/?lang=en" if lang == "en" else "/") + "</p>",
                f"<h2>{e(t['cities'])}</h2><ul class=\"kinds\">"]
        body += [f"<li><a href=\"/{t['list']}/{o['slug']}/\">{e(o['name'] if lang == 'de' else PLACE_EN.get(o['name'], o['name']))}</a><span>{o.get('count', '')}</span></li>"
                 for o in others.values() if o.get("mode") != "world"]
        body.append(f"</ul><h2>{e(t['towns'])}</h2><ul class=\"kinds\">")
        body += [f"<li><a href=\"/{t['list']}/{s}/\">{e(n)}</a><span>{c}</span></li>" for n, s, c, _ in listed]
        body.append("</ul>")
        site.write(lang, "", title=t["at_t"].format(n=len(listed) + len(others)), desc=t["at_d"], body=body,
                   ld={"@context": "https://schema.org", "@type": "CollectionPage", "name": t["at_h"], "url": f"{site.host}/{t['list']}/"},
                   maplink="", brand="Österreich" if lang == "de" else "Austria", path_other="")
    site.finish(sum(c for _, _, c, _ in listed) + sum(o.get("listed", 0) for o in others.values()))
    print("oesterreich", len(listed), "towns,", len(site.urls), "pages")


if __name__ == "__main__":
    main()
