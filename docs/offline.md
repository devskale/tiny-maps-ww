# Offline maps

In the settings, under **Offline maps**, a visitor can download whole areas on purpose: all of Austria, its street
detail, the state capitals, Helsinki, Oslo and London with their timetables, every address in Austria, the voice for
their language. Then the map shows all of it without a connection. Design: Bogen file "tiny vienna" (szjbxk3gj6),
page "Offline" (the list, the states of a row, the confirmation, a written spec).

This is apart from what the map keeps by itself (the tiles you looked at, the places around your position): that stays
as it was, capped, and is trimmed oldest first. A downloaded package is never trimmed.

## The packages

Measured from the build of 5 December 2026 (OSM data of that day). "Download" is what goes over the network and what
the device keeps: the tiles stay gzip-compressed on the device.

| Package | What | Download |
|---|---|---|
| Österreich | map tiles z0 to 13 of Austria (11,338 tiles), every place with its details (`data/at/c`, `d`), the cities' data, the Vienna timetable, the world page's files, the underlay | 269 MB |
| Mit Straßendetail | map tiles z14 of Austria (32,567 tiles: every building, house numbers, paths); comes with Österreich | 398 MB |
| Wien, Graz, Linz, Salzburg, Innsbruck, Klagenfurt, St. Pölten, Bregenz, Eisenstadt | z0 to 14 in the city's box and the city's data and places | 46, 16, 13, 9, 9, 9, 8, 5, 4 MB |
| Helsinki, Oslo, London | z0 to 14 in the city's box, the timetable and real-time index, the world page's files | 33, 22, 33 MB |
| Adressen in Österreich | `data/at/a` (built apart, `scripts/addresses.py`) | 57 MB |
| Detaillierte Gebäude in Wien | `data/wien/bkm` (built apart, `scripts/fetch_bkm.py`) | 55 MB |
| Stimme für Ansagen | the voice for the page's language and its runtime: German 55, English 26, Turkish, Polish, Croatian/Bosnian/Serbian 35 MB each | |
| Welt-Übersicht | the whole world at zoom 0 to 6, the world page's files | 77 MB |
| (the map's letters) | Noto Sans Regular, Bold and Italic, every range but Chinese, Japanese and Korean (MapLibre draws those with the device's own font) | 6 MB, once, with the first map package |

The list a visitor sees comes from `site/offline/packs.json`, written by every deploy, so the sizes of the app's own
files are always those of that deploy.

Not offered: the Miniatur look's aerial photos. Vienna alone would be about 480 MB to zoom 17 and 7.6 GB to zoom 19
(the City of Vienna's own layer to zoom 21: about 120 GB), and it would mean fetching a third party's server in bulk.

Not offline, whatever is downloaded: routes, the address search on the server, departures and live positions (all
`/api/`). Without a connection the search finds the downloaded places by name instead.

## Where the tiles come from

OpenFreeMap's terms allow offline downloads through its public tile server only in pieces of at most 3,000 tiles and
50 MB, each started by the user, at most 4 requests at a time, with a User-Agent naming the app (which a browser cannot
set). All of Austria is 41,873 tiles; even the world at zoom 0 to 6 is 5,461. So the packages are built here:

- **Planetiler 0.11.1** (the release, which holds the commit OpenFreeMap pins), with OpenFreeMap's own arguments
  (`--languages=default,tok --transliterate=false --building-hide-outlines-with-parts=true --fetch-wikidata`), on the
  **Geofabrik** extracts (Austria; Finland, Norway and Greater London cut to the capital's box). Natural Earth and the
  water polygons come as Planetiler fetches them. Same OpenMapTiles schema, so the map's style draws them unchanged.
- **The map's letters** from OpenFreeMap's self-hosting fonts asset (`assets.openfreemap.com/fonts/ofm.tar.gz`), byte
  for byte what `tiles.openfreemap.org/fonts/` serves.

Checked against OpenFreeMap's live tiles (planet of 22 November): Vienna's centre at z14, Hallstatt at z13 and the
Großglockner at z10 have the same layers and, up to a handful of features from two weeks of new OSM edits, the same
features (Vienna z14: 7,956 against 7,947 points of interest, 143 buildings each). Rendered in the map's style, live
against offline from the packages, the three views look the same.

### The world overview

Built here too, from the whole planet (`sh scripts/offline_build.sh world`): the planet file (96 GB, week of
30 November 2026) downloaded once with its MD5, filtered with osmium to what zoom 0 to 6 draws
(`scripts/offline_world_filter.txt`: places, borders, big roads and railways, water, glaciers, towns as areas,
airports, parks; 13.9 GB after 28 minutes), the planet deleted right after, then Planetiler on the filtered file with `--maxzoom=6`.
Natural Earth and the ocean polygons come as Planetiler fetches them. The filter was checked on the Austria extract:
zoom 3 to 6 from the filtered file and from the whole one have the same features in every layer and class.
Planetiler took 15 minutes on the filtered file and wrote 5,461 tiles, 75 MB (OpenFreeMap's zoom 0 to 6: 112 MB, mostly
for more translated names: Wikidata is not fetched for the planet, which would take hours at its rate limit; the names
in OpenStreetMap's own `name:xx` tags and those already in the cache are used). Against OpenFreeMap's live tiles of
22 November at zoom 2, 4 and 6 (Europe, the USA, Spain) the layers and classes are the same up to a few features
(1,666 against 1,667 at zoom 2; a bay or strait name, a village, a park); rendered in the map's style zoom 2 and 4
look the same, at zoom 6 a few more town names find room.

## Files and hosting

`scripts/offline_packs.py tiles` cuts each package into files of at most 8 MiB under `site/offline/t/<date>/`
("TMP1", a JSON index of the entries, then the gzip-compressed tiles one after another) and lists them in
`site/offline/tiles.json`. They are served as Worker static assets: free and unlimited (they do not pass the Worker and
do not count against its 100,000 requests a day), at most 25 MiB a file and 20,000 files a deploy (about 11,000 before
the packages, 100 package files with the capitals, about 700 MB). Static assets ignore byte ranges, so a package is read in
whole files, and a stopped download goes on from the last whole file. wrangler sends a list of every file's hash and uploads only
those Cloudflare asks for (`syncAssets`: "No updated asset files to upload"): a deploy without new packages uploads
none of them.

The package files need not sit on the disk of the repository: `site/offline/t` can be a link to them
(`$OFFLINE_HOME/t`). wrangler does not follow a linked folder, so `scripts/deploy.sh` then puts the deploy together on
that disk, `$OFFLINE_HOME/deploy-site` (site/ copied with rsync, the package files beside it; a second deploy copies
only what changed), checks the 20,000 files and 25 MiB per file, and runs `wrangler deploy --assets` on that folder.
`wrangler deploy --assets` only replaces the folder: the binding, `run_worker_first` and the 404 page stay as in
`wrangler.jsonc`.

`site/offline/` is kept out of the repository (about 700 MB a month).

## On the device

- Each package is a cache of its own, `pack-<id>@<date>`, kept across deploys and never trimmed: the tiles under
  `/offline/k/z/x/y`, the letters under `/offline/k/<font>/<range>`, the app's files under their path (without `?v=`),
  the map's pages (`/wien`, `/oesterreich`), the tile set's description, and `/offline/meta` (box, zooms, files,
  whether it is complete, the data version of its files).
- The service worker (`site/sw.js`) asks the packages first: a tile by z/x/y, whatever weekly version OpenFreeMap's
  address names (old versions disappear there within weeks); a complete package before one still loading. Only a
  whole tile comes first: one that reaches past the area its package was built from (across the border, every
  coarse tile) holds only that area's side and is kept as an edge tile (`/offline/k/e/z/x/y`), served only when the
  network fails, so online the live map with the neighbours shows. Whole is decided by the map's precise outline of
  Austria (`site/data/at/outline.json`, a tile and its neighbours free of the border) or a capital's box. A file comes from a package at once when the package has this deploy's
  version of it, else from the network as before, and from the package when the network fails. The letters of the map
  are now kept too (`glyphs-1`): before, they were never stored, so labels went missing offline.
- A download also keeps this deploy's app files (code, styles, fonts, icons, MapLibre's worker), so the map starts
  offline even when the page was first opened before the service worker ran; after the next deploy the app keeps
  them and the packages' pages again once, quietly, 20 s after a start online.
- Updates: once a month the packages are built anew. A package on the device then shows "neuer Stand vom ..." and
  "Aktualisieren" with its size; the old one stays usable until the new one is complete, and the new one brings the
  app's files of that day too. Between two builds a package's files are only the fallback without network: online
  the service worker takes the deploy's own.

A rollback to a service worker from before the offline maps deletes every cache it does not know when it takes over,
the downloaded packages too: visitors would have to download them again.

## Storage in the browsers

- Chrome and Edge, Android too: up to 60 % of the disk per site. `navigator.storage.persist()` is granted or refused
  without asking (an installed app usually gets it); without it the browser may delete a site's data, all at once,
  when the device runs short of space.
- Firefox: 10 % of the disk or 10 GiB; `persist()` asks the user and then allows 50 %.
- Safari 17 and later (iPhone, iPad, Mac): up to 60 % of the disk, a home-screen app too. In Safari itself a site's
  data goes after seven days of Safari use without a visit; a home-screen app counts its own days and WebKit does not
  expect its data to be deleted. So on iPhone and iPad in the browser the confirmation first suggests the home screen.
- Full: the write fails with `QuotaExceededError`; the row says so and offers to go on once there is space.

The settings show what is used and free (`navigator.storage.estimate()`) and a switch that asks the browser to keep the
maps (`persist()`); the first download asks by itself.

## Downloading

Nothing starts without a tap, and every download is first confirmed with its size and contents. On mobile data the
confirmation says so where the browser tells (the Network Information API: Chrome on Android; a data saver counts too).
Two package files and four of the app's files at a time, each with up to five tries 1, 2, 4 and 8 s apart; after a
failure while the browser says it is offline, the next try waits for the connection (or 30 s: `navigator.onLine` is
not always right, so it never decides alone whether to try). Pause stops at once; a reload keeps what is complete,
and the row offers to go on from there.

## Monthly build

```sh
OFFLINE_HOME=/a/big/disk sh scripts/offline_build.sh
```

Downloads Planetiler (checked against its SHA-256) and the fonts once, builds Austria and the three capitals (about 15
minutes for Austria on a quiet machine, longer for Finland and Norway, whose whole extracts are read), cuts the
packages, removes the files of the month before and writes the list. Needs Java 25 (`JAVA=`, or a JDK unpacked under
`$OFFLINE_HOME/jdk`). Then deploy as usual.

## Licences

Map data © OpenStreetMap contributors (ODbL), in the OpenMapTiles schema (© OpenMapTiles, CC BY 4.0), built with
Planetiler (Apache 2.0) the way OpenFreeMap builds its tiles; the map credits all three, as before. Natural Earth is in
the public domain. Noto Sans: SIL Open Font License.
