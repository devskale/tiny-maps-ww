# Link previews: every shared link with its own title and picture

A link shared from the map (a place, a route, a navigation, a vehicle, riding along, flying along, the view) shows in
WhatsApp, Telegram, iMessage, Signal, Slack, Discord, X, Facebook and LinkedIn with its own title ("Würstelstand Leo,
Wien", "Route nach Linz", "U6 Richtung Siebenhirten", "OS 455 Wien → London"), a description in the language it was
shared in, and a picture of exactly that: the real streets around it in the map's look, the blip, the route line, the
line badge or the aircraft, and the name in the lettering of the district names. Designed in Bogen first (file "tiny
vienna", page "Link-Vorschau").

```
 the page (site/app.js shareLink)
   https://maps.nenaj.at/s/wien?s=place&n=Würstelstand+Leo&p=16.35562,48.23569&c=wuerstel&hl=de#map=...&ort=...&name=...
     |                          query: what the preview needs              hash: what opens it (as before)
     v
 Cloudflare: /s/* and "/" always run the Worker (wrangler.jsonc run_worker_first)
   worker.js sharedLink / the "/" page
     a link-preview crawler (by user agent)  -> the page with its head rewritten (HTMLRewriter), 200, noindex
     everyone else                            -> 302 to /wien (the hash goes along), the page as it always was
   the head names the picture:  https://maps.nenaj.at/og/1/place.png?s=place&pg=wien&hl=de&n=...&c=...&p=...
     worker.js ogImage: caches.default -> OG_RELAY (api.nenaj.at/og/..., 6 s) -> else the page's static og-<page>.jpg
                                                |
                                                v  tunnel "maps-planes" -> 127.0.0.1:8799 relay/og.mjs (Deno)
                                     checks the address, reads OpenFreeMap's vector tiles (at most 6, disk-cached),
                                     draws SVG, resvg (WebAssembly) -> 256-colour PNG, kept on disk, max-age a year
```

## The link

`site/app.js` `shareLink()` adds the preview's essentials as query parameters, beside the hash, which stays exactly as
before (old links and the hash keep working, the page reads only the hash). The cities', capitals' and countries'
pages are files that never reach the Worker, so a shared link of `/wien` goes through `/s/wien` (the path the
installed apps once used to switch cities; without `?s=` it still sends `/s/wien` on to `/wien`). The world, `/`,
stays `/`: the Worker serves it anyway.

| key | what | kinds |
| --- | --- | --- |
| `s` | the kind: `place`, `route`, `nav`, `veh`, `ride`, `flight`, `view` | all |
| `p` | the point: the place, the goal, the vehicle's next stop, the aircraft, the view's centre (lon,lat, 5 decimals) | all |
| `n` | the name: the place, the goal, the stop, the area of the view (at most 60 characters) | |
| `c` | the place's kind, for its blip (`wuerstel`, `kaffeehaus` ...) | place |
| `f`, `fp` | the start's name and point (a route only from a start someone chose, never from your own position) | route, flight |
| `r` | the route line simplified to at most 32 points, as an encoded polyline (5 decimals); only from a chosen start | route |
| `m`, `km`, `min` | the way (`auto`, `rad`, `fuss`, `oeffi`), its length and time (only from a chosen start) | route, nav |
| `l`, `d` | the line or callsign, and where it goes | veh, ride, flight |
| `dp`, `h` | the aircraft's destination and its track | flight |
| `z` | the view's zoom | view |
| `hl` | the language the link was shared in (the page's own `LANG`) | all |

The person who opens the link still gets the page in their own language: `hl` only sets the preview's words.

What this changes for privacy: before, everything after `#` stayed in the browser. Now the name, the point and for a
route its line also reach the server when the link is opened, as they reach every messenger the link is pasted into.
They are not logged (the Worker keeps nothing, the relay logs only failures, without addresses or contents), and a
route's line, length and time go into a link only when its start was chosen on the map, never from the sender's own
position. Nor does a view that tells where you are: when the middle of the map is within a kilometre of your own
position (the map following you, or brought there by the location button), or the view is framed on a route from your
own position with you in it, the link's view (`#map=` and `p`, `z`) goes in rounded to two decimals, about a
kilometre, and from no closer than zoom 14; a place or a route shared from such a view looks at the place or the goal
instead (site/app.js `viewAwayFromMe`). The one exception is a place you share yourself: "Mein Parkplatz" from the
empty search is shared, like any place, to the metre. The privacy pages (not in this repository) should say that
shared links carry their place in the address.

## The Worker (worker.js)

- `isPreviewBot`: `WhatsApp` (also Signal, which asks as `WhatsApp/2`), `TelegramBot`, `Twitterbot`,
  `facebookexternalhit` (also iMessage, which asks as Safari with `facebookexternalhit/1.1 Facebot Twitterbot/1.0`),
  `meta-externalagent`, `LinkedInBot`, `Slackbot`, `Discordbot`, `Applebot`, `SkypeUriPreview` (Teams), `Iframely`,
  `Embedly`, `Pinterestbot`, `redditbot`, `Mastodon`, `Cardyb` (Bluesky), `Synapse` (Matrix). A user agent is easy to
  fake; faking it gets nothing but the same page with other meta tags.
- `previewOf`: every key checked (kinds and modes from a list, points by pattern and range, numbers by range, names
  without control, bidi or markup characters and capped, the line only by its characters and length); anything wrong
  and the link is treated as a plain one. Everything is escaped where it is written (HTMLRewriter's `setAttribute` and
  `setInnerContent`; on Deno, `attr()`).
- `previewMeta`: title and description from the page's own translations (`site/i18n/<hl>.json`, the strings the share
  menu already uses: "Route nach {goal}", "{place} auf der Karte" ...), German as written, English in `PV_EN`. Without
  `hl`: English on the capitals' pages, German elsewhere. The city comes from the page's own `<title>`.
- `withPreview`: `<title>` (`head > title`), `og:title`, `og:description`, `og:url` (the shared address itself, so a crawler that
  follows it does not fetch the plain page again), `og:image` and its `alt`, width and height, `twitter:title`,
  `twitter:image`, plus `og:image:type`, `twitter:description` and `robots noindex`. HTMLRewriter on Cloudflare; on
  Deno (the portable app, the phone apps' core) the same tags by replacement, from the same values.
- The crawler's answer is `no-cache` and never put into `caches.default`; a visitor's answer is a plain `302` with
  `no-store` (the browser carries the hash over, so the page opens on the shared place).
- `ogImage` (`/og/1/<kind>.png`): the canonical address (fixed key order, rounded values) is the cache key in
  `caches.default`; the relay's answer is kept as it says (a year when drawn on the tiles, an hour on the plain
  backdrop); when the relay does not answer within 6 s, or answers anything but a PNG under 2 MB, the page's own
  static picture (`og-<page>.jpg`, else `og-welt.jpg`) with five minutes' max-age.
- Cost: one Worker request for each opened shared link (the redirect) and each crawler's page and picture: a few per
  share, against 100,000 a day. CPU: one asset read, a few regular expressions and two SHA-256 of the inline blocks
  (the page's policy), within the 10 ms.

## The pictures (relay/og.mjs)

- 1200x630; everything that matters (the subject, the kicker, the name) inside the centre 630x630, which WhatsApp's
  small preview crops to.
- The backdrop: OpenFreeMap's vector tiles of the view (the planet tiles the map shows; `water`, `landcover`, `park`,
  `building`, `transportation`, country borders from `boundary`), read by a small MVT reader, a zoom below the view's
  so at most six tiles a picture. In the game look's colours (Bogen tokens: pflaster, block, gasse, donau, prater,
  route). Tiles are kept on disk (`OG_CACHE_DIR/tiles`), at most `OG_TILES_PER_MIN` (60) are asked for a minute for
  everyone together, four at once; without them the plain backdrop (the ground and a faint grid, nothing made up) and
  an hour's max-age, so the picture is drawn again later.
- Route lines only as the page sent them (never a straight line between start and goal); a navigation shows only
  its goal (it starts wherever the person who opens it is); a flight its great circle, flown solid, ahead dotted.
- Text: Barlow Condensed for the HUD plates, Yellowtail with its dark edge for the name (as the district names), fitted
  by the fonts' advance widths, two lines for a long name, cut with "…" beyond that. A name in a script neither font
  has (Japanese, Arabic ...) stays out of the picture; the preview's title carries it.
- PNG with a palette of at most 256 colours (written here: the map is flat colour), 20 to 190 KB, under WhatsApp's
  limit of about 300 KB.
- One picture at a time, at most 8 waiting (`503` beyond), at most `OG_PER_MIN` (30) new pictures a minute per visitor
  (by a keyed hash of the address that lives only in memory; pictures already drawn do not count). Disk at most
  `OG_DISK_MB` (300), the oldest files go first.
- `relay/og-assets/` (not in git) comes from `python3 -I scripts/og_assets.py`: resvg-wasm 2.6.2 from npm, checked
  against its SHA-256, the fonts unpacked from `site/fonts` to TrueType with their licences, their advance widths, and
  the blips from `site/blips.svg`.

## The service worker and the apps

- `site/sw.js`: a shared link `/s/<page>?s=...` is asked from the network; offline, or when the Worker cannot answer
  (its daily limit reached, an error), the service worker sends it on to `/<page>` itself, which it keeps: the page
  and its hash open as before. A first visit without the service worker needs the Worker for the redirect: when the
  daily limit is reached, a shared link of a city page then shows Cloudflare's error, where the old `/wien#...` link
  opened the file (see "Rolling it out" for a rule that takes the Worker out of that path). The `?s=` query never
  changes what the page does or what it keeps (the kept page's key has no query).
- The apps open `/s/<page>` links as the page they name (`apps/links/apple-app-site-association`, the Android
  manifest's `pathPrefix="/s/"`, `MainActivity.siteUrl`, `WebCoordinator.sharedPage`).

## A page as a whole (the "city" kind)

A page shared as it is (maps.nenaj.at/wien, a country, the world) and a shared view of a whole city get the same look
(Bogen "Link-Vorschau", artboards "Stadt", "Land", "Welt"): the city's streets around its centre at zoom 14 (a
country fitted into the middle, the world at zoom 2), no marker, the plate "STADTPLAN" (cities, capitals) or "KARTE"
(countries, the world), the name centred in the district lettering, the address and the credit. `s=city` with
`t=stadt|land|welt`; a `view` whose name is the city's own is drawn the same way.

- The cities, Austria, the world and the capitals with live public transport keep a static picture, `site/og-<page>.jpg`,
  drawn by the same renderer at build time: `scripts/og_pages.py` (what each shows: `scripts/og_views.py`; drawing:
  `scripts/og_render.mjs`; run by `scripts/deploy.sh` before `stamp.py`). A file is rewritten only when its picture
  changed, so its `?v=` stays. These pages name their file as before: no Worker, no relay, also at the daily limit.
- The other 241 countries and 192 capitals name the relay's picture through the Worker
  (`/og/1/city.png?s=city&pg=<page>&...`, `scripts/pages.py` `og_drawn`); with the relay away the Worker answers with
  the world's static picture.
- (`scripts/og.mjs`, the earlier 3D screenshots, is no longer used for these files.)

## Checks

```
python3 -I scripts/og_assets.py
DENO_DIR=/tmp/deno deno run --allow-read --allow-env --allow-write=/tmp --allow-net=127.0.0.1 scripts/test_link_previews.mjs
```

`scripts/test_link_previews.mjs` checks the addresses the relay refuses, draws every kind (plain backdrop, no network)
at 1200x630 under 300 KB with markup in the name, the relay's limits, and with the built pages the Worker's answers
to seven crawlers' user agents, to a visitor (the redirect), to a broken link and with the relay away. To see the
pictures on real tiles, run the relay (`OG_PORT=8799 OG_CACHE_DIR=... deno run -A relay/og.mjs`) and the local
server with `OG_RELAY=http://127.0.0.1:8799` and ask as a crawler:

```
curl -A "WhatsApp/2" "http://localhost:8787/s/wien?s=place&n=Stephansdom&p=16.37307,48.20849&hl=de"
```

## Rolling it out

1. On the VPS (vps-xxl), beside the API relay: copy `relay/og.mjs` and `relay/og-assets/` to `/opt/api/relay/`, install
   `relay/og-relay.service` (`127.0.0.1:8799`, user `api`, cache in `/var/cache/og-relay`), `systemctl enable --now
   og-relay`, check `curl -s 127.0.0.1:8799/health`.
2. The tunnel "maps-planes": an ingress rule before the API relay's, `hostname: api.nenaj.at`, `path: ^/og/`,
   `service: http://127.0.0.1:8799`. Then `curl -sI "https://api.nenaj.at/og/1/place.png?s=place&p=16.37307,48.20849&n=Stephansdom"`.
3. Cloudflare: the `.png` answers are cached by default (a year's max-age, the query is part of the key). If a cache
   rule for api.nenaj.at bypasses the cache for everything, exempt `/og/`. A rate-limiting rule on api.nenaj.at's
   `/api/` does not touch `/og/`; one for `/og/` is optional (the relay limits itself).
4. Deploy the site as always (`scripts/deploy.sh`): `wrangler.jsonc` adds `/og/*` to the Worker's paths and the var
   `OG_RELAY`. Until step 1 is done the previews already have their own titles, with the page's static picture.
5. Test with the platforms' own tools: Facebook's Sharing Debugger, LinkedIn's Post Inspector, Telegram's @WebpageBot
   (it also refreshes Telegram's cache), and a message to yourself on WhatsApp and iMessage.
