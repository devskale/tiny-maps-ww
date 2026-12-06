#!/usr/bin/env python3
"""The ads on Wien's Flexity trams (an easter egg, site/vehicles.mjs ADS): one picture per campaign from the panels and
the band exported from Bogen (file "tiny vienna", page "Bim-Werbung (Easter Egg)", at 2x: a panel 400 x 1080 px for
1.0 x 2.7 m, the band 2360 x 172 px for 5.9 x 0.43 m) in site/ads/src/, written to site/ads/<campaign>.png.

Each picture at 300 px a metre (1.5x the design, the smallest words still sharp from a few metres): the four panels
side by side, under them the band cut in two halves one above the other (the band is drawn as two quads, so the
picture stays narrow). Every piece sits in a slot of whole multiples of 32 px with its edge pixels repeated into the
slot's margin, so the smaller mipmaps and anisotropic filtering at a slant do not pull in the neighbouring piece.
vehicles.mjs knows the same layout (AD_SLOTS): change both together.

  python3 -I scripts/ads_atlas.py
"""
from pathlib import Path
from PIL import Image

SITE = Path(__file__).resolve().parent.parent / "site" / "ads"
CAMPAIGNS = ["bogen", "tomacco", "flightdeck", "tinyvoca", "console"]
PPM = 300                       # pixels a metre in the atlas
PANEL = (300, 810)              # 1.0 x 2.7 m
BAND = (1770, 129)              # 5.9 x 0.43 m, cut into two halves of 885
PSLOT = (320, 832)              # a panel's slot
BSLOT = (928, 160)              # a half band's slot
W, H = 4 * PSLOT[0], PSLOT[1] + 2 * BSLOT[1]


def place(atlas, img, slot_x, slot_y, slot):
    """img centred in its slot, its edge pixels repeated out to the slot's edges"""
    w, h = img.size
    ox, oy = slot_x + (slot[0] - w) // 2, slot_y + (slot[1] - h) // 2
    atlas.paste(img, (ox, oy))
    left, right = ox - slot_x, slot_x + slot[0] - (ox + w)
    top, bottom = oy - slot_y, slot_y + slot[1] - (oy + h)
    # the columns, then the rows (with the corners)
    atlas.paste(img.crop((0, 0, 1, h)).resize((left, h)), (slot_x, oy))
    atlas.paste(img.crop((w - 1, 0, w, h)).resize((right, h)), (ox + w, oy))
    row = atlas.crop((slot_x, oy, slot_x + slot[0], oy + 1))
    atlas.paste(row.resize((slot[0], top)), (slot_x, slot_y))
    row = atlas.crop((slot_x, oy + h - 1, slot_x + slot[0], oy + h))
    atlas.paste(row.resize((slot[0], bottom)), (slot_x, oy + h))
    return ox, oy


def main():
    for c in CAMPAIGNS:
        atlas = Image.new("RGB", (W, H), (0, 0, 0))
        for k in range(4):
            img = Image.open(SITE / "src" / f"{c}-panel{k + 1}.png").convert("RGB").resize(PANEL, Image.LANCZOS)
            place(atlas, img, k * PSLOT[0], 0, PSLOT)
        band = Image.open(SITE / "src" / f"{c}-band.png").convert("RGB").resize(BAND, Image.LANCZOS)
        half = BAND[0] // 2
        place(atlas, band.crop((0, 0, half, BAND[1])), 0, PSLOT[1], BSLOT)
        place(atlas, band.crop((half, 0, BAND[0], BAND[1])), 0, PSLOT[1] + BSLOT[1], BSLOT)
        out = SITE / f"{c}.png"
        # (256 colours: the ads are a few flat colours and their edges, half the bytes of a full-colour file)
        atlas.quantize(256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(out, optimize=True)
        print(out.name, atlas.size, out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
