# tiny maps in the Android and iOS apps

The apps show the website in a WebView, from a bundle of its files inside the app. They never ask maps.nenaj.at,
world.nenaj.at or their Cloudflare Worker, so they keep working when the site is down or over its daily request
limit. Two things still come from the internet:

- the map tiles and their fonts, straight from `https://tiles.openfreemap.org` (it sends CORS headers), as on the web;
- live departures, routes and the address search from the open services the Worker asks online. They send no CORS
  headers, so the page cannot ask them itself: it asks the app, through one endpoint on the app's own address,
  `/__up/`, and the app asks the service.

`worker.js` runs inside the page (`local/phone/layer.mjs`): a request of the page to `/api/...` never reaches the
native side. The native side only serves files and `/__up/`, and nothing else.

## Building the bundle

```sh
python3 -I scripts/app_bundle.py [out]      # default build/phone (not in git)
```

Python 3 is all it needs. It copies `site/`, runs `scripts/stamp.py` and `scripts/pages.py` on the copy (the checkout
stays as it is) and writes about 110 MB in some 3,100 files. Build it again after any change to `site/`, `worker.js`
or `local/phone/layer.mjs`, and copy the directory into the app as it is (Android: an assets folder, iOS: a folder
reference in the app bundle). `phone/app.json` names the build (`stamp`).

The detailed building model of Wien (`site/data/wien/bkm/`, about 55 MB) is not in git: it goes into the bundle only
when `scripts/fetch_bkm.py` has built it. Without it the setting "Detaillierte Gebäude in Wien" finds no data.

## What is in it

The bundle directory is the root of the app's address: the file `<bundle>/app.js` is `/app.js`.

| Path | What it is |
| --- | --- |
| `c/<slug>.html` | the map pages (Austria, nine cities, the world), marked `data-app="phone"`, the layer their first script |
| `404.html` | the not-found page |
| `phone/app.json` | what the native side reads: the route table, the services for `/__up/`, the content types |
| `phone/layer.mjs`, `phone/worker.mjs` | the layer, and `worker.js` with the layer's `fetch` and `caches` |
| everything else | the site's own files: code, styles, fonts, data, voices, sounds |

Fields of `phone/app.json`:

- `routes`: request path to file, for the pages: `/` and `/index.html` are Austria (`c/oesterreich.html`), `/wien`
  and `/wien/` are Wien, the same for the other cities, `/welt` and `/welt/` the world, `/pixel/` the pixel map;
  the legal pages (`/impressum` ...) when the build had them.
- `notFound`: the page for every path that is no file (`404.html`).
- `types`: file extension to `Content-Type`. Every file in the bundle has one of these extensions, and every path is
  plain ASCII (`A-Z a-z 0-9 . _ - /`): nothing to decode.
- `upstream`: `path` (`/__up/`), `hosts` (the only hosts `/__up/` asks), `userAgent`, `timeoutSeconds` (20),
  `maxRedirects` (3).
- `stamp`: the build, `format`: 1 for this layout.

## The app's address (origin)

Everything comes from one origin: the pages, every file and `/__up/`.

- Android: `https://appassets.androidplatform.net`, the domain androidx.webkit's `WebViewAssetLoader` reserves (it is
  never a real site). Intercept every request to it, in `shouldInterceptRequest` or with a `PathHandler` for `/`.
- iOS: a scheme of the app's own through `WKURLSchemeHandler`, `tinymaps://app`.

Open `<origin>/` for Austria, `<origin>/wien` for Wien, `<origin>/welt` for the world. The pages move between each
other by themselves (to `/welt/`, to `/graz` ...), and the Austria page changes its path with
`history.replaceState` when it flies into a city, so a reload asks `/graz`: the route table has it.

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

The services on the list, all asked by `worker.js`: `www.wienerlinien.at` (departures, Öffi trips, live times,
disruptions), `routing.openstreetmap.de` (car, bike and walking routes), `valhalla1.openstreetmap.de` (walking and
wheelchair routes, speed limits), `photon.komoot.io` and `nominatim.openstreetmap.org` (address search),
`gbfs.nextbike.net` (WienMobil bikes), `data.wien.gv.at` (roadworks). A host `worker.js` names that is not on the
list stops `scripts/app_bundle.py`, so the list grows only on purpose.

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

## The Android app

`apps/android`: Kotlin, one Activity with a WebView, built with the Gradle wrapper (Gradle 9.6.1 and the Android
Gradle plugin 9.5.3, which compiles the Kotlin itself). Application id `at.nenaj.tinymaps`, Android 8.0 (API 26) and
newer, built for Android 17 (API 37). No analytics and no Google services: WebView's Safe Browsing and its usage
statistics are switched off, and the app keeps no cookies.

- The bundle lies in the APK's assets as `www/`. Build it into `apps/android/app/bundle/www` before Gradle runs; it is
  not in git, and the build stops when it is missing.
- `AppServer.kt` is the native side of this contract: androidx.webkit's `WebViewAssetLoader` on
  `appassets.androidplatform.net` with one handler for `/` (the route table, every file with its type from
  `phone/app.json`, `404.html`), and `/__up/` with `HttpURLConnection`. An answer of a service is read up to 4 MB
  before it goes to the page, so a body that breaks off can be asked again; a larger one streams on as it comes.
- `MainActivity.kt`: the WebView's settings, Android's location permission (asked the first time the page wants the
  location, for the app's own origin only), links to other sites in the browser, the back button through the page's
  history. Turning the phone, a keyboard or dark mode do not load the page again.
- Edge to edge: Android 15 and newer draw every app under the status and navigation bars, and the app leaves it so.
  Older versions keep the page between the bars. On the newer ones the page's top and bottom controls rely on the
  WebView handing the size of the bars to the page as its safe-area insets. Chromium's source does that for a WebView
  that fills the screen (`AwDisplayCutoutController` counts the system bars and the display cutout). Since which
  WebView version is not known, and nothing has run on a phone yet. The screenshots of the emulator test (Android 17)
  are the first place to see it: if the search field sits under the status bar there, the app has to pad the WebView
  by the bars instead.
- The launcher icon is the site's Austria icon; `apps/android/icon.py` makes the layer Android needs from it.

Debug builds also write the page's console to the log (`adb logcat -s TinyMaps`), one line for every answer of
`/__up/`, and `map ready: <city>` once a map is up. Their pages can be inspected with `chrome://inspect`, and they open
another page when asked (`adb shell am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n
at.nenaj.tinymaps/.MainActivity --es page /wien`).

### Building it

On GitHub: the workflow "android app" (`.github/workflows/android.yml`, started by hand under Actions or by a
published release) builds the bundle, `tiny-maps-android-unsigned.apk` (release) and `tiny-maps-android-debug.apk`,
checks that every file of the bundle is in both, and starts the debug APK on an Android 17 emulator, where the maps of
Austria, Wien and the world have to come up. The artifact `android` holds both APKs, `android-emulator` a screenshot
and the log of every page. A published release gets the unsigned APK attached.

On a computer with the Android SDK and JDK 17 or newer:

```sh
python3 -I scripts/app_bundle.py apps/android/app/bundle/www
cd apps/android && ./gradlew assembleRelease        # app/build/outputs/apk/release/app-release-unsigned.apk
```

### Signing a release

Android installs no unsigned APK. The release APK is signed on my computer, with a key that never goes to GitHub or
into this repository. It takes `keytool` (part of every JDK) and `apksigner` (Android SDK build-tools, for example
`sdkmanager "build-tools;37.0.0"`, which asks to accept Google's licence).

Once, the key, in a keystore outside the repository:

```sh
mkdir -p ~/.android-keys && chmod 700 ~/.android-keys
keytool -genkeypair -keystore ~/.android-keys/tiny-maps.jks -alias tiny-maps \
  -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=tiny maps"
```

Keep a copy of the keystore and its password somewhere safe. Every update has to be signed with the same key: with
another one, Android refuses the update, and the app has to be uninstalled first, its settings with it.

For every release:

```sh
gh release download <tag> -R marselnenaj/tiny-maps -p tiny-maps-android-unsigned.apk
apksigner sign --ks ~/.android-keys/tiny-maps.jks --ks-key-alias tiny-maps \
  --out tiny-maps-android.apk tiny-maps-android-unsigned.apk
apksigner verify --print-certs tiny-maps-android.apk
gh release upload <tag> tiny-maps-android.apk -R marselnenaj/tiny-maps
```

To install it: `adb install tiny-maps-android.apk`, or open the file on the phone and allow that app to install apps.
The debug APK of a workflow run is signed with a key of that run: installing it over an app with another signature
fails, so uninstall the app first.

## The iOS app

`apps/ios` is a SwiftUI app with one `WKWebView`, built on Linux with [xtool](https://github.com/xtool-org/xtool) from a
Swift package (`Package.swift`, `xtool.yml`, `Info.plist`). Bundle id `at.nenaj.tinymaps`, name "tiny maps", iOS 17 and
newer, iPhone and iPad, every orientation (no upside down on an iPhone). The icon is `site/icons/oesterreich-512.png`
as it is.

```sh
python3 -I scripts/app_bundle.py apps/ios/Web     # the bundle, as the folder Web in the app (not in git)
cd apps/ios
xtool dev build                                   # xtool/TinyMaps.app, unsigned
xtool dev build --configuration release --ipa     # xtool/TinyMaps.ipa, unsigned
xtool dev run                                     # signed, onto a connected iPhone (needs the Apple account xtool
                                                  # is logged in with: it sets up the app's id and a profile there)
swift test                                        # AppCore on Linux; TINYMAPS_BUNDLE=$PWD/Web also checks every file
```

`Sources/AppCore` is everything without WebKit, so `swift test` runs it on Linux: `Router` (which file or service
answers an address, by the rules of "Answering a request"), `ByteRange` and `UpstreamClient` (`/__up/`).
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
| `navigator.share`, `navigator.clipboard` | the share button | not there: bridge.js opens the share sheet, or copies to the pasteboard |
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

### Still open

- Signing: `xtool dev build` without `--sign` makes an unsigned app, which no iPhone installs. Signing (`--sign`,
  `xtool dev run`) uses the Apple account xtool is logged in with and sets up the app's id and a development profile
  in it.
- The App Store wants the icon from an asset catalog, at 1024 px. This build makes none: it carries the 512 px icon as
  a file (`CFBundleIconFiles`), which a phone shows.
