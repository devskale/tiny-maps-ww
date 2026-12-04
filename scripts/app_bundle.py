#!/usr/bin/env python3
"""The bundle the Android and iOS apps carry (docs/apps.md): the built site, as the portable app has it, with worker.js
and the layer that runs it in the page (local/phone/layer.mjs), so the map works on the phone without maps.nenaj.at
and its Worker.

  python3 -I scripts/app_bundle.py [out]        (default build/phone)

The bundle directory is what the app serves at its own address: the files of the site, phone/layer.mjs,
phone/worker.mjs and phone/app.json (the route table, the list of services /__up/ may ask, the content types), which
both apps read. The site is copied first and built there (scripts/stamp.py and scripts/pages.py run on the copy), so
the checkout stays as it is."""
import json, os, re, shutil, subprocess, sys

REPO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
SITE = os.path.join(REPO, "site")

# The open services worker.js asks, and the only hosts the apps' /__up/ fetches from. A host worker.js names that is
# neither here nor in NOT_ASKED stops the build, so a new service joins this list on purpose, never by accident.
UPSTREAM = {
    "www.wienerlinien.at": "departures, Öffi trips, live times, disruptions, vehicles (Wiener Linien open data)",
    "routing.openstreetmap.de": "car, bike and walking routes (FOSSGIS OSRM)",
    "valhalla1.openstreetmap.de": "walking and wheelchair routes, speed limits (FOSSGIS Valhalla)",
    "photon.komoot.io": "address search while typing (Photon)",
    "nominatim.openstreetmap.org": "address search on Enter when Photon does not answer (Nominatim)",
    "gbfs.nextbike.net": "free WienMobil bikes (nextbike GBFS)",
    "data.wien.gv.at": "roadworks (Stadt Wien open data)",
}
# named in worker.js, never asked by it: its own addresses, its cache keys, the page's security policy
NOT_ASKED = {"maps.nenaj.at", "world.nenaj.at", "cache.local", "static.cloudflareinsights.com", "cloudflareinsights.com", "tiles.openfreemap.org"}
# The app's own name towards those services. Not "tiny-maps-app/...": data.wien.gv.at answers every user agent that
# begins with "tiny" with an empty error 500 (seen on 2026-12-04), so the roadworks would never load in the apps.
USER_AGENT = "nenaj-maps-app/1.0 (+https://github.com/marselnenaj/tiny-maps)"
# what each kind of file is served as (the apps must not guess: a module script served as anything but JavaScript
# does not run)
TYPES = {"html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8",
         "css": "text/css; charset=utf-8", "json": "application/json; charset=utf-8", "svg": "image/svg+xml", "png": "image/png",
         "jpg": "image/jpeg", "webp": "image/webp", "ico": "image/x-icon", "woff2": "font/woff2", "mp3": "audio/mpeg",
         "wasm": "application/wasm", "onnx": "application/octet-stream", "f32": "application/octet-stream",
         "gguf": "application/octet-stream", "txt": "text/plain; charset=utf-8", "xml": "application/xml",
         "webmanifest": "application/manifest+json"}
# the page itself (data-city="welt" is the world): where each map lives in the app, as the Worker serves them online.
# The world is on world.nenaj.at online; the app has one address for all, so the world takes /welt
WORLD_PATH = "/welt"


def main():
    out = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(REPO, "build", "phone"))
    # never into the site, over the checkout or over something that is not an earlier bundle
    if out in (REPO, SITE) or out.startswith(SITE + os.sep) or REPO.startswith(out + os.sep):
        sys.exit(f"not there: {out}")
    if os.path.isdir(out) and os.listdir(out) and not os.path.isfile(os.path.join(out, "phone", "app.json")):
        sys.exit(f"{out} is not empty and holds no app bundle: left as it is")

    # a copy of the site next to the bundle (one file system, so it moves into place at the end) with copies of the
    # two build scripts beside it: they find the site next to their own folder
    stage = out + ".stage"
    shutil.rmtree(stage, ignore_errors=True)
    os.makedirs(os.path.join(stage, "scripts"))
    for f in ("stamp.py", "pages.py"):
        shutil.copy2(os.path.join(REPO, "scripts", f), os.path.join(stage, "scripts", f))
    shutil.copy2(os.path.join(REPO, "analytics.json"), stage)
    www = os.path.join(stage, "site")

    # the list pages and their inputs (pois.json, details.json) are never fetched by the map, as in the portable app;
    # pages.py writes c/, m/ and p/ anew; hidden files and tool folders stay behind
    def leave(d, names):
        top = os.path.normpath(d) == os.path.normpath(SITE)
        return [n for n in names if n.startswith(".") or n in ("pois.json", "details.json") or (top and n in ("c", "m", "p"))]
    shutil.copytree(SITE, www, ignore=leave)
    for f in ("stamp.py", "pages.py"):
        subprocess.run([sys.executable, "-I", os.path.join(stage, "scripts", f)], check=True)

    # what only the website needs: the list pages, the service worker (the apps carry every file, and a service worker
    # would only stand in their way), Cloudflare's header rules, the file that answers old pages' /api/live, the link
    # preview pictures
    shutil.rmtree(os.path.join(www, "p"))
    shutil.rmtree(os.path.join(www, "api"), ignore_errors=True)
    for f in ["sw.js", "_headers"] + [f for f in os.listdir(www) if re.fullmatch(r"og(-[a-z]+)?\.jpg", f)]:
        os.remove(os.path.join(www, f))

    # the map pages: marked as the app's (data-app="phone": no service worker, the map starts at once, links stay
    # in the app), the layer as their first script; no web analytics; no link to the list pages, which stay online
    cities = json.load(open(os.path.join(www, "data", "cities.json")))
    for slug in cities:
        path = os.path.join(www, "c", f"{slug}.html")
        h = open(path).read()
        h, n1 = re.subn(r"<html\b([^>]*)>", lambda m: f'<html{m.group(1)} data-app="phone">', h, count=1)
        h, n2 = re.subn(r'<meta charset="utf-8">', lambda m: m.group(0) + '\n<script type="module" src="/phone/layer.mjs"></script>', h, count=1)
        h = re.sub(r'<script defer src="https://static\.cloudflareinsights\.com/[^>]*></script>\n?', "", h)
        h = re.sub(r'\s*<a href="/orte/">[^<]*</a>\.', "", h)
        assert n1 == 1 and n2 == 1 and "/orte/" not in h and "cloudflareinsights" not in h, slug
        open(path, "w").write(h)

    # worker.js as the apps run it: unchanged, with the layer's fetch and caches in place of the platform's
    os.makedirs(os.path.join(www, "phone"))
    src = open(os.path.join(REPO, "worker.js")).read()
    unknown = set(re.findall(r"https://([a-z0-9.-]+\.[a-z]+)", src)) - set(UPSTREAM) - NOT_ASKED
    if unknown:
        sys.exit(f"worker.js names {', '.join(sorted(unknown))}: add each to UPSTREAM in scripts/app_bundle.py (or NOT_ASKED)")
    open(os.path.join(www, "phone", "worker.mjs"), "w").write(
        "// worker.js as the phone apps run it, written by scripts/app_bundle.py: below the import, worker.js unchanged;\n"
        "// fetch and caches come from the app's layer (local/phone/layer.mjs) instead of Cloudflare's\n"
        'import { fetch, caches } from "./layer.mjs";\n' + src)
    shutil.copy2(os.path.join(REPO, "local", "phone", "layer.mjs"), os.path.join(www, "phone", "layer.mjs"))

    # the route table: every path the page links to, and the file it is
    routes = {}
    for slug, c in cities.items():
        paths = ["/", "/index.html"] if c.get("mode") == "tiles" else [WORLD_PATH, WORLD_PATH + "/"] if c.get("mode") == "world" else [f"/{slug}", f"/{slug}/"]
        routes.update({p: f"c/{slug}.html" for p in paths})
    # the pages beside the map: the legal pages (when this instance has them) and the pixel map, as Cloudflare
    # serves them (/impressum is impressum.html, /pixel/ is pixel/index.html)
    for f in sorted(os.listdir(www)):
        if f.endswith(".html") and f not in ("index.html", "404.html"):
            routes["/" + f[:-5]] = f
    for d in sorted(os.listdir(www)):
        if d not in ("c", "phone") and os.path.isfile(os.path.join(www, d, "index.html")):
            routes[f"/{d}/"] = f"{d}/index.html"
    stamp = re.search(r'const V = "([0-9a-z]+)"', open(os.path.join(www, "app.js")).read()).group(1)
    app = {"_about": "Read by the Android and iOS apps and by local/phone/serve.mjs; what each field means is in docs/apps.md.",
           "format": 1, "stamp": stamp, "notFound": "404.html", "routes": routes,
           "upstream": {"path": "/__up/", "hosts": sorted(UPSTREAM), "userAgent": USER_AGENT, "timeoutSeconds": 20, "maxRedirects": 3},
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

    shutil.rmtree(out, ignore_errors=True)
    os.rename(www, out)
    shutil.rmtree(stage)
    print(f"app bundle {out}: {len(files)} files, {size / 1e6:.0f} MB, stamp {stamp}, {len(routes)} routes, {len(UPSTREAM)} services")


main()
