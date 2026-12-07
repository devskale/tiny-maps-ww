# Charging stations: live status

A driver in Vienna asked for live availability at the charging stations ("2 von 2 frei"), and the route planner should
make it easy to reach a free one. Design: Bogen file "tiny vienna" (szjbxk3gj6), page "Ladestationen".

**Short answer (checked 2026-12-05):** there is no open source of live charger status in Austria that a free public
website may read without registering. The one source with live status per charge point and the ad-hoc price is
E-Control's Ladestellenverzeichnis. Its API is free, but it needs a key, a usage contract and reporting, and its terms
forbid passing the data on "als Datei oder ... als Webservice". What works without it: the charger card from
OpenStreetMap (plugs, power, points, operator, address), "Stand unbekannt" said plainly, and the "free charger
nearby" list in the route planner and during navigation, sorted by distance.

**Built 2026-12-07:** the owner registered and has a key. The live part is built: the relay `relay/charge.mjs`
(unit `relay/charge-relay.service`, public name `charge.nenaj.at`) reads E-Control with the key and hands each map
only what it shows; `site/charging.mjs` shows the status, the ad-hoc price, E-Control's logo, "Datenquelle: E-Control"
and their disclaimers. The address is `CHARGE_ONLINE` in `chargeBase()` in `site/app.js`. Not yet live: the relay
waits for the steps in "Going live" below (key on the VPS, unit, tunnel, probe, the mail to E-Control); until the
relay answers, the card says "Die Live-Daten sind gerade nicht erreichbar." and asks again after a minute at most.

## Sources

| Source | What | Format | Licence, terms | Key or registration | CORS (`Origin: https://maps.nenaj.at`) | Live status | Price |
|---|---|---|---|---|---|---|---|
| **E-Control Ladestellenverzeichnis API**, `https://api.e-control.at/charge/1.0` (docs: Swagger UI behind a login, `swagger-ui.html?urls.primaryName=public-api`; `swagger.json`, `openapi.json`, `v2/api-docs`, `v3/api-docs` answer 401 without a key, checked 2026-12-07) | every public charge point in Austria (about 39,000 points), reported by the operators under the Ladepunkt-Daten-VO (BGBl. II 257/2024, AFIR 2023/1804) | JSON; DATEX II v3.2 for the national access point | usage contract ("Nutzungsbedingungen für die 3. Nutzer-Schnittstelle"), not an open licence; free of charge | **yes**: an API key in the header `apikey`, checked against the registered domains by the `Referer` header (their registration page: "Bei jedem Request wird ein API-Key als Apikey Header mitgesendet und mit der Domain des Referer Header abgeglichen") | unauthenticated GET: 401, no `Access-Control-Allow-Origin` (checked); preflight answers `*` (seen by the research run, not repeated) | **yes**, per charge point (`status`): AVAILABLE, CHARGING, BLOCKED, RESERVED, INOPERATIVE, OUTOFORDER, UNKNOWN (from E-Control's own map ladestellen.at, which reads `/search?latitude=&longitude=` with `points[]`) | yes, the ad-hoc price per point: `priceCentKwh`, `priceCentMin`, `startFeeCent`, `blockingFeeCentMin`, `freeOfCharge` (same source) |
| **Austrian national access point**, [mobilitydata.gv.at: Ladestellenverzeichnis der E-Control](https://www.mobilitydata.gv.at/daten/ladestellenverzeichnis-der-e-control-nationales-ladepunkteregister) | an entry that points to the same E-Control API ("status of all sites, stations and charging points") | DATEX II v3.2 XML | "Nutzungsvertrag mit kostenloser Nutzung" | the same E-Control registration | the same API | same | same |
| NAP: ÖAMTC ePower | charge points with status every 10 minutes | JSON, OAuth2 | licence with a yearly fee (SLA) | contract | not tried | yes | yes |
| **Stadt Wien, "Elektroladestationen Standorte Wien"** (data.gv.at), WFS `ogdwien:ELADESTELLEOGD` | Wien Energie's 1,117 charging stations in Wien (624 `AT*VIE`, mostly garages and housing estates; 493 `AT*VNA`, the street chargers) | GeoJSON, 488 KB | CC BY 4.0, "Datenquelle: Stadt Wien - data.wien.gv.at" | none | `access-control-allow-origin: *` | **no**: location, address, EVSE id, operator only | no |
| OpenChargeMap API | community map of chargers | JSON | CC BY 4.0 for community data, imported data under its source's licence | **yes**, an account and key since 2021 (403 without, checked) | echoes the origin | community "status", not live from the charger | sometimes, as text |
| Wien Energie (Tanke app) | live status in its own app | none public | | | | not public | |
| chargeprice, Plugsurfing and other apps | | | no open licence | | | | |

### E-Control: the terms that matter (saved text, sections 3 to 8)

(Read again on 2026-12-07 in the registration app, admin.ladestellen.at, "Nutzungsbedingungen für die 3.
Nutzer-Schnittstelle (API)". Its attachment "Beilage – Logo der E-Control" links to E-Control's press pictures,
section "E-Control Logos": the logo without claim from there is `site/e-control.png`, 228 by 61 pixels.)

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
- Section 2 names what the "Nutzer-Service" may do: E-Control's own map "lässt ... die Ladestellen zu einem eingegebenen
  Standort sowie deren Ladepunkte und weitere Informationen anzeigen", and the API lets a user use "die
  Funktionalitäten und die gespeicherten Informationen unabhängig von der GUI". Their liability text in 3 e speaks of
  "die Dateneingaben der angegebenen Standorte". So showing E-Control's stations where they are, with name, operator
  and address as given, is the permitted use; nothing in sections 2 to 8 singles out positions. What section 7 forbids
  is passing the collected data on ("als Datei", "als Webservice"). Hence (checked 2026-12-07, for the matching by
  position below): the relay hands a station's position, name, operator and address only per view, card or list, only
  to our two pages, and only the fields the page shows or needs for the matching; the matching runs in the page at
  runtime; nothing of E-Control's (ids, positions, names) is ever written into a file of ours, `laden.json` included.

### What the owner did, and what is left

1. Planned first: ask support@ladestellen.at in writing whether the relay below is fine (section 7). Done instead:
   registered at https://admin.ladestellen.at/#/api/registrieren and accepted the terms; the key came by e-mail
   (before 2026-12-07). The go-live mail below describes the relay openly and asks E-Control to object if it does
   not fit their terms.
2. The key goes only on the VPS: `/etc/charge/econtrol.key`, root, mode 600, handed to the relay as a systemd
   credential. Never in the repository, the page, an environment variable or a log.
3. Left: the steps in "Going live", the mail, and every quarter the visit numbers.

## Shared reading (built 2026-12-07)

One reading for everyone, as for the aircraft (`relay/air.mjs`, docs/aircraft.md), and **not** through the Cloudflare
Worker (its 100,000 requests a day are shared and nearly used on busy days):

```
E-Control API  <-- search around a point, key on the relay --  relay/charge.mjs  <-- per open card / list / view --  site/charging.mjs
                   (header apikey, Referer maps.nenaj.at)      (VPS, 127.0.0.1:8791,  at most once a minute each,      (browser)
                   at most 1,500 an hour, one at a time        charge.nenaj.at)        CORS: our two pages only
```

- **Reading.** `GET /search?latitude=&longitude=` (the call E-Control's own map makes: the nearest stations with
  their `points`) over a grid on Austria (cells of 0.1 by 0.15 degrees, about 11 km). A cell a map looks at (asked
  for in the last three minutes) is read again once a minute, the rest once every 30 minutes, a cell without a
  station every six hours. A cell whose answer was cut off (as many stations as the search ever gives, all closer than
  the cell's corners) is split in four, down to three levels. One request at a time, at most `CHARGE_PER_HOUR`
  (1,500) an hour and never more than 2,400 whatever it is told (E-Control: 2,500 an hour, 30 concurrent for all
  users). The key refused (401, 403): a pause of 15 minutes; 429 or 503: 5 minutes. Should the documentation behind
  the login have a call for all of Austria, `CHARGE_BULK=<path>` reads that once a minute instead (60 an hour).
- **Kept.** Every point in memory (EVSE id, position, record, time read) and every 5 minutes in
  `/var/lib/charge/state.json` (points under an hour old and the cells' split), so a restart is not an hour of
  sweeping.
- **Handing out.** `GET /charge?bbox=w,s,e,n` (at most 0.2 by 0.2 degrees) or
  `GET /charge?evse=AT*VNA*E1120570008,...&at=16.3156,48.1767` (at most 30 ids; `at` names where they are, so a
  station not read yet is read next): `{"t": <the oldest reading used, unix s, or null>, "wait": 1 (a newer reading
  of a cell asked for is coming), "s": {"<EVSE id>": {"p": [["type2", 11, "AVAILABLE"]], "ct": 49, "cm": 5, "cs": 100,
  "cb": 10, "free": false}}}`. Per point its plug(s) (`ccs+chademo` for a point with two), power and status as
  E-Control gave it, and the ad-hoc price in cent per kWh (`ct`), per minute (`cm`), start fee (`cs`) and blocking fee
  per minute (`cb`), unchanged. An id takes the points whose id starts with it and `*` ("...0008*1"). `Cache-Control:
  max-age=30` (5 while a reading of a cell asked for is coming). Answered only with an `Origin` of maps.nenaj.at or world.nenaj.at (403 otherwise; CORS for those two),
  at most 6 a second and 40 a minute per address (`CF-Connecting-IP` behind the tunnel). `GET /health`: counts only
  (key present, reads, failures, last status, requests this hour, points, cells, stations and how many of them have a
  name, an operator, an address, an id of E-Control's), no data.
- **By position (since 2026-12-07, opt-in, `near=1`).** `GET /charge?bbox=...&near=1` and
  `GET /charge?evse=...&at=lon,lat;...&near=1` (now also `at=` alone, at most 30 places: the points within 60 m of
  each) answer as above plus `"st": [[lon, lat, "name", "operator", "address", ["<EVSE id>", ...]], ...]`: one entry
  per E-Control station and place (points of one station more than about 10 m apart are two entries), each field as
  E-Control gave it ("" when it gives none): `label`, `operatorName` (else `owner`), `street, postCode city`, the fields
  E-Control's own map shows. Without `near=1` every answer is exactly what it was, so an older page and a newer relay,
  or a newer page and an older relay (it answers `at=` alone with 400: the page then says nothing is reported for that
  station and does not count the relay as down), work in either order. The state file keeps each point's station key
  as a fifth field and the stations' fields beside the points (still `v: 1`; an older relay ignores both).
- **The key.** From `$CREDENTIALS_DIRECTORY/econtrol.key` (systemd `LoadCredential=`), sent only as the header
  `apikey`, never in a URL; anything printed passes through a filter that cuts it out (checked with a made-up error
  page that repeats the key).
- **`--probe [path ...]`** One request each (default the search at Stephansplatz) and only the answer's structure:
  status, rate-limit headers, the keys and types (optional fields of 200 records merged), counts (stations, points
  with an EVSE id, with a position, statuses, plugs, prices) and two records as given (arrays cut to three, ids kept).
  For adjusting the parser (`stationsOf`, `pointOf` in `relay/charge.mjs`) or `CHARGE_SEARCH` once the real answer is
  seen. The parser already reads several forms: a list of stations or an object holding one, positions as
  `{latitude, longitude}`, `{lat, lng}`, GeoJSON or `[lon, lat]`, `status` as a string or an object, connectors as
  `{key, consumerName}` or strings. It also counts how many stations come with an id, a name, an operator and an
  address (`station fields:`); the names come from E-Control's own map (ladestellen.at reads `label`,
  `operatorName`, `owner`, `street`, `postCode`, `city`), not yet from a real answer of the API, so the first probe
  after this change says whether they are there.
- **Tested** in `scripts/test_charge.mjs` against `scripts/fake_econtrol.mjs`, a made-up E-Control on this computer
  (Vienna's chargers from `laden.json`, invented statuses, the 50 nearest per search, apikey and Referer checked): the
  parser, cells read within the budget and split, view and id answers, Origin and limits, health without data, the
  key in no log line and no state file, the pause after 401, a restart from the state file, `--probe`; and the matching
  by position (below): `near=1` answers, the old answers unchanged without it, the page's own questions against a relay
  with and without `near=1`, and the coverage count. The fake makes up, besides Vienna's chargers with an EVSE id, a
  station 5 to 35 m off for most chargers without one (an invented operator id `AT*FAK`, the operator spelled
  otherwise), two of them where OSM has one, another operator's station 12 m beside chargers with their own ids
  (`AT*TSL`), and 40 stations OSM does not have. In the browser
  (local server with `CHARGE_API` and `CHARGE_KEY_FILE`, see below): "2 von 2 frei" and the price on Hohenbergstraße
  58's card in German and English, the list with free stations first, the dots in view, and with the relay blocked
  "Die Live-Daten sind gerade nicht erreichbar." without a page error.
- **Cost.** No Worker requests. Out: at most 1,500 requests an hour to E-Control. In: one request per open card per
  minute, one or two per list, one per view (the view and a quarter around it, asked again only after a minute or
  when the map leaves it) while the charging category is picked.
- **On your own computer.** `local/serve.mjs` runs the same relay under `/ev` only when `CHARGE_KEY_FILE` names a key
  file (a key of your own, `CHARGE_REFERER` for its domain); to try it without one:
  `deno run --allow-net=127.0.0.1 --allow-read scripts/fake_econtrol.mjs 8799`, then
  `CHARGE_API=http://127.0.0.1:8799 CHARGE_KEY_FILE=<a file holding fake-key-not-a-real-one> deno run -A local/serve.mjs`.
- **Alternative on Cloudflare** (only if E-Control allows a file): a Cron Trigger (once a minute, 1,440 runs a day)
  writes one status file per 0.1-degree cell to R2, served from an R2 custom domain with `max-age=60`; reads from
  the cache and R2 are not Worker requests. Because section 7 names "als Datei", this needs the written yes even more.

## Going live (on the VPS, beside the aircraft and train relays)

1. User, folders and the key's rights (the key itself is already in `/etc/charge/econtrol.key`):

   ```
   sudo useradd --system --no-create-home --shell /usr/sbin/nologin charge
   sudo chown root:root /etc/charge /etc/charge/econtrol.key && sudo chmod 700 /etc/charge && sudo chmod 600 /etc/charge/econtrol.key
   sudo install -d -m 755 /opt/charge/relay
   sudo install -m 644 relay/charge.mjs /opt/charge/relay/charge.mjs
   sudo install -m 644 relay/charge-relay.service /etc/systemd/system/charge-relay.service
   ```

   (`charge.mjs` imports nothing else. The unit runs as `charge` with `LoadCredential=econtrol.key:/etc/charge/econtrol.key`,
   `StateDirectory=charge`, Deno limited to `api.e-control.at` and `127.0.0.1:8791`, `ProtectSystem=strict` and the
   rest of the hardening; the deno path `/usr/local/bin/deno` as in the other relays' units.)
2. Probe once, before the relay runs (one request, prints only the structure; the key comes as a credential):

   ```
   sudo systemd-run --pipe --wait --quiet -p User=charge -p Group=charge \
     -p LoadCredential=econtrol.key:/etc/charge/econtrol.key -p ProtectSystem=strict -p ProtectHome=yes \
     -p PrivateTmp=yes -p NoNewPrivileges=yes \
     /usr/local/bin/deno run --no-prompt --allow-net=api.e-control.at --allow-env \
     --allow-read=/opt/charge,/run/credentials /opt/charge/relay/charge.mjs --probe
   ```

   It says first the key's length and whether it has the form of a UUID (a hint only: E-Control's own apps use
   such keys, 8-4-4-4-12 hex digits, a user key may differ; never the key itself), then per request `KEY ACCEPTED` or
   `KEY REFUSED: E-Control answered 401. Its text: ...` (their error text, the key cut out), and at the end one line
   with the verdict; exit code 0 accepted, 3 refused, 2 no verdict. Refused: check that the file holds exactly the
   key from the e-mail or "Mein Account", and that maps.nenaj.at is among the key's domains (the Referer sent).
   Another call: add its path, e.g. `--probe "/search?latitude=47.0707&longitude=15.4395"`. If `parsed:` says 0
   points with an EVSE id or no positions, the structure above shows which names to add to the parser.
3. Start and check:

   ```
   sudo systemctl daemon-reload && sudo systemctl enable --now charge-relay
   curl -s 127.0.0.1:8791/health          # after a minute: key true, reads > 0, lastStatus 200, points > 0
   curl -s -H 'Origin: https://maps.nenaj.at' '127.0.0.1:8791/charge?bbox=16.30,48.17,16.33,48.19' | head -c 300
   journalctl -u charge-relay -n 20       # no key, no URL with one: only "E-Control answered 401" and the like
   ```
4. The public name, the smallest change: in the Cloudflare Tunnel that serves `air.nenaj.at` and `rail.nenaj.at`, one
   more ingress rule before the catch-all (`/etc/cloudflared/config.yml` or the dashboard's Public Hostname):

   ```
     - hostname: charge.nenaj.at
       service: http://127.0.0.1:8791
   ```

   then `cloudflared tunnel route dns <tunnel> charge.nenaj.at` and `sudo systemctl restart cloudflared`. Check:
   `curl -s https://charge.nenaj.at/health`. (A path on `air.nenaj.at` would need a path rule in the tunnel and
   a second service behind one name; a host of its own is what the train relay has too.)
5. Send the go-live mail below (section 3 a: "zeitgerecht", so before or on the day).
6. Deploy the site: the pages' connect-src already names `https://charge.nenaj.at` and `CHARGE_ONLINE` is set. Then
   on maps.nenaj.at, a charger in Vienna with an EVSE id (Hohenbergstraße 58) shows "x von y frei".
7. Every quarter: unique visits and unique visitors to support@ladestellen.at (section 3 g); any shutdown, even a
   temporary one, too (3 f).

### Update (2026-12-07): stations by position

The relay change is backwards compatible (without `near=1` every answer is as before), so the relay can go first,
the site after, or the other way round. On the VPS:

```
sudo install -m 644 relay/charge.mjs /opt/charge/relay/charge.mjs
sudo systemctl restart charge-relay
curl -s 127.0.0.1:8791/health          # after a few minutes: stations > 0; named, withOperator, withAddress say
                                       # which station fields E-Control gives (0 everywhere: run --probe, adjust metaOf)
curl -s -H 'Origin: https://maps.nenaj.at' '127.0.0.1:8791/charge?bbox=16.36,48.20,16.38,48.21&near=1' | head -c 400
```

(The state file written by the old relay is read as before; the stations' names come back with the next reading of
each cell, within half an hour.)

The real coverage needs no deploy for the numbers: `scripts/charge_coverage.mjs` also reads the state file of the
relay running now (its points have a position but no station names, so it matches by position alone; the sample of
30 then shows only our side and E-Control's EVSE ids). With the new relay running for an hour the sample has
E-Control's names, operators and addresses to compare. The script imports `site/charging.mjs`, so it runs in the
repository on the PC, with a copy of the state file in a private temporary folder that is deleted afterwards (it is
E-Control's data: never into the repository):

```
d=$(mktemp -d) && ssh <vps> sudo cat /var/lib/charge/state.json > "$d/state.json"
deno run --allow-read scripts/charge_coverage.mjs "$d/state.json"
rm "$d/state.json" && rmdir "$d"
```

## Go-live mail to support@ladestellen.at (draft, not sent)

```
An: support@ladestellen.at
Betreff: Produktivsetzung Nutzer-Service tiny maps (maps.nenaj.at), API des Ladestellenverzeichnisses

Sehr geehrte Damen und Herren,

gemäß Punkt 3 a) und b) der Nutzungsbedingungen für die 3. Nutzer-Schnittstelle (API) des E-Control
Ladestellenverzeichnisses teile ich mit, dass mein Nutzer-Service am [DATUM] produktiv geht.

Was: tiny maps, eine freie, werbefreie Open-Source-Karte von Wien und Österreich
(Quellcode: https://github.com/marselnenaj/tiny-maps). Bei öffentlichen Ladestationen zeigt sie, wie viele
Ladepunkte gerade frei sind, und den Preis bei Direktzahlung; der Routenplaner schlägt freie Ladestationen in
der Nähe vor.

Wo: [URL, z. B. https://maps.nenaj.at/wien], ebenso https://world.nenaj.at. Die Abfragen an die API kommen
von meinem eigenen Server (charge.nenaj.at, IP [IP-ADRESSE DES VPS]).

Wie: Der API-Key liegt nur auf diesem Server, nie im Browser. Der Server fragt die API gesammelt für alle
Besucher ab (höchstens 1.500 Abfragen pro Stunde, jeweils eine zur gleichen Zeit) und gibt jedem Besucher nur
die Ladestellen und Ladepunkte der geöffneten Station, der Liste oder des Kartenausschnitts weiter (Lage,
Bezeichnung, Betreiber, Adresse, Status und Preis, so wie die API sie liefert), und nur an meine eigenen
Kartenseiten. Die Karte ordnet die Ladestellen über ihre Lage den Ladestationen aus OpenStreetMap zu und zeigt
Ladestellen, die dort fehlen, mit "Datenquelle: E-Control" als eigene Punkte. Die Daten werden nicht verändert,
nicht in Dateien übernommen und nicht als Datei oder Webservice an Dritte weitergegeben.
Neben den Daten stehen das E-Control-Logo als Bild-Link auf www.e-control.at, "Datenquelle: E-Control", Ihr
Haftungsausschluss im Wortlaut und ein Haftungs- und Gewährleistungsausschluss für Störungen. Keine Werbung,
keine Kosten für Besucher.

Zugriffszahlen: Die Unique Visits und Unique Visitors melde ich quartalsweise. Ich würde sie aus Cloudflare
Web Analytics nehmen (cookielos); falls Sie eine andere Form brauchen, sagen Sie es mir bitte.

Sollte diese Nutzung aus Ihrer Sicht nicht den Nutzungsbedingungen entsprechen, bitte ich um eine kurze
Nachricht; ich passe sie dann an oder schalte die Anzeige ab.

Mit freundlichen Grüßen
Marsel Nenaj
[Anschrift und Telefon wie bei der Registrierung]
```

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
- By EVSE id alone, at most 1,771 of the 7,151 stations (25 %) can ever get a status: about three quarters of the
  map's chargers never did. Hence the matching by position below. E-Control's ids are **not** taken into
  `laden.json` (a public file: section 7's "als Datei"); the matching runs in the page, per view.

### Matching by position (built 2026-12-07)

The page asks with `near=1` (card, list, the chosen charger on the way: `evse=` with the station's ids, where they
are in `at=`, also for stations without ids; the view: `bbox=`), gets E-Control's stations around them with position,
name, operator and address, and matches them to its own in `makeMatcher` (`site/charging.mjs`):

- A point whose EVSE id one of our stations carries (or a station-level id it starts with, `...0008` for
  `...0008*1`) belongs to that station, as before.
- Every other E-Control station (its points at one place) goes to the **nearest** of our stations within **40 m**;
  **50 m** when the operator or name agrees (word by word, ignoring GmbH, Energie, Ladestation and the like; an
  agreeing one also counts 15 m nearer); **25 m** when both name an operator and they disagree. A station of ours
  whose own EVSE ids name another operator (`AT*VNA` against `AT*SMA`) is never taken; one that already holds points
  of the same E-Control station by id counts 30 m nearer; bike-only ones are skipped, private ones count 10 m
  farther.
- So an E-Control point belongs to **one** station of ours at most. Several E-Control stations at one site (OSM maps
  one) add up on it; of several of ours at one E-Control station (OSM maps each column) the nearest gets it, the
  others stay "Stand unbekannt" rather than show a status twice. The result does not depend on which question
  brought the station: the page holds all of `laden.json`.
- The card of a station matched by position names the E-Control station(s) it got the status from in its details,
  as E-Control names them (a header over each station's points: label and street, operator, distance), so a wrong
  match is easy to see and report.
- **E-Control's stations that none of ours matches** get a charger blip of their own (layer `ev-only`, from zoom 12,
  only where the map shows chargers: the charging kind picked, or charger blips drawn in the view), with their dot.
  Tapped, a panel like the card: E-Control's name, "Ladestation, operator", status, plugs, price, address, E-Control's
  logo, "Datenquelle: E-Control" (always, as the station itself is their data) and the disclaimers, and "Hinfahren".
  They come only from what the relay answered for a view, card or list (nothing kept in a file). The map's own card
  belongs to `app.js`, so this is a panel of `charging.mjs`; opening another card closes it.

**Coverage.** `scripts/charge_coverage.mjs <state.json>` counts, with the same matcher, the share of our public
stations with a live status by EVSE id only and with the matching by position, for Austria and Vienna (bounding
box), the E-Control stations none of ours matches, and prints 30 matches by position (ours beside E-Control's) to
check by eye. It reads the relay's state file, which is E-Control's data: run it where the file is or on a copy in a
temporary folder, never in the repository, and delete the copy afterwards. On the fake (Vienna's box, made-up
stations, so only a check of the code, not a real rate): by id 553 of 833 public stations, with position 774. The
real numbers need the new relay on the VPS for an hour (see "Update (2026-12-07)" under "Going live").

## What the page does

- **Charger card** (`site/charging.mjs`, loaded only when a charger's card opens or the list is used; redesigned
  2026-12-07 because it was overloaded, design in Bogen "tiny vienna", page "Ladestationen", section "Ladekarte neu
  (2026-12-07)": phone states and the desktop card). One loud line in the status colour: "3 von 5 frei", "Alle
  besetzt" (yellow), "außer Betrieb" (red) or "Kein Live-Status" (grey, with why below: the operator reports nothing,
  "Stand von 13:58, zu alt.", "Die Live-Daten sind gerade nicht erreichbar.", or no live data here). Below it one short
  row per plug and power: a pictogram (Type 2, CCS, CHAdeMO, other), the plug, kW, and "x von y frei" (of the points
  with a status; UNKNOWN or missing is not occupied), "außer Betrieb", or the number of points from OSM without live
  status. One price line, shortened but every digit as E-Control gives it ("0,525 €/kWh · Blockiergebühr 0,10
  €/min", a free point's price first). Operator and address small. The rest is folded into **Details** (stays open
  across the minute's refresh; since 2026-12-07 evening redesigned, Bogen section "Details neu (2026-12-07)"): every
  point as a small tile (its number, the last part of its EVSE id when that is short and unique, else 1, 2, 3; a
  status dot with the map's marks plus a clock for reserved and a dashed ring for unknown; plug, kW and the status in
  words), grouped per E-Control station when there are several at the site or the station was matched by position
  (E-Control's name and street, operator and how far off), more than 14 points folded to 12 with "Alle 24 anzeigen";
  a tapped tile shows its whole EVSE id with "Kennung kopieren" (tile, fold and tap all kept across the refresh).
  Then "Preise bei Direktzahlung": one small table per price exactly as E-Control gives it (pro kWh, pro Minute,
  Startgebühr, Blockiergebühr pro Minute; every digit, only formatted as euro), headed by the plugs it is for when
  prices differ (and the points' numbers when two prices share a plug). E-Control's API as the relay passes it has
  no payment or authentication modes and no "per minute after N minutes", so the card shows none. Then the key to
  the map's dots and our outage disclaimer ("Ohne Gewähr: ...", section 3 h only asks for it on the website). Then E-Control's quiet
  footer: the logo (small, still an image link to www.e-control.at), "Stand 14:32 · Datenquelle: E-Control" and their
  liability text word for word, set small but **not** folded: 3 e asks for it "gut sichtbar beim Nutzer-Service bzw.
  beim Quellen-Hinweis". The list and the warning on the way keep the full source with both disclaimers. Asked again
  every 60 s while the card is open, never while the page is hidden; a station the relay has not read yet ("wait")
  shows "Stand wird geladen" and is asked again in 15 s, four times at most. A reading older than 15 minutes counts as
  unknown. The relay down: nothing is asked for a minute.
- **Blips** (since 2026-12-07, after a few hours of rings round the blip that read worse than the old dot): a solid
  dot at the charger blip's top right corner, just past its pictogram, 14 px across at the blip's full size (about
  9 to 11 px on a phone, as it scales with the blip) with a dark outline, so it reads on any map colour and never runs
  into the green plug. Green with a tick, at least one point free; yellow with a short bar, all with a status
  occupied; red with a cross, out of order; no dot, no live status. Colour and the inner mark both carry it
  (colour-blind safe); the card has a key ("Auf der Karte:" with the three dots). Only on charger blips the map
  actually draws (blips hide each other where they crowd; `queryRenderedFeatures` on the `pois-*` layers, 350 ms after
  a move), from whatever zoom they show (a symbol layer `ev-dot` with the blips' own size). The statuses come from
  everything already read (the view, a card, a list; a point read more than 15 minutes ago no longer counts). The view
  itself is asked for as before, the view and a quarter around it (at most 0.19 degrees a side), at most once a minute
  or when the map leaves it, from zoom 12 and with `near=1`, while the charging category is picked; while the relay is
  still reading cells of the view, again every 15 s for a minute and a half. With all kinds shown nothing more is
  asked: once the charging part of the page is loaded (a charger's card or the list was opened), the blips it has
  statuses for get their dots. While dots show, the map's credits line has "Datenquelle: E-Control".
- **Route planner** (car): "Freie Ladestation in der Nähe" near me, at the destination or on the way (detour worked
  out from the distance to the route line, no route request per candidate), filters for minimum power and plug, one
  tap routes there (`/api/route` only on that tap). With live status only the stations with a free point now (the
  nearest or least detour first; none free: the three nearest, said so), each with "x von y frei" and the ad-hoc
  price of a point that fits the filter, and E-Control's logo, source and disclaimers below the list. Without live
  status the list is by distance and says that the status is unknown.
- **Navigation**: the same list from a button at the bottom; a charger can become a stop (the destination is kept and
  becomes the next goal when you arrive at the charger) or the new destination. The goal changes only once the
  route to the charger is there; without one the drive goes on to the old goal ("keine Route gefunden"). The kept
  destination is in the link (`weiter`, `wn`), so a reload on the way keeps it; it is dropped when the drive ends by
  hand, when another goal is set or when a drive starts that does not go to a charger. With live status the chosen
  charger is asked again every 60 s on the way (only that one); if it has no free point any more (at least one point with a status, none free), a plain warning with E-Control's logo, source and disclaimers
  offers the next free one.
