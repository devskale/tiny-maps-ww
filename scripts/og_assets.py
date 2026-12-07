#!/usr/bin/env python3
"""What the link-preview relay (relay/og.mjs, docs/link-previews.md) needs beside its code, into relay/og-assets/
(not in git; run this before copying relay/ to the server):

- the renderer: resvg-wasm, a pinned version from npm, checked against its SHA-256 before it is unpacked
- the HUD and lettering fonts of the map as TrueType (resvg reads no WOFF2): site/fonts/*.woff2 unpacked with
  fontTools, with their licences
- metrics.json: each font's advance widths by code point, so the relay can fit a name to its space (an SVG has no
  automatic shrink) and knows which characters a font has (a name in a script none of them has is left out of the
  picture; the title of the preview still carries it)
- blips.json: the map's blip icons (site/blips.svg) by kind, as the inner markup of each symbol

    python3 -I scripts/og_assets.py
"""
import hashlib, io, json, os, re, shutil, sys, tarfile, urllib.request
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = os.path.join(ROOT, "relay", "og-assets")
RESVG = ("https://registry.npmjs.org/@resvg/resvg-wasm/-/resvg-wasm-2.6.2.tgz",
         "ff51acbb5ee0074601b75c3bea9226a18d346752af787f6d2d3adcdd98493d71")
FONTS = {"hud-600": "barlow-condensed-600", "hud-600-ext": "barlow-condensed-600-ext", "hud-700": "barlow-condensed-700",
         "script": "yellowtail"}
os.makedirs(OUT, exist_ok=True)

# the renderer (kept when this version is there already)
wasm = os.path.join(OUT, "resvg.wasm")
if not os.path.exists(wasm) or not os.path.exists(os.path.join(OUT, "resvg.mjs")):
    url, want = RESVG
    data = urllib.request.urlopen(url, timeout=60).read()
    got = hashlib.sha256(data).hexdigest()
    if got != want:
        sys.exit(f"resvg-wasm: SHA-256 {got}, expected {want}")
    with tarfile.open(fileobj=io.BytesIO(data)) as t:
        for name, to in (("package/index_bg.wasm", "resvg.wasm"), ("package/index.mjs", "resvg.mjs")):
            open(os.path.join(OUT, to), "wb").write(t.extractfile(name).read())
    # (MPL-2.0, as the package says)
    open(os.path.join(OUT, "resvg-LICENSE.txt"), "w").write(f"resvg-wasm 2.6.2 ({url}), Mozilla Public License 2.0\n")

metrics = {}
for key, name in FONTS.items():
    f = TTFont(os.path.join(ROOT, "site", "fonts", name + ".woff2"))
    f.flavor = None
    f.save(os.path.join(OUT, key + ".ttf"))
    cmap, hmtx, upm = f.getBestCmap(), f["hmtx"], f["head"].unitsPerEm
    metrics[key] = {"upm": upm, "adv": {str(cp): hmtx[g][0] for cp, g in cmap.items()}}
json.dump(metrics, open(os.path.join(OUT, "metrics.json"), "w"), separators=(",", ":"))
for lic in ("barlow-OFL.txt", "yellowtail-LICENSE.txt"):
    shutil.copy(os.path.join(ROOT, "site", "licenses", lic), os.path.join(OUT, lic))

# the blips: <symbol id="kind" viewBox="0 0 32 32">...</symbol>
svg = open(os.path.join(ROOT, "site", "blips.svg")).read()
blips = {m.group(1): m.group(2) for m in re.finditer(r'<symbol id="([a-z0-9-]+)" viewBox="0 0 32 32">([\s\S]*?)</symbol>', svg)}
assert len(blips) > 40, len(blips)
json.dump(blips, open(os.path.join(OUT, "blips.json"), "w"), separators=(",", ":"))
print(f"relay/og-assets: resvg, {len(FONTS)} fonts, {len(blips)} blips")
