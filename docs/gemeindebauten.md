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

OpenStreetMap does not know the Gemeindebauten as such: of its ~970 named apartment buildings in Wien about 40 carry
an operator like Wiener Wohnen, the famous ones are `tourism=attraction`, the rest plain `building=apartments` or a
named `landuse=residential`. So OpenStreetMap is the fallback for the footprints, not the source of the list.

## The layers (`site/gemeindebauten.mjs`)

| Layer | What | From |
|---|---|---|
| `gembau` | the footprints on the ground, `#D81E26` at 0.42, under the houses, above the streets | zoom 11 |
| `gembau-line` | their outline | zoom 11 |
| `gembau-name` | the name of an Anlage that has one, on its biggest building (source `gembau-p`, a point per Anlage; no badge on the map: the badges covered the houses from afar) | zoom 15 |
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

Names at street level, the rows of "In der Nähe", the search, OSM as the fallback for footprints.
