# Landmarks in 3D

Vienna's main government buildings are drawn as their own models instead of plain blocks: the **Parlament**, the
**Rathaus**, the **Hofburg** (with the Federal President's office in the Leopoldinischer Trakt and the Neue Burg) and
the **Bundeskanzleramt**. They show from city zoom (13) in Wien, tilted and from above, with or without the detailed
buildings setting, and take the place of the map's own blocks for those buildings (nothing is drawn twice). A tap on
one opens its card.

## How it works

- `scripts/fetch_landmarks.py` reads the OpenStreetMap data around the landmarks (buildings, building parts with their
  heights and roof shapes, fountains, statues, flagpoles, walls, footways) into `data/wien/landmarks.osm.json` (not in
  the repository).
- `scripts/landmarks.py` (with the models in `scripts/landmark_models.py` and a small polygon triangulator in
  `scripts/earcut.py`) builds each model in metres east, north and up of its anchor and writes
  `site/data/wien/landmarks.json` (where each one stands, its footprint, the map tiles' building ids it stands in
  for, its colours and its windows) and `site/data/wien/landmarks/<id>.bin`. It needs Stadt Wien's building model in
  `site/data/wien/bkm/` (`scripts/fetch_bkm.py`), or `BKM=<dir>`.
- `site/landmarks.mjs` is one MapLibre custom layer for all of them. It loads a model when it comes into view,
  draws it in the same depth as the map's houses and the vehicles (a tram on the Ring passes in front of the
  Parlament), lights it with the map's own light for extruded houses and paints the windows in the shader. The
  columns, statues and balustrades are drawn from zoom 16, simple stand-ins further out. The layer asks for no frames
  of its own and does nothing while no model is in view.
- `site/app.js` starts it in Wien, leaves the models' buildings out of the tiles' houses (`houseFilter`) and of the
  building model's parts (`bkmUpdate`), and opens a card on a tap.

## In the map's looks (2026-12-08)

- **Game look**: as built, tilted and from straight above, with and without the detailed buildings.
- **Miniatur and Realistisch** (the photo looks) give their houses plaster walls and a roof lid in a key colour (red
  and blue equal, green the height) that their roof pass replaces with the photo straight under it. The models do the
  same: their roofs facing up (slate, copper, tiles, the glass roofs) are drawn in that key while the look's pass runs
  (`keyed` of each look: Miniatur from zoom 13.6 with lids on the screen; Realistisch also not in the cab, beside a
  vehicle, flying along or saving power), so the Parlament, the Rathaus and the Hofburg wear their real roofs; the
  walls keep their stone, a little warmer toward the looks' plaster. That warmth matters at the roofs' edges: a pixel
  mixed from roof and wall in the smoothed edges has red and blue apart, so the pass draws it as a dark eave (as on
  its houses) instead of reading it as a roof far higher and painting it with the photo of somewhere else (with the
  neutral stone these edges were dotted red and green). While the pass does not run, the roofs have their own
  colours. The layer sits under the look's roof pass and its lens (`beforeId`, checked as the style changes), and
  back before the vehicles in the game look.
- **Realistisch's hour**: the colours darken and turn a little blue toward the night as its houses do (`lit`).
- **From straight above** (tilt 8 degrees or less) the photo looks show the photo, which has the real roofs; the
  models are not drawn there. The blocks they stand in for stay hidden (the photo lies under them, and switching the
  houses' filter at every tilt would make the map work through every tile again). A tap on the building still opens
  its card.
- **The land's height** (Realistisch flying along): the model stands on it as the houses do (lifted by
  `queryTerrainElevation` at its anchor).

A new landmark (Stephansdom, Riesenrad, Karlskirche, the Landtage in the Landeshauptstädte) is one more function and
one more entry in `LANDMARKS` in `scripts/landmark_models.py`: the layer and the map need nothing new.

## File format

`<id>.bin`: `TML1`, the length of a JSON header, the header, then the arrays it points to. Corners are int16 east,
north and up in 1/32 m (the shapes drawn many times in 1/256 m) plus a material byte; triangles are uint16 or uint32
indices. Meshes `far` (always), `near` (close up) and `lo` (further out only); `protos` with `inst` (proto, east,
north, up, heading, scale per copy) for the columns, statues, chariot groups, horse tamers and flags, copied into the
close-up mesh once in the browser. No normals: faces are lit flat.

| Model | File | Triangles (far / close up) |
| --- | --- | --- |
| Parlament | 63 KB | 2,800 / 18,700 |
| Rathaus | 39 KB | 1,750 / 3,400 |
| Hofburg | 88 KB | 7,400 |
| Bundeskanzleramt | 4 KB | 340 |

## Sources and licences

No commercial or unlicensed 3D model, no photogrammetry (no Google or Apple 3D tiles, no Sketchfab model) is used.

- **Stadt Wien, Baukörpermodell** (data.wien.gv.at, CC BY 4.0, "Datenquelle: Stadt Wien - data.wien.gv.at"): the
  Parlament's walls and their heights part by part, including the places of the portico's columns, the corner groups
  on the chamber blocks and the oval of the Nationalrat's glass roof; the Hofburg's heights where OpenStreetMap has
  none; the Rathaus's eaves. Already credited in the map's sources line.
- **OpenStreetMap** (ODbL, © OpenStreetMap contributors): outlines and courtyards, building parts with heights and
  roof shapes (the Rathaus's tower stages and side towers, the Hofburg's wings and domes, the Bundeskanzleramt's
  mansard roof and its colour), the Parlament's ramps, podium, fountain basin, the Athene statue, the four horse tamers
  and the two flagpoles, the Rathausmann. Already credited in the map's sources line.
- **Published facts** (Parlament: parlament.gv.at and the Wikipedia articles on the building; Rathaus: wien.gv.at and
  Wikipedia), used for what the data does not carry: the eight Corinthian columns of the portico and the four behind
  them, the pediments, the Säulenhalle's glass roof (41 x 25 m), the ramp about 4 m high, the four bronze horse tamers
  at its foot and the eight seated historians on it, the Pallas Athene fountain (Athene about 4 m, facing the Ring,
  four river figures, the two flags beside it), the bronze chariot groups with Nike on the chamber blocks' corners, the
  76 marble statues on the attic (here one about every 4.6 m along the wings' outer edges, 76 in all, not at their real places), the three flags on the gables; the
  Rathaus's 98 m tower with the 3.4 m Rathausmann and its standard, the Gothic pinnacles and pointed windows.
- Where they are credited: the map's "Sources" panel (`site/sources.mjs`: Stadt Wien's entry, shown on Wien's page
  where the models are drawn, and OpenStreetMap's, always), the sources line in the footer, the README.
- The Stadt Wien LoD2 roof model (Dachmodell) would give real roof shapes but is only offered per tile through the
  city's map viewer, without a stable download address; it is not used.

## What is still rough

- The Parlament's roofs over the wings are flat (the building model knows no roof shapes); the attic's statues,
  the chariot groups and the horse tamers are simple figures built from boxes; the pediments carry no reliefs.
- The ramps follow OpenStreetMap's footways as their middle line with an assumed width of 8.4 m.
- The Hofburg is its OpenStreetMap parts with hipped roofs where no shape is given; the Neue Burg's colonnade, the
  Michaelertor's sculptures and the courtyards' facades are not modelled, only windows painted on the walls.
- The windows are a regular pattern per building (bay, width, rows), not the real openings.
- Better: Stadt Wien's LoD2 roofs (Dachmodell) for the Hofburg and the Parlament, the real window axes from the
  facades' elevations, and figures shaped by hand for the sculpture.
