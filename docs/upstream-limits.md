# The services tiny maps asks, and their limits for everyone together

Checked on 2026-12-07: every outside service the maps, the Worker, the relays and the build scripts ask, who asks it,
what its operator allows (linked and quoted where the page could be read; "unverified" where it could not), the caps
in the code before and after this round, and what is still open. The question was whether the limits hold for the
total of all visitors, not only per visitor.

## How the caps work now

- **The API relay is the one place where a cap holds for everyone.** `relay/api.mjs` runs `worker.js` in one process
  on the VPS (`api.nenaj.at`); `SERVICES` there spaces and caps each service for all visitors together, and a service
  that answers 429 (or 503 with `Retry-After`) is not asked again for as long as it says (10 s to 10 minutes, a minute
  when it does not say; `paused` in `/health`).
- **The Cloudflare Worker hands its `/api/` questions to the relay** (`worker.js` `viaRelay`, `API_RELAY` in
  `wrangler.jsonc`). Its isolates share no memory, so no cap kept in a Worker holds for everyone. Whatever the relay
  answers is the answer (a busy or a failing service too); the Worker asks the services itself only while the relay
  cannot be reached, then spaced wider than anywhere else (Photon 1 s, FOSSGIS 3 s, Wiener Linien 0.2 s per isolate),
  live answers kept 30 s instead of 20, and **never Nominatim**.
- **"Busy" is a 429, never a 502.** Before, a full queue or a refusal came back as 502, and the map (site/app.js
  `apiFetch`) answers a 5xx from the relay by sending that interface to the Worker for three minutes, where every
  isolate asked the service again on its own: every cap was bypassed exactly when it mattered. Now a cap, a pause or
  the Wiener Linien's "Abfragelimit erreicht" (messageCode 316) gives 429 `{"error":"busy"}`, which the map passes on
  and waits.
- **Load never moves from one service onto another**: Photon busy is busy, not a reason to ask Nominatim (Nominatim
  only when Photon failed, and only for a search on Enter).
- **Austria's address search is our own** (since 2026-12-07, [geocoder.md](geocoder.md)): the relay asks
  `relay/geocoder` on the VPS for every search inside Austria and komoot's Photon only when it does not answer (then
  under Photon's cap above); nothing found is an answer too. komoot keeps the world map's searches and the address at
  a point outside Austria. The Worker (only while the relay is unreachable) still asks komoot, a second apart.
- On your own computer (`local/serve.mjs`) and in the apps (`worker.js` in the page, through `/__up/`), `worker.js`
  runs for one person with the spacing per service it always had.

Tests: `scripts/test_upstream_limits.mjs` (relay: a full Nominatim queue is 429 not 502, a 429 pauses the service and
does not spill onto Nominatim, 316 is busy, no retry after a refusal; Worker: questions go to the relay, its 429 and
502 are passed on, the services only when the relay is unreachable, never Nominatim, Photon a second apart),
`scripts/test_api_relay.mjs`, `scripts/test_relay_limits.mjs` (adsb.lol's shared day budget),
`scripts/test_rail_relay.mjs` (Oslo's feed once for twenty maps; London's stops once each for every map, 40 a minute
to TfL at most, a refusal pausing it, the key on the server only, the page asking the relay first).

## Services asked at run time

| Service | Caller | Policy (link, quote) | Before | After | Status | Recommendation |
|---|---|---|---|---|---|---|
| Nominatim (nominatim.openstreetmap.org) | API relay (`worker.js`); the Worker as fallback; the apps and the program on your computer per device | [OSMF Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/): "No heavy uses (an absolute maximum of 1 request per second)", per application; "Provide a valid HTTP Referer or User-Agent identifying the application"; "Results must be cached on your side"; no autocomplete | relay 1 per 1.0 s; each Worker isolate its own 1 per 1.1 s (N isolates: N a second); a full queue gave 502, which sent the map to the Worker; Photon busy moved its searches onto Nominatim | relay 1 per 1.1 s, one at a time, 3 s queue; the Worker forwards to the relay and never asks Nominatim itself; busy is 429; only after Photon failed, only on Enter (`ac=1` while typing), cached a day, user agent and Referer sent | fixed | The apps ask api.nenaj.at first and never ask Nominatim from the phone (2026-12-09: not on the bundle's list, `scripts/app_bundle.py` `NOT_ASKED`). The Google import's lookups (`bulk=1`) never go to Nominatim at all. The desktop program still asks from its computer (on Enter, when Photon fails) unless it runs with `API_ONLINE=1` |
| Photon (photon.komoot.io) | as Nominatim | [photon.komoot.io](https://photon.komoot.io/): "please be fair - extensive usage will be throttled"; [README](https://github.com/komoot/photon): "okay to also use this server in projects where you have very occasional searches to make. For anything else, please set up your own instance" | relay 4 a second in effect (`worker.js`'s quarter second behind the relay's 200 ms); each isolate 4 a second, N isolates N times that | relay 1 a second, one at a time, 2.5 s queue, pause on 429 (2026-12-09; the number is our choice: none is published); the world map's search waits 600 ms after a key; the Google import's lookups at most one every 2 s for everyone together; Worker and apps 1 a second per isolate or phone, only while the relay is down | fixed for Austria (2026-12-07), capped for the world (2026-12-09) | Austria's searches (every map but the world's) go to our own address search on the VPS (`relay/geocoder`, `GEOCODER_URL`, [geocoder.md](geocoder.md)); komoot only when it fails, and for the world map and the address at a point outside Austria, under the caps above. Watch the relay's `/health` `geocoder.toKomoot` and `upstream["photon.komoot.io"]`; the clean way out for the world is our own geocoder for Europe |
| FOSSGIS OSRM (routing.openstreetmap.de) | API relay; Worker fallback; devices | [about.html](https://routing.openstreetmap.de/about.html): "One request per second max."; "Use a valid user agent and, if applicable, a correct referrer."; "Display the required attribution and display a link to 'fix the map'." | relay 1 per 0.9 s, 2 at once; each isolate 1 a second | relay 1 a second; Worker 1 per 3 s per isolate only while the relay is down; busy 429; routes cached an hour; credit and "Karte verbessern" link on the page | fixed | none |
| FOSSGIS Valhalla (valhalla1.openstreetmap.de) | as OSRM (walks, wheelchair routes, speed limits) | FOSSGIS terms page blocked by its bot check, unverified; taken as the same as OSRM | as OSRM | as OSRM; a wheelchair route says busy instead of "no route" | fixed (rate); credit open | The page credits "FOSSGIS OSRM" only: add Valhalla to the sources line (needs the page text translated) |
| Wiener Linien realtime (`ogd_realtime/monitor`, `trafficInfoList`) | API relay; Worker fallback; devices | Interface documentation V1.6 (PDF, 19.10.2026): JSON with `Accept: application/json`; error 316 "Abfragelimit erreicht"; no number published; licence CC BY 4.0 per the open data page (page not readable today, unverified) | relay no spacing, 8 at once; a 316 answer read as "no departures"; live times retried after any error; departures' second call without user agent on the Worker | relay 10 a second, 4 at once, 3 s queue; 316 pauses a minute and is busy; user agent and `Accept` on every call; the live times and a vehicle's stop per stop platform (2026-12-09, `worker.js` `wlStops`): no platform asked more often than every 20 s (the dataset's fair-use rule: only the stops needed, not under 15 s), one request asks only the platforms not kept, a platform under way is shared, a failed one waits too (no retry); a station's departures per station, 20 s (30 s on the Worker) | fixed | Ask the Wiener Linien whether one relay for every visitor at up to 10 requests a second is within their fair use |
| Wiener Linien routing (`ogd_routing` XML_TRIP_REQUEST2, XML_DM_REQUEST) | as above | not covered by the realtime documentation; unverified whether it is open to third parties | no spacing; no user agent on the Worker | as above (spacing, user agent, pauses); trips cached 60 s | **needs decision** | Confirm with the Wiener Linien that `ogd_routing` may be used by a public site |
| nextbike GBFS (gbfs.nextbike.net), WienMobil Rad | API relay; Worker fallback | GBFS feeds, CC0 per the code; no request rules read (unverified) | one cache key, 60 s | the same, 1 a second at most at the relay | ok (unverified) | none |
| Stadt Wien WFS (data.wien.gv.at), roadworks | API relay; Worker fallback | CC BY 4.0 per the code; no request rules read (unverified); refuses user agents beginning with "tiny" | cached 30 minutes | the same, 1 a second at most | ok (unverified) | none |
| GeoSphere Warn API (warnungen.zamg.at), weather warnings | API relay; Worker fallback; devices | [Data Hub dataset page](https://data.hub.geosphere.at/en/dataset/warnungen-v1): CC BY 4.0; [legal](https://data.hub.geosphere.at/de/legal): credit "Datenquelle: GeoSphere Austria - https://data.hub.geosphere.at"; no limit published for the Warn API (the Data Hub's dataset API: "5 requests per second and 240 requests per hour") | new (2026-12-08) | one answer for all of Austria, 10 minutes, a second apart, one at a time | ok (limit unverified) | none ([live-at.md](live-at.md)) |
| eHYD Pegel Aktuell (gis.lfrz.gv.at OGC API Features), river gauges | as the warnings | data.gv.at "Aktuelle Pegelstände Österreich": CC BY 4.0, credit "Datenquelle: ehyd.gv.at" linked to ehyd.gv.at; no limit published | new (2026-12-08) | one answer for all of Austria, 15 minutes, a second apart | ok (limit unverified) | none |
| OpenHolidays API (openholidaysapi.org), public holidays | as the warnings | [FAQ](https://www.openholidaysapi.org/en/faq/): free, commercial use allowed, ODbL; no limit published | new (2026-12-08) | per country (AT, HR) once a day | ok (limit unverified) | none |
| adsb.fi (opendata.adsb.fi) | air relay (VPS) for everyone; the program on your computer for itself | [adsbfi/opendata](https://github.com/adsbfi/opendata): "rate limited to 1 request per second"; "for personal, non-commercial use only"; "You must cite adsb.fi and include a link" | one request per 1.1 s for everyone (`AIR_GAP_MS`, at least 1 s); credit with link | unchanged | rate ok; **needs decision** (licence) | maps.nenaj.at is free and without ads, but run under a company's imprint: ask adsb.fi whether that counts as non-commercial, before any paid feature |
| adsb.lol (api.adsb.lol) | air relay: fallback, cards' traces, searches | [open data API](https://www.adsb.lol/docs/open-data/api/): "license: ODbL 1.0"; "no key: 500 requests/day per IP" (a free key: 1,000) | three budgets of their own, 100 + 400 + 150 = 650 a day | one shared budget, `AIR_LOL_PER_DAY` 450, plus adsb.lol's own remaining count; credit "adsb.lol (ODbL)" | fixed | A free key (`ADSBLOL_KEY`) doubles it |
| aviationweather.gov (METARs) | air relay | [Data API](https://aviationweather.gov/data/api/): "All requests are rate limited to 100 requests per minute."; "Set a custom user agent" | one request every 5 minutes at most, up to 100 stations, user agent | unchanged | ok | none |
| Avinor (asrv.avinor.no) | air relay, per Norwegian airport board | [Flydata](https://partner.avinor.no/tjenester/flydata/): every 3 minutes is enough; cache in your own service; content "skal merkes 'Flydata fra Avinor'", linked to avinor.no | per airport every 3 minutes at most while its board is open, kept; labelled "Flight data from Avinor." (translated per language) | labelled "Flydata fra Avinor" in every language | fixed | none |
| Entur TripUpdates of Ruter (Oslo buses, trams, T-bane) | every visitor's browser, once a minute each, all under `ET-Client-Name: nenaj-tinymaps` | [Entur](https://developer.entur.org/pages-intro-authentication): "it is required that all consumers identify themselves by using the header ET-Client-Name"; "strict rate-limiting policies on API-consumers who do not identify"; no number published; NLOD | N maps, N requests of 200 KB a minute | the train relay reads it every 30 s for every map together (`/raw/no-rut`); a map asks Entur directly only when the relay does not answer | fixed (after the rail relay is updated) | none |
| Entur vehicle positions (Vy, Flytoget, Go-Ahead) | train relay | as above | every 20 s for everyone while wanted, client name sent | unchanged | ok | none |
| Fintraffic Digitraffic (rata.digitraffic.fi) | train relay | [instructions](https://www.digitraffic.fi/en/support/instructions/): 60 a minute per address without `Digitraffic-User`, more with it; gzip mandatory; CC BY 4.0 | every 15 s, header and gzip | unchanged | ok | none |
| Renfe (gtfsrt.renfe.com), SNCF via transport.data.gouv.fr, Eurostar | train relay | no request rules found (transport.data.gouv.fr's catalogue API: "sans authentification ni quota", which does not name the GTFS-RT proxy); licences in docs/trains-europe.md | 30 s, 60 s, 60 s for everyone while wanted, backoff to 10 minutes | unchanged | ok (unverified) | none |
| HSL high-frequency positions (mqtt.hsl.fi) | every Helsinki visitor's browser (MQTT) | [Digitransit terms](https://digitransit.fi/en/developers/apis/7-terms-of-use/): CC BY 4.0; "Digitransit APIs require registration."; "Digitransit reserves a right to use rate limiting"; [HFP page](https://digitransit.fi/en/developers/apis/5-realtime-api/vehicle-positions/high-frequency-positioning/): no limit for the broker found; the broker takes connections without a key | per map at most 36 squares, 3 s of every 10 s, closed after 2 minutes unused | unchanged | **needs decision** (unverified) | Ask HSL/Digitransit whether the open MQTT broker falls under the registration; if so, register and run Helsinki through a relay as Oslo |
| TfL Unified API (api.tfl.gov.uk), London buses | train relay (`/tfl`) for every London map together; a map's browser itself only when the relay cannot be reached | [API portal](https://api-portal.tfl.gov.uk/): "To use the Unified API, it is recommended to register for an account."; [FAQ](https://api-portal.tfl.gov.uk/faq): with a key "500 Requests per min"; 50 a minute without one (as stated for this change; not published on a page read today, unverified); TfL keeps an answer 30 s (`max-age=30`, checked 7 Dec); one stop a request (two ids are a 404, checked 7 Dec); "Powered by TfL Open Data" credit shown | every map's browser 8 requests every 45 s, no key: N maps, N times that | the relay reads a stop only when a map asks for it, at most every 30 s for everyone, all stops together at most 40 a minute (400 with a key, `TFL_PER_MIN`), one address causing at most 24 a minute; a 429 pauses TfL as long as it says; readings handed out up to 3 minutes old; the key (`TFL_APP_KEY` or `LoadCredential` tfl.key) only in TfL's address | fixed (after the rail relay is updated); key **needs decision** | Registering a free key is the owner's step; the code takes it when the unit hands it over |
| ZET GTFS-Realtime (www.zet.hr/gtfs-rt-protobuf), Zagreb's trams and buses | train relay (`/raw/hr-zet`) for every Zagreb map together; never a map's browser (ZET sends no CORS header, checked with an Origin header) | [ZET's GTFS page](https://www.zet.hr/odredbe/datoteke-u-gtfs-formatu/669) (read 2026-12-08): Open Licence of the Republic of Croatia; no key, no registration, no limit stated; the realtime link headed "TEST PURPOSE ONLY/SAMO ZA POTREBE TESTIRANJA" | new (2026-12-08) | every 30 s for everyone while a map asked in the last 90 s; after failures up to 10 minutes apart; a reading over 5 minutes old not handed out | ok | Whether ZET means "test purpose" as a limit for a public map: ask ZET (docs/zagreb.md) |
| ZET GTFS (www.zet.hr/gtfs-scheduled/latest) | build (`scripts/transit.py`, by hand) | as above | one download per rebuild | unchanged | ok | none |
| Transitous (api.transitous.org/api/v5/map/trips), Krefeld's trams and buses | train relay (`/raw/de-krefeld`) for every Krefeld map together; never a map's browser | [API usage policy](https://transitous.org/api/) (read 2026-12-08): open-source, non-commercial projects "light on our resources"; "Many requests (> 720 requests / 24h) of type /plan, /one-to-many, /one-to-all, many users and automated requests are the primary source of high resource usage on our side. Please coordinate with us if your use case requires any of this."; a User-Agent with name, version and contact; a visible link to transitous.org/sources | new (2026-12-08) | at most 700 a UTC day, at most once a minute, paced to last the day, only while a map asked in the last 90 s; user agent `tiny-maps-relay/1.0 (maps.nenaj.at; +https://github.com/marselnenaj/tiny-maps)` | ok, below the stated figure; Transitous not contacted (owner's decision) | none |
| gtfs.de local transit (download.gtfs.de/germany/nv_free) | build (`scripts/transit.py`, by hand) | [gtfs.de](https://gtfs.de/en/feeds/de_nv/): CC BY 4.0, data by DELFI e.V. | one download (355 MB) per rebuild | unchanged | ok | none |
| E-Control Ladestellenverzeichnis (api.e-control.at) | charging relay, with the API key | 2,500 requests an hour per the registration documents (behind the login; not readable publicly, unverified) | at most `CHARGE_PER_HOUR` 1,500, never over 2,400; pause 5 minutes on 429/503; key and Referer server-side | unchanged | ok (unverified) | none |
| OpenFreeMap (tiles.openfreemap.org) | every visitor's browser | [openfreemap.org](https://openfreemap.org/): public instance "there are no limits on the number of map views or requests"; "Attribution is required"; offline downloads at most 3,000 tiles, 50 MB, 4 at once | map tiles as MapLibre asks; the background fill one tile at a time, 25 MB in all and 8 MB a visit; offline packages built by ourselves (Planetiler) | unchanged | ok | none |
| OpenStreetMap API (api.openstreetmap.org), notes | the visitor's browser, "Stimmt etwas nicht?" | [OSM API policy](https://operations.osmfoundation.org/policies/api/): "Valid User-Agent identifying application and version"; no number for notes | anonymous notes, at most 5 an hour and one per place a day per device; the browser's own user agent, the note names the app | unchanged | ok | none (a browser cannot set its user agent; the note text identifies the app) |
| GitHub (raw.githubusercontent.com standing data; adsb.lol's daily archive) | air relay; air-learn timer once a day | GitHub's own limits | standing data one file a second at most, kept a day; the archive once a day | unchanged | ok | none |

## Aerial and satellite pictures (fetched by each visitor's browser, kept by the service worker)

None of the fetched terms forbids showing them on a free public website; no layer was hidden.

| Source | Policy (link, quote) | Our use | Status | Recommendation |
|---|---|---|---|---|
| basemap.at orthophoto | [basemap.at](https://basemap.at/): "Open Government Data Österreich Lizenz CC-BY 4.0"; credit "Datenquelle: basemap.at" | credit shown with the look | ok | none |
| Stadt Wien Luftbild (mapsneu.wien.gv.at/wmts/lb) | licence page not readable (404s), unverified; credited as Stadt Wien, CC BY 4.0 | close up in Wien | ok (unverified) | Check the dataset page once more |
| EOX Sentinel-2 cloudless 2016 (`s2cloudless_3857`) | [cloudless.eox.at licence](https://cloudless.eox.at/license-non-commercial): 2016 "licensed under the Creative Commons Attribution 4.0 International License", the later years CC BY-NC-SA; "Feel free to use the provided service endpoints (WMTS or WMS) directly"; credit "EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017)". But [the documentation's licence page](https://cloudless.eox.at/documentation/license) describes one non-commercial regime without the 2016 exception: the two pages disagree | the layer `s2cloudless_3857` (the one without a year in its name, which EOX's naming makes the 2016 mosaic: not confirmed by a capabilities request today), to zoom 13, nothing fetched ahead | **needs decision** (unverified) | Confirm with one GetCapabilities that `s2cloudless_3857` is 2016, and ask EOX which page holds; our credit says "data 2016", EOX's text "2016 & 2017" (a translated page text) |
| Terrain Tiles (AWS Open Data, `s3.amazonaws.com/elevation-tiles-prod/terrarium`) | [registry.opendata.aws/terrain-tiles](https://registry.opendata.aws/terrain-tiles/): open data, no key; the sources ask for their credits ([attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md): Austria "© offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich", SRTM "courtesy of the U.S. Geological Survey"); no request limits published | the look Realistisch, only while flying along with an aircraft (3 to 6 MB of tiles a flight, kept by the service worker), credited in the footer and the sources list | ok | Our own tiles of Austria's model would take the third host away (docs/realistisch.md) |
| NASA GIBS Blue Marble | [GIBS docs](https://nasa-gibs.github.io/gibs-api-docs/): acknowledgement "We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS)"; no limits published | far out on the world map, credited "via NASA GIBS" | ok | none |
| swisstopo SWISSIMAGE | [terms](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices): free "subject to the provisions on fair use"; web apps with "an average of 20,000 users per day" are fair use; credit "©swisstopo" | credited | ok | none |
| IGN France Géoplateforme | Géoplateforme help pages on cartes.gouv.fr ("limites d'usage"; read through a redirect from geoservices.ign.fr/documentation/services/): WMTS is the exception to the per-address limits; the CGU page itself was not read | credited "© IGN, Licence Ouverte 2.0" | ok (licence unverified) | none |
| Japan GSI seamlessphoto | [GSI tiles](https://maps.gsi.go.jp/development/ichiran.html): web display needs the credit only ("出典の明示のみで申請不要") | credited 地理院タイル with the link | ok | none |
| USGS The National Map | [USGS FAQ](https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map): "free and in the public domain" | credited | ok | none |
| Bayern DOP | [geodaten.bayern.de](https://geodaten.bayern.de/opengeodata/): CC BY 4.0, no agreement needed | credited | ok | none |
| ČÚZK ortofoto | [geoportal.cuzk.gov.cz](https://geoportal.cuzk.gov.cz/): open data CC BY 4.0 since 1 July 2023 (aerial survey images excepted; the orthophoto is listed as open data) | credited | ok (unverified for the service) | none |
| IGN España PNOA, PDOK luchtfoto, Estonia, Luxembourg, Flanders, Brussels, Bozen, Berlin, Brandenburg, Sachsen, Thüringen, Niedersachsen, Rheinland-Pfalz, Bremen, Hamburg, NRW, Uruguay | licences as named in `site/miniatur.mjs` (CC BY 4.0, CC0, dl-de/by-2-0, dl-de/zero-2-0, Licence Ouverte, Vlaamse Open Data Licentie, Licencia de Datos Abiertos); not re-read today | credited as each asks | unverified | Read each once when a layer changes |

## Build scripts and timers (one caller each, nothing multiplied by visitors)

| What | Service | Policy | Our use | Status |
|---|---|---|---|---|
| `scripts/fetch_*.py`, `rail_osm.py`, `borders.py` ... | Overpass API | [Overpass commons](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html): "a maximum of about 10000 requests per day and keep their download volume below about 1 GB per day" | run by hand, one query at a time, retries on another server | ok |
| `scripts/offline_build.sh` (monthly) | planet.openstreetmap.org, ftp.fau.de, Geofabrik | [planet page](https://planet.openstreetmap.org/): no limit on connections stated; torrents and extracts offered | the planet once a month (aria2c over the main server and a mirror), extracts per country | ok |
| `scripts/rail_update.sh` (twice a week) | ÖBB, GTFS.de, opentransportdata.swiss, SNCF, Digitraffic, Entur, Renfe, NTA ... | static GTFS downloads | one download per feed per run | ok |
| `relay/air-learn.mjs` timer (daily) | GitHub release assets of adsblol/globe_history | ODbL | the day before's archive once, streamed | ok |
| tiny maps watch (PC timer) | Cloudflare's own API | own account | one request per run | ok |

## Needs a decision

1. ~~**Photon**~~: decided 2026-12-07, our own address search for Austria (docs/geocoder.md); the world map stays on
   the public one within the caps above.
2. **Wiener Linien routing** (`ogd_routing`): confirm it is open for a public site; ask for the realtime limit.
3. **adsb.fi "non-commercial"**: confirm with adsb.fi for a site under a company imprint.
4. **TfL**: the relay for London is in place (40 a minute without a key); whether to register a free key (500 a minute,
   an account at api-portal.tfl.gov.uk) is open.
5. **EOX**: which of its two licence pages holds for the 2016 layer, and that `s2cloudless_3857` is that layer.
6. **HSL**: whether the open MQTT broker falls under Digitransit's registration.
7. Credits that need translated page text: Valhalla beside "FOSSGIS OSRM"; EOX's "2016 & 2017".
8. **ZET**: its page heads the GTFS-Realtime link "TEST PURPOSE ONLY" while putting it under the Open Licence;
   whether ZET minds a public map reading it every 30 s (through the relay, once for everyone) is not asked yet.
9. **Transitous**: Krefeld's relay stays under 700 readings a UTC day, below the 720 a day the policy names for its heavy
   kinds, and paces itself; Transitous was not asked (owner's decision, 2026-12-08). If they ask for less or for a
   heads-up, `budget` and `every` of `RAW["de-krefeld"]` are the two numbers.

## Rolling out (not done here: no deploy, no VPS change)

1. API relay (VPS): copy `relay/api.mjs` and `worker.js` to `/opt/api` as for every update, restart
   `api-relay.service`. No new environment variables (`API_GATE=relay` is set in the code), `--allow-net` unchanged.
   Check `/health`: `upstream.<host>.paused` and `refused` exist.
2. Train relay (VPS): copy `relay/rail.mjs` to `/opt/rail/relay/`, add `api.tfl.gov.uk` to the unit's
   `--allow-net` (London), `systemctl daemon-reload`, restart `rail-relay.service`. No new variables needed
   (`RAIL_RAW=off` and `RAIL_TFL=off` would switch Oslo or London off; they are not in the unit's `--allow-env`, so
   both stay on). `api.entur.io` is already in `--allow-net`. Check: `curl -sI -H 'Origin: https://maps.nenaj.at'
   https://rail.nenaj.at/raw/no-rut` gives 200 `application/x-protobuf`, `curl -s
   'https://rail.nenaj.at/tfl?s=490014697S'` gives JSON with `s`, and `/health` lists `raw.no-rut` and `london`.
   A TfL key later (docs/trains-europe.md, "Deploying the train relay"): the key file, `LoadCredential`, the
   `--allow-env`/`--allow-read` additions, restart.
   Zagreb (2026-12-08): `www.zet.hr` added to the unit's `--allow-net` as well; check
   `curl -sI -H 'Origin: https://maps.nenaj.at' https://rail.nenaj.at/raw/hr-zet` (200 `application/x-protobuf`).
   Krefeld (2026-12-08): `api.transitous.org` added to the unit's `--allow-net`; check
   `curl -sI -H 'Origin: https://maps.nenaj.at' https://rail.nenaj.at/raw/de-krefeld` (200 `application/json`) and
   `/health` (`raw.de-krefeld.today` and `every`).
3. Air relay (VPS): copy `relay/air.mjs`, restart. `AIR_LOL_PER_DAY` is optional (450 by default).
4. Then the site (`scripts/deploy.sh`): the Worker gets `API_RELAY` from `wrangler.jsonc`. In this order, nothing
   breaks in between (a map asking `/raw/no-rut` before step 2 gets a 404 and reads Entur as before).
5. After the deploy, check once that the Worker reaches the relay (never run on Cloudflare before: tested only with a
   made-up relay): a request to `https://maps.nenaj.at/api/stoerungen` from the map should leave the relay's
   `/health` `requests` one higher, and the Worker's logs should show no `upstream failed` lines while the relay is
   up. The relay is asked first wherever `API_RELAY` is set (only `wrangler.jsonc` sets it). The wider spacing and
   "never Nominatim" for the Worker's own requests depend on it knowing it runs on Cloudflare, by `navigator.userAgent`
   ("Cloudflare-Workers", on since compatibility date 2022-03-21); should that ever not hold, those requests keep the
   old spacing, and `API_GATE=edge` in `wrangler.jsonc` vars forces it. The relay counts its per-visitor limit by `CF-Connecting-IP`; for a Worker's subrequest to a
   hostname of the same zone Cloudflare should pass the visitor's address on. If instead every forwarded question
   arrives with one Cloudflare address, the relay's 10 a second and 300 a minute would apply to all Worker
   fallback traffic together (still safe towards the services, but visitors on the fallback would see "busy"
   sooner); then exempt that address in `relay/api.mjs` (`tooFast`) or raise `API_PER_SEC`/`API_PER_MIN`.
