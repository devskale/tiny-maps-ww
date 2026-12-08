# Austria's live data: warnings, river levels, holidays (and what was not built)

Five free Austrian sources were checked on 2026-12-08 for the map: the terms first (read on the operators' own pages,
quoted below), then only what they allow and what fits the map. Design: Bogen file "tiny vienna" (szjbxk3gj6), page
"Live-Daten Österreich".

| Source | Verdict | Why |
|---|---|---|
| E-Control Spritpreisrechner (fuel prices) | **not built** | E-Control says no third party may use the data |
| GeoSphere Austria weather warnings | **built** | CC BY 4.0, no key |
| GeoSphere Data Hub (radar, nowcast, stations) | **not built** | no ready map layer; 240 requests an hour for all visitors together |
| eHYD river gauges | **built** | CC BY 4.0, no key |
| OpenHolidays API (public holidays) | **built**, public holidays only | ODbL; fixes the timetables on holidays |

The browser never asks GeoSphere, eHYD or OpenHolidays itself: everything goes through our API (`worker.js` on the
relay `api.nenaj.at`, the Worker as the fallback), one answer for every map, cached. So no new host appears in the
page's CSP. The privacy pages list the services the server asks as well; nothing of the visitor goes there (the
whole lists are fetched), and a line for them, beside the one for disruptions and roadworks:

- datenschutz.html: "Unwetterwarnungen, Pegelstände und Feiertage: Mein Server holt die ganzen Listen für Österreich
  bei GeoSphere Austria (warnungen.zamg.at), bei eHYD (gis.lfrz.gv.at, Bundesministerium für Land- und
  Forstwirtschaft, Klima- und Umweltschutz, Regionen und Wasserwirtschaft) und bei der OpenHolidays API
  (openholidaysapi.org, STÜBER SYSTEMS GmbH) ab. Von dir geht dabei nichts dorthin. Zwischenspeicher höchstens zehn
  Minuten, Pegelstände eine Viertelstunde, Feiertage einen Tag."
- privacy.html: "Weather warnings, river levels and public holidays: my server fetches the complete lists for Austria
  from GeoSphere Austria (warnungen.zamg.at), eHYD (gis.lfrz.gv.at, Austria's ministry for agriculture and water
  management) and the OpenHolidays API (openholidaysapi.org, STÜBER SYSTEMS GmbH). Nothing about you goes there. Kept
  for at most ten minutes, river levels for a quarter of an hour, holidays for a day."

In the apps, the fallback (worker.js inside the app, only while api.nenaj.at cannot be reached) asks these three
hosts from the device, as it already does for the Wiener Linien, nextbike and Stadt Wien.

## 1. Fuel prices (E-Control Spritpreisrechner): not built

- The API (`https://api.e-control.at/sprit/1.0/search/gas-stations/by-address`) answers without a key and even echoes
  CORS for maps.nenaj.at (one request on 2026-12-08), but its documentation (`/sprit/1.0/doc`) now answers 401.
- E-Control's own FAQ, [e-control.at/spritpreisrechner](https://www.e-control.at/spritpreisrechner), read 2026-12-08:
  "Kann man die Daten des Spritpreisrechners für Drittangebote nutzen (Apps, Websites, Analysen etc.)? Leider nein.
  ... Laut Auslegung des dafür zuständigen Wirtschaftsministeriums (BMWET) ist eine Veröffentlichung der gemeldeten
  Preisinformationen ausschließlich über die von der E-Control betriebene Website (www.spritpreisrechner.at)
  vorgesehen. Eine Weitergabe eines gewissen Teils der Preisinformationen ist darüber hinaus lediglich und
  ausschließlich an die österreichischen Automobilclubs (ARBÖ und ÖAMTC) zulässig. Dementsprechend gibt es auch keine
  Nutzungsbedingungen oder eine offiziell freigegebene Schnittstelle (API)."
- Also: the law allows showing only the five cheapest prices of the ten nearest stations, and between 12:00 and 12:10
  no prices at all (spritpreisrechner.at's FAQ and its configuration). No usable alternative: ÖAMTC's data needs a
  contract and forbids publication without consent.
- So nothing is built and no further request was made. What would change it: a written permission from E-Control or
  the ministry.

## 2. Weather warnings (GeoSphere Austria): built

**Terms.** [data.hub.geosphere.at/en/dataset/warnungen-v1](https://data.hub.geosphere.at/en/dataset/warnungen-v1):
licence "Creative Commons Attribution 4.0 International"; the API's own OpenAPI document
(`openapi.hub.geosphere.at/warnapi/v1/openapi.json`) names CC BY 4.0 too. Credit, from the Data Hub's legal page
([de](https://data.hub.geosphere.at/de/legal), the binding text): "Soweit der/die Datenempfänger:in die von der
GeoSphere Austria erstellten Daten verwendet, hat er/sie die GeoSphere Austria als Urheberin und Rechteinhaberin in
folgender Weise nennen: „Datenquelle: GeoSphere Austria - https://data.hub.geosphere.at“." No key. No request limit
is published for the Warn API (the Data Hub's dataset API has 5 a second and 240 an hour per user; taken as the
ceiling here, unverified for this host). CORS: `Access-Control-Allow-Origin: *`. Commercial use allowed (CC BY);
GeoSphere excludes liability and availability. Warnings cover permanently settled areas, not the high Alps.

**Data.** `https://warnungen.zamg.at/wsapp/api/getWarnstatus`: one GeoJSON for all of Austria (21 to 35 KB), per
warning `wtype` (1 storm, 2 rain, 3 snow, 4 black ice, 5 thunderstorm, 6 heat, 7 cold), `wlevel` (1 yellow, 2 orange,
3 red), `start`, `end` (unix s, up to four days ahead), the municipalities and their merged area as a MultiPolygon in
Austria Lambert (EPSG:31287, simplified to 375 m).

**Built.**
- `worker.js` `/api/warnungen`: one answer for every map, 10 minutes in the cache; warnings already over dropped; the
  areas turned into WGS84 (Lambert conformal conic on Bessel, then PROJ's 7-parameter towgs84 for EPSG:31287),
  checked against proj4 to within the 4-decimal rounding (`scripts/test_live_at.mjs`).
- `site/live-at.mjs`: the areas holding now, faint in their colour (yellow #F2C230, orange #F28A1E, red #E5352B),
  fading close up, below the labels and blips. A pill at the top ("Orange: Glatteis") while the middle of the view
  lies in a warning that holds now; its sheet lists every warning at that point, now and to come, with "bis"/"ab",
  a link to warnungen.zamg.at and the credit word for word. The footer shows "Datenquelle: GeoSphere Austria" while
  an area is drawn; "Quellen" lists it.
- The route planner: a planned route (any way of travelling) whose points (every 500 m) lie in a warning holding at
  any time before it arrives gets one line under its length and time, "Unwetterwarnung auf dem Weg: Orange,
  Glatteis" (the strongest), which opens the sheet. Not repeated during the navigation (no new sound or banner).
- Settings: "Unwetterwarnungen", on by default.

## 3. Weather data (GeoSphere Data Hub): not built, with reasons

**Terms.** [dataset.api.hub.geosphere.at/v1/docs](https://dataset.api.hub.geosphere.at/v1/docs/): no
authentication; "All data that requires no authentication is licensed under the Creative Commons Attribution 4.0";
request limit "5 requests per second and 240 requests per hour" per user, and at most 1,000,000 values per JSON
request. Same credit as above. So the terms would allow it.

**Why nothing was built.**
- There is no rain radar on the Data Hub as tiles or WMS: the nearest is `nowcast-v1-15min-1km` (precipitation
  nowcast) and `inca-v1-1h-1km`, both gridded data. A rain layer would mean turning a 1 km grid of Austria into a
  picture on our server every 15 minutes. The relay could, the Cloudflare Worker (the fallback) could not within its
  CPU budget, and the map's own look has no place for a second translucent layer next to the warnings without
  clutter.
- 240 requests an hour are for the relay as one user, i.e. for all visitors together: anything per view or per
  visitor (current conditions at the view's middle) is out; only one all-Austria snapshot every few minutes would fit.
- Current conditions (TAWES stations, `station/current/tawes-v1-10min`): one request for all stations every 10
  minutes would fit the limit, but a temperature readout adds a number to a map that already shows the warnings,
  which are the part that changes what you do.
- If wanted later: a relay-only `/api/regen` that reads the nowcast once every 15 minutes for all of Austria and
  hands out a small PNG over Austria's box (MapLibre image source), with the Worker answering "not available" instead
  of rendering. Decide in Bogen first.

## 4. River gauges (eHYD): built

**Terms.** data.gv.at's record "Aktuelle Pegelstände Österreich" (all three distributions: WMS, WFS, OGC API
Features) names CC BY 4.0; its metadata
([geoportal.inspire.gv.at](https://geoportal.inspire.gv.at/metadatensuche/inspire/ger/catalog.search#/metadata/6a67faa7-3ad7-4faf-91e9-17a518d10685)):
"Das Urheberrecht an den Daten besitzen das BMLUK und die Bundesländer. Die hydrographischen Daten sind gemäß der Open
Government Data Österreich Lizenz CC-BY 4.0 sowohl für private als auch kommerzielle Zwecke frei sowie entgeltfrei
nutzbar. Die Namensnennung hat in folgender Weise zu erfolgen: „Datenquelle: ehyd.gv.at", wobei „ehyd.gv.at“ als Link
auf https://ehyd.gv.at auszuführen ist." No key, no request limit published (unverified), CORS `*`. eHYD reads its
network every half hour.

**Data.** OGC API Features `https://gis.lfrz.gv.at/api/geodata/i000501/ogc/features/v1/collections/i000501:pegel_aktuell/items`:
about 300 gauges, each with name, river, value and unit (most discharge `Q` in m³/s, some level `W` in cm), time,
the Land's service and its page, and `gesamtcode`. The code is eHYD's map legend (read from ehyd.gv.at's own legend:
the class names and the symbol each code's picture is): 130 low water, 230 mean water, 3xx raised water, 4xx flood
stage 1 (HQ1 to HQ10), 5xx stage 2 (HQ10 to HQ30), 6xx stage 3 (above HQ30); x00 steady, x10 rising, x20 falling;
930 no current data. eHYD's own documentation (Aktuelle_Daten.pdf) explains the classes.

**Built.**
- `worker.js` `/api/pegel`: one answer for every map, 15 minutes in the cache, passed on as eHYD gives it (an odd
  reading too: on 2026-12-08 Brühl/Isel read 1,874 m³/s with code 600; the sheet shows it with its time and links to
  the Land's own page, nothing is corrected); a link that is no https address is dropped.
- `site/live-at.mjs`: a dot per gauge in its class's colour. Raised water and the flood stages from zoom 6 (a soft ring
  round a flood stage), the calm ones (low, mean, no data) only from zoom 10.5, so the map stays quiet on an ordinary
  day. A tap right on a dot opens its sheet before a blip beside it: class and trend, "Abfluss 4 210 m³/s" or
  "Wasserstand 138 cm", the time read, "Mehr dazu" to the Land's page, "Datenquelle: ehyd.gv.at" as a link. The
  footer shows the credit while dots are in view. Hidden while flying along (as the other blips).
- Settings: "Pegelstände", on by default.

## 5. Public holidays (OpenHolidays API): built for the timetables; school holidays not

**Terms.** [openholidaysapi.org FAQ](https://www.openholidaysapi.org/en/faq/): "Yes, the OpenHolidays API project is
open data, its use is free of charge and also permitted in commercial projects ... The processed data is licensed
under the ODC Open Database Licence (ODbL)." No key, no limit published, CORS `*`. Credited in "Quellen" (ODbL).
Covered: Austria and Croatia among our timetables' countries; not Finland, Norway or the United Kingdom.

**The problem it fixes.** The timetables in the browser (`transit2.json`) give each trip a weekday mask from one
ordinary week, and the page only knew the weekday. On a public holiday the operators run a Sunday's trips: Wiener
Linien's GTFS for 2026-12-08 (Mariä Empfängnis, a Tuesday) takes its weekday services off (64,217 trips) and puts its
Sunday services on (11,576 trips). The map ran Tuesday's trips that day: the vehicles drawn by the timetable, a stop's
departures in the capitals, and the in-browser trip planner.

**Built.**
- `worker.js` `/api/feiertage?land=AT|HR`: the nationwide public holidays of this year and next as dates, a day in the
  cache (OpenHolidays asked once a day at most for everyone).
- `site/app.js` `svcBit(d, tz)`: the bit a trip must have on today's or yesterday's weekday; Sunday's when that date is
  a public holiday where the city is (Austria for Vienna's timetable and planner, Croatia for Zagreb). The weekday
  stays in the trips' keys; only the mask test changes (`site/vehicles.mjs` `dayBit`). The list is kept on the device
  for a week; until it arrives, the weekday as before. A trip still out after midnight on the day after a holiday is
  read with that day's own bit (the yesterday rule is unchanged).
- Opening hours: a `PH` rule ("PH off", "PH 10:00-14:00") now counts on an Austrian public holiday for "open now".
- **School holidays: not built.** The masks hold one week of the timetable; a feed's school-holiday timetable is a
  different week, so knowing the dates would not tell which trips run. That needs the feeds built with their dates
  (scripts/transit.py), not a list of holidays.
- Zagreb: that ZET runs its Sunday trips on a Croatian public holiday is assumed as for Vienna, not checked against
  ZET's `calendar_dates` (no ZET feed was at hand); check it with the next Zagreb build (scripts/transit.py).
- Helsinki, Oslo, London, Krefeld: they keep the weekday. OpenHolidays covers neither Finland, Norway nor the United
  Kingdom; it covers Germany, but `/api/feiertage` answers only AT and HR for now (Germany's holidays differ by Land:
  Krefeld would need NW's). A computed list as in `scripts/rail.py` would be the way, if wanted.
- Opening hours: "open now" follows the PH rule on a holiday; the card's week of rows does not show it yet (open).

## Load and limits

| Interface | Service | Cache | Requests to the service |
|---|---|---|---|
| `/api/warnungen` | warnungen.zamg.at | 10 min | at most 6 an hour from the relay |
| `/api/pegel` | gis.lfrz.gv.at | 15 min | at most 4 an hour |
| `/api/feiertage` | openholidaysapi.org | 1 day | 2 a day (AT, HR) |

The relay spaces each a second apart, one at a time (`relay/api.mjs` `SERVICES`); the Worker, only while the relay
cannot be reached, a second apart per isolate. Per visitor: 20 a minute for warnings and gauges, 10 for holidays
(`worker.js` `LIMITS`). The page asks again only when its own copy is older than the cache (`api()`'s memo).

An older relay that does not know an interface yet answers 404: the page then asks the Worker for that interface,
and the Worker asks the service itself instead of passing the 404 on (`worker.js` `viaRelay`), so the order of the
updates does not matter.

## Going live (VPS)

The relay needs the three hosts in Deno's `--allow-net` (`relay/api-relay.service`, changed here) and the new
`worker.js` and `relay/api.mjs`:

```
sudo install -m 644 worker.js /opt/api/worker.js
sudo install -m 644 relay/api.mjs /opt/api/relay/api.mjs
sudo install -m 644 relay/api-relay.service /etc/systemd/system/api-relay.service
sudo systemctl daemon-reload && sudo systemctl restart api-relay
curl -s -H 'Origin: https://maps.nenaj.at' 127.0.0.1:8796/api/warnungen | head -c 200
curl -s -H 'Origin: https://maps.nenaj.at' 127.0.0.1:8796/api/pegel | head -c 200
curl -s -H 'Origin: https://maps.nenaj.at' '127.0.0.1:8796/api/feiertage?land=AT'
```

No key, no secret, no new environment variable. The apps' fallback (worker.js inside the app) asks the three hosts
through `/__up/`; they are in `scripts/app_bundle.py`'s list.

## Tests

- `deno run -A scripts/test_live_at.mjs`: reprojection against proj4's numbers, warnings over dropped, gauges as eHYD
  gives them, holidays nationwide only, a failing service a 502 that is not cached, twelve maps at once one request to
  GeoSphere, the relay's spacing and the unit's hosts, an older relay's 404 answered by the Worker itself.
- In the browser (local server, the page's `/api/` answered with made-up warnings and gauges): the layers, the pill,
  both sheets with their credits, the route note on a car route through Vienna, both switches off, `svcBit` giving
  Sunday's bit on 2026-12-08, "PH off" closed on it; 320, 360, 390, 768, 1100 and 1440 px in German, English and
  Turkish: the pill inside the screen, no word broken in the sheet. `scripts/smoke_start.mjs`: the map starts on all
  pages.
