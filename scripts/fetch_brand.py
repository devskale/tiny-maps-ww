#!/usr/bin/env python3
"""The corporate design of Wiener Wohnen Hausbetreuung for this map (site/brand.css): the city's typeface Wiener
Melange and the Stadt Wien logo, as hausbetreuung-wien.at serves them, into site/fonts/brand/ (under /fonts/, a folder
every server in front of the map already passes on). Both belong to the City of
Vienna and are no open material: the folder is not checked in (.gitignore), every checkout of someone entitled to
them fetches its own. Without them the map falls back to system fonts and shows the name as text.
usage: fetch_brand.py
"""
import os
import re
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "site", "fonts", "brand")
SITE = "https://www.hausbetreuung-wien.at"
THEME = SITE + "/wp-content/themes/wiener-wohnen/assets"
UA = {"User-Agent": "Mozilla/5.0 (compatible; tiny-maps-build/1.0)"}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, url in (("WienerMelangeVF.woff2", THEME + "/fonts/WienerMelangeVF.woff2"),
                      ("favicon-32.png", THEME + "/favicons/favicon-32x32.png"),
                      ("apple-touch-icon.png", THEME + "/favicons/apple-touch-icon.png")):
        data = get(url)
        open(os.path.join(OUT, name), "wb").write(data)
        print(name, len(data), "bytes")
    # the logo stands inline in the page's header
    page = get(SITE + "/").decode("utf-8")
    m = re.search(r"<svg[^>]*class='wm-logo'.*?</svg>", page, flags=re.S)
    if not m:
        raise SystemExit("logo: not found in the page's header")
    svg = m.group(0)
    box = re.search(r"viewBox='([^']+)'", svg).group(1)
    body = re.sub(r"^<svg[^>]*>|</svg>$", "", svg, flags=re.S).strip().replace("'", '"')
    # (two files: the wordmark dark on a light plate, and light for the map's dark panels)
    for name, ink in (("logo.svg", "#292929"), ("logo-light.svg", "#FFFFFF")):
        out = body.replace('fill="#292929"', f'fill="{ink}"')
        open(os.path.join(OUT, name), "w", encoding="utf-8").write(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" role="img" aria-label="Stadt Wien">{out}</svg>\n')
        print(name)


if __name__ == "__main__":
    main()
