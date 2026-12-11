#!/usr/bin/env python3
"""Give every deploy its own file addresses: app.js?v=, app.css?v=, boot.js?v=, old.js?v=, icons.js?v= and the data files."""
import hashlib, os, re, time
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")
# (an app bundle built from a checkout takes its commit's time instead, STAMP from scripts/app_bundle.py: a build made
# later than a deploy must not count as newer than it, or the app would not take that deploy as an update)
stamp = os.environ.get("STAMP", "") if re.fullmatch(r"\d{14}", os.environ.get("STAMP", "")) else time.strftime("%Y%m%d%H%M%S")
# data, pictures, sounds and voices: a version from their content, so a code-only deploy keeps them in every cache
h = hashlib.sha1()
for top in ("data", "underlay", "sfx", "tts"):
    # (followlinks: Europe's trains, site/data/rail-eu, are a link to their build on another disk)
    for d, dirs, files in sorted(os.walk(os.path.join(ROOT, top), followlinks=True)):
        dirs[:] = sorted(x for x in dirs if not x.startswith("."))
        for f in sorted(files):
            path = os.path.join(d, f)
            # (what's new, data/whats-new.json, changes with nearly every CHANGELOG.md: the page asks for it with the
            # code's stamp, so a new highlight does not send every visitor's map data to be downloaded again)
            # (the events, data/events.json, the same: they change with the season and every new date of a market)
            if os.path.relpath(path, ROOT) in (os.path.join("data", "whats-new.json"), os.path.join("data", "events.json")):
                continue
            h.update(os.path.relpath(path, ROOT).encode()); h.update(open(path, "rb").read())
data_stamp = h.hexdigest()[:12]
# the voice models (tens of MB): a version of their own, from the models alone, so new data or a pronunciation fix in
# the lexicon does not send every visitor's voice to be downloaded again (sw.js keeps them under VOICE_VERSION)
v = hashlib.sha1()
for d, dirs, files in sorted(os.walk(os.path.join(ROOT, "tts"))):
    dirs[:] = sorted(x for x in dirs if not x.startswith("."))
    for f in sorted(files):
        if re.search(r"\.(onnx|wasm|f32)$", f):
            path = os.path.join(d, f)
            v.update(os.path.relpath(path, ROOT).encode()); v.update(open(path, "rb").read())
voice_stamp = v.hexdigest()[:12]
# the voice search's speech models (site/asr, a link to scripts/asr_models.py's output): their manifest names every
# file's SHA-256, so it stands for all of them ("0" where the site has none)
_am = os.path.join(ROOT, "asr", "manifest.json")
asr_stamp = hashlib.sha1(open(_am, "rb").read()).hexdigest()[:12] if os.path.exists(_am) else "0"
for name, pats in (("index.html", [r'((?:app|boot|old|sheet|brand)\.(?:js|css)\?v=)[0-9a-z]+']), ("boot.js", [r'(const V = ")[0-9a-z]+', r'(const DV = ")[0-9a-z]+']), ("sw.js", [r'(const VERSION = ")[0-9a-z]+', r'(const DATA_VERSION = ")[0-9a-z]+', r'(const VOICE_VERSION = ")[0-9a-z]+', r'(const ASR_VERSION = ")[0-9a-z]+']), ("pixel/index.html", [r'(pixel\.(?:js|css)\?v=)[0-9a-z]+']),
                   ("move.html", [r'(move\.(?:js|css)\?v=)[0-9a-z]+']), ("move.js", [r'(favpack\.mjs\?v=)[0-9a-z]+']),
                   ("app.js", [r'((?:icons\.js|i18n\.js|sheet\.mjs)\?v=)[0-9a-z]+', r'(maplibre-gl\.mjs\?v=)[0-9a-z]+', r'(const V = ")[0-9a-z]+', r'(const DV = ")[0-9a-z]+']),):
    path = os.path.join(ROOT, name)
    s = open(path).read()
    for p in pats:
        s, n = re.subn(p, lambda m: m.group(1) + (voice_stamp if "VOICE_VERSION" in p else asr_stamp if "ASR_VERSION" in p else data_stamp if "DV" in p or "DATA_VERSION" in p else stamp), s)
        assert n, (name, p)
    open(path, "w").write(s)
print("stamp", stamp, "data", data_stamp)
