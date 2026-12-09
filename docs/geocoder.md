# The address search: Tachyon (GEOCODER_URL, formerly relay/geocoder)

Since 2026-12-09 the API relay sends **every** address search (`/api`, Austria and worldwide) and every reverse lookup
(`/reverse`) to our own geocoder service **Tachyon** on the VPS (`GEOCODER_URL=http://127.0.0.1:8789`), not to komoot's
public Photon any more. Photon's README offers that server for "very occasional searches"; the search while typing asks
on every pause between keys. komoot's Photon is now fallback only (when Tachyon is unreachable, fails, times out after
1.5 s, or a single-country shard marks a query `X-Geocoder-Abroad: 1`), under the relay's cap for everyone together.
Inside Austria a right-click or long press still reads the BEV address register's own static files directly in the
browser and asks no server.

The notes below document the original Austria-only Rust geocoder (`relay/geocoder`, 2026-12-07) and how `relay/api.mjs`
now talks to Tachyon for worldwide `/api` and `/reverse`.

## Why our own, and why not Photon

Measured on 2026-12-07 on the PC (32 threads), the same 136 questions (`scripts/geocoder_queries.json`: addresses with
numbers, streets, objects by name and by kind, towns, districts, half-typed words, umlaut and ß spellings, typos),
judged on what the map shows (`worker.js` `photon()` with its own ranking, `scripts/geocoder_bench.mjs`):

| | Photon 1.3.0, Austria | Photon, DACH | Photon, Europe | Own (Rust), Austria |
| --- | --- | --- | --- | --- |
| Download | 970 MB (GraphHopper's `photon-db-austria-1.0`) | about 9.2 GB (AT 0.97 + DE 7.5 + CH about 0.75) | 32.2 GB | 336 MB OSM export (`photon-dump-austria`) + 118 MB address register |
| On disk | 1.3 GB (unpacked in 75 s) | about 12.5 GB, twice during an update | about 43 GB, twice during an update: too much for the VPS (137 GB free, 81 % used) | 183 MB per index, two kept (about 1 GB in all with the downloads) |
| Memory | 1.44 GB (470 MB idle after start), JVM with OpenSearch | estimated 3 to 6 GB | estimated 10 GB and more | 295 MB (300 MB on the VPS) |
| Start | about 4 s to the first answer | longer | longer | 0.5 s (2 s for the static build on the VPS) |
| Time per question (p50 / p95) | 4.6 / 9.5 ms warm; the very first pass 12.5 / 30.6 ms | | | 1.2 / 3.2 ms in the process (static build), 1.6 / 4.9 ms over HTTP |
| Per keystroke, 1,501 prefixes (p50 / p95 / p99) | 3.3 / 6.4 / 11.6 ms | | | 1.2 / 3.2 / 4.5 ms; on the VPS 2.7 / 7.4 / 10.6 ms |
| Found first / in the first three of 136 (the set it was tuned on) | 130 / 135 | | | 135 / 136 |
| The same with the `photon()` ranking before this change | 129 / 135 | | | 132 / 136 |
| Found first / in the first three of 33 questions written after tuning (`scripts/geocoder_holdout.json`) | 33 / 33 | | | 32 / 33 |
| Update | a new 970 MB database, a restart (seconds without search) | 9 GB a week | 32 GB a week | the weekly export, built in 40 s on the PC (3.5 min on the VPS, niced, 1.6 GB), switched without a restart |
| What runs | Java, OpenSearch, a container image to keep patched | | | one static binary of 1.4 MB, no runtime |

DACH and Europe were not downloaded: their numbers are the published sizes and estimates from Austria's. komoot's
public Photon answers like the local Photon over the same Austrian box (8 questions, two seconds apart: 7 first, 8 in
the first three, the same miss).

On questions it was not tuned on the two find the same (one typo with a house number, "Taborstrase 1", comes second
instead of first); the own service wins on time, memory, disk and updates, and on the questions it was built for
(umlauts written out, words written together or apart, typos in the first letter, house numbers of the register),
because it is built for this one country from the two best sources:

- the BEV address register (every address, its access point, 2.5 million house numbers on 137,605 streets), which
  Photon's OpenStreetMap import only partly has (Mödling's "Hauptstraße 3-5" is one house in the register; OSM has a
  hairdresser at "Hauptstraße 5");
- OpenStreetMap as Photon itself exports it (1.17 million named places, streets and objects, with Nominatim's
  importance and full addresses, and 75,000 house numbers the register writes otherwise, "12-16" where it has "16"),
  so nothing of what Photon knew in Austria is lost.

### Beyond the border

The Austrian maps search a box (`worker.js` `AUSTRIA_BOX`, 9.5 to 17.2 east, 46.3 to 49.1 north) that reaches
München, Passau, Budweis, Bratislava, Sopron, Maribor and Bozen, which komoot's Photon finds. The index therefore
also holds the 10,533 towns, villages and suburbs beyond the border inside the box (`relay/geocoder/border_places.tsv`,
from OpenStreetMap by `scripts/geocoder_border.py`; places change rarely, run it again once a year). A search whose
first answer is one of them, or with a word that names a town abroad and no place in Austria ("Marienplatz
München"), is marked (`X-Geocoder-Abroad: 1`): the relay asks komoot's Photon for it, under its cap, and uses the own
answer only when komoot is busy or fails. Streets, addresses and objects abroad come only from komoot.

## How it searches (relay/geocoder/src)

After [flea](https://github.com/thisisgm/flea)'s file search (`src/backend/search*.rs`), which answers a million files
in a fraction of a second with a few simple structures and no search engine:

- **One dictionary of words** (576,000), sorted, so the words a half-typed word begins are one range. Every name is
  folded as the phone's voice matcher folds it (`site/match.mjs` `fold`: lower case, no accents, ß as ss), umlauts
  written out count as the umlaut (Schoenbrunn, Schönbrunn, Schonbrunn), "Str." is Straße and "St." Sankt, long names
  are also kept joined and split before their last part ("Mariahilferstraße" finds "Mariahilfer Straße" and back).
- **A posting list per word**: the entries that carry it in their name or as their kind ("Apotheke", "Tankstelle",
  "Supermarkt" find the objects of that kind). Entries are numbered by rank (Nominatim's importance, places before
  streets before objects), so every list starts with its most important entries.
- **Typos without an edit distance for every word**: each dictionary word's letters as one 64-bit mask; a word missing
  more letters than the typos allowed (one up to 7 letters, two beyond) is passed over at once, the rest get an edit
  distance that counts a swapped pair as one typo. A word that is not in the dictionary also matches by its sound
  (Kölner Phonetik, the same rules as the voice search on the phone, kept the same by
  `relay/geocoder/tests/match_fixture.json` from `scripts/geocoder_fixture.mjs`): "Daliastraße" finds the
  Thaliastraße, "Weiringergasse" the Weyringergasse. (The port keeps a quirk of `match.mjs`: there a word ending in d or
  t ends in 8, as `"csz".includes("")` is true in JavaScript; fixing it means changing both and the fixture.)
- **Each question's words marked in one array** by the dictionary's numbering, stamped per question (nothing cleared
  between questions): an entry is then checked by its word numbers only, never by its text.
- **A word too common to gather in full** (a prefix of three letters, "Straße"): its first, most important entries,
  and the entries around the middle of the map, ring by ring of cells of about a kilometre.
- **The score**: how well each word matched (the word itself, the beginning of a word, a typo, the sound), how much of
  the name the question covers, importance, the kind, a house number found (also within a range on the house, "5" of
  "3-5"), and the distance from the middle of the map: the street of this city before the one of the same name 50 km
  away. The same name within 400 m is one answer.

The answers are Photon's GeoJSON (`name`, `street`, `housenumber`, `postcode`, `city`, `district`, `osm_key`,
`osm_value`, `type`, `extent`), so `worker.js` reads them as before. The service logs no question.

## How the relay uses it

`relay/api.mjs` (`GEOCODER_URL=http://127.0.0.1:8789` in `api-relay.service`): every Photon search (`/api`, Austria and
worldwide) and reverse lookup (`/reverse`) goes to our own service (Tachyon) first. Its 200 answer is the answer,
nothing found too, except when a single-country shard marks a query as beyond its border (`X-Geocoder-Abroad: 1`),
which goes to komoot; it failing (down, an error, 1.5 s) sends the search on to komoot's Photon under the relay's cap
for everyone together (1 a second), and the next ones for 30 seconds. The relay's `/health` has a `geocoder` part:
`asked`, `answered`, `empty`, `failed`, `toKomoot`, `abroad` (sent to komoot as places abroad), `abroadOwn` (komoot
busy: the own answer), `down`, and `last` (the service's own `/health` a minute ago: `ok`, `ready`, `built`, `osm`,
`register`, `entries`, `numbers`, `shards`, `ms`). The Cloudflare Worker runs `worker.js` without `GEOCODER_URL`: while
the relay is unreachable it asks komoot as before.

`worker.js` `photon()` changed with it (it ranks the answers of either engine): a word of the search counts as naming a
town only when it is in the place of one of the answers (a misspelt word, "Stefansplatz", or one written together,
"Mariahilferstraße", named none and pushed the right answer back), and a city, town or village searched by its name, or
a result whose town the search names ("Rathausplatz 1 St. Pölten"), is not put back for being more than 20 km from the
middle of the map.

The map (`site/app.js`) asks after a pause of 150 ms after a key on the maps of Austria (350 ms on the world's, which
still asks komoot), and the Worker's limit per address for the search is 90 a minute (40 before).

## On the VPS

| What | Where |
| --- | --- |
| Program | `/opt/geocoder/bin/geocoder` (static, built with `cargo build --release --target x86_64-unknown-linux-musl` in `relay/geocoder`) |
| Update script | `/opt/geocoder/update.sh` (`relay/geocoder/update.sh`) |
| Data | `/var/lib/geocoder` (user `geocoder`, 0750): `current.idx` and `previous.idx` (links), `releases/a.idx`, `releases/b.idx`, `dl/` (the downloads), `work/` (the build) |
| Units | `geocoder.service` (127.0.0.1:8789, `MemoryMax=1G`, no network beyond localhost), `geocoder-update.service` + `.timer` (Tuesdays 03:30 UTC) |
| Monitoring | Prometheus job `app` probes `http://127.0.0.1:8789/health` (alert `AppDown`), job `geocoder` scrapes `/metrics` (`geocoder_search_seconds`, `geocoder_requests_total`, `geocoder_empty_total`, `geocoder_abroad_total`, `geocoder_errors_total`, `geocoder_reload_failed_total`, `geocoder_index_*`); a failed update shows as `SystemdUnitFailed` |

Install (as root, once):

```sh
useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin geocoder
install -d -m 755 /opt/geocoder /opt/geocoder/bin
install -m 755 geocoder /opt/geocoder/bin/geocoder
install -m 755 relay/geocoder/update.sh /opt/geocoder/update.sh
install -m 644 relay/geocoder/border_places.tsv /opt/geocoder/border_places.tsv
install -d -o geocoder -g geocoder -m 750 /var/lib/geocoder
install -m 644 relay/geocoder/geocoder.service relay/geocoder/geocoder-update.service relay/geocoder/geocoder-update.timer /etc/systemd/system/
systemctl daemon-reload
systemctl start geocoder-update.service      # the first index (downloads about 450 MB, builds in a minute)
systemctl enable --now geocoder.service geocoder-update.timer
```

Then the relay: `relay/api.mjs` to `/opt/api/relay/`, `worker.js` to `/opt/api/`, `relay/api-relay.service` (with
`GEOCODER_URL` and `127.0.0.1:8789` in `--allow-net`) to `/etc/systemd/system/`, `systemctl daemon-reload && systemctl
restart api-relay`. Check: `curl -s 127.0.0.1:8796/health | jq .geocoder` shows `answered` growing.

### The index, by hand

```sh
sudo -u geocoder /opt/geocoder/update.sh status      # which index is in use, which one before
sudo -u geocoder /opt/geocoder/update.sh --force     # build and switch now, even when nothing is new
sudo -u geocoder /opt/geocoder/update.sh rollback    # back to the index before (the service follows within 30 s)
/opt/geocoder/bin/geocoder query --data /var/lib/geocoder/current.idx --at 16.37,48.21 Mariahilfer Straße 1
```

The update fetches the OSM export only when GraphHopper has a newer one, the register only when its copy is four weeks
old and the BEV has a newer one; it builds in `work/`, checks the new index (`geocoder check`: eight questions whose
first answer is known, and at least 300,000 entries and 1.5 million house numbers) and that it is not more than a tenth
smaller than the one in use, moves it into the slot not in use and points `current.idx` at it. The service sees the
link change within 30 seconds, loads the new index beside the old one and switches; when it has not taken it after
150 seconds, the update points the link back.

### Rolling back the whole thing

- Only the search: `systemctl stop geocoder` is enough. The relay counts it as down and asks komoot (as before this
  change), within one search.
- The relay: the copies before this change are `/opt/api/relay/api.mjs.pre-geocoder`, `/opt/api/worker.js.pre-geocoder`
  and `/etc/systemd/system/api-relay.service.pre-geocoder`: copy them back, `systemctl daemon-reload && systemctl
  restart api-relay`.
- Monitoring: `/opt/observability/prometheus/prometheus.yml.pre-geocoder`, then `docker kill -s HUP
  observability-prometheus-1`.
- Everything: `systemctl disable --now geocoder geocoder-update.timer`, remove the three unit files, `/opt/geocoder` and
  `/var/lib/geocoder` (about 1 GB) and the user.

## Running it on your own computer

```sh
cd relay/geocoder && cargo build --release
zstd -dc photon-dump-austria-1.0-latest.jsonl.zst | target/release/geocoder build --bev <the register's CSV files> --dump - --out at.idx
target/release/geocoder serve --data at.idx --listen 127.0.0.1:8789
deno run -A scripts/geocoder_bench.mjs --engine own=http://127.0.0.1:8789 --keys
```

## Sources and licences

- Places, streets, objects: © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright), through
  [GraphHopper's Photon export](https://download1.graphhopper.com/public/europe/austria/) (Photon:
  [Apache-2.0](https://github.com/komoot/photon); the export is OpenStreetMap data). The index is a derived database
  under the ODbL.
- Addresses: © Österreichisches Adressregister, Stichtagsdaten vom 01.10.2026 ([BEV](https://www.bev.gv.at),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), converted to WGS 84 as `scripts/addresses.py` does.
- No Photon code runs: the service is our own (MIT, as the rest of this repository).
