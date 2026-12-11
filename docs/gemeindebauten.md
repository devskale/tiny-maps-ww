# Wiens Gemeindebauten on the map

Every Anlage of Wiener Wohnen as a clear red on the map: its footprints on the ground from
the overview, and from street level its houses whole in the colour, roofs and facades. A tap opens the place card with
the name, the address, the year it was built, the number of flats, the Bezirk and Wiener Wohnen's data sheet. This map
is Wiener Wohnen's (Hausbetreuung): the public transport and the Gemeindebauten are on by default, the shops, cafés
and the rest wait for a click in the legend (`site/app.js`, `PUBLIC_KINDS`).

## The data

Stadt Wien's open data, "Gemeindebauten" (`GEMBAUTENFLOGD`, Wiener Wohnen, CC BY 4.0): 1,776 Anlagen with the
footprints of their buildings (5,567 polygons, 438 ha), each with `HOFNAME`, `ADRESSE`, `BEZIRK`, `BAUJAHR`,
`WOHNUNGSANZAHL` and a data sheet (PDF) from Wiener Wohnen's object database. `scripts/fetch_gembauten.py` downloads
them in pages (the city's WFS answers 500 under load, see the retries), `scripts/build.py` (`gemeindebauten`) writes
`site/data/wien/gemeindebauten.json` (about 900 KB): `"a"` one row per Anlage, `[name, address, Bezirk, year, flats,
data sheet, a point inside its largest building]`; `"p"` one row per footprint, `[row, ring, ring ...]`, the rings
delta-coded in millionths of a degree as the building model's are (`bkmDecode` in app.js). An Anlage without a name of
its own is listed under its address.

## The Anlagen since 2019

The city's list ends with the year 2004, and no open dataset of the city has the Anlagen built since. Their rows come
from Wikipedia's "Liste der Wiener Gemeindebauten/<Bezirk>" (CC BY-SA 4.0: name, address, year, flats; read 2026-12;
the 25 rows are in the script, a row is a future one when its year lies ahead), their footprints from OpenStreetMap
or the city's building model: `scripts/fetch_gembauten_neu.py` writes `data/wien/gemeindebauten.neu.osm.json` in the
shape of the city's file, and `scripts/build.py` reads it next to the city's. The card names Wikipedia as the source of
such a row and says where its footprint is from. These rows carry four values more than the city's: OpenStreetMap's
height of the houses (0 when it has none), the footprint's source ("osm", "bkm", "baustelle": OpenStreetMap's building
site, "punkt": none, the address point alone), the status (0 finished, 1 under construction, 2 planned) and whether
the Gemeindebau is only a part of the building (1).

**Finished in red, the others in purple** (`PLAN`, `#7A3FD9`, apart from the red and from the pink of the selected
Anlage): footprint, outline, bodies and the label's first line ("XXII. 2026 (in Bau)"). An Anlage under construction or
planned is drawn as the house where one is captured (from five metres: not the foundations), else as OpenStreetMap's
building site (`landuse=construction`, flat, no body), else as a purple marker on its address point (`gembau-mark`,
over the houses, and a tap on it wins over the house behind it). The card says "Status: in Bau, Fertigstellung 2026"
in place of the year, the legend counts them in a line of their own, and the main count is the finished ones.

**What keeps a wrong house out** (each learned from a wrong one): an address the city's list already has is left out
(Schäffergasse 10-12); a register point inside an old Anlage with no building of its own at the address gives no
house, only the point (Hoefftgasse 8: the tower there is Muhrhoferweg 1-5 of 1973); there is no "nearest house"; the
floor area a flat (35 to 150 m²) is checked for the finished ones and named in the output. A row's exceptions stand in
the row with their reason and source (`only`: just these buildings, Barbara-Prammer-Hof's three; `parts`: these too,
Berresgasse 5; `on_old`: the overlap with an old Anlage is known, Handelskai 214A stands where its garage stood;
`teil`: the Gemeindebau is a part of the building, Eisring Süd and Ödenburger Straße 3b, the card says so).
In `scripts/gb_roofs.mjs` a part of the model belongs to one Anlage only (the new one wins over the old), and the run
counts the new bodies that lie in old ones (0 expected). At Montecuccoliplatz 1-3 (1966) the city's list still has the
footprint of a house that is gone: it stays as the city has it, beside the Sabine-Oberhauser-Hof.

An address is all a row needs, and the city's address register finds it: **Adressservice Wien**
(`data.wien.gv.at/daten/OGDAddressService.svc/GetAddressInfo`, CC BY 4.0; the [dataset on data.gv.at](https://www.data.gv.at/datasets/c223b93a-2634-4f06-ac73-8709b9e16888)),
the service the city's own Stadtplan asks for its address search. It wants "Straße Nummer" as it is: a district or
"Wien" added makes it answer the street alone. Asked rightly it answers a point a Stiege, with the `AdressID`. Of the
22 Anlagen finished by 2026 it knows 19 outright; three the list has under Wiener Wohnen's wording it has under the
register's (Mela-Köhler-Straße 7, Wildgartenallee 5, Ottilie-Bondy-Promenade 9 for "Ödenburger Straße 3b"), which the
row carries as the address to look up. Tachyon (`GEOCODER_URL`, docs/geocoder.md) is asked only when the service does
not answer; a row may carry a point of its own for a house no register knows.

The footprint is OpenStreetMap's building at the address (`QUELLE` "osm"): every building within reach that carries
the address, or the Hof's name, or holds one of the register's points or an OpenStreetMap address node of the address;
where none does, the nearest house within 30 m that is not at another street. A relation's ways are joined by their
ends; a building of the city's list (a new part beside an old Hof) is never taken again. Where OpenStreetMap has no
building yet, it is the part of the city's building model at the point (`QUELLE` "bkm"): the copy in
`site/data/wien/bkm`, or the model as it is now, by the city's WFS (`FMZKBKMOGD`), where the copy lags behind. A part
under 5 m is no house of flats: a site still under construction has none (Donaustadtstraße 35A, 2026: OpenStreetMap's
`landuse=construction`, 3 m of foundations in the model) and is left out until a house is there.

Overpass's servers fail for hours at a time (502, 504), so their answers are kept under `data/wien/overpass-cache`
(`--force` asks again), and when no server answers, OpenStreetMap's own API is asked for the square
(`api.openstreetmap.org/api/0.6/map`, kept the same way). The city's WFS answers 500 to a User-Agent that is not a
browser's.

The bodies of these Anlagen (`scripts/gb_roofs.mjs`) stand at OpenStreetMap's height where the model has no house, and
15 m where nothing is known.

OpenStreetMap does not know the Gemeindebauten as such: of its ~970 named apartment buildings in Wien about 40 carry
an operator like Wiener Wohnen, the famous ones are `tourism=attraction`, the rest plain `building=apartments` or a
named `landuse=residential`. So OpenStreetMap is the fallback for the footprints, not the source of the list.

## The layers (`site/gemeindebauten.mjs`)

| Layer | What | From |
|---|---|---|
| `gembau` | the footprints on the ground, `#D81E26` at 0.42, under the houses, above the streets | zoom 11 |
| `gembau-line` | their outline | zoom 11 |
| `gembau-name` | every Anlage's name from street level, under its Bezirk in Roman numerals and its year ("X. 2019" over "Barbara-Prammer-Hof"; an Anlage under its address alone shows the address): no id of an Anlage is shared by all the sources, so the three say which one it is. On its biggest building, on the tallest body in 3D (source `gembau-p`, a point per Anlage; no badge on the map: the badges covered the houses from afar); the named ones first where names would overlap | zoom 15 |
| `gembau-3d`, `gembau-sel3d` | the houses that stand in a footprint, drawn again over the map tiles' grey ones in the colour (the selected Anlage in the map's pink), translucent so the facade keeps its shading | zoom 14 |
| `gembau-sel` | the outline of the Anlage whose card is open | |

The module loads once the view reaches Wien (at the start on Wien's page). A row in the legend with the count, a
switch in the settings ("tv-gb"), and the card is the place card (`openGemeindebau` in app.js: route there and sharing
as for every place; no "Stimmt etwas nicht?", as the data is not OpenStreetMap's). The credit Stadt Wien's licence
asks for stands word for word in the card.

### The houses in 3D (`readRoofs`)

From zoom 14 the map tiles carry every house, but grouped: OpenMapTiles puts all houses of one height into one
feature, a house is one ring of it. Once the map is idle, every ring whose corners lie half in a footprint becomes a
feature of `gembau-roof` with the height of its group: a slab from the ground to 30 cm over the grey roof, so every
coloured house lies exactly on the house that is drawn and nothing hovers (the footprints themselves are no use for
this: a slab over a courtyard or a garage would hang in the air). The blips stand on their Anlage's tallest house.
When the setting "Detaillierte Gebäude" shows the city's building model, its parts (same survey as the footprints)
take the tiles' place.

Where the city's model is not drawn (below zoom 14.5, switched off), the map tiles' grey houses stand inside the bodies
with OpenStreetMap's heights: each body grows to the tallest tile house in its Anlage (`raise`, a feature state), so no
grey roof stands out of the red. In the flat view the bodies lie down with the other houses (`houses`).

### The tap in 3D (`hit`, `roofHit`)

MapLibre tests an extrusion by its footprint on the ground, so a tap on a roof would land on the ground far behind
the house. The roofs are tested by hand by their silhouette on screen (the footprint on the ground and the same at
its height, from the camera's field of view and the zoom's metres per pixel); the nearer house wins where two overlap.
A bare point as query made MapLibre answer with every feature of the tile, so every query here is a small box.

## Not yet

The rows of "In der Nähe", the search. An Anlage still under construction (Donaustadtstraße 35A) has no footprint and
comes once a house is mapped; the future ones (Meischlgasse, Spengergasse 45, Weidingergasse 2, Melangasse 1A) come
with their year.
