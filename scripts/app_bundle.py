#!/usr/bin/env python3
"""The bundle the Android and iOS apps carry (docs/apps.md): the built site, as the portable app has it, with worker.js
and the layer that runs it in the page (local/phone/layer.mjs), so the map works on the phone without maps.nenaj.at
and its Worker.

  python3 -I scripts/app_bundle.py [out] [--data SITE] [--legal DIR]        (default out: build/phone)

--data SITE: a site/ folder (usually the main checkout's) to take the data that is not in the repository from, when
  this checkout has none of it: Wien's detailed buildings (data/wien/bkm, about 55 MB, scripts/fetch_bkm.py) and every
  address in Austria (data/at/a, about 57 MB, scripts/addresses.py). Without them the bundle has neither: the setting
  for the detailed buildings is hidden in the apps, and an address at a point comes from /api/reverse in the app.
--legal DIR: the apps' own legal notice and privacy policy (impressum.html, datenschutz.html, legal.html, privacy.html,
  legal.css). They belong to whoever publishes the apps and stay out of the repository, as the website's do; the
  default is ~/.config/tiny-maps/legal. Without them the pages show no such links, as the portable app does.

The bundle directory is what the app serves at its own address: the files of the site, phone/layer.mjs,
phone/worker.mjs and phone/app.json (the route table, the list of services /__up/ may ask, the content types), which
both apps read. The site is copied first and built there (scripts/stamp.py and scripts/pages.py run on the copy), so
the checkout stays as it is."""
import argparse, base64, hashlib, json, os, re, shutil, subprocess, sys

REPO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
SITE = os.path.join(REPO, "site")

# The open services worker.js asks, and the only hosts the apps' /__up/ fetches from. A host worker.js names that is
# neither here nor in NOT_ASKED stops the build, so a new service joins this list on purpose, never by accident.
# In the apps the page asks every /api/ question of api.nenaj.at first (RELAYS below, site/app.js apiFetch), which asks
# these services for everyone together; worker.js on the phone asks them itself only while api.nenaj.at cannot be
# reached (no connection, the app's /__up/ getting no answer, Cloudflare's error page in front of it), spaced as on
# Cloudflare (local/phone/layer.mjs, API_GATE=app). So each one here is a fallback, asked from a phone only then.
UPSTREAM = {
    "www.wienerlinien.at": "departures, Öffi trips, live times, disruptions, vehicles (Wiener Linien open data), "
                           "only while api.nenaj.at cannot be reached",
    "routing.openstreetmap.de": "car, bike and walking routes (FOSSGIS OSRM), only while api.nenaj.at cannot be reached",
    "valhalla1.openstreetmap.de": "walking and wheelchair routes, speed limits (FOSSGIS Valhalla), only while api.nenaj.at "
                                  "cannot be reached",
    "photon.komoot.io": "address search and the address at a point (Photon), only while api.nenaj.at cannot be reached; "
                        "never the Google import's lookups, which go to api.nenaj.at only",
    "gbfs.nextbike.net": "free WienMobil bikes (nextbike GBFS), only while api.nenaj.at cannot be reached",
    "data.wien.gv.at": "roadworks (Stadt Wien open data), only while api.nenaj.at cannot be reached",
    "warnungen.zamg.at": "official weather warnings (GeoSphere Austria Warn API), only while api.nenaj.at cannot be reached",
    "gis.lfrz.gv.at": "river gauges (eHYD, Pegel Aktuell), only while api.nenaj.at cannot be reached",
    "openholidaysapi.org": "public holidays for the timetables (OpenHolidays API), only while api.nenaj.at cannot be reached",
}
# tiny maps' own relays, which the page itself asks online (aircraft, live trains, charging status). They answer only
# the website's pages (CORS, and a refusal for any other Origin), and a page on the app's own address is none: so in
# the apps the page asks them through /__up/ (data-air, data-rail, data-charge on the page), and the app asks them
# with the website's Origin. Only the relays the website itself uses (site/app.js) go in.
RELAYS = {"air": "air.nenaj.at", "rail": "rail.nenaj.at", "charge": "charge.nenaj.at", "api": "api.nenaj.at"}
RELAY_ORIGIN = "https://maps.nenaj.at"
# named in worker.js, never asked by it: its own addresses, its cache keys, the page's security policy
# (api.nenaj.at: the Worker asks it only where API_RELAY is set, on Cloudflare (wrangler.jsonc), and for its link
# preview pictures; in the apps worker.js never asks it, the page reaches it through /__up/ like the other relays)
NOT_ASKED = {"maps.nenaj.at", "world.nenaj.at", "cache.local", "static.cloudflareinsights.com", "cloudflareinsights.com", "tiles.openfreemap.org", "api.nenaj.at",
             # (named only: the warnings' credit links to it, as its licence asks; nothing is fetched there)
             "data.hub.geosphere.at",
             # (Nominatim: "an absolute maximum of 1 request per second" for the whole application, which phones each
             # asking for themselves could not keep. Only api.nenaj.at asks it, for everyone together; worker.js on the
             # phone asks it never: the layer refuses a host that is not on the list, and worker.js takes that as no
             # answer)
             "nominatim.openstreetmap.org"}
# The app's own name towards those services. Not "tiny-maps-app/...": data.wien.gv.at answers every user agent that
# begins with "tiny" with an empty error 500 (seen on 2026-12-04), so the roadworks would never load in the apps.
USER_AGENT = "nenaj-maps-app/1.0 (+https://github.com/marselnenaj/tiny-maps)"
# what each kind of file is served as (the apps must not guess: a module script served as anything but JavaScript
# does not run)
TYPES = {"html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8",
         "css": "text/css; charset=utf-8", "json": "application/json; charset=utf-8", "svg": "image/svg+xml", "png": "image/png",
         "jpg": "image/jpeg", "webp": "image/webp", "ico": "image/x-icon", "woff2": "font/woff2", "mp3": "audio/mpeg",
         "wasm": "application/wasm", "onnx": "application/octet-stream", "f32": "application/octet-stream", "bin": "application/octet-stream",
         "gguf": "application/octet-stream", "txt": "text/plain; charset=utf-8", "xml": "application/xml",
         "webmanifest": "application/manifest+json"}


# the data that is not in the repository, taken from --data when this checkout has none (see above)
UNTRACKED = ("data/wien/bkm", "data/at/a")
LEGAL = ("impressum.html", "datenschutz.html", "legal.html", "privacy.html", "legal.css")


def site_hosts(headers):
    """The hosts the website's policy lets the page talk to (site/_headers, the rule for /*), without Cloudflare's
    analytics: {"connect": [...], "img": [...]}."""
    rule = re.search(r"^/\*\n  Content-Security-Policy: (.+)$", headers, re.M).group(1)
    out = {}
    for kind in ("connect", "img"):
        d = re.search(rf"\b{kind}-src ([^;]+)", rule).group(1).split()
        out[kind] = [x for x in d if re.match(r"(https|wss)://", x) and "cloudflareinsights" not in x]
    return out


def page_csp(h, hosts):
    """The website's security policy (worker.js pageCsp, scripts/pages.py) as the apps can have it: in a meta tag, so
    without frame-ancestors (a meta tag cannot set it), without Cloudflare's analytics and its bot check's nonce (the
    apps have neither), with the page's inline stylesheet and start script allowed by their hashes and the website's
    own hosts for fetch and pictures (tiles, aerial photos, the live relays). 'self' is the app's own address
    (https://appassets.androidplatform.net, tinymaps://app); the iOS scheme is named as well, should WebKit not count a
    scheme of the app's own as 'self'."""
    def sha(pattern):
        m = re.search(pattern, h)
        return f" 'sha256-{base64.b64encode(hashlib.sha256(m.group(1).encode()).digest()).decode()}'" if m else ""
    own = "'self' tinymaps://app"
    script, style = sha(r'<script type="module">([\s\S]*?)</script>'), sha(r"<style>([\s\S]*?)</style>")
    connect, img = " ".join(hosts["connect"]), " ".join(hosts["img"])
    return (f"default-src {own}; script-src {own} 'wasm-unsafe-eval'{script}; worker-src {own} blob:; child-src blob:; "
            f"connect-src {own} {connect}; img-src {own} data: blob: {img}; style-src {own}{style}; "
            f"font-src {own}; object-src 'none'; base-uri 'none'; form-action 'none'")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out", nargs="?", default=os.path.join(REPO, "build", "phone"))
    ap.add_argument("--data", help="a site/ folder with the data that is not in the repository (data/wien/bkm, data/at/a)")
    ap.add_argument("--legal", default=os.path.expanduser("~/.config/tiny-maps/legal"), help="the apps' own legal pages")
    ap.add_argument("--site", default=SITE, help="the site to bundle (default: this checkout's)")
    ap.add_argument("--stamped", action="store_true", help="the site is stamped and its pages written already (a deploy, "
                    "scripts/deploy.sh): neither is done again, so the bundle's files are the website's (app_manifest.py)")
    args = ap.parse_args()
    site = os.path.abspath(args.site)
    out = os.path.abspath(args.out)
    # never into the site, over the checkout or over something that is not an earlier bundle
    if out in (REPO, SITE, site) or out.startswith(SITE + os.sep) or out.startswith(site + os.sep) or REPO.startswith(out + os.sep):
        sys.exit(f"not there: {out}")
    if os.path.isdir(out) and os.listdir(out) and not os.path.isfile(os.path.join(out, "phone", "app.json")):
        sys.exit(f"{out} is not empty and holds no app bundle: left as it is")

    # a copy of the site next to the bundle (one file system, so it moves into place at the end) with copies of the
    # two build scripts beside it: they find the site next to their own folder
    stage = out + ".stage"
    shutil.rmtree(stage, ignore_errors=True)
    os.makedirs(os.path.join(stage, "scripts"))
    # (og_views.py: the views pages.py imports)
    for f in ("stamp.py", "pages.py", "og_views.py"):
        shutil.copy2(os.path.join(REPO, "scripts", f), os.path.join(stage, "scripts", f))
    for f in ("analytics.json", "worker.js"):
        shutil.copy2(os.path.join(REPO, f), stage)
    www = os.path.join(stage, "site")

    # the list pages and their inputs (pois.json, details.json) are never fetched by the map, as in the portable app;
    # pages.py writes c/, m/ and p/ anew; hidden files and tool folders stay behind
    def leave(d, names):
        top = os.path.normpath(d) == os.path.normpath(site)
        # (the voice search's speech models, site/asr, about 245 MB for nine languages, stay out: the app fetches the
        # page's language on first use from the website, manifest "remote", see docs/apps.md; so do the offline
        # packages and the list pages, which the apps do not use; a stamped site keeps its pages)
        made = () if args.stamped else ("c", "m", "p")
        return [n for n in names if n.startswith(".") or n in ("pois.json", "details.json")
                or (top and n in (*made, "asr", "offline", "orte", "en", "app"))]
    shutil.copytree(site, www, ignore=leave)
    # the data that is not in the repository: from --data when this checkout has none of it
    have = {}
    for d in UNTRACKED:
        if not os.path.isdir(os.path.join(www, d)) and args.data and os.path.isdir(os.path.join(args.data, d)):
            shutil.copytree(os.path.join(args.data, d), os.path.join(www, d))
        have[d] = os.path.isdir(os.path.join(www, d))
    # the apps' own legal pages in place of the website's (pages.py links them when all four are there)
    for f in LEGAL:
        if os.path.exists(os.path.join(www, f)):
            os.remove(os.path.join(www, f))
    legal = all(os.path.isfile(os.path.join(args.legal, f)) for f in LEGAL)
    if legal:
        for f in LEGAL:
            shutil.copy2(os.path.join(args.legal, f), os.path.join(www, f))
    # (a bundle from a checkout is as new as the newest commit of main it holds, not as the moment it was built, nor
    # as a branch's own later commits: deploys are made from main, and every deploy after that commit of main is newer,
    # so the app takes it over the air. A development build from a branch made at 02:17 that lacks main's commits of
    # 01:56 would otherwise count as newer than a deploy of 02:05 with them, and keep its older map. See scripts/stamp.py)
    env = dict(os.environ)
    if not args.stamped:
        base = subprocess.run(["git", "-C", REPO, "merge-base", "HEAD", "main"], capture_output=True, text=True).stdout.strip()
        made_at = subprocess.run(["git", "-C", REPO, "log", "-1", "--format=%cd", "--date=format-local:%Y%m%d%H%M%S", base or "HEAD"],
                                 capture_output=True, text=True).stdout.strip()
        if re.fullmatch(r"\d{14}", made_at):
            env["STAMP"] = made_at
    for f in ("stamp.py", "pages.py"):
        if not args.stamped:
            subprocess.run([sys.executable, "-I", os.path.join(stage, "scripts", f)], check=True, env=env)

    # what only the website needs: the list pages, the service worker (the apps carry every file, and a service worker
    # would only stand in their way), Cloudflare's header rules, the file that answers old pages' /api/live, the link
    # preview pictures
    shutil.rmtree(os.path.join(www, "p"))
    for d in ("orte", "en"):
        shutil.rmtree(os.path.join(www, d), ignore_errors=True)
    shutil.rmtree(os.path.join(www, "api"), ignore_errors=True)
    hosts = site_hosts(open(os.path.join(www, "_headers")).read())
    # the website's short addresses (maps.nenaj.at/germany leads to /deutschland): the app answers them with the page
    redirects = []
    if os.path.isfile(os.path.join(www, "_redirects")):
        for line in open(os.path.join(www, "_redirects")):
            bits = line.split()
            if len(bits) >= 2 and bits[0].startswith("/") and bits[1].startswith("/") and not line.startswith("#"):
                redirects.append((bits[0], bits[1]))
    for f in ["sw.js", "_headers", "_redirects", "pwa-test.html", "move.html", "move.js"] + [f for f in os.listdir(www) if re.fullmatch(r"og(-[a-z]+)?\.jpg", f)]:
        if os.path.exists(os.path.join(www, f)):
            os.remove(os.path.join(www, f))

    # the map pages: marked as the app's (data-app="phone": no service worker, the map starts at once, links stay
    # in the app), the layer as their first script; no web analytics; no link to the list pages, which stay online
    cities = json.load(open(os.path.join(www, "data", "cities.json")))
    # the cities' pages as plain files at their own address (site/wien.html, for the website without its Worker): the
    # apps take the cities' pages from c/; the countries and capitals (the world page over a country or a city,
    # site/deutschland.html, site/rom.html) stay where pages.py wrote them. Austria as one tiled map (c/oesterreich.html)
    # is not linked any more: /oesterreich is the world page with Austria as an island, as on the website
    for slug, c in cities.items():
        if c.get("mode") != "tiles" and os.path.isfile(os.path.join(www, f"{slug}.html")):
            os.remove(os.path.join(www, f"{slug}.html"))
    for slug, c in cities.items():
        if c.get("mode") == "tiles":
            os.remove(os.path.join(www, "c", f"{slug}.html"))
    pages = {}
    for slug, c in cities.items():
        if c.get("mode") != "tiles":
            pages[slug] = f"c/{slug}.html"
    for f in sorted(os.listdir(www)):
        if f.endswith(".html") and f not in ("index.html", "404.html") and f[:-5] not in pages and f not in LEGAL:
            if 'data-city="' in open(os.path.join(www, f)).read(4096 * 4):
                pages[f[:-5]] = f
    # the relays the website uses: the aircraft relay (AIR_ONLINE), the train relay, the charging status (CHARGE_ONLINE)
    appjs = open(os.path.join(www, "app.js")).read()
    used = {k: host for k, host in RELAYS.items() if f"https://{host}" in appjs
            and not re.search(rf'const {k.upper()}_ONLINE = ""', appjs)}
    # (the shared API is what keeps the open services' load off the phones: an app without it would ask them all itself)
    if "api" not in used:
        sys.exit("site/app.js no longer names https://api.nenaj.at (API_ONLINE): the apps would ask every service themselves")
    relay_attrs = "".join(f' data-{k}="/__up/{host}"' for k, host in used.items())
    for slug, rel in pages.items():
        path = os.path.join(www, rel)
        h = open(path).read()
        h, n1 = re.subn(r"<html\b([^>]*)>", lambda m: f'<html{m.group(1)} data-app="phone"{relay_attrs}>', h, count=1)
        h, n2 = re.subn(r'<meta charset="utf-8">', lambda m: m.group(0) + '\n<script type="module" src="/phone/layer.mjs"></script>', h, count=1)
        h = re.sub(r'<script defer src="https://static\.cloudflareinsights\.com/[^>]*></script>\n?', "", h)
        h = re.sub(r'\s*<a href="/orte/">[^<]*</a>\.', "", h)
        # without Wien's detailed buildings the setting for them is hidden (nothing would come of it)
        if not have["data/wien/bkm"]:
            h, n3 = re.subn(r'(<[a-z]+\b[^>]*\bid="rowBauten")', r"\1 hidden", h, count=1)
            assert n3 == 1, slug
        # the apps serve local files and ignore query strings (Router.swift): drop per-deploy stamps from the bundled
        # HTML pages so unchanged city/country/capital pages keep identical SHA-256 across deploys (~1 MB OTA instead of 109 MB!)
        h = re.sub(r'(\.(?:js|mjs|css|json|svg|png|jpg|webp|ico|woff2))\?v=[0-9a-f]+\b', r"\1", h)
        h = re.sub(r'\bconst (V|DV) = "[0-9a-f]+";', r'const \1 = "app";', h)
        # the security policy as a meta tag, first in the head, made after every other change to the page
        h = h.replace('<meta charset="utf-8">', f'<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="{page_csp(h, hosts)}">', 1)
        assert n1 == 1 and n2 == 1 and "/orte/" not in h and "cloudflareinsights" not in h, slug
        open(path, "w").write(h)

    # worker.js as the apps run it: unchanged, with the layer's fetch and caches in place of the platform's
    os.makedirs(os.path.join(www, "phone"))
    src = open(os.path.join(REPO, "worker.js")).read()
    # (the page's security policy names the hosts the page itself talks to: not asked by worker.js)
    asked = "\n".join(line for line in src.split("\n") if "connect-src" not in line)
    unknown = set(re.findall(r"https://([a-z0-9.-]+\.[a-z]+)", asked)) - set(UPSTREAM) - NOT_ASKED
    if unknown:
        sys.exit(f"worker.js names {', '.join(sorted(unknown))}: add each to UPSTREAM in scripts/app_bundle.py (or NOT_ASKED)")
    open(os.path.join(www, "phone", "worker.mjs"), "w").write(
        "// worker.js as the phone apps run it, written by scripts/app_bundle.py: below the import, worker.js unchanged;\n"
        "// fetch and caches come from the app's layer (local/phone/layer.mjs) instead of Cloudflare's\n"
        'import { fetch, caches } from "./layer.mjs";\n' + src)
    shutil.copy2(os.path.join(REPO, "local", "phone", "layer.mjs"), os.path.join(www, "phone", "layer.mjs"))

    # the route table: every path the page links to, and the file it is
    routes = {}
    for slug, rel in pages.items():
        paths = ["/", "/index.html", "/welt", "/welt/"] if cities.get(slug, {}).get("mode") == "world" else [f"/{slug}", f"/{slug}/"]
        routes.update({p: rel for p in paths})
    for src, dst in redirects:
        if dst.rstrip("/") in routes and src not in routes:
            routes[src] = routes[dst.rstrip("/")]
    # the pages beside the map: the legal pages (when this instance has them) and the pixel map, as Cloudflare
    # serves them (/impressum is impressum.html, /pixel/ is pixel/index.html)
    if legal:
        routes.update({"/" + f[:-5]: f for f in LEGAL if f.endswith(".html")})
    for d in sorted(os.listdir(www)):
        if d not in ("c", "phone") and os.path.isfile(os.path.join(www, d, "index.html")):
            routes[f"/{d}/"] = f"{d}/index.html"
    stamp = re.search(r'const V = "([0-9a-z]+)"', open(os.path.join(www, "app.js")).read()).group(1)
    app = {"_about": "Read by the Android and iOS apps and by local/phone/serve.mjs; what each field means is in docs/apps.md.",
           "format": 1, "stamp": stamp, "notFound": "404.html", "routes": routes,
           "remote": {"prefix": "/asr/", "base": "https://maps.nenaj.at"},
           "upstream": {"path": "/__up/", "hosts": sorted([*UPSTREAM, *used.values()]), "userAgent": USER_AGENT, "timeoutSeconds": 20,
                        "maxRedirects": 3, "origins": {host: RELAY_ORIGIN for host in used.values()}},
           "types": TYPES}
    json.dump(app, open(os.path.join(www, "phone", "app.json"), "w"), ensure_ascii=False, indent=1)

    # what the apps may rely on: every route leads to a file, every file has a type, every path is plain ASCII
    files, size = [], 0
    for d, dirs, names in os.walk(www):
        for n in names:
            rel = os.path.relpath(os.path.join(d, n), www).replace(os.sep, "/")
            files.append(rel); size += os.path.getsize(os.path.join(d, n))
    assert all(os.path.isfile(os.path.join(www, f)) for f in routes.values()), "a route without its file"
    untyped = sorted(f for f in files if f.rsplit(".", 1)[-1] not in TYPES)
    assert not untyped, f"files without a content type: {untyped[:8]}"
    odd = sorted(f for f in files if not re.fullmatch(r"[A-Za-z0-9._/-]+", f))
    assert not odd, f"paths the apps would have to decode: {odd[:8]}"

    # the bundle's own list of its files with their SHA-256 (scripts/app_manifest.py): what an update is compared with
    import importlib.util
    spec = importlib.util.spec_from_file_location("app_manifest", os.path.join(REPO, "scripts", "app_manifest.py"))
    am = importlib.util.module_from_spec(spec); spec.loader.exec_module(am)
    json.dump({"stamp": stamp, "files": {k: v[0] for k, v in am.files_of(www).items()}},
              open(os.path.join(www, am.SELF), "w"), separators=(",", ":"), sort_keys=True)

    shutil.rmtree(out, ignore_errors=True)
    os.rename(www, out)
    shutil.rmtree(stage)
    print(f"app bundle {out}: {len(files)} files, {size / 1e6:.0f} MB, stamp {stamp}, {len(routes)} routes, {len(UPSTREAM)} services (only while api.nenaj.at cannot be reached), relays {sorted(used.values())}")
    print("  " + ", ".join(f"{d} {'in it' if ok else 'not in it'}" for d, ok in have.items()) + f"; legal pages: {'the apps own' if legal else 'none'}")


main()
