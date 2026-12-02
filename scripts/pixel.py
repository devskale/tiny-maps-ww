#!/usr/bin/env python3
"""Isometric-ish pixel-art render of a piece of Vienna from open data.

Colour: basemap.at orthophoto (CC BY 4.0). Heights: OSM building / building:part heights.
The ground raster is rotated, then every cell is drawn as a column from its ground row up to its
height, back (north) to front (south), so later columns hide earlier ones. Roofs keep the photo,
facades get Viennese plaster colours with window rows, and the result is reduced to a small palette.

usage: pixel.py OSM_JSON TILE_CACHE OUT_PNG south west north east [m_per_px] [rotate_deg]
"""
import json
import math
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

Z = 19
TILE_URL = "https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg"
UA = {"User-Agent": "tiny-vienna-pixel/1.0"}


def merc(lon, lat, z=Z):
    n = 2 ** z * 256
    x = (lon + 180) / 360 * n
    y = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def fetch(cache, tx, ty):
    path = os.path.join(cache, f"{Z}_{tx}_{ty}.jpg")
    if not os.path.exists(path):
        for attempt in range(6):
            try:
                req = urllib.request.Request(TILE_URL.format(z=Z, x=tx, y=ty), headers=UA)
                with urllib.request.urlopen(req, timeout=30) as r:
                    data = r.read()
                break
            except OSError:
                import time
                time.sleep(1 + attempt * 2)
        else:
            raise SystemExit(f"tile {tx},{ty} kept failing")
        with open(path, "wb") as f:
            f.write(data)
    return path


def mosaic(cache, x0, y0, x1, y1):
    tx0, ty0, tx1, ty1 = int(x0 // 256), int(y0 // 256), int(x1 // 256), int(y1 // 256)
    jobs = [(tx, ty) for ty in range(ty0, ty1 + 1) for tx in range(tx0, tx1 + 1)]
    with ThreadPoolExecutor(3) as ex:
        paths = list(ex.map(lambda t: fetch(cache, *t), jobs))
    im = Image.new("RGB", ((tx1 - tx0 + 1) * 256, (ty1 - ty0 + 1) * 256))
    for (tx, ty), p in zip(jobs, paths):
        im.paste(Image.open(p).convert("RGB"), ((tx - tx0) * 256, (ty - ty0) * 256))
    return im.crop((int(x0 - tx0 * 256), int(y0 - ty0 * 256), int(x1 - tx0 * 256), int(y1 - ty0 * 256)))


def parse_h(t):
    for k in ("height", "est_height"):
        v = t.get(k)
        if v:
            try:
                return float(v.replace("m", "").replace(",", ".").split(";")[0].strip())
            except ValueError:
                pass
    lv = t.get("building:levels")
    if lv:
        try:
            return float(lv.split(";")[0]) * 3.6 + 2.5
        except ValueError:
            pass
    return None


def rings_of(e):
    """outer and inner rings of a way or multipolygon relation, as lists of (lon, lat)."""
    if e["type"] == "way" and "geometry" in e:
        return [[(p["lon"], p["lat"]) for p in e["geometry"]]], []
    outer, inner = [], []
    for m in e.get("members", []):
        if m["type"] == "way" and "geometry" in m:
            ring = [(p["lon"], p["lat"]) for p in m["geometry"]]
            (inner if m.get("role") == "inner" else outer).append(ring)
    return outer, inner


def point_in(pt, ring):
    x, y = pt
    inside = False
    for i in range(len(ring)):
        x1, y1 = ring[i - 1]
        x2, y2 = ring[i]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


# Viennese plaster: Schönbrunn-ish ochre, cream, pale grey, the odd pink and green-grey
FACADES = [(238, 230, 212), (236, 221, 184), (224, 221, 212), (240, 226, 196), (219, 212, 198),
           (238, 214, 170), (233, 214, 205), (214, 220, 210), (242, 236, 224)]
STONE = (150, 142, 128)


def main():
    osm, cache, out = sys.argv[1:4]
    south, west, north, east = map(float, sys.argv[4:8])
    mpp = float(sys.argv[8]) if len(sys.argv) > 8 else 0.4
    rot = float(sys.argv[9]) if len(sys.argv) > 9 else 0.0
    os.makedirs(cache, exist_ok=True)

    x0, y0 = merc(west, north)
    x1, y1 = merc(east, south)
    native = 2 * math.pi * 6378137 / (2 ** Z * 256) * math.cos(math.radians((north + south) / 2))  # m per merc px
    f = mpp / native  # merc px per output cell
    W, H = int((x1 - x0) / f), int((y1 - y0) / f)
    print("grid", W, H, "cells, tiles from", int(x0 // 256), int(y0 // 256))

    photo = mosaic(cache, x0, y0, x1, y1).resize((W, H), Image.LANCZOS)

    def to_cell(lon, lat):
        mx, my = merc(lon, lat)
        return ((mx - x0) / f, (my - y0) / f)

    data = json.load(open(osm))["elements"]
    parts = [e for e in data if "building:part" in e.get("tags", {}) and e["tags"]["building:part"] != "no"]
    part_pts = []
    for p in parts:
        o, _ = rings_of(p)
        if o and o[0]:
            xs, ys = zip(*o[0])
            part_pts.append((sum(xs) / len(xs), sum(ys) / len(ys)))

    def churchy(t):
        n = t.get("name", "").lower()
        return t.get("building") in ("cathedral", "church", "chapel") or t.get("amenity") == "place_of_worship" \
            or n.endswith("dom") or "kirche" in n

    church_rings = []
    shapes = []  # (height, tags, outer rings, inner rings, id, stone)
    for e in data:
        t = e.get("tags", {})
        is_part = "building:part" in t and t["building:part"] != "no"
        if not ("building" in t or is_part):
            continue
        outer, inner = rings_of(e)
        if not outer:
            continue
        if not is_part and any(point_in(pt, outer[0]) for pt in part_pts):
            if churchy(t):
                church_rings.append(outer[0])
            continue  # its parts describe it better (Stephansdom, Kirchen, Hochhäuser)
        h = parse_h(t)
        if h is None:
            h = 4.0 if t.get("building") in ("roof", "kiosk", "shed") else 21.0
        shapes.append([h, t, outer, inner, e["id"], churchy(t)])
    for sh in shapes:  # parts of a church are stone too
        if not sh[5] and "building:part" in sh[1]:
            xs, ys = zip(*sh[2][0])
            c = (sum(xs) / len(xs), sum(ys) / len(ys))
            sh[5] = any(point_in(c, r) for r in church_rings)
    shapes.sort(key=lambda s: s[0])

    height = Image.new("F", (W, H), 0.0)
    ident = Image.new("I", (W, H), 0)
    dh, di = ImageDraw.Draw(height), ImageDraw.Draw(ident)
    meta = {}
    for k, (h, t, outer, inner, oid, is_church) in enumerate(shapes, start=1):
        for ring in outer:
            pts = [to_cell(*p) for p in ring]
            if len(pts) >= 3:
                dh.polygon(pts, fill=h)
                di.polygon(pts, fill=k)
        for ring in inner:
            pts = [to_cell(*p) for p in ring]
            if len(pts) >= 3:
                dh.polygon(pts, fill=0.0)
                di.polygon(pts, fill=0)
        meta[k] = (STONE, 1) if is_church else (FACADES[oid % len(FACADES)], 0)

    hgt = np.array(height)
    ids = np.array(ident)
    # trees: canopy columns where there is no building
    trees = np.zeros((H, W), bool)
    tree_draw = Image.new("L", (W, H), 0)
    dt = ImageDraw.Draw(tree_draw)
    r = 3.2 / mpp
    for e in data:
        if e["type"] == "node" and e.get("tags", {}).get("natural") == "tree":
            cx, cy = to_cell(e["lon"], e["lat"])
            dt.ellipse((cx - r, cy - r, cx + r, cy + r), fill=255)
    trees = (np.array(tree_draw) > 0) & (hgt == 0)
    hgt = np.where(trees, 12.0, hgt)

    col = np.array(photo).astype(np.float32)
    # lift the photo's hard shadows so the city reads evenly lit, like a drawn map
    lum = col.mean(axis=2, keepdims=True)
    lift = np.clip((110 - lum) / 110, 0, 1)
    col = col + (np.array([176, 180, 186], np.float32) - col) * lift * 0.62
    col = np.clip(col * 1.06 + 4, 0, 255)

    H0, W0 = hgt.shape
    if rot:
        hgt = np.array(Image.fromarray(hgt).rotate(rot, resample=Image.NEAREST, expand=True))
        ids = np.array(Image.fromarray(ids).rotate(rot, resample=Image.NEAREST, expand=True))
        trees = np.array(Image.fromarray(trees.astype(np.uint8) * 255).rotate(rot, resample=Image.NEAREST, expand=True)) > 0
        col = np.array(Image.fromarray(col.astype(np.uint8)).rotate(rot, resample=Image.BICUBIC, expand=True, fillcolor=(0, 0, 0))).astype(np.float32)
        H, W = hgt.shape

    GS, HS = 0.78, 0.72 / mpp  # screen px per ground row, per metre of height
    margin = int(hgt.max() * HS) + 4
    SH = int(H * GS) + margin + 2
    canvas = np.zeros((SH, W, 3), np.float32)
    canvas[:] = (150, 168, 140)
    facade = np.zeros((H, W, 3), np.float32)
    fac_lut = np.zeros((max(meta) + 1 if meta else 1, 3), np.float32)
    stone_lut = np.zeros(max(meta) + 1 if meta else 1, bool)
    for k, (c, st) in meta.items():
        fac_lut[k] = c
        stone_lut[k] = bool(st)
    facade = fac_lut[ids]
    stone = stone_lut[ids]
    kind = np.zeros((SH, W), np.uint8)  # 0 ground, 1 wall, 2 roof
    # left/right neighbour tells which way a facade faces: light from the left
    left = np.roll(hgt, 1, axis=1)
    right = np.roll(hgt, -1, axis=1)
    shade = np.where(left < hgt - 0.5, 1.0, np.where(right < hgt - 0.5, 0.72, 0.86))

    cols = np.arange(W)
    for r_ in range(H):
        hrow = hgt[r_]
        ground_y = int(margin + r_ * GS)
        top = (ground_y - hrow * HS).astype(int)
        build = hrow > 0
        # ground
        g = ~build
        canvas[ground_y, cols[g]] = col[r_, g]
        if not build.any():
            continue
        bc = cols[build]
        tops = top[build]
        span = ground_y - tops
        is_tree = trees[r_, build]
        is_stone = stone[r_, build]
        fc = facade[r_, build] * shade[r_, build][:, None]
        tree_wall = np.tile(np.array([[58, 112, 62]], np.float32), (int(build.sum()), 1))
        for d in range(1, int(span.max()) + 1):
            m = span >= d
            y = tops[m] + d
            hm = (y - tops[m]) * 1.0  # pixels below roof edge
            c = np.where(is_tree[m][:, None], tree_wall[m], fc[m])
            # window rows every storey, a pixel gap between windows, ground floor shop band
            storey = (hm / HS) % 3.6
            win = (~is_tree[m]) & (~is_stone[m]) & (storey > 1.3) & (storey < 2.3) & ((bc[m] % 4) < 2)
            lancet = is_stone[m] & ((bc[m] % 4) == 1) & (storey > 0.6)  # tall gothic window slits
            c = np.where(lancet[:, None], c * 0.7, c)
            c = np.where(win[:, None], c * 0.66, c)
            shop = (~is_tree[m]) & (~is_stone[m]) & ((ground_y - y) / HS < 3.2)
            c = np.where(shop[:, None], c * 0.8, c)
            canvas[y, bc[m]] = c
            kind[y, bc[m]] = np.where(is_tree[m], 3, 1)
        roof = col[r_, build]
        edge = np.ones(len(bc), np.float32)
        canvas[tops, bc] = roof * edge[:, None]
        kind[tops, bc] = np.where(is_tree, 3, 2)
        kind[ground_y, cols[g]] = 0
    # pixel-art edges: a dark line where a roof meets its facade, and down the sides of every wall
    below = np.roll(kind, -1, axis=0)
    canvas[(kind == 2) & (below == 1)] *= 0.62
    lk, rk = np.roll(kind, 1, axis=1), np.roll(kind, -1, axis=1)
    canvas[(kind == 1) & ((lk != 1) | (rk != 1))] *= 0.78
    # tree crowns: brighter, flatter green with a dark rim, the way a sprite would be
    tree = kind == 3
    canvas[tree] = canvas[tree] * 0.35 + np.array([92, 160, 84], np.float32) * 0.65
    rim = tree & ((np.roll(kind, 1, 0) != 3) | (np.roll(kind, -1, 0) != 3) | (lk != 3) | (rk != 3))
    canvas[rim] *= 0.7
    img = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8))
    if rot:
        # largest centred 16:10 rectangle whose ground corners all lie inside the rotated area
        valid = np.array(Image.new("L", (W0, H0), 255).rotate(rot, resample=Image.NEAREST, expand=True)) > 0
        cxr, cyr = W / 2, H / 2
        lo, hi = 0.0, min(W, H) / 2
        for _ in range(30):
            mid = (lo + hi) / 2
            hx, hy = mid * 1.6, mid
            pts = [(cxr + sx * hx, cyr + sy * hy) for sx in (-1, 1) for sy in (-1, 1)]
            ok = all(0 <= int(x) < W and 0 <= int(y) < H and valid[int(y), int(x)] for x, y in pts)
            lo, hi = (mid, hi) if ok else (lo, mid)
        hx, hy = lo * 1.6, lo
        top_row, bot_row = cyr - hy, cyr + hy
        img = img.crop((int(cxr - hx), int(margin + top_row * GS), int(cxr + hx), int(margin + bot_row * GS)))
    else:
        img = img.crop(img.getbbox() or (0, 0, W, SH))
    pal = img.quantize(colors=int(os.environ.get("COLORS", "40")), method=Image.MEDIANCUT, dither=Image.Dither.NONE)
    pal.convert("RGB").save(out, optimize=True)
    print("wrote", out, pal.size)


if __name__ == "__main__":
    main()
