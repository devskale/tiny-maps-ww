#!/usr/bin/env python3
"""Offline maps: the packages a visitor can download in the settings ("Offline-Karten", site/offline.mjs).

Two steps, both writing into site/offline/ (kept out of the repository, uploaded by the deploy like the addresses):

  python3 -I scripts/offline_packs.py tiles --austria A.mbtiles [--world W.mbtiles] [--capital helsinki=H.mbtiles ...]
                                             --fonts DIR
      once a month (scripts/offline_build.sh builds the .mbtiles with Planetiler): cuts the map tiles of every
      package into files of at most PART bytes (site/offline/t/<date>/<pack>-000.bin) and lists them in
      site/offline/tiles.json. The tiles stay gzip-compressed, as Planetiler wrote them: the device keeps them so
      and the service worker unpacks one when the map asks for it.

  python3 -I scripts/offline_packs.py manifest
      with every deploy (scripts/deploy.sh, after stamp.py): site/offline/packs.json, the list the settings show,
      with the tile files from tiles.json and the app's own files of each package (places, details, timetables,
      addresses, voices) as they are in this deploy, with their sizes.

A part file: "TMP1", the length of a JSON header (uint32, little-endian), the header {"k": [[key, offset, length],
...]} and the entries one after another (offsets from the end of the header). A key is "z/x/y" for a tile and
"<font stack>/<range>" for the map's letters (glyphs).
"""
import argparse, datetime, gzip, json, math, os, re, sqlite3, struct, sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
SITE = os.path.join(ROOT, "site")
OUT = os.path.join(SITE, "offline")
DATA = os.path.join(SITE, "data")
# at most this much per file: the Cloudflare static asset limit is 25 MiB; 8 MiB keeps a resumed download short
PART = 8 * 1024 * 1024
FILE_LIMIT = 25 * 1024 * 1024

CITIES_AT = ["wien", "graz", "linz", "salzburg", "innsbruck", "klagenfurt", "stpoelten", "bregenz", "eisenstadt"]
CAPITALS = ["helsinki", "oslo", "london", "zagreb", "krefeld", "berlin"]
# MapLibre draws Chinese, Japanese and Korean letters with the device's own font (localIdeographFontFamily): those
# ranges of the map's fonts are never asked for
FONTS = ["Noto Sans Regular", "Noto Sans Bold", "Noto Sans Italic"]


def local_cjk(start):
    return 0x3000 <= start <= 0x9FFF or 0xAC00 <= start <= 0xD7FF or 0xF900 <= start <= 0xFAFF


# ---------- tiles ----------

def lon2x(lon, z):
    return min((1 << z) - 1, max(0, int((lon + 180) / 360 * (1 << z))))


def lat2y(lat, z):
    lat = max(-85.0511, min(85.0511, lat))
    r = math.radians(lat)
    return min((1 << z) - 1, max(0, int((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * (1 << z))))


def x2lon(x, z):
    return x / (1 << z) * 360 - 180


def y2lat(y, z):
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / (1 << z)))))


def area_tiles(rings, Z):
    """the tiles at zoom Z that touch the area (scanline fill of the rings, every ring point's tile, one tile around
    all of them so a border tile is never missed), and all their parents down to zoom 0"""
    s = set()
    for r in rings:
        for lon, lat in r:
            s.add((lon2x(lon, Z), lat2y(lat, Z)))
    edges = [(r[i], r[i - 1]) for r in rings for i in range(len(r))]
    lats = [p[1] for r in rings for p in r]
    for y in range(lat2y(max(lats), Z), lat2y(min(lats), Z) + 1):
        lat = y2lat(y + .5, Z)
        xs = sorted((x2 - x1) * (lat - y1) / (y2 - y1) + x1 for (x1, y1), (x2, y2) in edges if (y1 > lat) != (y2 > lat))
        for a, b in zip(xs[0::2], xs[1::2]):
            for x in range(lon2x(a, Z), lon2x(b, Z) + 1):
                s.add((x, y))
    n = 1 << Z
    s = {(x + dx, y + dy) for x, y in s for dx in (-1, 0, 1) for dy in (-1, 0, 1) if 0 <= x + dx < n and 0 <= y + dy < n}
    out = {Z: s}
    for z in range(Z - 1, -1, -1):
        out[z] = {(x >> 1, y >> 1) for x, y in out[z + 1]}
    return out


def box_tiles(w, s, e, n, zmin, zmax):
    return {z: {(x, y) for x in range(lon2x(w, z), lon2x(e, z) + 1) for y in range(lat2y(n, z), lat2y(s, z) + 1)} for z in range(zmin, zmax + 1)}


def inside_area(rings, Z=14):
    """whole(z, x, y) for a country: at zoom Z a tile is whole when its centre is inside the border and neither it nor
    a tile next to it holds a point of the border (the precise outline, site/data/at/outline.json); a coarser tile
    only when every one of its tiles at zoom Z is whole"""
    from collections import Counter
    fill, border = set(), set()
    edges = [(r[i], r[i - 1]) for r in rings for i in range(len(r))]
    lats = [p[1] for r in rings for p in r]
    for y in range(lat2y(max(lats), Z), lat2y(min(lats), Z) + 1):
        lat = y2lat(y + .5, Z)
        xs = sorted((x2 - x1) * (lat - y1) / (y2 - y1) + x1 for (x1, y1), (x2, y2) in edges if (y1 > lat) != (y2 > lat))
        for a, b in zip(xs[0::2], xs[1::2]):
            for x in range(lon2x(a, Z), lon2x(b, Z) + 1):
                if a <= x2lon(x + .5, Z) <= b:
                    fill.add((x, y))
    for r in rings:
        for lon, lat in r:
            bx, by = lon2x(lon, Z), lat2y(lat, Z)
            border.update((bx + dx, by + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1))
    inside = fill - border
    count = {Z: Counter({t: 1 for t in inside})}
    for z in range(Z - 1, -1, -1):
        c = Counter()
        for (x, y), n in count[z + 1].items():
            c[(x >> 1, y >> 1)] += n
        count[z] = c
    return lambda z, x, y: count[z].get((x, y), 0) == 4 ** (Z - z)


def inside_box(bw, bs, be, bn):
    return lambda z, x, y: x2lon(x, z) >= bw and x2lon(x + 1, z) <= be and y2lat(y + 1, z) >= bs and y2lat(y, z) <= bn


def mbtiles(path):
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    meta = dict(db.execute("SELECT name, value FROM metadata"))
    return db, meta


def read_tiles(db, wanted, zmin, zmax):
    """(z, x, y, gzip bytes) for every tile of the file in wanted[z] between the zooms"""
    for z in range(zmin, zmax + 1):
        want = wanted.get(z) if wanted is not None else None
        for x, row, data in db.execute("SELECT tile_column, tile_row, tile_data FROM tiles WHERE zoom_level = ?", (z,)):
            y = (1 << z) - 1 - row
            if want is not None and (x, y) not in want:
                continue
            if data[:2] != b"\x1f\x8b":
                data = gzip.compress(data, 9)
            yield z, x, y, data


def write_parts(name, entries, folder, url_base):
    """entries: (key, bytes) in the order they should be read. Returns the list of parts"""
    parts, cur, size = [], [], 0

    def flush():
        nonlocal cur, size
        if not cur:
            return
        index, off = [], 0
        for k, b in cur:
            index.append([k, off, len(b)])
            off += len(b)
        head = json.dumps({"k": index}, separators=(",", ":")).encode()
        fn = f"{name}-{len(parts):03d}.bin"
        with open(os.path.join(folder, fn), "wb") as f:
            f.write(b"TMP1" + struct.pack("<I", len(head)) + head)
            for _, b in cur:
                f.write(b)
        total = 8 + len(head) + off
        assert total <= FILE_LIMIT, (fn, total)
        parts.append({"u": f"{url_base}/{fn}", "b": total, "n": len(cur)})
        cur, size = [], 0

    for k, b in entries:
        if size + len(b) > PART:
            flush()
        cur.append((k, b))
        size += len(b) + len(k) + 24
    flush()
    return parts


def part_index(path):
    with open(path, "rb") as f:
        magic, n = f.read(4), struct.unpack("<I", f.read(4))[0]
        assert magic == b"TMP1", path
        return json.loads(f.read(n))["k"]


def osm_date(meta):
    for k in ("planetiler:osm:osmosisreplicationtime", "planetiler:osm:replicationtime"):
        if meta.get(k):
            return meta[k][:10]
    return datetime.date.today().isoformat()


def cmd_tiles(a):
    rings_at = json.load(open(os.path.join(DATA, "welt", "land", "AUT.json")))["rings"]
    db, meta = mbtiles(a.austria)
    stamp = osm_date(meta)
    folder_name = stamp.replace("-", "")
    folder = os.path.join(OUT, "t", folder_name)
    # (the same date again: its files are written anew under the same names)
    os.makedirs(folder, exist_ok=True)
    url = f"/offline/t/{folder_name}"
    packs = {}

    def add(pid, zoom, bbox, entries, **extra):
        parts = write_parts(pid, entries, folder, url)
        packs[pid] = {"zoom": zoom, "bbox": bbox, "parts": parts, "bytes": sum(p["b"] for p in parts), "tiles": sum(p["n"] for p in parts), **extra}
        edge = sum(1 for p in parts for k in part_index(os.path.join(folder, p["u"].rsplit("/", 1)[1])) if k[0].startswith("e/"))
        print(f"{pid:10s} {packs[pid]['tiles']:7d} tiles ({edge} at the edge) {packs[pid]['bytes'] / 1e6:7.1f} MB in {len(parts)} files", flush=True)

    at = area_tiles(rings_at, 14)
    W = min(p[0] for r in rings_at for p in r); E = max(p[0] for r in rings_at for p in r)
    S = min(p[1] for r in rings_at for p in r); N = max(p[1] for r in rings_at for p in r)
    box = [round(W - .1, 3), round(S - .1, 3), round(E + .1, 3), round(N + .1, 3)]
    def tile(it, whole):
        return ((f"{'' if whole(z, x, y) else 'e/'}{z}/{x}/{y}", d) for z, x, y, d in it)
    outline = json.load(open(os.path.join(DATA, "at", "outline.json")))["features"][0]["geometry"]
    in_at = inside_area(outline["coordinates"] if outline["type"] in ("MultiLineString", "Polygon") else [r for p in outline["coordinates"] for r in p])
    add("at", [0, 13], box, tile(read_tiles(db, at, 0, 13), in_at))
    add("at14", [14, 14], box, tile(read_tiles(db, at, 14, 14), in_at))
    cities = json.load(open(os.path.join(DATA, "cities.json")))
    feeds = json.load(open(os.path.join(DATA, "feeds.json")))
    for slug in CITIES_AT:
        (w, s), (e, n) = cities[slug]["bounds"]
        add(slug, [0, 14], [w, s, e, n], tile(read_tiles(db, box_tiles(w, s, e, n, 0, 14), 0, 14), in_at))
    for spec in a.capital or []:
        slug, path = spec.split("=", 1)
        (w, s), (e, n) = feeds[slug]["bounds"]
        cdb, _ = mbtiles(path)
        add(slug, [0, 14], [w, s, e, n], tile(read_tiles(cdb, box_tiles(w, s, e, n, 0, 14), 0, 14), inside_box(w, s, e, n)))
    if a.world:
        wdb, _ = mbtiles(a.world)
        add("welt", [0, 6], [-180, -85.0511, 180, 85.0511], tile(read_tiles(wdb, None, 0, 6), lambda z, x, y: True), world=True)
    # the map's letters: the three fonts the style names, every range but the ones drawn by the device
    glyphs = []
    for font in FONTS:
        d = os.path.join(a.fonts, font)
        for f in sorted((f for f in os.listdir(d) if re.fullmatch(r"\d+-\d+\.pbf", f)), key=lambda f: int(f.split("-")[0])):
            if not local_cjk(int(f.split("-")[0])):
                glyphs.append((f"{font}/{f[:-4]}", gzip.compress(open(os.path.join(d, f), "rb").read(), 9)))
    add("fonts", None, None, iter(glyphs))
    json.dump({"stamp": stamp, "packs": packs}, open(os.path.join(OUT, "tiles.json"), "w"), indent=1)
    print("wrote", os.path.relpath(os.path.join(OUT, "tiles.json"), ROOT), "stamp", stamp)
    # the former month's files go (they would count against the deploy's 20,000 files): only part files by name, the
    # folder itself once empty
    for old in sorted(os.listdir(os.path.join(OUT, "t"))):
        d = os.path.join(OUT, "t", old)
        if old == folder_name or not re.fullmatch(r"\d{8}", old) or not os.path.isdir(d):
            continue
        for f in os.listdir(d):
            if re.fullmatch(r"[a-z0-9]+-\d{3}\.bin", f):
                os.remove(os.path.join(d, f))
        if not os.listdir(d):
            os.rmdir(d)
        print("removed the files of", old)


# ---------- manifest ----------

def files_under(*rels, skip=()):
    out = []
    for rel in rels:
        p = os.path.join(SITE, rel)
        if os.path.isfile(p):
            out.append("/" + rel)
            continue
        for d, dirs, files in os.walk(p):
            dirs[:] = sorted(x for x in dirs if not x.startswith("."))
            for f in sorted(files):
                r = os.path.relpath(os.path.join(d, f), SITE).replace(os.sep, "/")
                if not any(r.startswith(s) for s in skip):
                    out.append("/" + r)
    return out


def size(paths):
    return sum(os.path.getsize(os.path.join(SITE, p[1:])) for p in paths)


def cells_in(w, s, e, n):
    """the places' files (0.1 degree cells, site/data/at/c and d) under a box"""
    have = set(json.load(open(os.path.join(DATA, "at", "meta.json")))["cells"])
    keys = [f"{x}_{y}" for x in range(math.floor(w / .1), math.floor(e / .1) + 1) for y in range(math.floor(s / .1), math.floor(n / .1) + 1)]
    return [f"/data/at/{k}/{c}.json" for c in keys if c in have for k in ("c", "d")]


def cmd_manifest(_):
    tj = os.path.join(OUT, "tiles.json")
    if not os.path.isfile(tj):
        sys.exit("no site/offline/tiles.json: build the tiles first (scripts/offline_build.sh)")
    tiles = json.load(open(tj))
    for p in tiles["packs"].values():
        for part in p["parts"]:
            f = os.path.join(SITE, part["u"].lstrip("/"))
            if not os.path.isfile(f) or os.path.getsize(f) != part["b"]:
                sys.exit(f"missing or changed: {part['u']}")
    dv = re.search(r'const DV = "([0-9a-z]+)"', open(os.path.join(SITE, "app.js")).read()).group(1)
    cities = json.load(open(os.path.join(DATA, "cities.json")))
    feeds = json.load(open(os.path.join(DATA, "feeds.json")))
    core = ["/data/cities.json", "/data/feeds.json", "/data/line-colours.json", "/data/at/meta.json", "/data/at/top.json", "/data/at/laender.json",
            "/data/at/mask.json", "/data/at/outline.json", "/data/welt/laender.json"]
    at_top = [p for p in files_under("data/at") if p.count("/") == 3]
    packs = []

    def pack(pid, name, group, files, needs=("fonts",), pages=(), **extra):
        t = tiles["packs"].get(pid)
        files = sorted(set(f for f in files if os.path.isfile(os.path.join(SITE, f[1:]))))
        tb = t["bytes"] if t else 0
        # (pages: the map's own pages of the package, /wien or /helsinki, kept for a start without network)
        packs.append({"id": pid, "name": name, "group": group, "needs": list(needs), "tiles": t, "files": files, "pages": list(pages),
                      "filesBytes": size(files), "bytes": tb + size(files), **extra})

    if "fonts" in tiles["packs"]:
        pack("fonts", "Schrift der Karte", "hidden", [], needs=())
    if "at" in tiles["packs"]:
        at_files = core + at_top + files_under("data/at/c", "data/at/d", "data/oesterreich", "data/stands", "data/taxiways", "data/paving", "data/welt", "underlay")
        for slug in CITIES_AT:
            at_files += files_under(f"data/{slug}", skip=("data/wien/bkm/",))
        pack("at", "Österreich", "land", at_files, pages=["/oesterreich"] + [f"/{slug}" for slug in CITIES_AT], info="Karte, Orte, Fahrpläne")
        pack("at14", "Mit Straßendetail", "land", [], needs=("at",), info="jedes Haus, Hausnummern, Wege")
    if "welt" in tiles["packs"]:
        pack("welt", "Welt-Übersicht", "land", core + files_under("data/welt"), pages=["/"], info="Länder, Städte, große Straßen")
    for slug in CITIES_AT + CAPITALS:
        if slug not in tiles["packs"]:
            continue
        if slug in CITIES_AT:
            (w, s), (e, n) = cities[slug]["bounds"]
            files = core + files_under(f"data/{slug}", "underlay", skip=("data/wien/bkm/",)) + cells_in(w, s, e, n)
            name = cities[slug]["name"]
        else:
            files = core + files_under(f"data/{slug}", "data/welt")
            name = feeds[slug]["name"]
        transit = slug == "wien" or os.path.isfile(os.path.join(DATA, slug, "transit2.json"))
        pack(slug, name, "stadt", files, pages=[f"/{slug}"], transit=transit)
    # add-ons: the files only, no tiles
    if os.path.isfile(os.path.join(DATA, "at", "a", "index.json")):
        pack("adressen", "Adressen in Österreich", "extra", files_under("data/at/a"), needs=(), info="jede Hausnummer, auch ohne Netz")
    if os.path.isdir(os.path.join(DATA, "wien", "bkm")):
        pack("bkm", "Detaillierte Gebäude in Wien", "extra", files_under("data/wien/bkm"), needs=(), info="jeder Gebäudeteil mit echter Höhe")
    common = ["/tts/worker.mjs", "/tts/mix.mjs", "/tts/ort.wasm.min.mjs", "/tts/ort-wasm-simd-threaded.mjs", "/tts/ort-wasm-simd-threaded.wasm"] + files_under("tts/lex")
    voices = {
        "de": (["de"], files_under("tts/voca.mjs", "tts/vocos.mjs", "tts/de_symbols.json", "tts/tiny-voca-de.onnx", "tts/tiny-voca-de.json", "tts/vocos-de.onnx", "tts/vocos-fb.f32", "tts/vocos-mark.f32")),
        "en": (["en"], files_under("tts/en.mjs", "tts/en")),
        "tr": (["tr"], files_under("tts/vits.mjs", "tts/tr")),
        "pl": (["pl"], files_under("tts/vits.mjs", "tts/pl")),
        "sh": (["hr", "bs", "sr", "sr-Latn"], files_under("tts/vits.mjs", "tts/sh")),
    }
    for vid, (langs, files) in voices.items():
        if len(files) > 1:
            pack(f"stimme-{vid}", "Stimme für Ansagen", "extra", common + files, needs=(), langs=langs)
    # the app itself (its code, styles, fonts and icons of this deploy): a download also puts these into the service
    # worker's cache, so the map starts without network even when the page was first opened before the worker ran
    v = re.search(r'const V = "([0-9a-z]+)"', open(os.path.join(SITE, "app.js")).read()).group(1)
    # (addresses as the page asks for them: this deploy's ?v=, MapLibre's worker with MapLibre's own version)
    maplibre = json.load(open(os.path.join(ROOT, "package.json")))["devDependencies"]["maplibre-gl"]
    shell = sorted(f"/{f}?v={maplibre if f == 'maplibre-gl-worker.mjs' else v}" for f in os.listdir(SITE) if re.search(r"\.(m?js|css)$", f) and f != "sw.js")
    shell += files_under("fonts", "icons", "blips.svg")
    out = {"stamp": tiles["stamp"], "dv": dv, "v": v, "licence": "©\uFE0E OpenStreetMap contributors (ODbL 1.0), ©\uFE0E OpenMapTiles", "shell": shell, "packs": packs}
    json.dump(out, open(os.path.join(OUT, "packs.json"), "w"), separators=(",", ":"), ensure_ascii=False)
    for p in packs:
        print(f"{p['id']:12s} {p['bytes'] / 1e6:7.1f} MB ({len(p['files'])} files)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("tiles")
    t.add_argument("--austria", required=True)
    t.add_argument("--world")
    t.add_argument("--capital", action="append", help="slug=path.mbtiles (helsinki, oslo, london, zagreb, krefeld, berlin)")
    t.add_argument("--fonts", required=True, help="a folder with one folder per font stack (OpenFreeMap's fonts asset)")
    sub.add_parser("manifest")
    a = ap.parse_args()
    {"tiles": cmd_tiles, "manifest": cmd_manifest}[a.cmd](a)
