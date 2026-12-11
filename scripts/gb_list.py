#!/usr/bin/env python3
"""The list of Wien's Gemeindebauten as a page: site/gb/index.html, sorted by Bezirk, every Anlage with its link into
the map (?gb=<key>, the key site/gemeindebauten.mjs find() reads: "w" + Wiener Wohnen's number of the object, else
Bezirk and name in plain letters) and Wiener Wohnen's data sheet where the city's list has one; Wiener Wohnen's own
houses (site/data/wien/ww_orte.json) at the end. From the built data, so after scripts/build.py. The page's style and
its filter are files of their own beside it (site/gb/list.css, list.js): the site's policy allows no inline script."""
import html, json, os, re, urllib.parse
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")
BEZIRKE = ["Innere Stadt", "Leopoldstadt", "Landstraße", "Wieden", "Margareten", "Mariahilf", "Neubau", "Josefstadt", "Alsergrund", "Favoriten", "Simmering", "Meidling",
           "Hietzing", "Penzing", "Rudolfsheim-Fünfhaus", "Ottakring", "Hernals", "Währing", "Döbling", "Brigittenau", "Floridsdorf", "Donaustadt", "Liesing"]
def slug(t):
    t = str(t).lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")): t = t.replace(a, b)
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")
d = json.load(open(os.path.join(ROOT, "data", "wien", "gemeindebauten.json")))
rows, num = d["a"], {i: n for n, i in d.get("w", {}).items()}
e = html.escape
def nr(n): return f"{n:,}".replace(",", ".")
by = {}
seen = {}
for i, a in enumerate(rows):
    key = "w" + num[i] if i in num else f"{a[2]}-{slug(a[0])}"
    # (rows of one name in one Bezirk without a number share a key: the link opens the first, as find() does)
    by.setdefault(a[2], []).append((a, key))
out = []
total = flats = 0
for b in sorted(by):
    items = sorted(by[b], key=lambda x: slug(x[0][0]))
    # (the city's list has 22 Anlagen in several rows, each with the whole Anlage's flats: counted once)
    fl = sum(f for _, _, f in {(a[0], a[3], a[4] or 0) for a, _ in items})
    total += len(items); flats += fl
    out.append(f'<section id="b{b}"><h2>{b}. {e(BEZIRKE[b - 1]) if 1 <= b <= 23 else ""} <small>{nr(len(items))} Anlagen, {nr(fl)} Wohnungen</small></h2>\n<table><thead><tr><th>Anlage</th><th>Baujahr</th><th>Wohnungen</th><th>Links</th></tr></thead><tbody>')
    for a, key in items:
        st = a[9] if len(a) > 9 else 0
        state = ' <span class="st s1">in Bau</span>' if st == 1 else ' <span class="st s2">geplant</span>' if st == 2 else ""
        addr = f'<br><span class="ad">{e(a[1])}</span>' if a[1] else ""
        sheet = f' · <a href="{e(a[5].replace("http://", "https://"))}" target="_blank" rel="noopener">Datenblatt</a>' if a[5] else ""
        # (the route in the map itself: its own link for a goal, ?… #ziel=lon,lat&zn=name)
        route = f' · <a href="../#map=15/{a[6][1]}/{a[6][0]}/0/0&amp;ziel={a[6][0]},{a[6][1]}&amp;zn={e(urllib.parse.quote(a[0]))}">Route</a>'
        # (the view in the link too: the map then starts there, without its flight to the city's middle first)
        link = f'../?gb={e(key)}#map=16.6/{a[6][1]}/{a[6][0]}/0/50'
        out.append(f'<tr><td><a href="{link}">{e(a[0])}</a>{state}{addr}</td><td>{a[3] or ""}</td><td class="n">{nr(a[4]) if a[4] else ""}</td>'
                   f'<td class="l"><a href="{link}">Karte</a>{sheet}{route}</td></tr>')
    out.append("</tbody></table></section>")
orte = []
p = os.path.join(ROOT, "data", "wien", "ww_orte.json")
if os.path.exists(p):
    orte.append('<section id="verwaltung"><h2>Verwaltungsgebäude <small>keine Gemeindebauten</small></h2>\n<table><tbody>')
    for o in json.load(open(p)):
        orte.append(f'<tr><td><a href="../#map=17/{o["pos"][1]}/{o["pos"][0]}/0/50">{e(o["name"])}</a><br><span class="ad">{e(o["addr"])}</span></td>'
                    f'<td class="l"><a href="../#map=17/{o["pos"][1]}/{o["pos"][0]}/0/50">Karte</a> · <a href="../#map=15/{o["pos"][1]}/{o["pos"][0]}/0/0&amp;ziel={o["pos"][0]},{o["pos"][1]}&amp;zn={e(urllib.parse.quote(o["name"]))}">Route</a></td></tr>')
    orte.append("</tbody></table></section>")
nav = " ".join(f'<a href="#b{b}">{b}.</a>' for b in sorted(by)) + (' <a href="#verwaltung">Verwaltung</a>' if orte else "")
page = f'''<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Gemeindebauten in Wien, Liste – Wiener Wohnen Hausbetreuung</title>
<link rel="icon" type="image/png" sizes="32x32" href="/fonts/brand/favicon-32.png">
<link rel="stylesheet" href="list.css">
<script src="list.js" defer></script>
</head>
<body>
<header>
<div class="plate"><img src="/fonts/brand/logo.svg" alt="Stadt Wien" width="88" height="40"><span>Wiener Wohnen<br>Hausbetreuung</span><img class="skale" src="/icons/skale-logo.png" alt="skale.dev" width="80" height="40"></div>
<h1>Gemeindebauten in Wien</h1>
<p class="sum">{nr(total)} Anlagen, {nr(flats)} Wohnungen, nach Bezirk. <a href="../">Zur Karte</a></p>
<input id="q" type="search" placeholder="Name oder Adresse suchen" autocomplete="off" aria-label="Liste filtern">
<nav>{nav}</nav>
</header>
<main>
{chr(10).join(out)}
{chr(10).join(orte)}
</main>
<footer>Quellen: Stadt Wien – data.wien.gv.at (CC BY 4.0), Wiener Wohnen „Wohnen in Wien: Gemeindebauten" (CC BY 3.0 AT), Wikipedia „Liste der Wiener Gemeindebauten" (CC BY-SA 4.0), OpenStreetMap (ODbL). Karte: tiny maps von Marsel Nenaj (MIT).</footer>
</body>
</html>
'''
os.makedirs(os.path.join(ROOT, "gb"), exist_ok=True)
open(os.path.join(ROOT, "gb", "index.html"), "w", encoding="utf-8").write(page)
print(f"gb list: {total} Anlagen in {len(by)} Bezirken, {flats} Wohnungen, {len(page) // 1024} KB")
