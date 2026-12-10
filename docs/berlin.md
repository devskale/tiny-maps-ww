# Berlin

`maps.nenaj.at/berlin`: the world page opening on Berlin, with the U-Bahn, S-Bahn, trams and buses moving by their
real-time delays from VBB's open data, as Oslo, Helsinki, London, Zagreb and Krefeld. Berlin in tiny maps is its own
implementation, built from VBB's open data and this repository's own code.

## Sources and licence (read 2026-12-10)

VBB (VBB Verkehrsverbund Berlin-Brandenburg GmbH) publishes on
[vbb.de/vbb-services/api-open-data/datensaetze/](https://www.vbb.de/vbb-services/api-open-data/datensaetze/) and
[production.gtfsrt.vbb.de](https://production.gtfsrt.vbb.de/):

- **Timetable (GTFS)**: `https://www.vbb.de/vbbgtfs` (redirects to `https://www.vbb.de/gtfs`, about 83 MB zip, published
  twice weekly, with complete `shapes.txt` and official line colours for U-Bahn and S-Bahn).
- **Real time (GTFS-Realtime)**: `https://production.gtfsrt.vbb.de/data` (TripUpdates in protobuf, gzip-compressed,
  ETag supported, CORS enabled with `Access-Control-Allow-Origin: *`). No API key and no registration.
- **Licence**: Creative Commons Attribution 4.0 International (**CC BY 4.0**). Attribution required:
  `"VBB Verkehrsverbund Berlin-Brandenburg GmbH"`.
- **Rate limits and rules** (from `production.gtfsrt.vbb.de`): up to 7 requests per minute for compressed data (2 per
  minute uncompressed), counted per IPv4 address / IPv6 `/64`; requests must send an informative `User-Agent` (with
  contact info) and `Accept-Encoding: gzip` (or `zstd`). Note: VBB's status page notes that some upstream data coverage
  has been partial since 2026-06-04; checked 2026-12-10 at 00:41 CET, 747 live trips were active across U-Bahn (U1-U9),
  S-Bahn (S1-S9), trams, buses and regional trains.
- **Credits on the map**: the sources panel (`site/sources.mjs` `"vbb"`) and the photo's corner (`site/data/feeds.json`
  `"credit": "VBB Verkehrsverbund Berlin-Brandenburg GmbH, CC BY 4.0"`), plus OpenStreetMap (`tunnels.json`, ODbL).

## Building the timetable and tunnels

```
python3 -I scripts/transit.py <VBB GTFS zip> berlin 20261207
python3 -I scripts/fetch_tunnels.py berlin
```

Box `[[13.09, 52.34], [13.76, 52.67]]` (all of Berlin including BER airport and Potsdam edge), modes tram, metro, rail
(S-Bahn and regional) and bus (`[0, 1, 2, 3]`). Result (week of 2026-12-07): 9,385 stops, 464 routes, 3,950 patterns,
104,166 trips a week (`transit2.json`, 8.7 MB raw / 2.0 MB gzipped), `rt-index.json` 2.7 MB raw / 494 KB gzipped
(130,083 trips), `tunnels.json` 202 KB (747 subway, 348 tram, 287 rail tunnel ways).

Checked against a live VBB GTFS-RT reading (2026-12-10 00:41 CET): 723 of 747 live trips matched `rt-index.json` (the
remaining 24 ran outside the Berlin box in outer Brandenburg), with 15,343 of 16,053 stop updates matched by stop id.

## Live

The map reads VBB's GTFS-RT feed through the train relay first (`relay/rail.mjs` `RAW["de-vbb"]`, `GET /raw/de-vbb`):
read once every 30 s (2 requests/min, well under VBB's 7/min limit) for every open Berlin map together, with gzip
compression and the relay's `User-Agent`, only while a Berlin map asked in the last 90 s. Because VBB enables CORS on
`production.gtfsrt.vbb.de`, the map falls back directly to VBB (every 60 s) when the relay is unreachable or does not
yet carry `de-vbb`.

## The map

- **Vehicles** (`site/vehicles.mjs` `LIVERY.berlin`): BVG Verkehrsgelb (`#F0D722`) for U-Bahn (6-car `V`, dark grey
  roof), trams (`FLEXP`, light grey roof) and buses (45 % 12 m `BUS12P`, 35 % articulated `BUSGP`, 20 % double-decker
  `DD`); Berlin S-Bahn in Traditionsfarben (`#D69F2A` ochre yellow with `#9B2326` bordeaux red band).
- **Line colours**: official VBB `route_color` for U-Bahn and S-Bahn lines; BVG bus purple (`#95276E`) and tram red
  (`#D82020`) where a route has no own colour.
- **Tunnels**: U-Bahn and Nord-Süd S-Bahn underground stretches drawn as faint outlines (`tunnels.json`).
- **Stops**: tapping a station or tram stop shows the next hour's departures from the timetable, shifted by real-time
  delays in green (`deps: true`).

## Deploying the relay on the VPS

Copy `relay/rail.mjs` to `/opt/rail/relay/`, add `production.gtfsrt.vbb.de` to `rail-relay.service`'s `--allow-net`,
`systemctl daemon-reload`, restart `rail-relay.service`. Until then, Berlin live transit already works via the direct
CORS fallback from `production.gtfsrt.vbb.de`.
