#!/usr/bin/env python3
"""Every address in Austria for the map's right-click and long press, as static files: a lookup reads a file and
costs no Worker request (the day's Worker requests are what this site runs short of; files are free).

Source: the Austrian address register of the BEV, "Adresse Relationale Tabellen - Stichtagsdaten" (data.bev.gv.at,
open data under CC BY 4.0, a new extract every April and October, about 120 MB as a zip). Its licence asks every
product made from it to name it in this form: "© Österreichisches Adressregister, Stichtagsdaten vom TT.MM.JJJJ".
The date comes from Aktualitaetsstand.txt in the zip (the licence texts beside it keep an older date); this script
writes it into the credit lines of site/index.html and README.md.

The register's coordinates are Gauss-Krüger on the Austrian MGI datum, in three meridian strips (EPSG:31254, 31255,
31256). They are turned into WGS 84 here: the inverse transverse Mercator on the Bessel ellipsoid, then the
7-parameter shift MGI to WGS 84 (EPSG:1618, about a metre across Austria). Stadt Wien's map server gives the same
results to the centimetre (checked at Stephansplatz).

Each address is its access point (since 2016 the register puts it at the way into the plot) and, where the address's
main building stands more than 5 m from that point, the building's point too: a click on a house then finds that
house's address, not the door next to it (of 5,000 houses whose building point is left out, 1.1 % name a neighbour;
leaving out those within 15 m instead saved 12 MB but named a neighbour for 2.6 %). Written to site/data/at/a/:
  index.json      {"date": "01.10.2026", "split": [cells divided into quarters], "cells": [cells with a file]}
  <cell>.json     {"s": [street names], "p": ["1010 Wien", ...], "a": [[street, place, [numbers], [x, y, dx, dy, ...]], ...]}
A cell is 0.1 degrees ("163_482": 16.3 to 16.4 east, 48.2 to 48.3 north) and is divided into quarters ("163_482_3",
then "163_482_31") while it holds more than 20,000 points, so no file grows large. In a file the addresses are grouped
by street and place, the house numbers as numbers where they are plain numbers, the points as whole micro-degrees, the
first absolute and the rest as steps from the one before. A cell also holds the points within about 45 m outside it,
so one file answers any click inside it.

The download goes to a scratch directory, never into the repository.
usage: addresses.py [scratch directory, default $TMPDIR/tiny-maps-addresses] [output directory, default site/data/at/a]"""
import csv, io, json, math, os, re, shutil, sys, urllib.request, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://data.bev.gv.at/download/Adressregister/Adresse_Relationale_Tabellen_Stichtagsdaten.zip"
UA = {"User-Agent": "Mozilla/5.0 (compatible; tiny-maps-build/1.0)"}
CELL = 100000          # micro-degrees: 0.1 degrees
SPLIT_OVER = 20000     # points in a cell before it is divided into quarters
MAX_DEPTH = 2          # quarters of quarters at most: 0.025 degrees, about 1.9 x 2.8 km
HALO_X, HALO_Y = 600, 410   # micro-degrees, a little more than 45 m across Austria (46.3 to 49 degrees north)
BUILDING_APART = 5     # metres between an address's access point and its main building before the building counts too
LIMITS = {"files": 2500, "bytes": 2 * 1024 * 1024}

# Gauss-Krüger on MGI: transverse Mercator on the Bessel ellipsoid, scale 1, no false easting, 5,000 km taken off the
# northing, one central meridian per strip (10°20', 13°20', 16°20' east of Greenwich)
BESSEL_A, BESSEL_F = 6377397.155, 1 / 299.1528128
WGS_A, WGS_F = 6378137.0, 1 / 298.257223563
MERIDIAN = {31254: 10 + 20 / 60, 31255: 13 + 20 / 60, 31256: 16 + 20 / 60}
# MGI to WGS 84, position vector convention: metres, arc seconds, parts per million
SHIFT = (577.326, 90.129, 463.919, 5.137, 1.474, 5.297, 2.4232)
_n = BESSEL_F / (2 - BESSEL_F)
_A = BESSEL_A / (1 + _n) * (1 + _n ** 2 / 4 + _n ** 4 / 64)
# Krüger's series to the third power of n: well under a millimetre within a strip
_BETA = (_n / 2 - 2 * _n ** 2 / 3 + 37 * _n ** 3 / 96, _n ** 2 / 48 + _n ** 3 / 15, 17 * _n ** 3 / 480)
_DELTA = (2 * _n - 2 * _n ** 2 / 3 - 2 * _n ** 3, 7 * _n ** 2 / 3 - 8 * _n ** 3 / 5, 56 * _n ** 3 / 15)
_E2B, _E2W = BESSEL_F * (2 - BESSEL_F), WGS_F * (2 - WGS_F)
_TX, _TY, _TZ = SHIFT[:3]
_RX, _RY, _RZ = (math.radians(v / 3600) for v in SHIFT[3:6])
_S = 1 + SHIFT[6] * 1e-6


def to_wgs84(rw, hw, epsg):
    """Easting and northing of one strip to longitude and latitude on WGS 84."""
    xi, eta = (hw + 5000000) / _A, rw / _A
    xi2, eta2 = xi, eta
    for j, b in enumerate(_BETA, 1):
        xi2 -= b * math.sin(2 * j * xi) * math.cosh(2 * j * eta)
        eta2 -= b * math.cos(2 * j * xi) * math.sinh(2 * j * eta)
    chi = math.asin(math.sin(xi2) / math.cosh(eta2))
    lat = chi + sum(d * math.sin(2 * j * chi) for j, d in enumerate(_DELTA, 1))
    lon = math.radians(MERIDIAN[epsg]) + math.atan2(math.sinh(eta2), math.cos(xi2))
    # through earth-centred coordinates: on the Bessel ellipsoid, shifted, back onto the WGS 84 ellipsoid
    n = BESSEL_A / math.sqrt(1 - _E2B * math.sin(lat) ** 2)
    x, y, z = n * math.cos(lat) * math.cos(lon), n * math.cos(lat) * math.sin(lon), n * (1 - _E2B) * math.sin(lat)
    X = _TX + _S * (x - _RZ * y + _RY * z)
    Y = _TY + _S * (_RZ * x + y - _RX * z)
    Z = _TZ + _S * (-_RY * x + _RX * y + z)
    p = math.hypot(X, Y)
    la = math.atan2(Z, p * (1 - _E2W))
    for _ in range(4):
        nw = WGS_A / math.sqrt(1 - _E2W * math.sin(la) ** 2)
        h = p / math.cos(la) - nw
        la = math.atan2(Z, p * (1 - _E2W * nw / (nw + h)))
    return math.degrees(math.atan2(Y, X)), math.degrees(la)


def download(scratch):
    os.makedirs(scratch, exist_ok=True)
    path = os.path.join(scratch, "adressregister.zip")
    if os.path.exists(path):
        print("using", path, "(delete it to fetch the newest extract)")
        return path
    print("downloading", URL)
    with urllib.request.urlopen(urllib.request.Request(URL, headers=UA), timeout=600) as r, open(path + ".part", "wb") as f:
        shutil.copyfileobj(r, f, 1 << 20)
    os.replace(path + ".part", path)
    return path


def rows(z, name):
    with z.open(name) as f:
        r = csv.reader(io.TextIOWrapper(f, encoding="utf-8-sig", newline=""), delimiter=";")
        head = next(r)
        for row in r:
            yield dict(zip(head, row))


def house_number(a):
    """The number as written on the house: "16", "1a", "1-3", "vor 3". An address on a plot number (GNR) or with a
    bare word in place of its number ("Parz.", "Stg.") gets none: the street and place still tell where it is."""
    if a["GNRADRESSE"] == "1":
        return ""
    h = re.sub(r"\s*-\s*", "-", a["HNR_ADR_ZUSAMMEN"].strip())
    if not re.search(r"\d", h) and len(h) > 1 and "-" not in h:
        return ""
    return int(h) if h.isdigit() and not h.startswith("0") else h


def natural(h):
    """Sort key for house numbers: 2 before 10, 1 before 1a, numbers before the rest."""
    if isinstance(h, int):
        return (0, h, "")
    m = re.match(r"\D*(\d+)(.*)", h)
    return (1, int(m.group(1)), m.group(2)) if m else (2, 0, h)


def metres(p, q):
    return math.hypot((p[0] - q[0]) * 0.0745, (p[1] - q[1]) * 0.1105)   # micro-degrees to metres around 48 degrees north


def main():
    scratch = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ.get("TMPDIR", "/tmp"), "tiny-maps-addresses")
    out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, "site", "data", "at", "a")
    z = zipfile.ZipFile(download(scratch))
    date = re.search(r"(\d\d\.\d\d\.\d{4})", z.read("Aktualitaetsstand.txt").decode("cp1252")).group(1)
    print("register of", date)

    towns = {g["GKZ"]: g["GEMEINDENAME"] for g in rows(z, "GEMEINDE.csv")}
    streets = {}
    for s in rows(z, "STRASSE.csv"):
        name = s["STRASSENNAME"].strip()
        if s["STRASSENNAMENZUSATZ"].strip() and s["SZUSADRBEST"] == "1":   # the addition belongs to the name
            name += " " + s["STRASSENNAMENZUSATZ"].strip()
        # the place a letter goes to; where the register names none, the municipality
        streets[s["SKZ"]] = (name, s["ZUSTELLORT"].strip() or towns.get(s["GKZ"], ""))

    # every address: its access point, street, place ("1010 Wien") and number
    adr, same = {}, {}
    for a in rows(z, "ADRESSE.csv"):
        if "#" in a["RW"] or a["SKZ"] not in streets:
            continue
        lon, lat = to_wgs84(float(a["RW"]), float(a["HW"]), int(a["EPSG"]))
        street, town = streets[a["SKZ"]]
        place = f'{a["PLZ"]} {town}'.strip()
        adr[a["ADRCD"]] = [street, same.setdefault(place, place), house_number(a), [(round(lon * 1e6), round(lat * 1e6))]]
    print("addresses", len(adr))
    # the main building of an address, where it stands apart from the access point (and from another building of it)
    extra = 0
    for g in rows(z, "GEBAEUDE.csv"):
        e = adr.get(g["ADRCD"])
        if e is None or g["HAUPTADRESSE"] != "1" or "#" in g["RW"]:
            continue
        lon, lat = to_wgs84(float(g["RW"]), float(g["HW"]), int(g["EPSG"]))
        p = (round(lon * 1e6), round(lat * 1e6))
        if all(metres(p, q) > BUILDING_APART for q in e[3]):
            e[3].append(p)
            extra += 1
    print("building points", extra)

    # cells: 0.1 degrees, divided into quarters while they hold too many points
    def base(x, y):
        return (x // CELL, y // CELL)

    counts = {}
    for street, place, nr, pts in adr.values():
        for x, y in pts:
            counts[base(x, y)] = counts.get(base(x, y), 0) + 1
    split, cells = set(), {}   # cells: key -> (west, south, size) in micro-degrees

    def divide(key, x0, y0, size, depth, pts):
        if len(pts) > SPLIT_OVER and depth < MAX_DEPTH:
            split.add(key)
            half = size // 2
            for q in range(4):
                qx, qy = q % 2, q // 2
                sub = [p for p in pts if (p[0] >= x0 + half) == bool(qx) and (p[1] >= y0 + half) == bool(qy)]
                divide(f"{key}{'_' if depth == 0 else ''}{q}", x0 + qx * half, y0 + qy * half, half, depth + 1, sub)
        elif pts:
            cells[key] = (x0, y0, size)

    by_base = {}
    for street, place, nr, pts in adr.values():
        for p in pts:
            by_base.setdefault(base(*p), []).append(p)
    for (bx, by), pts in by_base.items():
        divide(f"{bx}_{by}", bx * CELL, by * CELL, CELL, 0, pts)

    def cell_of(x, y):
        """The cell a point falls in, as the map works it out (see adrCell in site/app.js)."""
        bx, by = base(x, y)
        key, x0, y0, size, depth = f"{bx}_{by}", bx * CELL, by * CELL, CELL, 0
        while key in split:
            size //= 2
            qx, qy = int(x >= x0 + size), int(y >= y0 + size)
            x0, y0 = x0 + qx * size, y0 + qy * size
            key = f"{key}{'_' if depth == 0 else ''}{qx + 2 * qy}"
            depth += 1
        return key

    # each point into its own cell and, near an edge, into the cells within the halo around it (a cell with no
    # address of its own but one just over its edge gets a file too, so a click there finds that one)
    content = {}
    for street, place, nr, pts in adr.values():
        for x, y in pts:
            own = cell_of(x, y)
            x0, y0, size = cells[own]
            keys = {own}
            if min(x - x0, x0 + size - 1 - x) < HALO_X or min(y - y0, y0 + size - 1 - y) < HALO_Y:
                keys |= {cell_of(x + dx, y + dy) for dx in (-HALO_X, 0, HALO_X) for dy in (-HALO_Y, 0, HALO_Y)}
            for k in keys:
                content.setdefault(k, {}).setdefault((street, place), []).append((nr, x, y))

    if os.path.isdir(out):
        for f in os.listdir(out):
            if f.endswith(".json"):
                os.remove(os.path.join(out, f))
    os.makedirs(out, exist_ok=True)
    sizes = {}
    for k, groups in content.items():
        names = sorted({s for s, _ in groups})
        places = sorted({p for _, p in groups})
        si, pi = {s: i for i, s in enumerate(names)}, {p: i for i, p in enumerate(places)}
        a = []
        for (street, place) in sorted(groups):
            entries = sorted(groups[(street, place)], key=lambda e: (natural(e[0]), e[1], e[2]))
            coords, px, py = [], None, None
            for nr, x, y in entries:
                coords += [x, y] if px is None else [x - px, y - py]
                px, py = x, y
            a.append([si[street], pi[place], [e[0] for e in entries], coords])
        body = json.dumps({"s": names, "p": places, "a": a}, ensure_ascii=False, separators=(",", ":"))
        with open(os.path.join(out, k + ".json"), "w", encoding="utf-8") as f:
            f.write(body)
        sizes[k] = len(body.encode())
    with open(os.path.join(out, "index.json"), "w") as f:
        json.dump({"date": date, "split": sorted(split), "cells": sorted(content)}, f, separators=(",", ":"))

    # the credit lines carry the register's date (its licence asks for it in every product)
    for rel in ("site/index.html", "README.md"):
        path = os.path.join(ROOT, rel)
        s = open(path, encoding="utf-8").read()
        new = re.sub(r"(Stichtagsdaten vom )\d\d\.\d\d\.\d{4}", lambda m: m.group(1) + date, s)
        if new != s:
            open(path, "w", encoding="utf-8").write(new)

    big = max(sizes, key=sizes.get)
    total = sum(sizes.values()) + os.path.getsize(os.path.join(out, "index.json"))
    print(f"files {len(sizes) + 1}, total {total / 1e6:.1f} MB, largest {big}.json {sizes[big] / 1e6:.2f} MB, "
          f"cells divided {len(split)}, points {sum(len(e[3]) for e in adr.values())}")
    assert len(sizes) + 1 < LIMITS["files"], "too many files"
    assert sizes[big] <= LIMITS["bytes"], "a file is too large"


if __name__ == "__main__":
    main()
