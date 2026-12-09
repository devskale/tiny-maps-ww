#!/usr/bin/env python3
"""One HTML page per map (title, link preview, canonical), made from site/index.html (the Wien page).
Everything on one address, so one cache, one app, one list of favourites and one set of settings: the whole world at
maps.nenaj.at/ (opening over the visitor's country, see worker.js), each city at maps.nenaj.at/<slug>. The world's
former address maps.nenaj.at/welt leads to "/" (site/_redirects, written here).

The capitals with live public transport (site/data/feeds.json, page "world") are the world page opening on the city:
maps.nenaj.at/helsinki is site/helsinki.html, a plain file like the Austrian cities' pages. Every country is the world
page with that country as an island: maps.nenaj.at/deutschland is site/deutschland.html (its German name; the English
one and a few short forms, maps.nenaj.at/germany, lead there through site/_redirects). And every capital is the world
page opening over that city: maps.nenaj.at/rom is site/rom.html (maps.nenaj.at/rome leads there).

The world's former address, world.nenaj.at, only hands over: the Worker answers it with site/move.html (move.js
carries the browser's favourites and settings there along), and its policy and Cache-Control are written here too.

Every page goes to site/c/<slug>.html, where the Worker picks it by address. The cities' pages also go to
site/<slug>.html, served as plain files without the Worker (wrangler.jsonc), with their security policy and
Cache-Control from site/_headers, written here too: they cost nothing against the day's limit of Worker requests and
still open when that limit is reached."""
import base64, hashlib, html, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from og_views import CITY_ZOOM, drawn_url, land_view  # noqa: E402
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")
src = open(os.path.join(ROOT, "index.html")).read()
# the legal notice and privacy policy belong to whoever runs the site: an instance without its own pages (a fork, the
# portable app) shows no such links rather than someone else's. The author credit in the footer stays.
LEGAL = all(os.path.exists(os.path.join(ROOT, f)) for f in ("impressum.html", "datenschutz.html", "legal.html", "privacy.html"))
if not LEGAL:
    src = re.sub(r'\s*<a href="/(?:impressum|datenschutz)">[^<]*</a>,?', "", src)
cities = json.load(open(os.path.join(ROOT, "data", "cities.json")))
feeds = json.load(open(os.path.join(ROOT, "data", "feeds.json")))
# the hosts the browser fetches real time from directly (feeds.json, via "direct"): allowed in every page's policy.
# worker.js (pageCsp) and the "/*" rule of site/_headers list the same ones by hand: checked here
RT_HOSTS = sorted({f["rt"]["url"].split("/")[0] + "//" + f["rt"]["url"].split("/")[2].split(":")[0] for f in feeds.values() if f.get("rt", {}).get("via") == "direct"})
for _f in ("../worker.js", "_headers"):
    _missing = [x for x in RT_HOSTS if x not in open(os.path.join(ROOT, _f)).read()]
    assert not _missing, f"{_f} lacks {_missing} in its connect-src"
# a licence that asks for the timetable's date in the credit (Zagreb, the Croatian Open Licence): the sources panel's
# credit and feeds.json's the same words, so a rebuild that changes the date in one changes it in both
_src = open(os.path.join(ROOT, "sources.mjs")).read()
for _s, _F in feeds.items():
    if _F.get("licenceUrl") and _F.get("credit"):
        assert json.dumps(_F["credit"], ensure_ascii=False) in _src, f"site/sources.mjs lacks {_s}'s credit as feeds.json has it"
# Cloudflare Web Analytics (analytics.json): cookieless, described in site/datenschutz.html; empty token = no script
_tok = json.load(open(os.path.join(ROOT, "..", "analytics.json"))).get("cfBeaconToken", "")
BEACON = ('<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'' + json.dumps({"token": _tok, "spa": False}) + '\'></script>\n') if _tok else ""
os.makedirs(os.path.join(ROOT, "c"), exist_ok=True)


def minify_css(css):
    """Comments out, whitespace folded: safe for this stylesheet (no strings with significant spaces)."""
    css = re.sub(r"/\*[\s\S]*?\*/", "", css)
    css = re.sub(r"\s+", " ", css)
    return re.sub(r"\s*([{};])\s*", r"\1", css).strip()


# (the sheets' shared rules, site/sheet.css, go into the page with it)
CSS = minify_css(open(os.path.join(ROOT, "app.css")).read() + "\n" + open(os.path.join(ROOT, "sheet.css")).read())
BOOT = "\n".join(l for l in open(os.path.join(ROOT, "boot.js")).read().split("\n") if not l.lstrip().startswith("//"))
static, hashes = [], {"css": set(), "js": set()}   # the addresses served as files; the inline blocks' hashes
world_page = None
for slug, c in cities.items():
    h = src.replace('<script type="module" src="/boot.js', BEACON + '<script type="module" src="/boot.js', 1)  # (inlined below)
    name = c["name"]
    base = "https://maps.nenaj.at/"
    url = base if c.get("mode") == "world" else f"{base}{slug}"
    h = h.replace('data-city="wien"', f'data-city="{slug}"')
    h = h.replace('<p class="intro-city">Wien</p>', f'<p class="intro-city">{name}</p>')
    h = h.replace('aria-label="Karte von Wien"', f'aria-label="Karte von {name}"')
    # the stylesheet and the small start script go into the page, so the first paint and the start wait for no
    # second file (both allowed by their hash in the page's security policy)
    h = re.sub(r'<link rel="stylesheet" href="/app\.css\?v=[0-9a-z]+">', lambda m: "<style>" + CSS + "</style>", h)
    h = re.sub(r'\n?<link rel="stylesheet" href="/sheet\.css\?v=[0-9a-z]+">', "", h)
    h = re.sub(r'<script type="module" src="/boot\.js\?v=[0-9a-z]+"></script>', lambda m: '<script type="module">' + BOOT + "</script>", h)
    h = re.sub(r"Wien, Karte", f"{name}, Karte", h)
    # the preview address changes with every image, so link previews that were cached show the new one
    og = os.path.join(ROOT, f"og-{slug}.jpg")
    ver = str(int(os.path.getmtime(og))) if os.path.exists(og) else "0"
    h = h.replace("https://vienna.nenaj.at/og.jpg", f"{base}og-{slug}.jpg?v={ver}" if os.path.exists(og) else f"{base}og.jpg")
    # (the picture from scripts/og_pages.py: the city's streets in the map's look, its name in the district lettering)
    alt = (f"Der Stadtplan von {name} im Look der Karte, der Name in der Schrift der Bezirksnamen" if not c.get("mode")
           else "Österreich auf der Karte mit seinen Grenzen" if c.get("mode") == "tiles" else "Die Weltkarte mit allen Ländern und ihren Grenzen")
    h = re.sub(r'<meta property="og:image:alt" content="[^"]*">', lambda m: f'<meta property="og:image:alt" content="{alt}">', h)
    h = h.replace("https://vienna.nenaj.at/", url)
    if slug != "wien":
        h = re.sub(r"Ganz Wien als", f"Ganz {name} als", h)
        n = c.get("count")
        what = (f"{n:,}".replace(",", ".") + " Blips" if n else "Blips") + " von Lokalen über Öffis bis zu Trinkbrunnen"
        if c.get("mode") == "world":
            what = "Blips für Lokale, Öffis und Trinkbrunnen auf der ganzen Welt"
        if c.get("mode") == "tiles":
            what = "Blips für Lokale, Öffis und Trinkbrunnen in jedem Ort, dazu die großen Städte mit allen Details"
        h = re.sub(r"22\.000 Blips vom Würstelstand bis zum Heurigen", what, h)
        h = re.sub(r"20\.000 Blips von Kaffeehäusern über Heurige bis zu Würstelständen", what, h)
        h = h.replace("und Routen über echte Straßen", "und Routen über echte Straßen" if c.get("mode") != "tiles" else "und Wegpunkte")
        # (the sources stay complete on every page: each one can fly into Wien and show its lines and districts)
        h = h.replace("Wien als 3D-Karte", f"{name} als 3D-Karte")
    # its own app: installed from maps.nenaj.at/linz it is called Linz, opens on Linz and fills the whole screen
    short = "Österreich" if c.get("mode") == "tiles" else name
    h = h.replace('<meta name="apple-mobile-web-app-title" content="Wien">', f'<meta name="apple-mobile-web-app-title" content="{short}">')
    h = h.replace('<link rel="apple-touch-icon" href="/apple-touch-icon.png">', f'<link rel="apple-touch-icon" href="/icons/{slug}-180.png">')
    h = h.replace('<link rel="manifest" href="/site.webmanifest">', f'<link rel="manifest" href="/m/{slug}.webmanifest">')
    # (Austria's own app opens its island, maps.nenaj.at/oesterreich; the world's opens the world, "/")
    start = "/" if c.get("mode") == "world" else f"/{slug}"
    man = {"id": f"/?app={slug}", "name": f"{name}, Karte", "short_name": short, "start_url": f"{start}?source=app", "scope": "/",
           "display": "standalone", "display_override": ["fullscreen", "standalone"], "orientation": "any",
           "background_color": "#110B2B" if c.get("mode") == "world" else "#2E91B0", "theme_color": "#110B2B" if c.get("mode") == "world" else "#2E91B0", "lang": "de-AT",
           "icons": [{"src": f"/icons/{slug}-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
                     {"src": f"/icons/{slug}-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
                     {"src": f"/icons/{slug}-192.png", "sizes": "192x192", "type": "image/png"},
                     {"src": f"/icons/{slug}-180.png", "sizes": "180x180", "type": "image/png"}]}
    os.makedirs(os.path.join(ROOT, "m"), exist_ok=True)
    json.dump(man, open(os.path.join(ROOT, "m", f"{slug}.webmanifest"), "w"), ensure_ascii=False)
    if c.get("mode") == "world":
        # the world is the start page now (maps.nenaj.at/): in German like the rest of the site, with its own picture;
        # the page itself speaks the visitor's language (i18n.js)
        desc = ("Die ganze Welt als Karte im Look eines Videospiels: jedes Land als Insel, Hauptstädte und Städte, Orte und Routen, "
                "in Österreich mit allen Lokalen, Öffis und Trinkbrunnen. Eine Karte aus OpenStreetMap.")
        h = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{desc}">', h)
        h = re.sub(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{desc}">', h)
        # the status bar takes the colour of the night sky at the top of the globe, so it reads as one with the page
        h = h.replace('content="#2E91B0"', 'content="#110B2B"')
    open(os.path.join(ROOT, "c", f"{slug}.html"), "w").write(h)
    if c.get("mode") == "world":
        world_page = h
    if slug == "wien":
        wien_page = h
    # a city's page also as a plain file at its own address (maps.nenaj.at/wien is site/wien.html; /wien/ is sent on
    # to /wien by Cloudflare). The world is "/", which the Worker answers (it adds the visitor's country, and the
    # cities' former addresses move on from there: vienna.nenaj.at/). (These files are build output, in .gitignore.)
    if not c.get("mode"):
        open(os.path.join(ROOT, f"{slug}.html"), "w").write(h)
        static.append(f"/{slug}")
    # the world also where a rewrite rule would look for it: maps.nenaj.at/ -> /p/maps.nenaj.at/
    if c.get("mode") == "world":
        os.makedirs(os.path.join(ROOT, "p", "maps.nenaj.at"), exist_ok=True)
        open(os.path.join(ROOT, "p", "maps.nenaj.at", "index.html"), "w").write(h)
    # the page's own stylesheet and start script, allowed by their hashes (every page has the same two today; all
    # of them are listed, so a page that ever differs still runs)
    for kind, pattern in (("css", r"<style>([\s\S]*?)</style>"), ("js", r'<script type="module">([\s\S]*?)</script>')):
        hashes[kind].add(base64.b64encode(hashlib.sha256(re.search(pattern, h).group(1).encode()).digest()).decode())
# A test of the iPhone home-screen app with the see-through status bar (black-translucent: the map runs up under the
# clock), apart from the real apps: maps.nenaj.at/pwa-test is the Wien page with that bar style, marked data-bar="clear"
# for its own few rules (app.css, boot.js), and its own app (name "tiny maps test", its own id and start), so it sits on
# the home screen next to the real one. iOS fixes the bar style when the app is added; the real apps keep "default"
# (boot.js says why). Not in the sitemap (scripts/seo.py lists the maps by their data), noindex. Bogen: PWA Statusleiste
TEST = "pwa-test"
h = wien_page
for a, b in (('<html lang="de-AT" data-city="wien">', '<html lang="de-AT" data-city="wien" data-bar-test="1">'),
             ('<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
              '<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">\n<meta name="robots" content="noindex">'),
             ('<meta name="apple-mobile-web-app-title" content="Wien">', '<meta name="apple-mobile-web-app-title" content="tiny maps test">'),
             ('<link rel="manifest" href="/m/wien.webmanifest">', f'<link rel="manifest" href="/m/{TEST}.webmanifest">')):
    assert h.count(a) == 1, a
    h = h.replace(a, b)
h = re.sub(r'<meta name="theme-color"[^>]*>\n?', "", h)
man = json.load(open(os.path.join(ROOT, "m", "wien.webmanifest")))
# (display standalone alone, as in the setups that reached the edge in the WebKit reports; the real apps also name fullscreen)
man.update({"id": f"/?app={TEST}", "name": "tiny maps test", "short_name": "tiny maps test", "start_url": f"/{TEST}?source=app", "display": "standalone", "background_color": "#0A121E", "theme_color": "#0A121E"})
man.pop("display_override", None)
json.dump(man, open(os.path.join(ROOT, "m", f"{TEST}.webmanifest"), "w"), ensure_ascii=False)
open(os.path.join(ROOT, f"{TEST}.html"), "w").write(h)
for kind, pattern in (("css", r"<style>([\s\S]*?)</style>"), ("js", r'<script type="module">([\s\S]*?)</script>')):
    hashes[kind].add(base64.b64encode(hashlib.sha256(re.search(pattern, h).group(1).encode()).digest()).decode())
# the capitals with live public transport: the world page, opening on the city (data-focus), with its own title,
# address and description (English, as the world page), and its own preview picture (described here for those who
# cannot see it)
OG_ALT = {s: f"The city map of {F['name']} in the map's look, its name in the lettering of the district names" for s, F in feeds.items()}
for slug, F in feeds.items():
    if F.get("page") != "world" or not world_page:
        continue
    name, url = F["name"], f"https://maps.nenaj.at/{slug}"
    h = world_page.replace('data-city="welt"', f'data-city="welt" data-focus="{slug}"', 1)
    h = h.replace("Welt, Karte", f"{name}, Karte")
    assert '<link rel="canonical" href="https://maps.nenaj.at/">' in h and '<meta property="og:url" content="https://maps.nenaj.at/">' in h
    h = h.replace('<link rel="canonical" href="https://maps.nenaj.at/">', f'<link rel="canonical" href="{url}">')
    h = h.replace('<meta property="og:url" content="https://maps.nenaj.at/">', f'<meta property="og:url" content="{url}">')
    h = re.sub(r'<meta name="description" content="[^"]*">', lambda m: f'<meta name="description" content="{F["desc"]}">', h)
    h = re.sub(r'<meta property="og:description" content="[^"]*">', lambda m: f'<meta property="og:description" content="{F["desc"]}">', h)
    h = re.sub(r'<p class="intro-city">[^<]*</p>', lambda m: f'<p class="intro-city">{name}</p>', h)
    # its own link preview (scripts/og_pages.py: its city map), else the world's
    og = os.path.join(ROOT, f"og-{slug}.jpg")
    if os.path.exists(og):
        h, n = re.subn(r"https://maps\.nenaj\.at/og(?:-welt)?\.jpg(?:\?v=\d+)?", f"https://maps.nenaj.at/og-{slug}.jpg?v={int(os.path.getmtime(og))}", h)
        assert n == 2 and slug in OG_ALT, slug   # og:image and twitter:image
        h = re.sub(r'<meta property="og:image:alt" content="[^"]*">', lambda m: f'<meta property="og:image:alt" content="{OG_ALT[slug]}">', h)
        h = re.sub(r'(<meta name="twitter:image" content="[^"]*">)', lambda m: m.group(1) + f'\n<meta name="twitter:image:alt" content="{OG_ALT[slug]}">', h)
    assert f'data-focus="{slug}"' in h and f"{name}, Karte" in h and url in h, slug
    open(os.path.join(ROOT, "c", f"{slug}.html"), "w").write(h)
    open(os.path.join(ROOT, f"{slug}.html"), "w").write(h)
    static.append(f"/{slug}")
    for kind, pattern in (("css", r"<style>([\s\S]*?)</style>"), ("js", r'<script type="module">([\s\S]*?)</script>')):
        hashes[kind].add(base64.b64encode(hashlib.sha256(re.search(pattern, h).group(1).encode()).digest()).decode())
# the countries as islands (site/data/welt/laender.json, "s" and "al" from scripts/country_codes.py): the world page with
# the country picked (data-land) and its main land (data-box, so the map starts fitted to it), as a plain file at the
# country's German name. Their security policy is the "/*" rule's of site/_headers (below), so the 242 pages need no rule
# of their own (Cloudflare allows 100) and no Worker request. /oesterreich is Austria's island; Austria with all its
# places is the world page itself.
LAND = json.load(open(os.path.join(ROOT, "data", "welt", "laender.json")))
# addresses a country cannot have: the cities' and capitals' pages, the site's folders and fixed pages, and what the
# Worker answers (worker.js, wrangler.jsonc run_worker_first)
TAKEN = ({s for s, c in cities.items() if not c.get("mode")} | {s for s, F in feeds.items() if F.get("page") == "world"}
         | {f for f in os.listdir(ROOT) if os.path.isdir(os.path.join(ROOT, f))}
         | {"welt", "world", "move", "index", "404", "impressum", "datenschutz", "legal", "privacy", "sitemap", "robots", "llms", TEST})
LAND_REDIRECTS = []
def og_drawn(h, src, alt):
    """a page's picture drawn by the link previews' relay (worker.js ogImage), with what it shows"""
    h, n = re.subn(r"https://maps\.nenaj\.at/og(?:-welt)?\.jpg(?:\?v=\d+)?", lambda m: html.escape(src), h)
    assert n == 2, n   # og:image and twitter:image
    return re.sub(r'<meta property="og:image:alt" content="[^"]*">', lambda m: f'<meta property="og:image:alt" content="{html.escape(alt)}">', h)
for L in LAND:
    s, de = L["s"], L["de"]
    for x in [s, *L.get("al", [])]:
        assert re.fullmatch(r"[a-z0-9-]+", x) and x not in TAKEN, f"/{x} ({L['id']}): taken or not a plain address"
    url, name = f"https://maps.nenaj.at/{s}", html.escape(de)
    box = ",".join(f"{v:g}" for v in (L.get("mb") or L["bbox"]))
    h = world_page.replace('data-city="welt"', f'data-city="welt" data-land="{L["id"]}" data-box="{box}"', 1)
    h = h.replace("Welt, Karte", f"{name}, Karte")
    h = h.replace('<link rel="canonical" href="https://maps.nenaj.at/">', f'<link rel="canonical" href="{url}">')
    h = h.replace('<meta property="og:url" content="https://maps.nenaj.at/">', f'<meta property="og:url" content="{url}">')
    what = "mit allen Lokalen, Öffis und Trinkbrunnen" if L["id"] == "AUT" else "mit Städten, Orten und Straßen"
    desc = (f"{name} als Insel im Look eines Videospiels: das ganze Land allein im Meer, {what}. Nachbarländer dazunehmen "
            "oder Größen vergleichen, die ganze Welt ist einen Klick entfernt. Eine Karte aus OpenStreetMap.")
    h = re.sub(r'<meta name="description" content="[^"]*">', lambda m: f'<meta name="description" content="{desc}">', h)
    h = re.sub(r'<meta property="og:description" content="[^"]*">', lambda m: f'<meta property="og:description" content="{desc}">', h)
    h = re.sub(r'<p class="intro-city">[^<]*</p>', lambda m: f'<p class="intro-city">{name}</p>', h)
    if L["id"] == "AUT":
        # Austria's island is Austria's app when installed (its name, icon and start, see the manifests above) and
        # shows Austria's picture
        h = h.replace('href="/m/welt.webmanifest"', 'href="/m/oesterreich.webmanifest"').replace('href="/icons/welt-180.png"', 'href="/icons/oesterreich-180.png"')
        h = h.replace('<meta name="apple-mobile-web-app-title" content="Welt">', '<meta name="apple-mobile-web-app-title" content="Österreich">')
        og = os.path.join(ROOT, "og-oesterreich.jpg")
        if os.path.exists(og):
            h = re.sub(r"https://maps\.nenaj\.at/og(?:-welt)?\.jpg(?:\?v=\d+)?", f"https://maps.nenaj.at/og-oesterreich.jpg?v={int(os.path.getmtime(og))}", h)
            h = re.sub(r'<meta property="og:image:alt" content="[^"]*">', '<meta property="og:image:alt" content="Österreich auf der Karte mit seinen Grenzen">', h)
        assert "/m/oesterreich.webmanifest" in h and 'content="Österreich"' in h
    else:
        # every other country: the picture the link previews' relay draws of it (scripts/og_views.py), the world's
        # while the relay does not answer
        at, z = land_view(L)
        h = og_drawn(h, drawn_url(s, de, at, z, "land"), f"{de} auf der Karte mit seinen Grenzen")
    assert f'data-land="{L["id"]}"' in h and f"<title>{name}, Karte</title>" in h and f'<link rel="canonical" href="{url}">' in h, s
    open(os.path.join(ROOT, f"{s}.html"), "w").write(h)
    for kind, pattern in (("css", r"<style>([\s\S]*?)</style>"), ("js", r'<script type="module">([\s\S]*?)</script>')):
        hashes[kind].add(base64.b64encode(hashlib.sha256(re.search(pattern, h).group(1).encode()).digest()).decode())
    LAND_REDIRECTS += [(f"/{a}{end}", f"/{s}") for a in L.get("al", []) for end in ("", "/")]
# the capitals (site/data/welt/staedte.json, "s" and "al" from scripts/country_codes.py): the world page opening over
# the city from above (data-focus with data-at and data-name, as a capital with live Öffis opens), as a plain file at
# its German name, like the countries. Wien, London, Oslo and Helsinki have their pages already: only their other names
# lead there
CAPITALS = [c for c in json.load(open(os.path.join(ROOT, "data", "welt", "staedte.json"))) if c.get("s")]
LAND_TAKEN = {x for L in LAND for x in [L["s"], *L.get("al", [])]}
CAP_REDIRECTS, cap_pages = [], 0
for C in CAPITALS:
    s, de = C["s"], C["de"]
    have = s in TAKEN
    assert not have or s in cities or s in feeds, f"/{s} ({de}): taken"
    for x in C.get("al", []):
        assert re.fullmatch(r"[a-z0-9-]+", x) and x not in TAKEN and x not in LAND_TAKEN, f"/{x} ({de}): taken or not a plain address"
    assert re.fullmatch(r"[a-z0-9-]+", s) and s not in LAND_TAKEN, f"/{s} ({de}): a country's address"
    CAP_REDIRECTS += [(f"/{a}{end}", f"/{s}") for a in C.get("al", []) for end in ("", "/")]
    if have:
        continue
    url, name = f"https://maps.nenaj.at/{s}", html.escape(de)
    h = world_page.replace('data-city="welt"', f'data-city="welt" data-focus="{s}" data-at="{C["at"][0]:g},{C["at"][1]:g}" data-name="{name}"', 1)
    h = h.replace("Welt, Karte", f"{name}, Karte")
    h = h.replace('<link rel="canonical" href="https://maps.nenaj.at/">', f'<link rel="canonical" href="{url}">')
    h = h.replace('<meta property="og:url" content="https://maps.nenaj.at/">', f'<meta property="og:url" content="{url}">')
    desc = (f"{name} als 3D-Karte im Look eines Videospiels: die Stadt von oben, mit Straßen, Gebäuden und Orten, und die "
            "ganze Welt rundherum, jedes Land auch als Insel. Eine Karte aus OpenStreetMap.")
    h = re.sub(r'<meta name="description" content="[^"]*">', lambda m: f'<meta name="description" content="{desc}">', h)
    h = re.sub(r'<meta property="og:description" content="[^"]*">', lambda m: f'<meta property="og:description" content="{desc}">', h)
    h = re.sub(r'<p class="intro-city">[^<]*</p>', lambda m: f'<p class="intro-city">{name}</p>', h)
    h = og_drawn(h, drawn_url(s, de, C["at"], CITY_ZOOM, "stadt"), f"Der Stadtplan von {name} im Look der Karte")
    assert f'data-focus="{s}"' in h and f"<title>{name}, Karte</title>" in h and f'<link rel="canonical" href="{url}">' in h, s
    open(os.path.join(ROOT, f"{s}.html"), "w").write(h)
    cap_pages += 1
    for kind, pattern in (("css", r"<style>([\s\S]*?)</style>"), ("js", r'<script type="module">([\s\S]*?)</script>')):
        hashes[kind].add(base64.b64encode(hashlib.sha256(re.search(pattern, h).group(1).encode()).digest()).decode())
# headers for the pages served as files, without the Worker (/p/ and the cities): the same security policy as the
# Worker gives the pages (worker.js, pageCsp), with the inline stylesheet and start script allowed by their hashes.
# Only the nonce for Cloudflare's own bot check script is missing: a file has no answer of its own per request.
src_js = " ".join(f"'sha256-{x}'" for x in sorted(hashes["js"]))
src_css = " ".join(f"'sha256-{x}'" for x in sorted(hashes["css"]))
CSP = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval' " + src_js + " https://static.cloudflareinsights.com; worker-src 'self' blob:; child-src blob:; "
       "connect-src 'self' https://air.nenaj.at https://rail.nenaj.at https://charge.nenaj.at https://api.nenaj.at https://tiles.openfreemap.org https://mapsneu.wien.gv.at https://gibs.earthdata.nasa.gov https://tiles.maps.eox.at https://s3.amazonaws.com https://wmtsod1.bayernwolke.de https://wmts.geo.admin.ch https://ags.cuzk.gov.cz https://geoservices.buergernetz.bz.it https://service.pdok.nl https://data.geopf.fr https://www.ign.es https://wmts1.geoportail.lu https://geo.api.vlaanderen.be https://geoservices-grid.irisnet.be https://tiles.maaamet.ee https://gdi.berlin.de https://isk.geobasis-bb.de https://geodienste.sachsen.de https://www.geoproxy.geoportal-th.de https://opendata.lgln.niedersachsen.de https://geo4.service24.rlp.de https://geodienste.bremen.de https://geodienste.hamburg.de https://www.wms.nrw.de https://basemap.nationalmap.gov https://cyberjapandata.gsi.go.jp https://mapas.ide.uy https://cloudflareinsights.com https://api.openstreetmap.org " + " ".join(RT_HOSTS) + "; img-src 'self' data: blob: https://mapsneu.wien.gv.at https://gibs.earthdata.nasa.gov https://tiles.maps.eox.at; style-src 'self' " + src_css + "; font-src 'self'; "
       "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
# world.nenaj.at's hand-over page (site/move.html, move.js): every capital's page must keep its path there, and the
# page has the policy the Worker gives it (MOVE_CSP in worker.js), here for its address as a file, /move
_move = open(os.path.join(ROOT, "move.js")).read()
_missing = [s for s, F in feeds.items() if F.get("page") == "world" and f'"/{s}"' not in _move]
assert not _missing, f"site/move.js PATHS lacks {_missing}"
# and it speaks every language of the map (its own small table, TEXT)
_langs = re.findall(r'\["([A-Za-z-]+)", "', re.search(r"export const LANGS = \[([\s\S]*?)\]\];", open(os.path.join(ROOT, "i18n.js")).read()).group(1) + '"]')
_missing = [l for l in _langs if not re.search(rf'^  "?{re.escape(l)}"?: \[', _move, re.M)]
assert len(_langs) > 50 and not _missing, f"site/move.js TEXT lacks {_missing}"
# the voice search's words too (site/voice-search-text.mjs), each language with all of them
_vs = open(os.path.join(ROOT, "voice-search-text.mjs")).read()
_vs_n = {l: len(re.findall(r'"(?:[^"\\]|\\.)*"', m.group(1))) for l in _langs for m in [re.search(rf'^  "?{re.escape(l)}"?: \[(.*)\],?$', _vs, re.M)] if m}
_missing = [l for l in _langs if _vs_n.get(l) != _vs_n.get("de")]
assert _vs_n.get("de") and not _missing, f"site/voice-search-text.mjs TEXT lacks or is short in {_missing}"
MOVE_CSP = re.search(r'const MOVE_CSP = "([^"]+)"', open(os.path.join(ROOT, "..", "worker.js")).read()).group(1)
os.makedirs(os.path.join(ROOT, "p", "world.nenaj.at"), exist_ok=True)
open(os.path.join(ROOT, "p", "world.nenaj.at", "index.html"), "w").write(open(os.path.join(ROOT, "move.html")).read())
hp = os.path.join(ROOT, "_headers")
hd = open(hp).read()
block = ("# >>> static pages (scripts/pages.py)\n"
         + "".join(f"{path}\n  ! Content-Security-Policy\n  Content-Security-Policy: {CSP}\n  Cache-Control: no-cache\n" for path in ["/p/*", *static])
         + f"/{TEST}\n  ! Content-Security-Policy\n  Content-Security-Policy: {CSP}\n  Cache-Control: no-cache\n  X-Robots-Tag: noindex\n"
         + f"/move\n  ! Content-Security-Policy\n  Content-Security-Policy: {MOVE_CSP}\n  Cache-Control: no-cache\n  X-Robots-Tag: noindex\n"
         + "# <<< static pages\n")
hd = re.sub(r"# >>> static pages[\s\S]*?# <<< static pages\n", "", hd) + block
# and the same policy for every other file (the "/*" rule): the countries' pages have no rule of their own, and a policy
# in the page (<meta http-equiv>) could not help them: a page's policy only adds limits to the header's, which without
# the hashes blocks the inline start script, and frame-ancestors (no framing by other sites) works only as a header.
# The hand-written rule keeps the same policy apart from the hashes: checked here
_strip = lambda x: re.sub(r" 'sha256-[^']+'", "", x)
_root = re.search(r"^/\*\n  Content-Security-Policy: (.*)$", hd, re.M)
assert _root and _strip(_root.group(1)) == _strip(CSP), "the policy of the \"/*\" rule in site/_headers and pages.py's CSP differ"
hd = hd[:_root.start(1)] + CSP + hd[_root.end(1):]
open(hp, "w").write(hd)
# addresses that lead elsewhere, answered by Cloudflare from the files without the Worker (site/_redirects, build
# output): the world's former address /welt (and in English /world) is "/" now; a link's #map=... stays with it
# (and the countries' and capitals' other names, see above; Cloudflare reads up to 2000 lines)
REDIRECTS = [("/welt", "/"), ("/welt/", "/"), ("/world", "/"), ("/world/", "/"), *LAND_REDIRECTS, *CAP_REDIRECTS]
assert len(REDIRECTS) <= 2000 and len({a for a, _ in REDIRECTS}) == len(REDIRECTS)
open(os.path.join(ROOT, "_redirects"), "w").write("".join(f"{a} {b} 301\n" for a, b in REDIRECTS))
print("pages", len(cities), "as files", len(static), "countries", len(LAND), "capitals", cap_pages, "redirects", len(REDIRECTS))
