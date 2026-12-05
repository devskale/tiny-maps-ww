# Charging stations: live status

A driver in Vienna asked for live availability at the charging stations ("2 von 2 frei"), and the route planner should
make it easy to reach a free one. Design: Bogen file "tiny vienna" (szjbxk3gj6), page "Ladestationen".

**Short answer (checked 2026-12-05):** there is no open source of live charger status in Austria that a free public
website may read without registering. The one source with live status per charge point and the ad-hoc price is
E-Control's Ladestellenverzeichnis. Its API is free, but it needs a key, a usage contract and reporting, and its terms
forbid passing the data on "als Datei oder ... als Webservice". So the live part is **designed, not built**. What is
built works without it: the charger card from OpenStreetMap (plugs, power, points, operator, address), "Stand
unbekannt" said plainly, and the "free charger nearby" list in the route planner and during navigation, sorted by
distance. A single address (`CHARGE_ONLINE` in `site/charging.mjs`) switches the live status on once a shared reading
exists (below).

## Sources

| Source | What | Format | Licence, terms | Key or registration | CORS (`Origin: https://maps.nenaj.at`) | Live status | Price |
|---|---|---|---|---|---|---|---|
| **E-Control Ladestellenverzeichnis API**, `https://api.e-control.at/charge/1.0` (docs: Swagger UI behind a login) | every public charge point in Austria (about 39,000 points), reported by the operators under the Ladepunkt-Daten-VO (BGBl. II 257/2024, AFIR 2023/1804) | JSON; DATEX II v3.2 for the national access point | usage contract ("Nutzungsbedingungen für die 3. Nutzer-Schnittstelle"), not an open licence; free of charge | **yes**: an API key (header `apikey`), bound to the registered domains by `Referer` | unauthenticated GET: 401, no `Access-Control-Allow-Origin` (checked); preflight answers `*` (seen by the research run, not repeated) | **yes**, per charge point: AVAILABLE, CHARGING, RESERVED, BLOCKED, INOPERATIVE, OUTOFORDER (field names from third-party code, not verified without a key) | yes, ad-hoc price (`priceCentKwh`, `freeOfCharge`) |
| **Austrian national access point**, [mobilitydata.gv.at: Ladestellenverzeichnis der E-Control](https://www.mobilitydata.gv.at/daten/ladestellenverzeichnis-der-e-control-nationales-ladepunkteregister) | an entry that points to the same E-Control API ("status of all sites, stations and charging points") | DATEX II v3.2 XML | "Nutzungsvertrag mit kostenloser Nutzung" | the same E-Control registration | the same API | same | same |
| NAP: ÖAMTC ePower | charge points with status every 10 minutes | JSON, OAuth2 | licence with a yearly fee (SLA) | contract | not tried | yes | yes |
| **Stadt Wien, "Elektroladestationen Standorte Wien"** (data.gv.at), WFS `ogdwien:ELADESTELLEOGD` | Wien Energie's 1,117 charging stations in Wien (624 `AT*VIE`, mostly garages and housing estates; 493 `AT*VNA`, the street chargers) | GeoJSON, 488 KB | CC BY 4.0, "Datenquelle: Stadt Wien - data.wien.gv.at" | none | `access-control-allow-origin: *` | **no**: location, address, EVSE id, operator only | no |
| OpenChargeMap API | community map of chargers | JSON | CC BY 4.0 for community data, imported data under its source's licence | **yes**, an account and key since 2021 (403 without, checked) | echoes the origin | community "status", not live from the charger | sometimes, as text |
| Wien Energie (Tanke app) | live status in its own app | none public | | | | not public | |
| chargeprice, Plugsurfing and other apps | | | no open licence | | | | |

### E-Control: the terms that matter (saved text, sections 3 to 8)

- Before going live: tell support@ladestellen.at when and how the service goes live, and its public URL.
- Show E-Control's logo as an image link to www.e-control.at, write **"Datenquelle: E-Control"** right next to the data,
  and show their liability text ("Die Dateneingaben der angegebenen Standorte und Informationen werden ausschließlich
  durch die Betreiber der Ladepunkte direkt und selbst vorgenommen. ...") plus a disclaimer for service outages.
- Report unique visits and unique visitors to support@ladestellen.at every quarter, and any shutdown.
- Do not change the data ("so darzustellen, wie sie von der API übermittelt werden"), do not give the key to anyone, no
  advertising partners, nothing charged to visitors.
- At most 2,500 requests an hour; 30 concurrent requests shared by all users.
- Section 7: copying only within free use under copyright law; "die Weitergabe der gesammelten Daten zB als Datei oder
  das Weitervermitteln als Webservice [ist] nicht gestattet".
- Section 8: the key must be kept secret. A key in the page's code is not secret, so **the browser cannot ask E-Control
  directly**, whatever CORS says.
- A breach of sections 1 to 5 costs EUR 10,000 per case, regardless of fault.

### What the owner would have to do

1. Write to support@ladestellen.at first, before registering, and ask in writing:
   - whether a free, ad-free, open-source map (maps.nenaj.at) may show the live status and prices through its own
     small server, which reads the API once a minute for all visitors and hands each visitor only the stations in
     their view (section 7 forbids passing the data on "als Webservice");
   - whether the quarterly visit numbers can come from Cloudflare Web Analytics.
2. If the answer is yes: register at https://admin.ladestellen.at/#/api/registrieren as a person or an organisation
   (name, address, phone, e-mail, website, the allowed domains `maps.nenaj.at`, `world.nenaj.at`), accept the terms.
   The API key and the documentation come by e-mail.
3. Put the key only on the relay host (an environment variable, never in the repository or the page), build the relay
   below, and tell support@ladestellen.at the go-live date and URL.
4. Add the logo link, "Datenquelle: E-Control" next to the status in the card and the list, and their two disclaimers
   to the credits; send the visit numbers every quarter.

## Shared reading (designed, not built)

One reading for everyone, as for the aircraft (`relay/air.mjs`, docs/aircraft.md), and **not** through the Cloudflare
Worker (its 100,000 requests a day are shared and nearly used on busy days):

```
E-Control API  <-- one reading a minute, key on the relay --  relay/charge.mjs  <-- per open card / list / view --  site/charging.mjs
                                                              (VPS or Pi)          at most once a minute each          (browser)
```

- **Reading.** If the API documentation (after registration) has the DATEX II "status of all sites" call, one request
  a minute gives all of Austria (60 an hour). Otherwise `/search?latitude=&longitude=` (about 100 nearest stations per
  call) on a grid over Wien: about 15 to 25 calls cover Wien's roughly 1,500 stations, so one round every two
  minutes stays near 600 an hour; all Austria only with the bulk call. The relay keeps the last good reading with its
  time and never asks more than 2,500 an hour (a counter, as the aircraft relay's fallback has).
- **Handing out.** `GET /charge?bbox=w,s,e,n` (at most 0.2 by 0.2 degrees) or `GET /charge?evse=AT*VNA*E1120570008,...`
  (at most 30 ids): `{"t": <reading time, unix s>, "s": {"<EVSE id>": {"p": [["type2", 11, "AVAILABLE"], ...],
  "ct": 49, "free": false}}}`, status strings and the price exactly as E-Control gave them (no changes allowed).
  `Cache-Control: max-age=30`, CORS only for maps.nenaj.at and world.nenaj.at. This is what `site/charging.mjs`
  already reads when `CHARGE_ONLINE` is set.
- **Cost.** No Worker requests. The relay's own traffic: one reading a minute out; in, one request per open card per
  minute, one per list, one per view change while the charging category is picked.
- **Alternative on Cloudflare** (only if E-Control allows a file): a Cron Trigger (once a minute, 1,440 runs a day)
  writes one status file per 0.1-degree cell to R2, served from an R2 custom domain with `max-age=60`; reads from
  the cache and R2 are not Worker requests. Because section 7 names "als Datei", this needs the written yes even more.

## Matching to the OSM charging stations

`scripts/charging.py` writes every `amenity=charging_station` in Austria from OSM to `site/data/at/laden.json` (7,151
stations, 653 KB, 166 KB gzipped, loaded only when a charger card or the list opens): position (as the blips have it), name, operator, address (`addr:*`, else
Wien Energie's `object:*` tags), points (capacity), plugs with kW, EVSE ids, OSM id, and a flag for private and
bike-only ones (the planner skips them). E-Control gives status per EVSE id, so the EVSE id is the key:

- 1,235 OSM stations in Austria carry `ref:EU:EVSE` themselves.
- In Wien, Stadt Wien's list adds Wien Energie's ids: each goes to the nearest OSM charger within 50 m that is Wien
  Energie's or names no operator. **634 of 1,117 records matched (57 %); of the 493 street chargers (`AT*VNA`) 418
  (85 %)** (scripts/charging.py prints this on every build). Most unmatched records are `AT*VIE` chargers in garages
  and housing estates that OSM does not have (e.g. "Buwog Nordbahnhof II", "APCOA Welthandelsplatz").
- Counted the other way, in the committed `laden.json` (Wien's bounding box, public chargers the planner lists):
  **554 of 833 (67 %) carry an EVSE id; of Wien Energie's 636, 522 (82 %)**. All Austria: 1,717 of 5,938 (29 %),
  only from `ref:EU:EVSE` outside Wien. This is a proxy measured against Stadt Wien's list, not against live data.
- Hohenbergstraße 58: OSM node 7293443954 (Wien Energie, capacity 2, `socket:type2=2`, 11 kW) gets
  `AT*VNA*E1120570008`, 3 m apart. Stadt Wien has one record there, so the two points are one EVSE id at station level;
  whether E-Control's per-point ids extend it (`...0008*1`) is not known without a key. The client takes an id and
  every id that starts with it plus `*`.
- Not measurable without a key: how many of these ids E-Control actually returns, and the match rate outside Wien.
  Elsewhere the relay would match by operator and position within 50 m, as here.

## What the page does

- **Charger card** (`site/charging.mjs`, loaded only when a charger's card opens or the list is used): per plug and
  power the points ("Typ 2, 11 kW, 2 Ladepunkte"), operator and address from OSM. With live status: "1 von 2 frei"
  large, per plug "x von y frei", occupied and out of order counted, "Stand 14:32", price if given, "Datenquelle:
  E-Control"; asked again every 60 s while the card is open, never while the page is hidden. A reading older than 15
  minutes counts as unknown ("Stand von 13:58, zu alt"). Without live status: "Stand unbekannt" and why.
- **Blips**: with live status and the charging category picked in the legend, a small dot on the blip from zoom 14
  (free green, occupied amber, out of order red, unknown a grey ring), asked for the view at most once a minute.
  Without it, no dot (every one would say
  unknown).
- **Route planner** (car): "Freie Ladestation in der Nähe" near me, at the destination or on the way (detour worked
  out from the distance to the route line, no route request per candidate), filters for minimum power and plug, one
  tap routes there (`/api/route` only on that tap). Without live status the list is by distance and says that the
  status is unknown.
- **Navigation**: the same list from a button at the bottom; a charger can become a stop (the destination is kept and
  becomes the next goal when you arrive at the charger) or the new destination. The goal changes only once the
  route to the charger is there; without one the drive goes on to the old goal ("keine Route gefunden"). The kept
  destination is in the link (`weiter`, `wn`), so a reload on the way keeps it; it is dropped when the drive ends by
  hand, when another goal is set or when a drive starts that does not go to a charger. With live status the chosen
  charger is asked again every 60 s on the way (only that one); if it has no free point any more, a plain warning
  offers the next free one.
