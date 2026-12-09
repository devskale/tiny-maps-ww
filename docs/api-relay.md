# The API relay: api.nenaj.at

The maps' questions to the open services (routes, the address search, the address at a point, departures, Öffi
trips, the live times, disruptions, bikes, roadworks, a vehicle's next stop) go through `worker.js`'s `/api/`. On
Cloudflare's free plan every one of them counts against the 100,000 Worker requests a day the whole account shares,
which got tight on busy days. So the same `worker.js` also runs on my own server, as `api.nenaj.at`, and the maps
ask it first:

```
 the page (site/app.js apiFetch)
   1. https://api.nenaj.at/api/...   Cloudflare (cache rule) -> tunnel "maps-planes" -> 127.0.0.1:8796 relay/api.mjs
   2. /api/... on maps.nenaj.at      the Cloudflare Worker (worker.js), as before
                                      both: worker.js -> Wiener Linien, FOSSGIS (routing, Valhalla), Photon,
                                            Nominatim, nextbike, Stadt Wien
```

- `relay/api.mjs` (Deno) imports `worker.js` unchanged and gives it what Cloudflare gives it: `caches.default`,
  `ctx.waitUntil`, `env` (`LIVE_EVERY`, `LIVE_FRESH` and `API_GATE=relay`: `worker.js` has no keys or other bindings
  for `/api/`; `wrangler.jsonc` has `ASSETS`, these two vars and `API_RELAY`, and no secrets), `request.cf.country` (from `CF-IPCountry`, not
  used by `/api/`), and a request as from the map itself (`maps.localhost`: `worker.js`'s own origin checks pass. Not
  `world.localhost` for world.nenaj.at, which `worker.js` would scope to the world by its host: one address must be one
  answer whichever page asks, since Cloudflare's cache keeps one copy; the world's pages say `scope=world` themselves).
- `site/app.js` `apiFetch()` chooses where each question goes. Every `/api/` call of the page goes through it.
- The Worker's `/api/` is the fallback, and since 2026-12-07 it hands every question on to the relay itself
  (`worker.js` `viaRelay`, `API_RELAY` in `wrangler.jsonc`), so the relay's caps per service hold for every visitor,
  whichever way they came. The Worker asks the services itself only while the relay cannot be reached, then wide
  apart and never Nominatim (docs/upstream-limits.md). Nothing changes for the pages and files.

## Where a question goes (site/app.js apiFetch)

- **Online** (any `*.nenaj.at` page): `https://api.nenaj.at` first.
  - No connection at all (the server or the tunnel down, a CORS failure): the Worker answers, and for **three
    minutes** every question goes to the Worker first.
  - No answer within 4 seconds (12 for `route` and `trip`, which may wait for the routing servers' one-a-second
    turn), a server error (5xx), a refusal of the page (403) or an interface the relay does not know (404): the
    Worker answers this question, and for three minutes **that interface** goes to the Worker first. A slow or
    failing service (or one blocking the server's address) moves only its own interfaces, not the rest: the Worker's
    quota is what this is for.
  - A refusal of this visitor (429 `{"error":"busy"}`, 400 bad input) is passed on as it is: the Worker would give
    the same answer, and asking it again would only get round the limit.
  - While the Worker comes first: when it answers 429 or 503 (Cloudflare's daily limit, error 1027, or a rate
    limiting rule of the zone, 1015) or does not answer, the relay is asked after all; when that works, the relay
    comes first again at once. Only when both fail does the page show its note that search, routes and live data are
    paused (as before).
- **In the apps** (branch `ios-app`): the page carries `data-api="/__up/api.nenaj.at"`, the app asks the relay with
  the website's `Origin`, and the app's own `/api/` (`worker.js` inside the page, asking the services through
  `/__up/`) is the fallback. See "The apps" below.
- **On your own computer** (`local/serve.mjs`, the desktop launcher and portable zips): by default the pages ask
  `https://api.nenaj.at` first (shared cache and shared upstream rate limits; `API_ALLOW_LOCAL=1` accepts
  `http://localhost:<port>`), and fall back to the program's own `/api/` (`worker.js`, `API_GATE=app`, never asking
  Nominatim) only when `api.nenaj.at` cannot be reached. `API=<address>` names your own relay instead, `API=off`
  (or `API_ONLINE=0`) asks the open services directly without a relay.
- A page can name the server itself with `data-api` on `<html>` (an empty value: none, only `/api/`).

The state lives in the page (per tab) and is gone with a reload.

## The relay (relay/api.mjs)

| | |
|---|---|
| Listens | `127.0.0.1:8796` (`API_PORT`, `API_HOST`) |
| Answers | `GET`/`HEAD /api/*` (every interface of `worker.js`), `OPTIONS` (CORS), `GET /health` (counts only) |
| Origins | `API_ORIGINS`: `https://maps.nenaj.at`, `https://world.nenaj.at`, `tinymaps://app`, `https://appassets.androidplatform.net`; `API_ALLOW_LOCAL=1` adds `http://localhost:<port>` and `http://127.0.0.1:<port>` (the program on your own computer). Anything else, a missing `Origin` included: 403 before any work |
| CORS | `Access-Control-Allow-Origin: *` on every answer to an allowed origin, `Access-Control-Expose-Headers: X-Live-Every, X-Live-Fresh, X-Api`. Not the origin itself: Cloudflare's cache keeps one copy per address for every page and does not vary by `Origin` (see the cache rule), so an echoed origin would break the other page |
| Limits | per visitor at most `API_PER_SEC` (10) a second and `API_PER_MIN` (300) a minute (429 `{"error":"busy"}`), then `worker.js`'s own per interface (route 30 a minute, search 40 ...). The visitor is `CF-Connecting-IP` behind the tunnel (`API_TRUST_PROXY=1`), an IPv6 address counted by its /64, and only as a pseudonym: a SHA-256 of the address with a random key that lives in memory and changes every day and at every start. The counts of a past minute are dropped within ten seconds of its end (relay and `worker.js` alike); the aircraft, train, charging and preview relays count under the same kind of pseudonym (`pseudonyms()` in each) and drop their counts the same way (the aircraft relay's hourly shares of tracks and searches once their hour is over) |
| Services | one user agent, `nenaj-maps-api/1.0 (+https://github.com/marselnenaj/tiny-maps; api.nenaj.at for maps.nenaj.at)` (it must not begin with "tiny": `data.wien.gv.at` answers those with an empty 500). Per service for everyone together a spacing and a cap: Nominatim one request a second and one at a time, FOSSGIS routing and Valhalla 0.9 s and two at a time, Photon a second and one at a time (2026-12-09), Wiener Linien eight at a time, nextbike three, Stadt Wien two; a request that would wait longer than 5 to 8 s is not sent (the interface answers 502 or 429 as on the Worker). `worker.js`'s own spacing (`slot()`: a second for FOSSGIS and Valhalla, 1.1 s for Nominatim, 0.25 s for Photon) holds here for all visitors at once, as one process runs it, not per Cloudflare isolate. The same question to a service while it is under way goes out once |
| Cache | `caches.default` in memory: every answer for as long as its `Cache-Control: max-age` says (the TTLs `worker.js` sets, table below), least recently used first out beyond `API_CACHE_MB` (128). With `API_CACHE_DIR` the answers of ten minutes and more (routes, searches, addresses at a point, roadworks) also on disk, so a restart does not ask the services again (`API_DISK_MB`, 256); off in the unit |
| Pace | `LIVE_EVERY`/`LIVE_FRESH` (120/25, as `wrangler.jsonc`): the live readings' pace told to every open map with each `/api/live2` answer. Not bound to the Worker's limit, the relay could allow a faster pace (60/20 is "Normal"); that doubles the Wiener Linien requests |
| Answers | as `worker.js` gives them, plus the CORS headers, `X-Api: relay`, `X-Content-Type-Options: nosniff`; an answer without `Cache-Control` and every error gets `Cache-Control: no-store`, so Cloudflare's cache never keeps a refusal, an empty route or a failure |
| Logs | the start, a service failing (its host and status, at most one line a minute per service and status; `worker.js`'s own line for a failed live layer once a minute per interface, without its stop numbers) and errors in `worker.js` without URLs. Never a request, an address, a search text or coordinates (checked by the test: Deno's own fetch errors name the whole URL, so they never reach the log) |
| Memory | 45 MB at the start; under the load test 140 to 180 MB RSS, heap about 30 MB. `MemoryMax=400M` |

| Interface | Cache (`max-age`, relay and Cloudflare) | Service |
|---|---|---|
| `/api/live`, `/api/live2`, `/api/fahrzeug`, `/api/departures` | 20 s | Wiener Linien real-time monitor (and the VOR departure board) |
| `/api/trip`, `/api/stoerungen`, `/api/raeder` | 60 s | Wiener Linien routing, traffic info; nextbike GBFS |
| `/api/baustellen` | 30 min | Stadt Wien WFS |
| `/api/warnungen` | 10 min | GeoSphere Austria's Warn API (docs/live-at.md) |
| `/api/pegel` | 15 min | eHYD Pegel Aktuell (gis.lfrz.gv.at) |
| `/api/feiertage` | 1 day | OpenHolidays API (AT, HR only) |
| `/api/route` | 1 h | FOSSGIS OSRM, Valhalla |
| `/api/geocode`, `/api/reverse` | 1 day | Tachyon (own geocoder via `GEOCODER_URL`), Photon / Nominatim (fallback only) |
| `/api/where` | never (`no-store, private`) | none: only on the Worker, from Cloudflare's own `request.cf` (country, city, its middle rounded to 0.1°), for the location button when the browser has no position; 404 on the relay and on your own computer, the map asks it of the Worker directly |

`/health`: `{ok, uptime, requests, answered: {2xx, 4xx, 5xx}, refused: {origin, rate, method, path}, errors, paths:
{interface: count}, cache: {entries, bytes, hits, misses, puts, evicted, disk...}, upstream: {host: {asked, shared,
failed, refused, waiting, paused}}, memory: {rssMB, heapMB}}`.

What one process for everyone means: routes that are not cached go out about one a second for all visitors
together (`SERVICES` in `relay/api.mjs`; on the Worker each isolate had its own second), and when the queue for a
service is longer than its `wait` (2.5 to 3 s for the search and the Wiener Linien, 8 s for routes) the question is
answered `busy` (429) at once; so is every question to a service that answered 429 (or 503 with `Retry-After`), for
as long as it asked (`paused` in `/health`). The page shows "busy" then and does not ask
the Worker instead (a 429 is never passed on). Should that happen often (`/health`: `refused` under the routing
hosts, `answered.4xx`), the answer is more cache, not a faster pace towards the FOSSGIS servers.

Note on `worker.js`'s per-address counts (`tooMany`): they are pruned only once more than 5,000 address-and-interface
pairs are held, and then every request walks them all. On the Worker each isolate sees few visitors; the relay sees
all of them. At 4,000 visitors in a minute asking four interfaces each that costs about 7 ms a request (load test
below), far beyond the expected traffic; if it ever matters, prune at most once a second there.

## Tests

```sh
deno run -A scripts/test_api_relay.mjs [seconds]        # the relay against made-up services + load test
deno run -A scripts/test_api_relay.mjs --compare <local server> <relay>   # against the real services, ~25 requests
node scripts/test_api_failover.mjs <playwright-core index.mjs> <local server started with API=http://127.0.0.1:R> R
```

Results of 2026-12-07 (this PC, Deno 2.9.8):

- `test_api_relay.mjs`: all 35 checks pass. The relay starts with the unit's exact permissions; 403 without or with
  a foreign `Origin` (`no-store`); preflight 204; every interface answers with CORS and its `max-age`; `live2`'s pace
  readable cross-origin; one user agent for every service; the same twelve questions again: nothing asked;
  `scope=world` searches the world and without it Austria, from any page; a failing service: 502 and one line in the
  log without the stops; three Nominatim searches at once went out 1,102
  and 1,100 ms apart; five visitors with the same live times at once: one request; 15 requests in a second from one
  address: 5 refused with `busy`; nothing of the visitors in the log.
- Load, cached answers only (made-up services, nothing asked during the run), 64 at once, from a pool of 4,000
  addresses, over 42 cached questions of five interfaces (search, routes, addresses at a point, roadworks, bikes):
  about **9,000 answers a second**, p50 7.4 ms, p99 14 ms, all 200; RSS 140 to 180 MB, heap 30 MB. With one
  interface and fewer address pairs (below `tooMany`'s 5,000) about 19,000 cached answers a second (and as many quick
  429s past the per-address limits). The load generator ran on the same machine.
- `--compare` (Worker's path = `local/serve.mjs` running `worker.js` as on Cloudflare): all 13 the same: search,
  world search, address at a point, car and walking route, bad coordinates byte for byte; trip, departures,
  disruptions, bikes, roadworks, vehicle and live times by shape (and the same size). The pace differs on purpose
  (the local program 30, the relay 120).
- `test_api_failover.mjs` in the sandboxed browser: relay up: only the relay asked; relay stopped: the Worker answers,
  and the next search goes straight to the Worker; relay back and the Worker at its limit (429, error 1027): the relay
  answers, no note, and comes first again; relay down and Worker at its limit: the note; relay held back 6 s at the search: the
  Worker answers after 4.2 s, and another interface still goes to the relay; relay 502 for the search: the Worker answers and the next search goes to the Worker
  directly; no page errors. `scripts/smoke_start.mjs`: the map starts on all nine pages.

## Going live (on the VPS, beside the aircraft, charging and train relays)

The relay needs no secret. On the VPS (vps-xxl, where the tunnel "maps-planes" serves air 8790, charge 8791 and
rail 8792):

1. User and files (from a checkout of this branch; `worker.js` and `relay/api.mjs` are all it needs):

   ```
   id api 2>/dev/null || sudo useradd --system --no-create-home --shell /usr/sbin/nologin api
   sudo install -d -m 755 /opt/api /opt/api/relay
   sudo install -m 755 /opt/air/deno /opt/api/deno
   sudo install -m 644 worker.js /opt/api/worker.js
   sudo install -m 644 relay/api.mjs /opt/api/relay/api.mjs
   sudo install -m 644 relay/api-relay.service /etc/systemd/system/api-relay.service
   ```

   (Root owns the code, the `api` user only runs it. The unit: `User=api`, `127.0.0.1:8796`, Deno's `--allow-net`
   only the seven services and its own port, `--allow-env` only its own variables, `--allow-read=/opt/api` and its
   state and cache folders, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`, `PrivateDevices`, no capabilities,
   `MemoryMax=400M`, `TasksMax=64`.)
2. Start and check:

   ```
   sudo systemctl daemon-reload && sudo systemctl enable --now api-relay
   curl -s 127.0.0.1:8796/health                                                     # ok: true
   curl -s -o /dev/null -w '%{http_code}\n' 127.0.0.1:8796/api/stoerungen            # 403 (no Origin)
   curl -s -H 'Origin: https://maps.nenaj.at' 127.0.0.1:8796/api/stoerungen | head -c 200   # {"lines":[...
   journalctl -u api-relay -n 20                                                     # "api relay on http://127.0.0.1:8796"
   systemd-analyze security api-relay | tail -1
   ```
3. The tunnel (ingress, I do this): in the tunnel "maps-planes", before the catch-all, beside air, charge and rail:

   ```
     - hostname: api.nenaj.at
       service: http://127.0.0.1:8796
   ```

   (dashboard: Zero Trust, Networks, Tunnels, maps-planes, Public Hostname: `api` . `nenaj.at`, HTTP,
   `127.0.0.1:8796`; or the same through the API like the other three.)
4. DNS (you): `api.nenaj.at` CNAME `<tunnel id>.cfargotunnel.com`, proxied (orange cloud): the same target as
   `air.nenaj.at`'s CNAME (Cloudflare, nenaj.at, DNS). With the dashboard's Public Hostname this record is created by
   itself.
5. Cache rule (you): Cloudflare, nenaj.at, Caching, Cache Rules, Create rule, "api":
   - When incoming requests match (custom filter expression):
     `(http.host eq "api.nenaj.at" and starts_with(http.request.uri.path, "/api/"))`
   - Cache eligibility: Eligible for cache.
   - Edge TTL: "Use cache-control header if present, bypass cache if not". The relay sends each interface's own
     `max-age` (20 s live times and departures, 60 s trips, disruptions and bikes, 30 min roadworks, 1 h routes, 1 day
     search and addresses) and `no-store` on everything else (refusals, errors, empty routes), so the TTLs come per
     interface from one rule.
   - Browser TTL: "Respect origin TTL". Cache key: as it is (the query string is part of it).

   If you would rather set the times in Cloudflare, like charge's "30 s" rule: one rule per group, each with "Ignore
   cache-control header and use this TTL" (Cloudflare caches only 200, 206, 301, 302, 303, 404 and 410 then):
   - `(http.host eq "api.nenaj.at" and http.request.uri.path in {"/api/live" "/api/live2" "/api/fahrzeug" "/api/departures"})` 20 s
   - `(http.host eq "api.nenaj.at" and http.request.uri.path in {"/api/trip" "/api/stoerungen" "/api/raeder"})` 1 min
   - `(http.host eq "api.nenaj.at" and http.request.uri.path eq "/api/baustellen")` 30 min
   - `(http.host eq "api.nenaj.at" and http.request.uri.path eq "/api/route")` 1 h
   - `(http.host eq "api.nenaj.at" and http.request.uri.path in {"/api/geocode" "/api/reverse"})` 1 day

   What Cloudflare's cache answers never reaches the relay: no `Origin` check, no per-address limit for those (they
   are public answers anyway, and cost nothing), and the `/health` counts miss them.
6. Check from outside:

   ```
   curl -s https://api.nenaj.at/health
   curl -s -D - -o /dev/null -H 'Origin: https://maps.nenaj.at' https://api.nenaj.at/api/stoerungen | grep -i 'cf-cache-status\|access-control\|x-api'
   ```

   (twice: the second `cf-cache-status: HIT`).
7. Deploy the site (`scripts/deploy.sh`): the pages' `connect-src` already names `https://api.nenaj.at` and
   `apiFetch` asks it. Then on maps.nenaj.at: a search, a route, a station's departures; in the browser's network
   panel they go to `api.nenaj.at`, and the Cloudflare dashboard's Worker requests drop. (Deploying before the
   relay is reachable does no harm: every tab then tries api.nenaj.at once, gets no answer, and uses the Worker for
   three minutes.)

**Keep `worker.js` the same on both.** The relay runs the copy in `/opt/api/worker.js`: after a change to `worker.js`
that touches `/api/`, copy it there too and `sudo systemctl restart api-relay` (a restart empties the cache unless
`API_CACHE_DIR` is set).

**Turning it off**: `sudo systemctl stop api-relay` (every open map moves to the Worker within seconds and stays
there; nothing else to do), or `const API_ONLINE = ""` in `site/app.js` and a deploy for good.

**Watching it**: `/health` (`answered`, `refused`, `upstream.<host>.failed`, `memory.rssMB`) fits the VPS's existing
monitoring like the other relays.

## The apps (branch ios-app)

The apps already ask tiny maps' own relays through the app's `/__up/` with `Origin: https://maps.nenaj.at`
(`scripts/app_bundle.py` `RELAYS`, `upstream.origins` in `phone/app.json`, read by `Manifest.swift`/`Upstream.swift`
and `AppServer.kt`). The relay fits that as it is:

- `scripts/app_bundle.py`: `RELAYS = {"air": ..., "rail": ..., "charge": ..., "api": "api.nenaj.at"}`. The bundle then
  marks every page `data-api="/__up/api.nenaj.at"`, puts `api.nenaj.at` into `upstream.hosts` and
  `upstream.origins` (`https://maps.nenaj.at`), and leaves it out when `site/app.js` says `const API_ONLINE = ""`.
  No change to the app code itself: the origins map is generic. (`worker.js` names `https://api.nenaj.at` only in
  its `connect-src` line, which the bundle's host check skips.) The tests need it:
  - `apps/ios/Tests/AppCoreTests/BundleTests.swift` `testEveryRouteAndEveryFile`: the expected `upstream.hosts` gain
    `api.nenaj.at` (beside the relays the bundle already adds).
  - `local/phone/test.mjs`: it waits for `window.__phone.answered` (the layer's own `/api/` answers) for live2,
    departures, geocode, route and trip. With the relay first those go to `/__up/api.nenaj.at/api/...` and the layer
    answers nothing. Either let the test block `/__up/api.nenaj.at/` (`context.route`, abort) so it checks the
    fallback as before, and add one check that a page with the relay reachable gets its search through
    `/__up/api.nenaj.at` (status 200); or count `/__up/api.nenaj.at/api/<x>` requests as answered.
  - `local/phone/serve.mjs` (the desktop stand-in) needs nothing: it reads `upstream.origins` already.
- What the page does then: `apiFetch` asks `/__up/api.nenaj.at/api/...`; when that fails (no network to it, 5xx, 403,
  404, 4 s), the page's own `/api/` (the layer's `worker.js`, asking the services through `/__up/` as now). `/__up/`
  passes only `Content-Type`, so in the apps `X-Live-Every` does not arrive and the page keeps the pace it has (the
  layer's 30/10 when it answered last; `vehicles.pace` ignores a missing value).
- docs/apps.md on that branch: the first paragraph ("two things still come from the internet") gets a third: "the
  answers of `worker.js`'s `/api/` from api.nenaj.at, my own server running the same `worker.js` (docs/api-relay.md),
  through `/__up/` with the website's `Origin`; when it does not answer, `worker.js` inside the page as before". The
  sentence "`worker.js` runs inside the page ... a request of the page to `/api/...` never reaches the native side"
  stays true. The relay list under `upstream` (air, rail, charge) gets api.nenaj.at. Under "What the apps do not
  have": "The Worker's per-address limits count per app" becomes "per app, and api.nenaj.at's per address". The
  services the app asks itself only on the fallback.
- Fair use: an app on a phone then asks Nominatim, Photon, FOSSGIS and the Wiener Linien only when api.nenaj.at
  fails, and the relay's cache answers the same questions for every phone.

## On your own computer (local/serve.mjs, the desktop launcher and portable zips)

Default (since 2026-12-09): `https://api.nenaj.at` first (`API_ALLOW_LOCAL=1` accepts `http://localhost:<port>`), with
the program's own `/api/` (`worker.js` with `API_GATE=app`, never asking Nominatim) as the fallback when `api.nenaj.at`
cannot be reached.

- `API=https://your.server` uses your own relay (run `relay/api.mjs` with `API_ALLOW_LOCAL=1` or your page's origin
  in `API_ORIGINS`); `API=off` (or `API_ONLINE=0`) turns the relay off and asks the open services directly (also used
  by local smoke tests). The pages' security policy gets the chosen address added.
- The desktop launcher (`desktop/`) inherits the default (`https://api.nenaj.at`) automatically. Its own check of the
  pace (`/api/live2` on the local server) is unchanged.

## Privacy text

What changes in `site/datenschutz.html` and `site/privacy.html` (hand-written, not in the repository). The server
and its hoster: **to check before pasting** (marked `[...]`): the VPS's hoster and the country of its data centre.
The texts below say what the four relays on it do (api, air, rail, charge); the privacy pages did not mention the
aircraft, train and charging relays yet.

### Deutsch

Ersetzt den Absatz unter **Auslieferung über Cloudflare**:

> Die Seiten und die Ortsdaten laufen auf Cloudflare (Cloudflare, Inc., USA). Die Anfragen für Routen, Suche und
> Abfahrten gehen zuerst an meinen eigenen Server (api.nenaj.at, siehe unten) und nur, wenn er nicht antwortet, an
> Cloudflare Workers, wo dieselbe Software läuft. Auch mein Server ist nur über Cloudflare erreichbar. Beim Aufruf
> verarbeitet Cloudflare technisch nötige Daten wie IP-Adresse, Zeitpunkt, aufgerufene Adresse und Browserangaben,
> um die Seite auszuliefern und vor Angriffen zu schützen. Dazu kann Cloudflare eine kurze Sicherheitsprüfung im
> Browser ausführen. Antworten meines Servers, die für alle gleich sind (etwa eine Route oder ein Suchergebnis),
> kann Cloudflare für dieselben Zeiten zwischenspeichern, die unten stehen. Cloudflare ist unter dem EU-US Data
> Privacy Framework zertifiziert. Rechtsgrundlage ist mein berechtigtes Interesse an einer sicheren, schnellen
> Auslieferung (Art. 6 Abs. 1 lit. f DSGVO).

Neuer Abschnitt danach, Überschrift **Mein Server**:

> Für Routen, Suche, Abfahrten und Live-Daten, für die Flugzeuge, die Züge in Echtzeit und den Status der
> Ladestationen betreibe ich selbst einen Server: einen gemieteten virtuellen Server bei [Hoster, Anschrift], im
> Rechenzentrum in [Land], mit dem ich einen Vertrag zur Auftragsverarbeitung habe [prüfen]. Er ist unter
> api.nenaj.at, air.nenaj.at, rail.nenaj.at und charge.nenaj.at erreichbar, nur über Cloudflare (siehe oben), und
> fragt die unten genannten Dienste für alle Besucher gemeinsam, nie mit deiner IP-Adresse.
>
> Was dabei zu meinem Server geht: bei der Suche der Suchtext und der Kartenausschnitt, bei Routen die Koordinaten
> von Start und Ziel, bei einem Klick auf die Karte außerhalb Österreichs die Koordinaten dieses Punkts, bei
> Abfahrten und Live-Daten die Nummern der Haltestellen; für die Flugzeuge, die Züge und die Ladestationen der
> Kartenausschnitt, den du ansiehst, oder die Nummer des Flugzeugs, des Zugs oder der Ladestation, die du antippst,
> und bei der Flugzeugsuche der Suchtext (Rufzeichen, Kennzeichen, Flughafen).
> Dazu kommen technisch deine IP-Adresse (von Cloudflare weitergereicht) und der Zeitpunkt.
>
> Was der Server davon behält: Die Antworten liegen nur im Arbeitsspeicher, nicht mit dir verbunden, für die Zeiten,
> die unten bei den Diensten stehen (Routen eine Stunde, Suche und Adressen einen Tag, Abfahrten und Live-Daten
> 20 Sekunden bis eine Minute), und sind nach einem Neustart weg. Deine IP-Adresse speichert er nicht. Um zu viele
> Anfragen von einer Stelle zu bremsen, zählt api.nenaj.at nur im Arbeitsspeicher, wie oft in der laufenden Minute
> gefragt wurde, und zwar unter einem Pseudonym (einem Hashwert deiner Adresse mit einem Schlüssel, der nur im
> Arbeitsspeicher liegt und täglich wechselt); die Zählung einer Minute wird in der nächsten gelöscht. Die Server für
> Flugzeuge, Züge und Ladestationen zählen ebenso nur im Arbeitsspeicher, wie oft eine Adresse pro Sekunde oder
> Minute fragt. Ein Protokoll der Anfragen gibt es nicht: Das Systemprotokoll des Servers enthält nur Start und Stopp
> der Programme und Ausfälle der Dienste, ohne Daten von dir.
>
> Rechtsgrundlage ist mein berechtigtes Interesse, dir die Funktion zu liefern, die du gerade nutzt, und die offenen
> Dienste fair zu nutzen (Art. 6 Abs. 1 lit. f DSGVO).

Ersetzt den ersten Absatz unter **Routen, Suche und Abfahrten** (die Liste darunter bleibt):

> Für diese Funktionen fragt mein Server (api.nenaj.at, siehe oben; wenn er nicht antwortet, dieselbe Software auf
> Cloudflare Workers) bei offenen Diensten nach. Dorthin gehen nur die genannten Angaben, nie deine IP-Adresse, und
> die Antworten werden nur kurz zwischengespeichert und nicht mit dir in Verbindung gebracht. Rechtsgrundlage ist
> mein berechtigtes Interesse, dir die Funktion zu liefern, die du gerade nutzt (Art. 6 Abs. 1 lit. f DSGVO).

Neue Punkte in derselben Liste:

> Flugzeuge: Mein Server (air.nenaj.at) holt die Flugzeugpositionen für alle gemeinsam bei adsb.fi (bei einem
> Ausfall bei adsb.lol), höchstens alle zwei Sekunden, für die Gebiete, die gerade jemand ansieht; die Flugrouten
> kommen aus offenen Daten. Von dir geht dabei nichts dorthin. Suchst du ein Flugzeug, das er gerade nicht kennt
> (nach Rufzeichen oder Kennzeichen), oder öffnest du den Tagesverlauf eines Flugzeugs, fragt er adsb.lol nach genau
> diesem Flugzeug; bei einem Flughafen in Norwegen holt er dessen Ankünfte bei Avinor; beim Mitfliegen den Luftdruck
> der Flughäfen bei aviationweather.gov (NOAA, USA). Dorthin geht nur dieses Flugzeug oder dieser Flughafen, nie
> deine IP-Adresse.
>
> Züge in Echtzeit: Mein Server (rail.nenaj.at) holt die Echtzeitdaten der Bahnen (etwa Digitraffic in Finnland,
> Entur in Norwegen, SNCF in Frankreich, Eurostar) für alle gemeinsam, nur solange jemand ihre Züge ansieht. Von dir
> geht dabei nichts dorthin.
>
> Ladestationen: Mein Server (charge.nenaj.at) holt den Status der öffentlichen Ladepunkte für alle gemeinsam beim
> Ladestellenverzeichnis der E-Control, Feld für Feld über ganz Österreich. Öffnest du eine Ladestation, deren Feld
> er noch nicht kennt, liest er dieses Feld (etwa 11 mal 11 km) als Nächstes: Dorthin geht dann der Mittelpunkt des
> Feldes, nicht deine Position und nie deine IP-Adresse.

### English

Replaces the paragraph under **Delivery through Cloudflare**:

> The pages and the place data run on Cloudflare (Cloudflare, Inc., USA). The requests for routes, search and
> departures go first to my own server (api.nenaj.at, see below) and only when it does not answer to Cloudflare
> Workers, which run the same software. My server, too, is reached only through Cloudflare. When you open a page,
> Cloudflare processes the technically necessary data such as your IP address, the time, the address requested and
> browser details, to deliver the page and protect it from attacks. Cloudflare may run a short security check in your
> browser for this. Answers of my server that are the same for everyone (such as a route or a search result) may be
> kept by Cloudflare for the same times as listed below. Cloudflare is certified under the EU-US Data Privacy
> Framework. The legal basis is my legitimate interest in secure, fast delivery (Art. 6(1)(f) GDPR).

New section after it, heading **My server**:

> For routes, search, departures and live data, for the aircraft, the trains in real time and the status of the
> charging stations I run a server of my own: a rented virtual server at [hoster, address], in a data centre in
> [country], under a data processing agreement [check]. It is reached at api.nenaj.at, air.nenaj.at, rail.nenaj.at
> and charge.nenaj.at, only through Cloudflare (see above), and asks the services named below for all visitors
> together, never with your IP address.
>
> What reaches my server: for a search the search text and the part of the map in view, for a route the start and
> destination coordinates, for a click on the map outside Austria the coordinates of that point, for departures and
> live data the stop numbers; for the aircraft, the trains and the charging stations the part of the map you look at,
> or the number of the aircraft, train or charging station you tap, and for the aircraft search the search text
> (callsign, registration, airport). Technically your IP address (passed on by
> Cloudflare) and the time come with it.
>
> What the server keeps: the answers stay in memory only, not linked to you, for the times given with the services
> below (routes an hour, search and addresses a day, departures and live data 20 seconds to a minute), and are gone
> after a restart. It does not store your IP address. To slow down too many requests from one place, api.nenaj.at
> counts in memory only how often someone asked in the current minute, under a pseudonym (a hash of your address with
> a key that exists only in memory and changes every day); a minute's count is deleted in the next. The servers for
> aircraft, trains and charging stations likewise only count in memory how often an address asks per second or
> minute. There is no log of requests: the server's system log holds only the programs starting and stopping and
> services failing, nothing about you.
>
> The legal basis is my legitimate interest in providing the feature you are using and in using the open services
> fairly (Art. 6(1)(f) GDPR).

Replaces the first paragraph under **Routes, search and departures** (the list below stays):

> For these features my server (api.nenaj.at, see above; when it does not answer, the same software on Cloudflare
> Workers) asks open services. Only the details named here are sent, never your IP address, and the answers are kept
> only briefly and not linked to you. The legal basis is my legitimate interest in providing the feature you are
> using (Art. 6(1)(f) GDPR).

New items in the same list:

> Aircraft: my server (air.nenaj.at) fetches the aircraft positions for everyone together from adsb.fi (adsb.lol when
> it fails), at most every two seconds, for the areas someone is looking at; the flight routes come from open data.
> Nothing about you goes there. When you search for an aircraft it does not know at the moment (by callsign or
> registration) or open an aircraft's day, it asks adsb.lol about exactly that aircraft; for an airport in Norway it
> fetches its arrivals from Avinor; while you fly along, the airports' air pressure from aviationweather.gov (NOAA,
> USA). Only that aircraft or airport goes there, never your IP address.
>
> Trains in real time: my server (rail.nenaj.at) fetches the railways' real-time data (such as Digitraffic in
> Finland, Entur in Norway, SNCF in France, Eurostar) for everyone together, only while someone looks at their
> trains. Nothing about you goes there.
>
> Charging stations: my server (charge.nenaj.at) fetches the status of the public charge points for everyone
> together from E-Control's Ladestellenverzeichnis, cell by cell across Austria. When you open a charging station
> whose cell it has not read yet, it reads that cell (about 11 by 11 km) next: the cell's centre goes there, not your
> position, and never your IP address.

Before pasting, check against the live state: whether the charging status is live yet (charge.nenaj.at waits for
the go-live mail, docs/charging.md) and the date line ("Stand ...").

## Keeping worker.js in step

`scripts/deploy.sh` copies `worker.js` to `/opt/api/worker.js` on the VPS after every deploy when its hash differs, and
restarts `api-relay` (over SSH to `API_HOST`, default `vps-xxl`). Without SSH it only warns. `API_SYNC=off` skips it.
