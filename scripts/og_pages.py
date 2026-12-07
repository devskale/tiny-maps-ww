#!/usr/bin/env python3
"""The pages' own link-preview pictures (site/og-<page>.jpg) drawn by the renderer of the link previews (relay/og.mjs,
docs/link-previews.md), so a page shared as it is looks like a shared place or route: the city's real streets in the
map's colours, its name in the lettering of the district names, the "Stadtplan" plate. For the cities, Austria, the
world and the capitals with live public transport; the other countries and capitals name a picture the relay draws
(scripts/pages.py OG_DRAWN). A file is written only when its picture changed, so its address (?v=, its time) stays.
Needs relay/og-assets (scripts/og_assets.py), Deno (DENO, else deno on the PATH) and the network for the map tiles
(kept in .og/tiles); without them the pictures stay as they are.

    python3 -I scripts/og_pages.py
"""
import json, os, shutil, subprocess, sys, tempfile
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SITE = os.path.join(ROOT, "site")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from og_views import page_pictures  # noqa: E402

_mise = os.path.expanduser("~/.local/share/mise/installs/deno/2.9.8/bin/deno")
deno = os.environ.get("DENO") or (_mise if os.path.exists(_mise) else shutil.which("deno") or "deno")
if not os.path.exists(os.path.join(ROOT, "relay", "og-assets", "resvg.wasm")):
    sys.exit("relay/og-assets is missing: run python3 -I scripts/og_assets.py first")
jobs = page_pictures()
tmp = tempfile.mkdtemp(prefix="og-pages-")
try:
    json.dump(jobs, open(os.path.join(tmp, "jobs.json"), "w"))
    os.makedirs(os.path.join(ROOT, ".og", "tiles"), exist_ok=True)
    r = subprocess.run([deno, "run", "--no-prompt", "--allow-read", f"--allow-write={tmp},{os.path.join(ROOT, '.og')}",
                        "--allow-net=tiles.openfreemap.org", os.path.join(ROOT, "scripts", "og_render.mjs"),
                        os.path.join(tmp, "jobs.json"), tmp, os.path.join(ROOT, ".og")],
                       env={**os.environ, "DENO_DIR": os.environ.get("DENO_DIR", os.path.join(tmp, "deno"))})
    changed = 0
    for slug in jobs:
        png = os.path.join(tmp, f"{slug}.png")
        if not os.path.exists(png):
            continue
        # (JPEG as the files always were; the palette PNG converted keeps its flat colours at quality 90)
        jpg = os.path.join(tmp, f"{slug}.jpg")
        Image.open(png).convert("RGB").save(jpg, "JPEG", quality=90, optimize=True, progressive=True)
        to = os.path.join(SITE, f"og-{slug}.jpg")
        if os.path.exists(to) and open(to, "rb").read() == open(jpg, "rb").read():
            continue
        shutil.copyfile(jpg, to)
        changed += 1
    print(f"og pictures: {len(jobs)} pages, {changed} new" + ("" if r.returncode == 0 else ", some not drawn (see above)"))
finally:
    shutil.rmtree(tmp, ignore_errors=True)
