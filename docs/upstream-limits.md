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
- On your own computer (`local/serve.mjs`) and in the apps (`worker.js` in the page, through `/__up/`), `worker.js`
  runs for one person with the spacing per service it always had.

Tests: `scripts/test_upstream_limits.mjs` (relay: a full Nominatim queue is 429 not 502, a 429 pauses the service and
does not spill onto Nominatim, 316 is busy, no retry after a refusal; Worker: questions go to the relay, its 429 and
502 are passed on, the services only when the relay is unreachable, never Nominatim, Photon a second apart),
`scripts/test_api_relay.mjs`, `scripts/test_relay_limits.mjs` (adsb.lol's shared day budget),
`scripts/test_rail_relay.mjs` (Oslo's feed once for twenty maps).

## Services asked at run time

| Service | Caller | Policy (link, quote) | Before | After | Status | Recommendation |
|---|---|---|---|---|---|---|
| Nominatim (nominatim.openstreetmap.org) | API relay (`worker.js`); the Worker as fallback; the apps and the program on your computer per device | [OSMF Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/): "No heavy uses (an absolute maximum of 1 request per second)", per application; "Provide a valid HTTP Referer or User-Agent identifying the application"; "Results must be cached on your side"; no autocomplete | relay 1 per 1.0 s; each Worker isolate its own 1 per 1.1 s (N isolates: N a second); a full queue gave 502, which sent the map to the Worker; Photon busy moved its searches onto Nominatim | relay 1 per 1.1 s, one at a time, 3 s queue; the Worker forwards to the relay and never asks Nominatim itself; busy is 429; only after Photon failed, only on Enter (`ac=1` while typing), cached a day, user agent and Referer sent | fixed | The apps and the desktop program still ask from each device (on Enter, when Photon fails). If OSMF ever objects: give the phone's in-page `worker.js` the Worker's rule (no Nominatim) |
| Photon (photon.komoot.io) | as Nominatim | [photon.komoot.io](https://photon.komoot.io/): "please be fair - extensive usage will be throttled"; [README](https://github.com/komoot/photon): "okay to also use this server in projects where you have very occasional searches to make. For anything else, please set up your own instance" | relay up to 5 a second (200 ms, 4 at once); each isolate 4 a second | relay 2 a second, 2 at once, 2.5 s queue, pause on 429; Worker 1 a second per isolate only while the relay is down | **needs decision** | Search while typing is not "very occasional". Run an own Photon (Austria-only import is small; the planet is about 95 GB) on the VPS and point `worker.js` at it, or keep the public one within these caps and watch `/health` (`refused`, `paused`) |
| FOSSGIS OSRM (routing.openstreetmap.de) | API relay; Worker fallback; devices | [about.html](https://routing.openstreetmap.de/about.html): "One request per second max."; "Use a valid user agent and, if applicable, a correct referrer."; "Display the required attribution and display a link to 'fix the map'." | relay 1 per 0.9 s, 2 at once; each isolate 1 a second | relay 1 a second; Worker 1 per 3 s per isolate only while the relay is down; busy 429; routes cached an hour; credit and "Karte verbessern" link on the page | fixed | none |
| FOSSGIS Valhalla (valhalla1.openstreetmap.de) | as OSRM (walks, wheelchair routes, speed limits) | FOSSGIS terms page blocked by its bot check, unverified; taken as the same as OSRM | as OSRM | as OSRM; a wheelchair route says busy instead of "no route" | fixed (rate); credit open | The page credits "FOSSGIS OSRM" only: add Valhalla to the sources line (needs the page text translated) |
| Wiener Linien realtime (`ogd_realtime/monitor`, `trafficInfoList`) | API relay; Worker fallback; devices | Interface documentation V1.6 (PDF, 19.10.2026): JSON with `Accept: application/json`; error 316 "Abfragelimit erreicht"; no number published; licence CC BY 4.0 per the open data page (page not readable today, unverified) | relay no spacing, 8 at once; a 316 answer read as "no departures"; live times retried after any error; departures' second call without user agent on the Worker | relay 10 a second, 4 at once, 3 s queue; 316 pauses a minute and is busy; retried only after a failure, not a refusal; user agent and `Accept` on every call; answers cached 20 s (30 s on the Worker) | fixed | Ask the Wiener Linien for their number; the live layer's keys are per view (one request per set of stops), so a per-stop cache would cut the load further |
| Wiener Linien routing (`ogd_routing` XML_TRIP_REQUEST2, XML_DM_REQUEST) | as above | not covered by the realtime documentation; unverified whether it is open to third parties | no spacing; no user agent on the Worker | as above (spacing, user agent, pauses); trips cached 60 s | **needs decision** | Confirm with the Wiener Linien that `ogd_routing` may be used by a public site |
| nextbike GBFS (gbfs.nextbike.net), WienMobil Rad | API relay; Worker fallback | GBFS feeds, CC0 per the code (unverified today) | one cache key, 60 s | the same, 1 a second at most at the relay | ok | none |
| Stadt Wien WFS (data.wien.gv.at), roadworks | API relay; Worker fallback | CC BY 4.0 (unverified today); refuses user agents beginning with "tiny" | cached 30 minutes | the same, 1 a second at most | ok | none |
| adsb.fi (opendata.adsb.fi) | air relay (VPS) for everyone; the program on your computer for itself | [adsbfi/opendata](https://github.com/adsbfi/opendata): "rate limited to 1 request per second"; "for personal, non-commercial use only"; "You must cite adsb.fi and include a link" | one request per 1.1 s for everyone (`AIR_GAP_MS`, at least 1 s); credit with link | unchanged | rate ok; **needs decision** (licence) | maps.nenaj.at is free and without ads, but run under a company's imprint: ask adsb.fi whether that counts as non-commercial, before any paid feature |
| adsb.lol (api.adsb.lol) | air relay: fallback, cards' traces, searches | [open data API](https://www.adsb.lol/docs/open-data/api/): "license: ODbL 1.0"; "no key: 500 requests/day per IP" (a free key: 1,000) | three budgets of their own, 100 + 400 + 150 = 650 a day | one shared budget, `AIR_LOL_PER_DAY` 450, plus adsb.lol's own remaining count; credit "adsb.lol (ODbL)" | fixed | A free key (`ADSBLOL_KEY`) doubles it |
| aviationweather.gov (METARs) | air relay | [Data API](https://aviationweather.gov/data/api/): "All requests are rate limited to 100 requests per minute."; "Set a custom user agent" | one request every 5 minutes at most, up to 100 stations, user agent | unchanged | ok | none |
| Avinor (asrv.avinor.no) | air relay, per Norwegian airport board | [Flydata](https://partner.avinor.no/tjenester/flydata/): every 3 minutes is enough; cache in your own service; content "skal merkes 'Flydata fra Avinor'", linked to avinor.no | per airport every 3 minutes at most while its board is open, kept; labelled "Flight data from Avinor." (translated per language) | labelled "Flydata fra Avinor" in every language | fixed | none |
| Entur TripUpdates of Ruter (Oslo buses, trams, T-bane) | every visitor's browser, once a minute each, all under `ET-Client-Name: nenaj-tinymaps` | [Entur](https://developer.entur.org/pages-intro-authentication): "it is required that all consumers identify themselves by using the header ET-Client-Name"; "strict rate-limiting policies on API-consumers who do not identify"; no number published; NLOD | N maps, N requests of 200 KB a minute | the train relay reads it every 30 s for every map together (`/raw/no-rut`); a map asks Entur directly only when the relay does not answer | fixed (after the rail relay is updated) | none |
| Entur vehicle positions (Vy, Flytoget, Go-Ahead) | train relay | as above | every 20 s for everyone while wanted, client name sent | unchanged | ok | none |
| Fintraffic Digitraffic (rata.digitraffic.fi) | train relay | [instructions](https://www.digitraffic.fi/en/support/instructions/): 60 a minute per address without `Digitraffic-User`, more with it; gzip mandatory; CC BY 4.0 | every 15 s, header and gzip | unchanged | ok | none |
| Renfe (gtfsrt.renfe.com), SNCF via transport.data.gouv.fr, Eurostar | train relay | no request rules published (transport.data.gouv.fr's API: "sans authentification ni quota"); licences in docs/trains-europe.md | 30 s, 60 s, 60 s for everyone while wanted, backoff to 10 minutes | unchanged | ok | none |
| HSL high-frequency positions (mqtt.hsl.fi) | every Helsinki visitor's browser (MQTT) | [Digitransit terms](https://digitransit.fi/en/developers/apis/7-terms-of-use/): CC BY 4.0, "Digitransit reserves a right to use rate limiting"; no limit published for the MQTT broker, which needs no key | per map at most 36 squares, 3 s of every 10 s, closed after 2 minutes unused | unchanged | ok | Watch for HSL asking otherwise; a relay would be the answer |
| TfL Unified API (api.tfl.gov.uk), London buses | every London visitor's browser, no key | [API portal FAQ](https://api-portal.tfl.gov.uk/faq): "it is recommended to register"; with a key "500 Requests per min"; no anonymous limit published; "Powered by TfL Open Data" credit shown | per map at most 8 requests every 45 s | unchanged | **needs decision** | Register a free key and read London through a relay (key on the server, one reading per stop for everyone), as for Oslo |
| E-Control Ladestellenverzeichnis (api.e-control.at) | charging relay, with the API key | 2,500 requests an hour per the registration documents (behind the login; not readable publicly, unverified) | at most `CHARGE_PER_HOUR` 1,500, never over 2,400; pause 5 minutes on 429/503; key and Referer server-side | unchanged | ok | none |
| OpenFreeMap (tiles.openfreemap.org) | every visitor's browser | [openfreemap.org](https://openfreemap.org/): public instance "there are no limits on the number of map views or requests"; "Attribution is required"; offline downloads at most 3,000 tiles, 50 MB, 4 at once | map tiles as MapLibre asks; the background fill one tile at a time, 25 MB in all and 8 MB a visit; offline packages built by ourselves (Planetiler) | unchanged | ok | none |
| OpenStreetMap API (api.openstreetmap.org), notes | the visitor's browser, "Stimmt etwas nicht?" | [OSM API policy](https://operations.osmfoundation.org/policies/api/): "Valid User-Agent identifying application and version"; no number for notes | anonymous notes, at most 5 an hour and one per place a day per device; the browser's own user agent, the note names the app | unchanged | ok | none (a browser cannot set its user agent; the note text identifies the app) |
| GitHub (raw.githubusercontent.com standing data; adsb.lol's daily archive) | air relay; air-learn timer once a day | GitHub's own limits | standing data one file a second at most, kept a day; the archive once a day | unchanged | ok | none |

## Aerial and satellite pictures (fetched by each visitor's browser, kept by the service worker)

None of the fetched terms forbids showing them on a free public website; no layer was hidden.

| Source | Policy (link, quote) | Our use | Status | Recommendation |
|---|---|---|---|---|
| basemap.at orthophoto | [basemap.at](https://basemap.at/): "Open Government Data Österreich Lizenz CC-BY 4.0"; credit "Datenquelle: basemap.at" | credit shown with the look | ok | none |
| Stadt Wien Luftbild (mapsneu.wien.gv.at/wmts/lb) | licence page not readable (404s), unverified; credited as Stadt Wien, CC BY 4.0 | close up in Wien | ok (unverified) | Check the dataset page once more |
| EOX Sentinel-2 cloudless 2016 (`s2cloudless_3857`) | [cloudless.eox.at licence](https://cloudless.eox.at/license-non-commercial): 2016 "licensed under the Creative Commons Attribution 4.0 International License", the later years CC BY-NC-SA; "Feel free to use the provided service endpoints (WMTS or WMS) directly"; credit "EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017)" | the 2016 layer only, to zoom 13, nothing fetched ahead | ok | Our credit says "data 2016"; change it to EOX's "2016 & 2017" with the next page-text change (it is translated) |
| NASA GIBS Blue Marble | [GIBS docs](https://nasa-gibs.github.io/gibs-api-docs/): acknowledgement "We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS)"; no limits published | far out on the world map, credited "via NASA GIBS" | ok | none |
| swisstopo SWISSIMAGE | [terms](https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices): free "subject to the provisions on fair use"; web apps with "an average of 20,000 users per day" are fair use; credit "©swisstopo" | credited | ok | none |
| IGN France Géoplateforme | [usage limits](https://cartes.gouv.fr/aide/): WMTS is the exception to the per-address limits | credited "© IGN, Licence Ouverte 2.0" | ok | none |
| Japan GSI seamlessphoto | [GSI tiles](https://maps.gsi.go.jp/development/ichiran.html): web display needs the credit only ("出典の明示のみで申請不要") | credited 地理院タイル with the link | ok | none |
| USGS The National Map | [USGS FAQ](https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map): "free and in the public domain" | credited | ok | none |
| Bayern DOP | [geodaten.bayern.de](https://geodaten.bayern.de/opengeodata/): CC BY 4.0, no agreement needed | credited | ok | none |
| ČÚZK ortofoto | [geoportal.cuzk.gov.cz](https://geoportal.cuzk.gov.cz/): open data CC BY 4.0 since 1 July 2023 (aerial survey images excepted; the orthophoto is listed as open data) | credited | ok (unverified for the service) | none |
| IGN España PNOA, PDOK luchtfoto, Estonia, Luxembourg, Flanders, Brussels, Bozen, Berlin, Brandenburg, Sachsen, Thüringen, Niedersachsen, Rheinland-Pfalz, Bremen, Hamburg, NRW, Uruguay | licences as named in `site/miniatur.mjs` (CC BY 4.0, CC0, dl-de/by-2-0, dl-de/zero-2-0, Licence Ouverte, Vlaamse Open Data Licentie, Licencia de Datos Abiertos); not re-read today | credited as each asks | ok (unverified today) | none |

## Build scripts and timers (one caller each, nothing multiplied by visitors)

| What | Service | Policy | Our use | Status |
|---|---|---|---|---|
| `scripts/fetch_*.py`, `rail_osm.py`, `borders.py` ... | Overpass API | [Overpass commons](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html): "a maximum of about 10000 requests per day and keep their download volume below about 1 GB per day" | run by hand, one query at a time, retries on another server | ok |
| `scripts/offline_build.sh` (monthly) | planet.openstreetmap.org, ftp.fau.de, Geofabrik | [planet page](https://planet.openstreetmap.org/): no limit on connections stated; torrents and extracts offered | the planet once a month (aria2c over the main server and a mirror), extracts per country | ok |
| `scripts/rail_update.sh` (twice a week) | ÖBB, GTFS.de, opentransportdata.swiss, SNCF, Digitraffic, Entur, Renfe, NTA ... | static GTFS downloads | one download per feed per run | ok |
| `relay/air-learn.mjs` timer (daily) | GitHub release assets of adsblol/globe_history | ODbL | the day before's archive once, streamed | ok |
| tiny maps watch (PC timer) | Cloudflare's own API | own account | one request per run | ok |

## Needs a decision

1. **Photon**: an own instance (recommended) or the public one within the caps above.
2. **Wiener Linien routing** (`ogd_routing`): confirm it is open for a public site; ask for the realtime limit.
3. **adsb.fi "non-commercial"**: confirm with adsb.fi for a site under a company imprint.
4. **TfL**: a free key and a relay for London, as done for Oslo.
5. Credits that need translated page text: Valhalla beside "FOSSGIS OSRM"; EOX's "2016 & 2017".

## Rolling out (not done here: no deploy, no VPS change)

1. API relay (VPS): copy `relay/api.mjs` and `worker.js` to `/opt/api` as for every update, restart
   `api-relay.service`. No new environment variables (`API_GATE=relay` is set in the code), `--allow-net` unchanged.
   Check `/health`: `upstream.<host>.paused` and `refused` exist.
2. Train relay (VPS): copy `relay/rail.mjs` to `/opt/rail/relay/`, restart `rail-relay.service`. No new variables
   (`RAIL_RAW=off` would switch the Oslo feed off; it is not in the unit's `--allow-env`, so it stays on).
   `api.entur.io` is already in `--allow-net`. Check: `curl -sI -H 'Origin: https://maps.nenaj.at'
   https://rail.nenaj.at/raw/no-rut` gives 200 `application/x-protobuf`, and `/health` lists `raw.no-rut`.
3. Air relay (VPS): copy `relay/air.mjs`, restart. `AIR_LOL_PER_DAY` is optional (450 by default).
4. Then the site (`scripts/deploy.sh`): the Worker gets `API_RELAY` from `wrangler.jsonc`. In this order, nothing
   breaks in between (a map asking `/raw/no-rut` before step 2 gets a 404 and reads Entur as before).
5. After the deploy, check once that the Worker reaches the relay: the relay's `/health` `requests` grow with
   Worker traffic. The relay counts its per-visitor limit by `CF-Connecting-IP`; for a Worker's subrequest to a
   hostname of the same zone Cloudflare should pass the visitor's address on. If instead every forwarded question
   arrives with one Cloudflare address, the relay's 10 a second and 300 a minute would apply to all Worker
   fallback traffic together (still safe towards the services, but visitors on the fallback would see "busy"
   sooner); then exempt that address in `relay/api.mjs` (`tooFast`) or raise `API_PER_SEC`/`API_PER_MIN`.
