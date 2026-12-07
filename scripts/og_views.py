"""What the pages' link-preview pictures show (the "city" kind of relay/og.mjs): for scripts/og_pages.py, which draws
the static ones, and scripts/pages.py, which names the relay's for the pages without one."""
import json, math, os, urllib.parse

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site", "data")
CITY_ZOOM = 14   # a city's centre with its main streets, parks and water


def fit_zoom(box, w=800, h=300, lo=2, hi=10):
    """the zoom at which a box (lon, lat, lon, lat) fills w x h pixels (512-pixel tiles, as the relay draws)"""
    x = lambda lon: (lon + 180) / 360 * 512
    y = lambda lat: (0.5 - math.log((1 + math.sin(math.radians(lat))) / (1 - math.sin(math.radians(lat)))) / (4 * math.pi)) * 512
    bw, bh = abs(x(box[2]) - x(box[0])), abs(y(box[1]) - y(box[3]))
    return round(max(lo, min(hi, math.log2(min(w / max(bw, 1e-6), h / max(bh, 1e-6))))), 1)


def query(slug, name, at, z, scope, hl="de"):
    pt = ",".join(f"{v:.5f}".rstrip("0").rstrip(".") for v in at)
    return urllib.parse.urlencode({"s": "city", "pg": slug, "hl": hl, "n": name, "p": pt, "z": f"{z:g}", "t": scope})


def drawn_url(slug, name, at, z, scope, hl="de"):
    """a picture the relay draws, through the Worker (the world's static picture while the relay does not answer)"""
    return "https://maps.nenaj.at/og/1/city.png?" + query(slug, name, at, z, scope, hl)


def land_view(L):
    box = L.get("mb") or L["bbox"]
    return [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], fit_zoom(box)


def page_pictures():
    """{slug: picture query} for the pages with a static picture of their own (site/og-<slug>.jpg)"""
    cities = json.load(open(os.path.join(DATA, "cities.json")))
    feeds = json.load(open(os.path.join(DATA, "feeds.json")))
    land = {L["id"]: L for L in json.load(open(os.path.join(DATA, "welt", "laender.json")))}
    out = {}
    for slug, c in cities.items():
        if c.get("mode") == "world":
            out[slug] = query(slug, "Welt", [12, 30], 2, "welt")
        elif c.get("mode") == "tiles":
            at, z = land_view(land["AUT"])
            out[slug] = query(slug, "Österreich", at, z, "land")
        else:
            out[slug] = query(slug, c["name"], c["start"], CITY_ZOOM, "stadt")
    for slug, F in feeds.items():
        if F.get("page") == "world":
            out[slug] = query(slug, F["name"], F["start"], CITY_ZOOM, "stadt", "en")
    return out
