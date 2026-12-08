#!/usr/bin/env python3
"""Over-the-air updates of the phone apps' web part (docs/apps.md, "Updates without the App Store").

  python3 -I scripts/app_manifest.py <bundle> <site> [--key KEY] [--out DIR]

<bundle> is an app bundle of this deploy (scripts/app_bundle.py --stamped, from the stamped <site>), <site> the stamped
site that goes online. Written into <out> (default <site>/app):

  manifest.json   the bundle's every file: its SHA-256, its size and where the app fetches it. A file that is byte for
                  byte the website's is fetched from the website's own address, as long as that address is a plain
                  static file the asset server hands out as it is (see website_ok); any other (the app's pages,
                  phone/*, the apps' legal pages, every .html) is published here as f/<sha256>.bin, a blob named by
                  its content alone. The real name stays in the manifest; the app checks size and SHA-256 and follows
                  no redirect
  manifest.sig    Ed25519 over manifest.json's bytes, base64, with the private key KEY (default
                  ~/.config/tiny-maps/app-update.key, PEM, never in the repository). Without the key: no signature,
                  and the apps take no update from this deploy
  version.json    the stamp and manifest.json's SHA-256, small, for the apps' look every few hours

MIN_NATIVE below is the least native version (Info.plist TinyMapsNativeLevel) the web part of this deploy needs: raise
it in the same change as page code that needs something new from the app. An app below it keeps its web part and asks
for an App Store update.

The bundle itself carries its own list as phone/files.json (written by app_bundle.py with files_of()), the baseline the
apps compare an update with."""
import argparse, base64, fnmatch, hashlib, json, os, re, shutil, sys

MIN_NATIVE = 1
BASE = "https://maps.nenaj.at"
KEY = os.path.expanduser("~/.config/tiny-maps/app-update.key")
# the list itself is no file of the list
SELF = "phone/files.json"
# the most Cloudflare's static assets take in one file
MAX_ASSET = 25 * 1024 * 1024
REPO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")


def worker_first(repo=REPO):
    """the paths wrangler.jsonc hands to the Worker before the assets (run_worker_first): (patterns, exceptions)"""
    try:
        text = open(os.path.join(repo, "wrangler.jsonc"), encoding="utf-8").read()
    except OSError:
        return [], []
    m = re.search(r'"run_worker_first"\s*:\s*\[(.*?)\]', text, re.S)
    if not m:
        return [], []
    pats = re.findall(r'"((?:[^"\\]|\\.)*)"', m.group(1))
    return [x for x in pats if not x.startswith("!")], [x[1:] for x in pats if x.startswith("!")]


def assets_ignored(site):
    """site/.assetsignore's patterns: files that never go online"""
    try:
        lines = open(os.path.join(site, ".assetsignore"), encoding="utf-8").read().splitlines()
    except OSError:
        return []
    return [x.strip().lstrip("/") for x in lines if x.strip() and not x.strip().startswith("#")]


def website_ok(rel, worker=([], []), ignored=()):
    """Whether the website's own address of a file answers with the file itself, byte for byte, without a redirect.
    Not so: an .html file (the asset server's html_handling answers /x.html, and /x/index.html, with a 307 to /x or
    /x/ and an empty body), a name without an extension (html_handling may take it for a page), anything the Worker
    answers first (run_worker_first in wrangler.jsonc), and what .assetsignore keeps off the website."""
    name = rel.rsplit("/", 1)[-1]
    if name.lower().endswith((".html", ".htm")) or "." not in name.strip("."):
        return False
    path = "/" + rel
    first, unless = worker
    if any(fnmatch.fnmatchcase(path, x) for x in first) and not any(fnmatch.fnmatchcase(path, x) for x in unless):
        return False
    for x in ignored:
        if fnmatch.fnmatchcase(rel, x) or fnmatch.fnmatchcase(name, x) or rel.startswith(x.rstrip("/") + "/") \
                or (x.startswith("**/") and (fnmatch.fnmatchcase(rel, x[3:]) or ("/" + x[3:] + "/") in ("/" + rel))):
            return False
    return True


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def files_of(root):
    """{relative path: [sha256, size]} of every file under root, the list's own file left out"""
    out = {}
    for d, dirs, names in os.walk(root, followlinks=True):
        dirs.sort()
        for n in sorted(names):
            p = os.path.join(d, n)
            rel = os.path.relpath(p, root).replace(os.sep, "/")
            if rel != SELF:
                out[rel] = [sha256(p), os.path.getsize(p)]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("bundle")
    ap.add_argument("site")
    ap.add_argument("--key", default=KEY)
    ap.add_argument("--out")
    a = ap.parse_args()
    bundle, site = os.path.abspath(a.bundle), os.path.abspath(a.site)
    out = os.path.abspath(a.out or os.path.join(site, "app"))
    app = json.load(open(os.path.join(bundle, "phone", "app.json")))
    # (a site whose page code has no part for the apps, window.__tinymaps, would take the apps' own parts away: no
    # update is published from it)
    if "__tinymaps" not in open(os.path.join(bundle, "app.js"), encoding="utf-8").read():
        sys.exit("app_manifest: site/app.js has no part for the apps (window.__tinymaps): no app update published")
    shutil.rmtree(os.path.join(out, "f"), ignore_errors=True)
    os.makedirs(os.path.join(out, "f"))
    files, own, own_bytes = {}, 0, 0
    worker, ignored = worker_first(), assets_ignored(site)
    for rel, (h, size) in files_of(bundle).items():
        web = os.path.join(site, rel)
        if website_ok(rel, worker, ignored) and os.path.isfile(web) and os.path.getsize(web) == size and sha256(web) == h:
            src = "/" + rel
        else:
            # (a blob: its content's SHA-256 and a neutral extension, whatever the file is, so no rule of the asset
            # server for pages or folders ever applies to it)
            if size > MAX_ASSET:
                sys.exit(f"app_manifest: {rel} ({size} bytes) is over the asset limit and not on the website as it is")
            name = f"{h}.bin"
            dst = os.path.join(out, "f", name)
            if not os.path.exists(dst):
                shutil.copyfile(os.path.join(bundle, rel), dst)
                own += 1; own_bytes += size
            src = "/app/f/" + name
        files[rel] = [h, size, src]
    manifest = {"format": 1, "stamp": app["stamp"], "minNative": MIN_NATIVE, "base": BASE, "files": files}
    data = json.dumps(manifest, separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode()
    open(os.path.join(out, "manifest.json"), "wb").write(data)
    version = {"stamp": app["stamp"], "manifest": hashlib.sha256(data).hexdigest(), "size": len(data), "minNative": MIN_NATIVE}
    json.dump(version, open(os.path.join(out, "version.json"), "w"))
    sig = os.path.join(out, "manifest.sig")
    if os.path.isfile(a.key):
        from cryptography.hazmat.primitives import serialization
        key = serialization.load_pem_private_key(open(a.key, "rb").read(), password=None)
        open(sig, "w").write(base64.b64encode(key.sign(data)).decode() + "\n")
        signed = "signed"
    else:
        if os.path.exists(sig):
            os.remove(sig)
        signed = f"NOT signed (no key at {a.key}): the apps take no update from this deploy"
    print(f"app manifest {app['stamp']}: {len(files)} files, {own} of the app's own ({own_bytes / 1e6:.1f} MB) in {out}/f, {signed}")


if __name__ == "__main__":
    main()
