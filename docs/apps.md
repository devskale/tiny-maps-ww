# tiny maps in the Android and iOS apps

The apps show the website in a WebView, from a bundle of its files inside the app. They never ask the Cloudflare
Worker of maps.nenaj.at, so they keep working when the site is down or over its daily request limit; maps.nenaj.at
itself only for updates over the air and the voice search's models (below). What still comes from the internet:

- the map tiles and their fonts, straight from `https://tiles.openfreemap.org` (it sends CORS headers), as on the web;
- live departures, routes, the address search and the other `/api/` questions from the shared API, `api.nenaj.at`
  (`relay/api.mjs`, `docs/api-relay.md`), which asks the open services for every visitor and every app together. It
  answers only the website's pages, so the page asks it through one endpoint on the app's own address, `/__up/`, and
  the app asks it with the website's `Origin` (below);
- only while `api.nenaj.at` cannot be reached, the same questions answered on the phone: `worker.js` runs inside the
  page (`local/phone/layer.mjs`) and asks the open services itself, again through `/__up/` (they send no CORS headers,
  so the page could not ask them directly).

The page decides (`site/app.js` `apiFetch`): every `/api/` question goes to `api.nenaj.at` first. Whatever the relay
answers is the answer, an error it gives itself too (a service behind it failing: going round it would only ask that
service once more from the phone). The phone's own `worker.js` answers only when the relay was not reached: no
connection or no answer in 4 s (12 s for routes), the app's own `/__up/` saying it got no answer (504, or 502
"upstream unreachable" or "redirected off the list"), Cloudflare's HTML error page in front of the relay, or the relay
refusing the page (403) or not knowing the interface (404). Then for three minutes, for that interface or, without a
connection at all, for all. There `worker.js` runs with `API_GATE=app`: its requests are spaced as on Cloudflare
(Photon a second apart, the routing servers three seconds, per phone), no stop platform of the Wiener Linien is asked
more often than every 20 s, and Nominatim is never asked: it is not on the bundle's list of services (its policy's one
request a second is for the whole application, which phones each asking for themselves could not keep). The Google
import's lookups (`bulk=1`) go to the relay only, never to the phone's own `worker.js`. The native side only serves
files and `/__up/`, and nothing else.

## Building the bundle

```sh
python3 -I scripts/app_bundle.py [out]      # default build/phone (not in git)
```

Python 3 is all it needs. It copies `site/`, runs `scripts/stamp.py` and `scripts/pages.py` on the copy (the checkout
stays as it is) and writes about 110 MB in some 3,100 files. Build it again after any change to `site/`, `worker.js`
or `local/phone/layer.mjs`, and copy the directory into the app as it is (Android: an assets folder, iOS: a folder
reference in the app bundle). `phone/app.json` names the build (`stamp`).

Two data sets are not in git: Wien's detailed building model (`site/data/wien/bkm/`, about 55 MB,
`scripts/fetch_bkm.py`) and every address in Austria (`site/data/at/a/`, about 57 MB, `scripts/addresses.py`).
`--data <a site folder>` takes them from a checkout that has them (`--data ~/Work/tiny-vienna/site`). Without the
buildings the setting "Detaillierte Gebäude in Wien" is hidden in the apps; without the addresses an address at a
point comes from `/api/reverse` in the app (Photon and Nominatim). With both the bundle is about 220 MB, 105 MB
compressed: under Google Play's 200 MB for an app's base download.

The legal notice and privacy policy belong to whoever publishes the apps and stay out of git, as the website's do.
`--legal <folder>` (default `~/.config/tiny-maps/legal`) takes `impressum.html`, `datenschutz.html`, `legal.html`,
`privacy.html` and `legal.css` written for the apps (they ask the shared API and the relays through `/__up/`, the open
services themselves only while the API cannot be reached, fetch updates from maps.nenaj.at, and have no analytics);
the map pages then link them at `/impressum` and so on. Without them the pages show no such links.

Each map page gets the website's security policy as a `<meta http-equiv="Content-Security-Policy">`, first in the head,
with the page's inline style and start script allowed by their hashes (made after every other change to the page) and
without what only the website has (Cloudflare's analytics and bot check, `frame-ancestors`). `'self'` is the app's own
address; `tinymaps://app` is named as well, should WebKit not count its scheme as `'self'`.

## What is in it

The bundle directory is the root of the app's address: the file `<bundle>/app.js` is `/app.js`.

| Path | What it is |
| --- | --- |
| `c/<slug>.html`, `<land>.html` | the map pages (the world, the nine cities and the capitals with live transit from `c/`, every country and capital as `scripts/pages.py` writes them), marked `data-app="phone"`, the layer their first script |
| `404.html` | the not-found page |
| `phone/app.json` | what the native side reads: the route table, the services for `/__up/`, the content types |
| `phone/layer.mjs`, `phone/worker.mjs` | the layer, and `worker.js` with the layer's `fetch` and `caches` |
| everything else | the site's own files: code, styles, fonts, data, voices, sounds |

Fields of `phone/app.json`:

- `routes`: request path to file, for the pages: `/`, `/index.html` and `/welt` are the world (`c/welt.html`), `/wien`
  and `/wien/` are Wien, the same for the other cities, `/oesterreich` Austria as an island, `/deutschland`,
  `/rom` ... the countries and capitals, the website's short addresses (`/germany`) the same page, `/pixel/` the
  pixel map; the legal pages (`/impressum` ...) when the build had them.
- `notFound`: the page for every path that is no file (`404.html`).
- `types`: file extension to `Content-Type`. Every file in the bundle has one of these extensions, and every path is
  plain ASCII (`A-Z a-z 0-9 . _ - /`): nothing to decode.
- `upstream`: `path` (`/__up/`), `hosts` (the only hosts `/__up/` asks), `userAgent`, `timeoutSeconds` (20),
  `maxRedirects` (3), `origins` (host to the `Origin` header the request carries: tiny maps' own relays, below).

tiny maps' own relays (`api.nenaj.at` for every `/api/` question, `air.nenaj.at` for aircraft, `rail.nenaj.at` for
live trains, `charge.nenaj.at` for the charging status) are asked by the page itself on the website and answer only
the website's pages (CORS for `https://maps.nenaj.at` and `https://world.nenaj.at`). A page on the app's own address
is none of them, so in the apps the page asks them through `/__up/` (the bundle marks the pages
`data-api="/__up/api.nenaj.at"`, `data-air="/__up/air.nenaj.at"`, `data-rail=...`, `data-charge=...`, only for the
relays the website uses: a relay whose `*_ONLINE` constant in `site/app.js` is empty stays off; without `api.nenaj.at`
the build stops), and the app asks them with `Origin: https://maps.nenaj.at`. No other service gets an `Origin`, and
the relays stay as strict as they are. `/__up/` hands on no header but `Content-Type`: the live times' pace
(`X-Live-Every`) does not come along, and the page keeps its own (two minutes, new vehicles after 25 s).
- `stamp`: the build, `format`: 1 for this layout.

## The app's address (origin)

Everything comes from one origin: the pages, every file and `/__up/`.

- Android: `https://appassets.androidplatform.net`, the domain androidx.webkit's `WebViewAssetLoader` reserves (it is
  never a real site). Intercept every request to it, in `shouldInterceptRequest` or with a `PathHandler` for `/`.
- iOS: a scheme of the app's own through `WKURLSchemeHandler`, `tinymaps://app`.

Open `<origin>/` for the world, `<origin>/wien` for Wien, `<origin>/oesterreich` for Austria. The pages move between
each other by themselves, and a page changes its path with `history.replaceState` when it flies into a city, so a
reload asks `/graz`: the route table has it. The iOS app opens the world over the phone's own country (a script at
document start sets `data-country` from the phone's region, as the Worker does online from the visitor's).

## Answering a request

Only GET (and HEAD for files); any other method: 405. For each request to the origin, with the query and fragment
left out and the path percent-decoded once:

1. The path begins with `/__up/`: ask the service (next section).
2. The path is a key of `routes`: that file.
3. The path names a file of the bundle (no path segment may begin with `.`): that file.
4. Anything else: `notFound` with status 404.

A file goes out with status 200 and the `Content-Type` of its extension from `types` (`text/javascript` for `.mjs`
too: a module script served as anything else does not run). No other header is needed.

## /__up/

`GET /__up/<host><path>?<query>` is a GET to `https://<host><path>?<query>`.

- `<host>` is the path segment after `/__up/`. It must be one of `upstream.hosts` exactly; anything else is answered
  with 403 and not asked. `<path>` is the rest of the path, from its `/` on (`/` when empty).
- Path and query go on exactly as they came, still percent-encoded. Do not decode and encode again (Android:
  `Uri.getEncodedPath()` and `getEncodedQuery()`; iOS: `URLComponents.percentEncodedPath` and
  `percentEncodedQuery`). The query can repeat a name (`stopId=1&stopId=2`) and can carry JSON (`json=%7B...`).
- The request carries the header `User-Agent: <upstream.userAgent>` and nothing of the page's request: no other
  header, no cookie (no cookie store at all), no cache (always ask the service).
- Redirects: followed up to `maxRedirects` times, and only to an `https://` address whose host is on the list, without
  a port. Any other redirect: 502.
- At most `timeoutSeconds` for the whole exchange, redirects and a second try included: 504 after that.
- No answer at all, or an answer whose body breaks off (connection, DNS or TLS failure): ask once more, then 502. An
  answer with an error status is passed on, never asked again. Why: with Deno's HTTP/2 client (the desktop stand-in
  below), a connection to `data.wien.gv.at` that had been idle for a moment broke off the requests sent on it,
  and the roadworks failed in two of five test runs; the second try opens a new connection. Whether the phones'
  clients run into the same is not known.
- The answer to the page: the service's status (never a 3xx, see above), its body unchanged, and its `Content-Type`
  when it sent one. No other header. The answers measured were 1 to 50 KB; the largest are the live times of many
  platforms at once (about 10 KB per platform, and worker.js asks at most 120: an estimate of up to about 1 MB).
- Several requests run at the same time: answer each as it comes, none waits for another.

Android: `WebResourceResponse` needs a reason phrase and refuses 3xx codes. It takes the MIME type and the charset
apart, for the bundle's files as for `/__up/`: `text/html; charset=utf-8` from `types` is `text/html` and `utf-8`,
`application/json;charset=UTF-8` from a service is `application/json` and `UTF-8`. `shouldInterceptRequest` runs off
the main thread, so the request to the service may block there. iOS: when WebKit stops a task (`webView(_:stop:)`,
the page gave up), cancel its request and never answer that task again.

The services on the list, asked by `worker.js` on the phone only while `api.nenaj.at` cannot be reached (see the
top): `www.wienerlinien.at` (departures, Öffi trips, live times, disruptions), `routing.openstreetmap.de` (car, bike
and walking routes), `valhalla1.openstreetmap.de` (walking and wheelchair routes, speed limits), `photon.komoot.io`
(address search, the address at a point), `gbfs.nextbike.net` (WienMobil bikes), `data.wien.gv.at` (roadworks),
`warnungen.zamg.at`, `gis.lfrz.gv.at` and `openholidaysapi.org` (warnings, river gauges, holidays). Not
`nominatim.openstreetmap.org`: named by `worker.js`, never asked from a phone (`NOT_ASKED`). A host `worker.js` names
that is on neither list stops `scripts/app_bundle.py`, so the list grows only on purpose. Two native paths ask a
service directly, while the page sleeps (the screen locked): riding along asks the Wiener Linien's monitor for the next
stops every 30 s (both apps), and on the iPhone a navigation off its route asks FOSSGIS's OSRM for a new one (see "The
iOS app" below). Moving these onto `api.nenaj.at` too is open (native code in both apps).

The user agent is `nenaj-maps-app/1.0 (+https://github.com/marselnenaj/tiny-maps)`. It names the app and its source,
as the services' fair-use rules ask. It does not begin with "tiny": `data.wien.gv.at` answers every user agent that
begins with "tiny" with an empty error 500 (seen on 2026-12-04, `tiny-maps-app/1.0` included).

## What the page expects of the WebView

- JavaScript with ES modules and `import()`, module Web Workers (MapLibre's from `/maplibre-gl-worker.mjs`), WebGL,
  WebAssembly (the German voice), `localStorage` for the settings, `fetch` with CORS to `https://tiles.openfreemap.org`.
- No service worker. The pages register none inside the apps (`data-app`), and the bundle has no `sw.js`; do not set
  one up from the native side either.
- Location: the location button and navigation use `navigator.geolocation`. Android: the location permission at
  runtime, `setGeolocationEnabled(true)` and `WebChromeClient.onGeolocationPermissionsShowPrompt` allowing the app's
  origin. iOS: `NSLocationWhenInUseUsageDescription` in Info.plist.
- Sound: spoken directions and sound effects start after a tap. iOS: `allowsInlineMediaPlayback`.
- Links to other sites (OpenStreetMap, the services' pages, nenaj.at, the credits open them with `target="_blank"`)
  open in the system browser; links within the origin stay in the WebView (Android: `shouldOverrideUrlLoading`,
  iOS: `decidePolicyFor` and `createWebViewWith` for new windows).
- Sharing: the page calls `navigator.share({ title, url })` on touch screens where there is one, else
  `navigator.clipboard.writeText(url)`. The address it shares is the same view on the website
  (`https://maps.nenaj.at/wien#map=...`), never the app's own.
- Edge to edge: the page uses `viewport-fit=cover` and the safe-area insets itself. Keep the text zoom at 100 %
  (Android: `settings.textZoom = 100`); the page has its own text size setting.
- Android: the back button goes back in the WebView's history while it can.

Nothing has run in WebKit yet (the desktop stand-ins below are Chromium, as Android's WebView is). The iOS app
answers byte ranges and brings its own location, sharing and wake lock (see "The iOS app"). Check each of these on a
phone:

- The origin `tinymaps://app`: that WebKit treats it as one origin for the pages, their module scripts, `fetch` to
  `/__up/` and `localStorage`, and that `location.origin` is `tinymaps://app`.
- MapLibre finds its worker by itself only on http and https. On the app's own scheme the page names it
  (`tinymaps://app/maplibre-gl-worker.mjs?v=...`), so WebKit must load that module worker through the scheme handler:
  check that the map draws.
- Sound effects and the radio's announcements: WebKit's audio element may ask byte ranges (`Range: bytes=...`); the
  app answers them with 206, `Content-Range` and `Accept-Ranges: bytes`. Check that they play.
- Location, sharing and the screen kept on during navigation, through bridge.js on the app's own scheme.

## Trying it on a desktop computer

`local/phone/serve.mjs` is the native side in Deno, rule by rule as above, on `http://127.0.0.1`.
`local/phone/test.mjs` opens Wien from it in Chromium and checks live vehicles, a station's departures, an address
search, a walking route, an Öffi trip and a car route with speed limits, with no request to maps.nenaj.at or
world.nenaj.at, no `/api/` request leaving the page, no service worker and no console error.

```sh
python3 -I scripts/app_bundle.py "$TMPDIR/phone"
PORT=9430 deno run -A local/phone/serve.mjs "$TMPDIR/phone" > "$TMPDIR/serve.log" &
node local/phone/test.mjs <path to playwright-core/index.mjs> http://127.0.0.1:9430 "$TMPDIR/serve.log"
```

## What the apps do not have

- The speed limit sign on long drives: `worker.js` asks Valhalla for the limits with a POST, which the layer turns into
  a GET. Valhalla's server refuses addresses of about 8 KB and more (measured: 7.8 KB passed, 10.3 KB did not), so a
  request longer than 7.8 KB is not sent and that route has no sign; that is about 1,000 to 1,300 points of the route
  (measured with test lines; how many kilometres that is depends on the road).
- The list pages (`/orte`, `/en/places`), the sitemap and the link previews stay on the website.
- No web analytics.
- The Worker's per-address limits count per app: a guard for the services' fair use.
- The live times come at the website's pace when `api.nenaj.at` answers (two minutes, new vehicles after 25 s: the
  relay's pace header does not pass `/__up/`), and every 60 s, new vehicles after 20 s (`LIVE_EVERY` 60 and
  `LIVE_FRESH` 20 in the layer's `env`) while the phone's own `worker.js` answers.

## Riding along

In the apps a ride along goes on with the app closed: the person picks the stop to get off at ("Hier aussteigen" in
the vehicle's stop list), chooses whether every stop is announced or only that one, closes the app and listens to
music; before each stop the music goes quieter for the announcement, and before the stop to get off at there is an
announcement of its own and the phone vibrates. The screens are on the page "Apps" of the Bogen file "tiny vienna".
The website is unchanged.

The page and the app share the work:

- `site/app.js` hands the app the trip when the ride starts (`ride.start`: line, direction, colour, each stop with
  its name, place, time by the vehicle's real time where the map knows it, and its platforms, the next stop, the stop to
  get off at, every stop or not, and the app's words for its notification in the page's language). It renders the
  announcements with its own voice (tiny-voca-de, tiny-voca-english in English), the stop to get off at first, then the next
  twelve stops in order, each as a WAV with the chime before it, and hands each over with its text (`ride.clip`).
  While it is in front it tells the app when the vehicle left a stop (`ride.say`) and the times every 10 s
  (`ride.times`); the choice of stop (`ride.exit`) and the end (`ride.stop`) as they happen.
- The app says every announcement of the ride itself, in front too, and only once each: `RideEngine` (Android
  `RideEngine.kt`, iOS `AppCore/RideEngine.swift`, the same rules) says which stop is due. A stop is announced when
  the vehicle has left the stop before it, as on board: with a fresh position (at most 30 s old, accurate to 150 m) on
  the stretch the vehicle is on (within 200 m of the line from the stop it left to the next) when the person was at
  that stop and is now 100 m from it, or is past it towards the next; otherwise (the U-Bahn underground, no location
  allowed, or the person waiting at a stop further ahead to board there) 20 s after the vehicle's time there. The ride ends when the stop to get off at is
  left (or was reached three minutes ago), at the last stop, after 90 minutes without a stop left, or by "Fahrt
  beenden". While the page sleeps the app asks the Wiener Linien for the next two stops' real times every 30 s and
  moves the times of the stops after them by as much.
- An announcement without a clip (one not rendered yet, a language without the page's voice) is said by the phone's
  speech engine from its text.
- The app answers with `tinymaps` events in the page: `ride.said`, `ride.ended`, `ride.exit` (changed in the
  notification), `ride.permission`.

The channel: on iOS `bridge.js` and the message handler `tinymaps`; on Android `res/raw/bridge.js` (a document-start
script) and the message listener `tinymapsNative`, both only for the app's own origin and main frame. In the page
`window.__tinymaps.post({ op: "ride...." })` sends, a `tinymaps` event on `window` receives.

Android: `RideService`, a foreground service of the type location, started while the app is in front with the
location allowed while in use (no background location permission, no Google services: Android's own
`LocationManager`), with the notification "Du fährst mit der 6 Richtung Burggasse-Stadthalle", the next stop, the stop
to get off at and the buttons "Fahrt beenden" and "Nur Ausstieg ansagen". `Announcer` asks for the audio focus
`AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK` (usage navigation guidance, content speech) for each announcement and gives it
back after it, so Android makes the music quieter and brings it back. The ride goes on when the app is swiped away
from the recent apps; the notification ends it.

iOS: `RideController` keeps Core Location running in the background (`UIBackgroundModes` location and audio,
`allowsBackgroundLocationUpdates`, no automatic pause, the blue indicator), which keeps the app alive for the ride
with the permission "While Using". After a ride that ended at its stop, the next ride (started in front) asks once for
"Always"; with it the next stops and the stop to get off at are also watched as regions (at most 20), so iOS can start
the app again there should it have ended it. The ride is kept on the device while it lasts (the trip, where it is,
what was said, the clips, `Application Support/ride/`), so a ride started again that way goes on where it was.
Each announcement sets the audio session to `.playback` (mode `.voicePrompt`) with `.duckOthers` and
`.interruptSpokenAudioAndMixWithOthers`, plays, and deactivates it with `.notifyOthersOnDeactivation`, so the music
comes back up. The stop to get off at vibrates three times. Swiping the app away on an iPhone ends it and its position
updates; with "Always" the next watched stop starts it again and the kept ride goes on, without it the ride ends there.

Tested so far:

- `apps/ride-fixtures.json` (`scripts/ride_fixtures.py`): six rides (every stop with a position and walking away at
  the stop, only the stop to get off at underground, the page in front, only the last stop, a stale position, turned
  on at a stop further ahead and boarding there); the
  Android test (`gradlew testDebugUnitTest`) and the iOS test (`swift test`) run the same rides.
- On the Android 16 emulator (Tomacco): the explainer, the location and notification prompts, the stop chosen in the
  list, then the app in the background while a GPX ride on the 6 from Eichenstraße to Westbahnhof played (Tomacco
  `gpx.play`): every stop announced with the page's voice as the position left the stop before it, each under the
  transient may-duck focus (`dumpsys audio`), the real times moved by the Wiener Linien's, "Please get off here" at
  Westbahnhof, the ride over after walking away, the notification gone.
- Only a phone can show: the music really ducking under the announcement (the emulator plays no music), the
  vibration, and on an iPhone everything of `RideController` (the virtual iPhone did not start on 2026-12-04).

## Entdeckt (explored areas)

The opt-in fog of war (`site/explored.mjs`, [explored.md](explored.md)). The page tells the app whether it is on with
`window.__tinymaps.post({ op: "explored.state", on })` (at the start once it is on, and on every change), and takes
positions from the app as a `tinymaps` event:

```js
{ kind: "explored.fixes", fixes: [{ lat, lon, acc, t }, ...] }   // acc in metres, t in ms since 1970, oldest first
```

The page applies its own rules (accuracy 30 m or better, its own times, jumps and trains left out), so the app may
hand over a batch collected in the background when the page comes back. Not built natively yet. When it is: only
while `explored.state` is on, and only with cheap sources: on iOS significant-location changes and visits
(`startMonitoringSignificantLocationChanges`, `startMonitoringVisits`), not continuous background GPS; on Android a
low-priority request (`PRIORITY_BALANCED_POWER_ACCURACY`) with batched updates. In front, the page needs nothing from
the app: it records from the positions the map already has, and with "Unterwegs aufzeichnen" from its own
`watchPosition` without high accuracy, which bridge.js answers from Core Location at 100 m accuracy. Check on a phone
how many of those fixes come in at 30 m or better; if too few, that watch may need `enableHighAccuracy`.

## The Android app

`apps/android`: Kotlin, one Activity with a WebView, built with the Gradle wrapper (Gradle 9.6.1 and the Android
Gradle plugin 9.5.3, which compiles the Kotlin itself). Application id `at.nenaj.tinymaps`, Android 8.0 (API 26) and
newer, built for and targeting Android 16 (API 36), the level Google Play requires since 31 August 2026. No analytics
and no Google services: WebView's Safe Browsing and its usage statistics are switched off, the location comes from
Android's own `LocationManager`, and the app keeps no cookies.

- The bundle lies in the APK's assets as `www/`. Build it into `apps/android/app/bundle/www` before Gradle runs; it is
  not in git, and the build stops when it is missing.
- `AppServer.kt` is the native side of this contract: androidx.webkit's `WebViewAssetLoader` on
  `appassets.androidplatform.net` with one handler for `/` (the route table, every file with its type from
  `phone/app.json`, `404.html`), and `/__up/` with `HttpURLConnection`. An answer of a service is read up to 4 MB
  before it goes to the page, so a body that breaks off can be asked again; a larger one streams on as it comes.
- `MainActivity.kt`: the WebView's settings, Android's location permission (asked the first time the page wants the
  location, for the app's own origin only), links to other sites in the browser, the back button through the page's
  history, the page's channel (`res/raw/bridge.js`: the system's share sheet, which Android's WebView lacks, and riding
  along), links to the website opened in the app. Turning the phone, a keyboard or dark mode do not load the page
  again.
- The page lies between the status bar and the navigation bar, with the HUD's dark ink behind both: on the Android 16
  emulator the WebView handed the page no safe-area insets (the search bar lay under the clock), so the app pads the
  WebView by the system bars, the display cutout and the keyboard itself.
- Riding along with the app closed: `RideHub`, `RideEngine`, `RideService`, `Announcer` (see "Riding along").
- The launcher icon is `apps/icon-1024.png`; `apps/android/icon.py` puts it into the 66 dp every launcher shows whole.

Debug builds also write the page's console to the log (`adb logcat -s TinyMaps`), one line for every answer of
`/__up/`, `map ready: <city>` once a map is up, and the ride's steps (`ride: ...`). Their pages can be inspected with
`chrome://inspect`, and they open another page when asked (`adb shell am start -n at.nenaj.tinymaps/.MainActivity
--es page /wien`; a shared link's hash works there too).

### Building it

On GitHub: the workflow "android app" (`.github/workflows/android.yml`) runs for every release (called by
`release.yml`), by hand under Actions, and for a push to a branch `apps/...`. It builds the bundle,
`tiny-maps-android-unsigned.apk` and `tiny-maps-android-unsigned.aab` (release) and `tiny-maps-android-debug.apk`,
runs the ride engine's test, checks that every file of the bundle is in all three, and starts the debug APK on an
Android 16 emulator, where the maps of Austria, Wien and the world have to come up. The artifact `android` holds the
files, `android-emulator` a screenshot and the log of every page. `release.yml` attaches the unsigned APK and AAB to
the release once both the release and this workflow are done; the release never waits for the app. Its bundle has
neither the data that is not in git nor the legal pages (see "Building the bundle").

On a computer with the Android SDK (platform 36) and JDK 17 or newer:

```sh
python3 -I scripts/app_bundle.py apps/android/app/bundle/www --data ~/Work/tiny-vienna/site
cd apps/android && ./gradlew testDebugUnitTest bundleRelease assembleRelease \
  -Ptinymaps.versionName=1.0.0 -Ptinymaps.versionCode=1
# -Ptinymaps.buildDir=/some/other/disk/build puts the build output elsewhere
```

### Signing a release

The upload key was made with Tomacco (`release.keystore`): `~/.config/tiny-maps/release.keystore`, alias `upload`,
RSA 4096, valid until 2054, its password in `~/.config/tiny-maps/release.keystore.password` beside it. Neither ever goes
to GitHub or into this repository. Keep a copy of both somewhere safe: with Play App Signing Google keeps the key that
signs the app on phones, and a lost upload key can be reset in Play Console; for an APK handed out directly, every
update needs this same key.

```sh
tomaccoctl call release.sign '{"path":"<app-release.aab>","output":"<tiny-maps-1.0.0.aab>",
  "keystore":"<home>/.config/tiny-maps/release.keystore","password_file":"<home>/.config/tiny-maps/release.keystore.password","alias":"upload"}' --wait
tomaccoctl call release.verify '{"path":"<tiny-maps-1.0.0.aab>"}'
```

The same signs the release APK for people who install it themselves (`adb install`, or open the file on the phone).
The debug APK of a workflow run is signed with a key of that run: installing it over an app with another signature
fails, so uninstall the app first.

## The iOS app

`apps/ios` is a SwiftUI app with one `WKWebView`, built on Linux with [xtool](https://github.com/xtool-org/xtool) from a
Swift package (`Package.swift`, `xtool.yml`, `Info.plist`). Bundle id `at.nenaj.tinymaps`, name "tiny maps", iOS 17 and
newer, the iPhone only for now (the App Store would want iPad screenshots and an iPad check first), every orientation
but upside down. The icon is `apps/icon-1024.png`. `TinyMaps.entitlements` asks for the associated domains
maps.nenaj.at and world.nenaj.at (universal links, see "Links that open the app").

```sh
python3 -I scripts/app_bundle.py apps/ios/Web --data ~/Work/tiny-vienna/site   # the bundle, as the folder Web
                                                  # (not in git; a real folder: xtool copies a symlink as a symlink)
cd apps/ios
xtool dev build                                   # xtool/TinyMaps.app, unsigned
xtool dev build --configuration release --ipa     # xtool/TinyMaps.ipa, unsigned
xtool dev run                                     # signed, onto a connected iPhone (needs the Apple account xtool
                                                  # is logged in with: it sets up the app's id and a profile there)
swift test                                        # AppCore on Linux; TINYMAPS_BUNDLE=$PWD/Web also checks every file
```

`Sources/AppCore` is everything without WebKit, so `swift test` runs it on Linux: `Router` (which file or service
answers an address, by the rules of "Answering a request"), `ByteRange`, `UpstreamClient` (`/__up/`) and `RideEngine`
(see "Riding along"). Besides the files below, `RideController.swift` keeps a ride along going with the app closed.
`Sources/TinyMaps` is the app around it:

- `SchemeHandler.swift`: `tinymaps://app`. Files are read away from the main thread and go out with their type from
  `types`, `Content-Length` and `Accept-Ranges: bytes`; a request with one byte range gets 206 and `Content-Range`
  (WebKit's audio element plays the radio's announcements from such requests), one that starts past the end 416.
  A task WebKit stops is never answered again, and its request to a service is called off.
- `/__up/` (`Upstream.swift` in AppCore): an ephemeral `URLSession` without a cookie store, credentials or cache, the
  app's user agent and no header of the page. The session follows no redirect: each one is checked against the list
  (https, no port, at most `maxRedirects`), anything else is 502. One time limit (`timeoutSeconds`) for the whole
  exchange, 504 after it; no answer, or one that broke off, is asked once more, an error status never.
- `MapView.swift`: the web view. Edge to edge (`contentInsetAdjustmentBehavior = .never`, so the page gets the safe
  area insets), no bounce, no back and forward swipes, no link previews, `allowsInlineMediaPlayback` and no tap needed
  for sound (navigation speaks by itself), the sea's colour behind the page while it loads, the status bar dark over
  Austria and the cities and light over the world. Pages of the app stay in the one web view, also those meant for a
  new window; http, https, mail and phone links open in Safari and their apps. When iOS ends the page's process, the
  page loads again where it was. Debug builds can be inspected with Safari on a Mac.
- `bridge.js` and `Bridge.swift`: what the page cannot have on the app's own scheme (below).

### No secure context

A scheme handled by a `WKURLSchemeHandler` is not one WebKit counts as secure, and the host `app` is not
`localhost`, so a page on `tinymaps://app` is no secure context (expected from WebKit's rules, not yet seen on a
phone). The app does not depend on either answer. What the page and `worker.js` would need a secure context for, and
what the app does:

| What | Who uses it | In the iOS app |
| --- | --- | --- |
| `navigator.geolocation` | the location button, navigation | refused by WebKit: bridge.js answers it from Core Location |
| `navigator.share`, `navigator.clipboard` | the share buttons, the photo mode, the favourites' file | not there: bridge.js opens the share sheet (links and files, files up to 25 MB as base64), or copies to the pasteboard; a page download (`<a download>`, blob:) also lands in the share sheet |
| scrolling, zoom, tap flash, callouts | the page is one fixed screen | the web view neither scrolls nor zooms (a focused field cannot push the page up); the keyboard's height over the web view comes from `MapView.keyboard()` (bridge.js `answers.keyboard`: `--kb`, `data-kb-h`), the page takes the larger of it, less what its layout viewport gave up, and of the visual viewport's shortfall (app.js, docs/sheets.md); each change is one line in the phone's log, "tiny maps keyboard: ..." from the app and "tiny maps page kb: ..." from the page (the viewports, the planner's box, the focused field); bridge.js turns off the tap flash, the long-press callout and text selection outside fields |
| `navigator.wakeLock` | navigation keeps the screen on | not there: bridge.js turns the idle timer off while a lock is held |
| `crypto.subtle` | `worker.js`, only for the security policy of its HTML pages | not needed: the layer runs only `/api/` requests through `worker.js` |
| service worker, Cache Storage | the website keeps its files on the device | not needed: the pages register none in the apps, the layer brings its own `caches.default` |

The app puts `bridge.js` into each of its pages before their own scripts (a `WKUserScript` at document start, main
frame only). It stands in for `navigator.geolocation`, `navigator.share`, `navigator.canShare`, `navigator.clipboard`
and `navigator.wakeLock`, even where WebKit would have them, so the page meets the same behaviour on every iOS version
and the position needs one permission prompt only, the app's. It asks the app through the message handler `tinymaps`
(only from the app's own pages, main frame), and the app answers through `window.__tinymaps.answer()`:

- The position: permission is asked at the first request, not at launch (`NSLocationWhenInUseUsageDescription`, in
  English in `Info.plist` and in German in `Localized/de.lproj`). Core Location runs while a request is open: to 100 m
  for the quick first fix, as precisely as it can when `enableHighAccuracy` asks for it, and stops when none is left.
  A request takes only a position no older than its `maximumAge` (Core Location may first hand over one it kept); the
  time limit counts from the permission on, as in browsers; a direction or speed Core Location does not know is
  `null`. A refused permission is error 1 (in both apps the page then asks to allow it for tiny maps in the phone's
  settings, since the phone asks only once), a time limit passed is 3.
- Sharing: the share sheet with the address the page shares (on an iPad as a popover from the middle of the map);
  closing it rejects with `AbortError`, as in browsers.
- The wake lock: held while navigation runs, released when the page is hidden (app.js asks again when it comes back).
  A new page ends whatever the old one held.

`apps/ios/Tests/bridge.mjs` runs the bundle in Chromium with all of the table taken away and a stand-in for the app's
side, and checks the page with bridge.js (live vehicles and an address search through `worker.js`, the location
button, a refused permission, time limits, `watchPosition`, sharing, the wake lock):

```sh
python3 -I scripts/app_bundle.py "$TMPDIR/phone"
PORT=9430 deno run -A local/phone/serve.mjs "$TMPDIR/phone" > "$TMPDIR/serve.log" &
node apps/ios/Tests/bridge.mjs <path to playwright-core/index.mjs> http://127.0.0.1:9430
```

### Languages

The page picks its language from `navigator.languages`. A web view may report only the languages an app declares,
so `Info.plist` lists the page's 51 languages in `CFBundleLocalizations` (with `CFBundleAllowMixedLocalizations`).
Check on a phone set to another language that the page follows it.

### Notices and the App Store's legal fields

The app is the web page, so the notices of the page come with it as they are: the notice before the first navigation
(`#navNotice`, once per device, "Verstanden" kept as `tv-nav-ok`), the question before speed camera announcements
(`#camAsk`; the announcements only speak in Austria, at least 1 km from the border, never in Germany or Switzerland),
and the small "ohne Gewähr" lines under departures, opening hours, aircraft and the like (Bogen "tiny vienna", page
"Hinweise"). Nothing in the Swift code has to change for them: the app's spoken words come from the page (`nav.say`),
which never sends a speed camera announcement outside Austria.

For the App Store listing nothing more is needed than Apple's standard licence agreement (the "Standard Apple EULA",
App Store Connect's default: leave the licence agreement field empty) and the privacy policy's address
(`https://maps.nenaj.at/datenschutz`, English `https://maps.nenaj.at/privacy`). The terms of use and liability stand
in the legal pages the bundle carries (`impressum.html` / `legal.html`, section "Nutzungshinweise und Haftung" /
"Terms of use and liability"), which the notice links to.

### Still open

- Signing: `xtool dev build --sign` signs with the Apple account xtool is logged in with, but only for development: a
  development profile for the account's registered devices, `get-task-allow`, and an app id of xtool's own making
  instead of `at.nenaj.tinymaps`, without the associated domains. The
  App Store needs a distribution signature for `at.nenaj.tinymaps`: Tomacco's `ios.store_ship` builds and signs it from
  this xtool project with an App Store Connect key (the `.p8` file stays the owner's) and validates it offline.
- The App Store reads the icon from an asset catalog. xtool on Linux makes none: the app carries the 1024 px icon as a
  file (`CFBundleIconFiles`), which a phone shows; `ios.store_ship` is where an asset catalog has to come from.
- Nothing of the iOS app has run yet: the virtual iPhone did not start on 2026-12-04 (its guest tools did not install),
  and installing on a phone waits for the owner. The Swift code compiles for iOS (xtool, iOS 26 SDK) and AppCore's
  tests, the ride engine's included, pass on Linux.

## Siri, other apps and navigation with the screen locked (iOS)

Design: Bogen file "tiny vienna", page "iOS App" (every screen and a written spec).

### Opening the map from outside

`Router.swift` (`AppRouter`) is the one way in for Siri, the Shortcuts app and other apps. It loads the map page open
now (the world when none is) anew, with `?go=<n>` (so the web view really loads it) and a fragment the page reads at
its start:

| Fragment | What the page does |
| --- | --- |
| `#ziel=<lon,lat>&zn=<name>&navi&los` | the route there and the start sheet, which starts the navigation by itself after three seconds (`los`, only in the apps); the start button fills up as it counts, the other button stops it |
| `#suche=<words>&navi&los` | the words searched as if typed: a saved place of that name, else the only place of the map with exactly that name, else the address search's answer when it gives one, is taken at once; more than one: the planner's list, the nearest first, and a tap goes on the same way |
| `#ort=<lon,lat>&name=<name>` | the place's card, as a shared link opens it |
| `#suche=<words>` | the same search without a navigation |

The page sends the saved places (home, work, favourites) to the app on every change (`favs`), for Siri.

### Siri

`Intents.swift`: App Intents and App Shortcuts, German in the source (`CFBundleDevelopmentRegion` is `de`), English in
`Localized/en.lproj/AppShortcuts.strings` and `Localizable.strings`. A sentence for Siri can hold no free words, only
a value Siri knows beforehand (an entity or an enum), so:

- "Navigiere mit tiny maps" / "Navigate with tiny maps": Siri asks "Wohin?" and takes any words (`#suche=`).
- "Navigiere mit tiny maps nach Hause", "... zur Arbeit", "... zu <saved place>", "Zeig <saved place> in tiny maps".
- "Beende die Navigation in tiny maps": ends a navigation without opening the app.
- In the Shortcuts app every action takes free words.

`INAlternativeAppNames` lets Siri hear "Tiny Maps" and "Tinymaps" as the app's name.

Siri reads `Metadata.appintents` in the app, which Xcode makes after linking. On Linux the toolkit Tomacco installs
(omarchy-apple-dev, `tools/appintentsmeta.py`) makes the same files from the `.swiftconstvalues` that the build already
writes, and trains the sentences for the development language with Xcode's SiriSSUKitModel resources. Those come out
of an Xcode `.xip` without unpacking it (the resources folder of `SiriSSUKitModel.framework`). Run it after every
build, before signing:

```sh
python3 -I <toolkit>/tools/appintentsmeta.py --module-name TinyMaps --bundle-identifier at.nenaj.tinymaps \
  --output xtool/TinyMaps.app --binary-file xtool/TinyMaps.app/TinyMaps --sdk-root <iPhoneOS.sdk> \
  --xcode-version 27B52 --ssu-resources <SiriSSUKitModel resources> \
  --const-values .build/out/Intermediates.noindex/TinyMaps.build/Debug-iphoneos/TinyMaps-t.build/Objects-normal/arm64/*.swiftconstvalues
```

### Navigation with the screen locked

WebKit stops the page's scripts when the iPhone is locked. So once a navigation starts in the app, the app says every
move itself, also while the page is in front, each only once (`NavEngine` in AppCore, tested with `swift test`, and
`NavController`). The rules are the page's (`navUpdate`, `announce` in `site/app.js`): the position projected onto the
route, one announcement per distance band (a car 500, 200 and 50 m ahead, a bike 200, 60 and 15, on foot 80 and 15),
two moves close together as one sentence, the destination once ahead (car and bike) and on arrival, off the route
twice in a row means a new route. A move that first comes up nearer than its band is said with its distance in steps
of 50 m.

Messages (`window.__tinymaps.post`, and `tinymaps` events back):

- `nav.start` (the route's line and steps, the profile, the destination, the voice's language and the page's words:
  the moves by type and direction, the sentence patterns, the distances as said), `nav.route` after the page planned
  again, `nav.stop` when it ends, `nav.voice` for the announcements switch, `nav.hello` when the page comes back.
- `nav.need` asks the page for the sentences of the route, nearest first; the page renders them with its own voice
  and answers each with `nav.clip` (text and WAV). A sentence without its clip is said by the phone's speech engine.
- The page's other words while navigating (a speed camera, the bike pushed) go to the app as `nav.say`.
- Off the route while the page sleeps, the app asks `api.nenaj.at/api/route` (with `Origin: https://maps.nenaj.at` and
  the app's user agent) and hands the route to the page as `nav.rerouted` when it is back; the page in front plans again
  itself.
- `nav.ended` (arrived, or Siri ended it).

Core Location runs in the background for it (`allowsBackgroundLocationUpdates`, no automatic pause, the blue
indicator, "While Using" is enough); each announcement sets the audio session to `.playback`, mode `.voicePrompt`,
with `.duckOthers` and `.interruptSpokenAudioAndMixWithOthers`, and deactivates it after with
`.notifyOthersOnDeactivation`, so the music comes back up. Only with a voice for the page's language and the
announcements on.

### Dynamic Island and Live Activities

Design: Bogen file "tiny vienna", page "Dynamic Island" (every activity compact, minimal, expanded and on the lock
screen, and the plan). Four kinds run now, one activity per kind at most:

| Kind | Starts | Kept current by | Ends |
| --- | --- | --- | --- |
| `nav` | a navigation starts | the app, after every position (`NavController` to `LiveController.nav`), also locked | at the destination (its last picture stays two minutes), or with the navigation |
| `ride` | "Mitfahren" on a vehicle | the app, every second (`RideController` to `LiveController.ride`), also locked | after getting off or at the terminus (stays a minute), or with the ride |
| `departure` | the pin on a departure of a station's board | nobody has to: the countdown runs in the system; the page sends new times while the board is open | a minute after the last departure it knows, when the app next runs; or with the pin |
| `flight` | "Folgen" on an aircraft | the page, every ten seconds while it is in front | with "Folgen"; five minutes after landing |

Everything is local: no push, no server, no App Group. `Sources/LiveShared` holds what an activity shows
(`LiveState`: plain values, only what is on screen, far below the system's 4 KB; tested on Linux) and
`LiveAttributes`. `Sources/TinyMapsLive` is the widget extension (`PlugIns/TinyMapsLive.appex`, bundle id
`at.nenaj.tinymaps.LiveActivity`, `LiveActivity/Info.plist`): the island's three sizes, the lock screen in the dark
HUD look or on paper (the system's light appearance), and the small size for the watch's Smart Stack on iOS 18. It
carries Barlow Condensed and its English words (`LiveActivity/en.lproj`; German in the source).
`Sources/TinyMaps/LiveController.swift` starts, updates and ends the activities.

Rules the code follows:

- An update goes out only when what is shown changed, once a second at most (`LiveThrottle`). So the values are
  rounded before they are compared: metres to 10 below 100 m, to 50 below a kilometre, to 100 above; the arrival to
  the minute; the way left to 100 m.
- An activity can only start while the app is in front (a rule of iOS); all four start from a tap in the app. One
  that could not start is tried again with the next state. Only `live.start` starts one of the page's: a
  `live.update` for an activity that a button of the island ended meanwhile is dropped.
- The expanded island may be 160 points high: with its buttons it has three rows at most (the navigation's progress
  line is on the lock screen only).
- A board gives minutes, not seconds: a pinned departure's countdown can be up to a minute off.
- The island opens with a sound (an alert) for the stop to get off at, once, and, only with the announcements off,
  for the move right ahead. With the announcements on the voice says the move and the island stays as it is.
- What does not come from the app counts by itself: the departure's countdown and the flight's bar are timer views.
  At the departure time the system draws the view again (`staleDate`), once: the departure after it with its own
  countdown, or "abgefahren". Without the app running nothing draws it a third time, so that countdown then stays at
  0:00 until "Nächste" is pressed or the app runs again. A
  flight's height and speed are shown for 90 seconds after the page's last word, then the landing time takes their
  place.
- iOS ends an activity after eight hours and keeps it on the lock screen for four more; a navigation that long gets
  a new one the next time the app is in front.
- At the app's start, activities that nothing keeps current any more end (`boot`): a navigation never outlives the
  app, a ride along does when `RideController` took it up again.
- The lock screen shows what the island shows (the next street, the stop to get off at, the destination's name) to
  anyone holding the phone, and has no buttons. Settings, tiny maps, Live Activities switches all of it off; the app
  then starts none (`areActivitiesEnabled`).

The buttons of the expanded island are App Intents (`LiveActivityIntent`), run by iOS in the app without opening it:
end the navigation, announcements on or off, end the ride, the next departure, unpin, stop following. Each exists
twice under the same name, in `Sources/TinyMaps/LiveIntents.swift` (does the work) and
`Sources/TinyMapsLive/LiveIntents.swift` (gives the button its intent).

Messages (`window.__tinymaps.post`, only when `window.__tinymaps.live` is true, which the Android app and a browser
do not have):

- `live.start` and `live.update` with `kind: "departure"` (`line`, `colour`, `vehicle` "tram", "bus" or "rail",
  `towards`, `station`, `at` and up to two `later` in milliseconds, `live`, `late` in minutes) or `kind: "flight"`
  (`callsign`, `type`, `from`, `to`, `fromCity`, `toCity`, `departed`, `lands`, `phase`, `altitude` in metres,
  `speed` in km/h, `progress` 0 to 1). `live.end` with the kind. `live.hello` when the page comes to the front.
- Back, as `tinymaps` events: `live.ended` (`which`) when a button of the island ended it, `live.state` (`running`,
  `ended`, `allowed`) as the answer to `live.hello`, `nav.voice` (`on`) when the island switched the announcements
  and again with `nav.hello`, as is a `nav.ended` the page slept through.
- Not hooked yet: flying along with an aircraft (the cockpit) has no activity, only "Folgen" has.
- `nav.start` carries the destination's `name` for the island.

Building: xtool builds the extension from `xtool.yml` (`extensions`). Two things the build needs that xtool does not
do by itself:

- An extension starts at Foundation's `NSExtensionMain`, and the linker (`ld64.lld -dead_strip`) then drops every
  line of the widget, leaving an extension of 49 KB that iOS finds no widget in. `Package.swift` links the target
  with `-u _main`, which keeps it. Check after a build: `PlugIns/TinyMapsLive.appex/TinyMapsLive` is several hundred
  KB. For the same reason `LiveController` names the buttons' intents once (`buttons`): nothing else in the app
  refers to them.
- The App Intents metadata, for the app as before and for the extension as well (`--module-name TinyMapsLive
  --bundle-identifier at.nenaj.tinymaps.LiveActivity --output xtool/TinyMaps.app/PlugIns/TinyMapsLive.appex`, the
  const values of `TinyMapsLive-t.build`).

`apps/ios/scripts/dev-ipa.sh OUT.ipa` does all of it in one go, in a copy of `apps/ios` on the data disk: the web
bundle (or a finished one, `WEB=`), the build, the check that the extension has its code, both metadata runs, the
signature, and a check of the result (each bundle signed for its own id by the same team, with its own profile, the
versions equal). `SIGN=no` stops before the signature.

Signing: `tools/sign-dev.sh` signs `PlugIns/*.appex` before the app and wants a profile per bundle id in its
development folder, so the extension's App ID has to be registered once (`tools/provision-dev.py --bundle-id
at.nenaj.tinymaps.LiveActivity`; no capability is needed for Live Activities without push). Without that profile
`sign-dev.sh` stops with "no profile for at.nenaj.tinymaps.LiveActivity". `LiveActivity/Info.plist` repeats the
app's version and build: keep them equal.

Tests: `swift test` (`LiveSharedTests`: rounding, the ride's strip, the page's messages, the size of a state, the
throttle); `node apps/ios/Tests/live.mjs <playwright-core/index.mjs> <address of local/serve.mjs>` (the pin on a
board, its messages, the navigation's name and the announcements button, no pin in a browser).

Only a phone can show the rest. The checklist for the first build on an iPhone with a Dynamic Island:

1. Start a navigation, go to the home screen: the arrow and the metres are in the island and count down while
   moving; a long press opens it (street on its blue sign, arrival, the way left, two buttons).
2. Lock the phone: the same on the lock screen, dark, and on paper with the light appearance; no buttons there.
3. "Ansagen aus" in the island: the voice stops, the button reads "Ansagen ein", and the page's switch is off when
   the app is opened again. With the announcements off, the island opens with a sound before a turn.
4. "Beenden" in the island with the app in the background: the island empties at once; the app, opened again,
   shows no navigation.
5. Arrive: the island shows the flag and the destination, and is gone two minutes later.
6. Ride along on a tram or the U-Bahn: the line's badge in its colour (round for tram and bus), the next stop and
   its countdown. Pick a stop under "Wo steigst du aus?": the compact island counts down to it; one stop before, the
   island opens with a sound, "Hier aussteigen". After getting off the activity stays a minute.
7. Pin a departure on a station's board, close the app: the countdown runs. Wait until it reaches zero: the next
   departure takes its place (with only one known: "abgefahren"). "Nächste" and "Lösen" work without opening the
   app.
8. Follow an aircraft, go to the home screen: callsign, phase, height and speed; after a minute and a half the
   landing time instead; the bar moves on. "Folgen beenden" ends it, and the app no longer follows when opened.
9. A navigation and a pinned departure at once: the navigation has the island, the departure is the small circle.
10. Settings, tiny maps, Live Activities off: nothing appears, the app works as before.
11. Phone in English: the island's words are English. StandBy (charging, on its side) shows the lock screen view.

What push would add later (needs an APNs key in the developer account and a small sender next to the Worker; not
set up): a flight's values and a pinned departure's real time kept fresh while the app is closed, the departure
ended on time, a charging station that becomes free, a disruption on a pinned line. The Bogen page has these drawn.

### The default navigation app (EU)

In the EU, from iOS 18.4, Settings > Apps > Default Apps > Navigation may name tiny maps. Apple's requirements: the
entitlement `com.apple.developer.navigation-app` (in `TinyMaps.entitlements`; the App ID needs the capability "Default
Navigation", which the App Store Connect API cannot switch on: tick it in the developer portal), the URL scheme
`geo-navigation` (Info.plist), and the background mode `location`. Other apps then hand routes and places over as
`geo-navigation:///directions?destination=...` (with `source` and `waypoint`) and
`geo-navigation:///place?coordinate=<lat,lng>` or `?address=...` (`GeoNavigation` in AppCore, tested). A coordinate
becomes `#ziel=`, words become `#suche=`; the route always starts where the phone is, and stops on the way are not
taken yet. No travel mode comes along: the one picked last in the map applies.

xtool's development signing cannot carry this entitlement (it uses an App ID of its own). A development build for
`at.nenaj.tinymaps` is signed with a development certificate and profile from the App Store Connect API
(omarchy-apple-dev `tools/provision-dev.py` and `tools/sign-dev.sh`).

### Voice search in the app

The page on `tinymaps://app` is no secure context, so WebKit gives it no `getUserMedia` (and no AudioWorklet or
Cache Storage). The app records instead (`MicController`: `AVAudioEngine`, converted to 16 kHz mono Float32, a block
about every 64 ms) between `mic.start` and `mic.stop`, and bridge.js hands the blocks to the voice search
(`window.__tinymaps.mic`; `site/voice-search.mjs` listen takes them as it takes the microphone's on the website).
`NSMicrophoneUsageDescription` (German in `de.lproj`, English in `en.lproj`) is what iOS shows at the first tap.
The route planner's start and goal have the same microphone (one recogniser and one model for all three fields,
docs/voice-search.md "In the route planner"), so all of this serves them unchanged.

On iOS 26 and newer the words come from Apple's own speech recognition on the iPhone (`SpeechController`:
SpeechAnalyzer with SpeechTranscriber, on the device only, alternatives and confidence asked for), not from the
page's model: the voice search asks a "native recogniser" for each listening turn (`window.__tinymaps.speech`:
`check(lang)` once, `prepare()`, `begin()` as listening starts, `finish()` for the readings `{ nbest, conf }` as the
page's model gives them, `cancel()`), and the recording above goes to it as well, so the page's meter, its end of
speech, the matching (`match.mjs`) and the list stay as they are. No download question then: when iOS does not have
the language yet, the app asks once in a sheet of its own and iOS fetches it (AssetInventory).
Every turn gets its own analyzer and its own recognisers (new SpeechTranscriber and DictationTranscriber objects):
an analyzer that takes over a module another analyzer had stops the app (a trap in `SpeechAnalyzer.setWorkers`,
`TranscriberCommon.worker.setter`; the crash of the second tap on the microphone, 2026-12-08). The page's messages
run one at a time (`SerialOps` in AppCore), so rapid taps never start a turn beside another; the readings are
waited for 5 s at most. `MicController` numbers each start and stop: a stop that comes while iOS still answers the
permission ends that start, and there is never a second engine; bridge.js then rejects that start's promise at
once (AbortError), as it does for a start replaced by another, so a caller such as the wake word never waits for ever. Each turn is in the log (`tiny maps speech: turn N
begins / finished / cancelled`). `scripts/test_voice_search.mjs` taps the microphone in a stand-in for the app 24
times in a row (`RAPID_ONLY=1` for that part alone) and checks the page never overlaps them.
`NSSpeechRecognitionUsageDescription` beside the microphone's text. Languages: de (de-AT, de-DE), en, es-MX, ja,
zh-CN, zh-TW, vi, ar, fil, each where Apple has it on the device; otherwise, and before iOS 26, the page's own model:

The speech models (`site/asr`, about 30 MB per language, nine languages) stay out of the bundle. `phone/app.json`
names them as `remote` (`/asr/` from `https://maps.nenaj.at`): the page asks for `/asr/...` as for any file of the
app, after its own question with the size; the app fetches the file from the website the first time (static files,
no Worker request), checks it against the SHA-256 in `asr/manifest.json`, keeps it in Application Support (not in
the backup) and serves it from there afterwards, also offline. ONNX Runtime comes with the voice in the bundle.

`begin(lang, context)` also hands over the 100 street, stop and station names nearest the map (`nearNames` in
`site/match.mjs`); the app sets them as the analyzer's contextual strings (`AnalysisContext`, tag "names"). Apple's
SpeechTranscriber does not use contextual strings yet (DictationTranscriber does, and takes a custom language model,
`SFSpeechLanguageModel`, as well), so for now they change nothing; an older app leaves them out. The names that sound
alike are sorted out on the page either way (docs/voice-search.md, "Names that sound alike").

### Hey Maps in the app

"Hey Maps" (docs/wake-word.md) is off until the person switches it on, and listens only while a navigation runs. The
page's side is done and works in the app as it is today, in the foreground: `site/wake-word.mjs` asks the app for
samples with `window.__tinymaps.mic.start` (16 kHz blocks, as the voice search does) and scores them on the page with
the same code as on the website (`Kws` in `site/kws-worklet.js`). Because the app has one recording, the page stops
that feed when the word was heard, lets the command use the microphone, and starts it again when the command is over.
That costs a bridge message about every 64 ms while a navigation runs, and it ends when the app leaves the
foreground. The native side below removes both limits. It is not built yet; this is what it needs:

1. **`KwsController` (Swift)**, fed from the tap `MicController` already has (`AVAudioEngine`, 16 kHz mono Float32):
   a port of `Kws` (about 150 lines): 25 ms Hann window, 20 ms hop, 512-point FFT (`vDSP_fft_zrip`), 32 mel bands from
   80 to 7600 Hz, log, a ring of 64 frames; every third frame each band's mean is taken off and the model runs: two
   convolutions over time (8 frames x 32 bands to 32 channels, then 5 x 32 to 32, stride 2, ReLU), the maximum over
   the four parts in `seg`, a dense layer of 32 with ReLU, one output through a sigmoid (`cblas_sgemv` is enough:
   17,000 weights). Awake when two scores in a row reach `threshold`, then deaf for 2 s. The weights are read from
   the web bundle's `kws/hey-maps.json` (base64 Float32, little-endian, with their shapes), so an update over the air
   brings a new model without an App Store release.
2. **A parity test** like `scripts/test_kws.mjs`: `report.json` of the training holds one clip's scores ("parity":
   the file, the silence before and after it, the scores); the Swift code must give them within 0.02.
3. **The bridge**: `kws.start { threshold? }`, `kws.stop`, `kws.mute { on }` from the page; `kws.hit { score }` to the
   page. bridge.js offers `window.__tinymaps.kws = { start(onHit) -> Promise, stop(), mute(on) }` only when the app has
   the controller: the page then uses it instead of scoring samples itself (already written, `site/wake-word.mjs`).
4. **Never hearing itself**: the page mutes through `kws.mute` while its voice speaks, but the app knows better when
   sound really plays: no scoring while `nav.say` plays and for 0.6 s after. (`setVoiceProcessingEnabled(true)` on the
   input node would cancel the echo instead, but it changes how music sounds; not needed with the mute.)
5. **One engine for the word and the command**: after `kws.hit` the page calls `mic.start` and `speech.begin` for the
   command. The engine keeps running; the command's consumer is attached to the same tap, no stop and start in
   between (a gap loses the first syllable of the command).
6. **The audio session** while it listens: `.playAndRecord` with `.mixWithOthers`, `.defaultToSpeaker` and
   `.allowBluetoothA2DP`, the built-in microphone as the preferred input, so music over Bluetooth stays in A2DP
   quality and CarPlay or a headset is not switched to the hands-free profile. Back to `.playback` on `kws.stop`.
7. **When it listens**: from `kws.start` (the page sends it only while a navigation runs and the setting is on) to
   `kws.stop` (navigation ended, setting off). With the screen locked it may go on only while the navigation's
   background audio is active; iOS shows the orange microphone dot the whole time, which is honest. The app stops it
   by itself if the page has not confirmed a running navigation for 30 s (a page that died must not leave a
   microphone open).
8. **Privacy**: the samples live in a ring of 1.6 s in memory, nothing is written or sent.
   `NSMicrophoneUsageDescription` gets a sentence for it, German and English: "Mit „Hey Maps“ bleibt das Mikrofon
   während einer Navigation offen und wartet auf diese zwei Wörter. Nichts wird aufgenommen oder gesendet." / "With
   “Hey Maps” the microphone stays open during a navigation and waits for these two words. Nothing is recorded or
   sent."
9. **To measure on an iPhone** before it ships: the share of one core while it listens (expected well under 1 %, see
   docs/wake-word.md), the battery over an hour's drive with and without it, false wake-ups per hour with the radio
   on, and how many of 50 spoken "Hey Maps" wake it at arm's length in a car.

## Updates without the App Store

The web part (pages, code, data, voices) updates over the air; only native changes (Swift, Info.plist, entitlements)
need an App Store update.

- **Each deploy** (`scripts/deploy.sh`) makes the apps' bundle from the stamped site (`scripts/app_bundle.py
  --stamped`) and `scripts/app_manifest.py` writes `site/app/`: `manifest.json` (every file of the bundle: SHA-256,
  size and where to fetch it: the website's own address when the file is the website's byte for byte and that address
  is a plain static file, else `/app/f/<sha256>.bin`, the app's pages and `phone/*`), `manifest.sig` (Ed25519 over
  the manifest's bytes) and `version.json` (the stamp). All static files, no Worker requests. `APP_UPDATE=off` leaves
  it out.
- **Blobs, never pages:** Cloudflare's static assets rewrite page addresses (`html_handling`): `/x.html` and
  `/x/index.html` answer `307` to `/x` and `/x/` with an empty body. Until 2026-12-08 the app's own pages were
  published as `/app/f/<sha256>.html`, so every update failed on its first page with 0 bytes. Now every file the
  website does not serve as it is goes to `/app/f/<sha256>.bin`, a name no rule for pages or folders applies to, served
  as `application/octet-stream` with `Cache-Control: public, max-age=31536000, immutable, no-transform`
  (`site/_headers`). The website's own address is used only for a file with an extension that is no `.html`, not
  answered by the Worker first (`run_worker_first` in `wrangler.jsonc`) and not kept off the website
  (`site/.assetsignore`): `website_ok` in `scripts/app_manifest.py`. The app follows no redirect for update files
  (`NoRedirects` in `UpdateManager`): a 3xx fails the file and is logged with its `Location`. Checked locally with the
  deploy's wrangler (4.169.1, `wrangler dev` with the same assets settings): `.html` and `/x/index.html` 307 with 0
  bytes, `/app/f/<sha256>.bin` 200 with the immutable, no-transform header.
- **The key:** the private key is `~/.config/tiny-maps/app-update.key` (PEM, mode 600, never in git), its backup
  `app-update-key.age` (age to both YubiKeys over FIDO2, as `updater-key.age`). Without the key the deploy writes no
  signature and the apps take no update. The public key is in `Info.plist` (`TinyMapsUpdateKey`):
  `2HABYJHNzYRGr6W3ovEUtafMv+TwC0nKUsrJw5tAv7o=`.
- **The app** (`UpdateManager`, the logic in AppCore `Updater` and `WebUpdate`, tested with `swift test`) looks each
  time it comes to the front (scenePhase active, at launch too), at most every 3 minutes, only over Wi-Fi or a network
  without a data cap. (Until 2026-12-08 it was at most every 6 h, and that time outlived reinstalls: a deploy could
  wait hours for the app.) Each launch logs what it serves (`tiny maps update: serving <stamp> (bundle <stamp>)`),
  each look its outcome and the stamp it had. A newer stamp, not
  marked bad, whose signature holds: only the files whose content differs from the bundle's (`phone/files.json`) or the
  update in use are fetched, each checked against its SHA-256, into Application Support/web/<stamp> (out of the
  backup). A file that does not match, or an interrupted download, leaves everything as it was.
- **Switching:** at the next launch, or when the app goes to the background with no navigation or ride along running
  (at once if the fetch ends after the app went there); never in the middle of one. The scheme handler then serves
  the update's files first, the bundle's for the rest.
- **Rollback:** after a switch the page must report its map ready (`data-map="ready"`, bridge op `page.ready`) within
  30 s of time in front (a reload begun in the background waits for the app to come back: the clock stands while the
  app is not in front); else the app goes back to what it had. The first time the stamp waits for one more try at the
  next switch or launch; the second time it is marked bad and never taken again.
- **A new install** (an App Store update, a development build): an update holds only the files that differed from
  the bundle it was fetched against (`bundle` in its `index.json`). After an install with another bundle, updates not
  newer than the bundle or fetched against another one are dropped, with the last look's time and the bad stamps not
  newer than the bundle, and the next look fetches anew against this bundle.
- **Development builds:** `scripts/app_bundle.py` stamps a bundle from a checkout with the commit time of the newest
  commit of `main` it holds (`git merge-base HEAD main`), not the build time nor a branch's own later commits:
  every deploy from main after that is newer and reaches the build over the air (and replaces the branch's own web
  changes; merge before deploying).
- **Native too old:** `MIN_NATIVE` in `scripts/app_manifest.py` (raised with page code that needs something new from
  the app) against `TinyMapsNativeLevel` in `Info.plist`: an app below it keeps its web part and says once, natively,
  that the map needs an app update.
- **App Review:** Apple Developer Program License Agreement section 3.3.1(B) allows interpreted code downloaded and run
  by WebKit or JavaScriptCore as long as it does
  not change the app's main purpose; these updates are the same map's pages, code and data, checked by signature.
  The review notes say so (`apps/store/review-notes.md`).

## Links that open the app

A link to a map page of the website (maps.nenaj.at/, /wien, /graz ... and world.nenaj.at/) opens the same view in the
app when the app is installed; the place lists stay on the website. The apps are ready for it (Android: an intent
filter with `autoVerify` in the manifest; iOS: `TinyMaps.entitlements` and `onOpenURL`); the website needs two files on
both addresses, which are in `apps/links/`:

- `https://maps.nenaj.at/.well-known/assetlinks.json` and the same on world.nenaj.at: `apps/links/assetlinks.json`.
  It names the upload key's SHA-256 fingerprint; with Play App Signing, Play Console shows the fingerprint of the key
  Google signs the app with (Setup, App signing), which goes in place of `PLAY_APP_SIGNING_KEY_SHA256`.
- `https://maps.nenaj.at/.well-known/apple-app-site-association` and the same on world.nenaj.at, without a file
  extension, served as `application/json` and without a redirect: `apps/links/apple-app-site-association`, for the app
  id `S4676778F2.at.nenaj.tinymaps` (team S4676778F2).

On Cloudflare: both as files under `site/.well-known/` (check that the deploy carries a folder whose name begins with a
dot), and a rule in `site/_headers` giving `/.well-known/apple-app-site-association` the type `application/json`.

## Store builds

The builds for the stores come from a computer with all the data and the apps' legal pages, not from CI:

```sh
python3 -I scripts/app_bundle.py <bundle> --data ~/Work/tiny-vienna/site      # legal pages from ~/.config/tiny-maps/legal
# Android: the bundle as apps/android/app/bundle/www, then
./gradlew bundleRelease -Ptinymaps.versionName=1.0.0 -Ptinymaps.versionCode=1   # signed with release.sign (above)
# iOS: the bundle as a real folder apps/ios/Web, then
xtool dev build --configuration release --ipa                                    # unsigned; ios.store_ship for the store
```

The store texts, the answers for Apple's App Privacy and Google's Data safety, the age ratings and the release notes
are in `apps/store/`.
