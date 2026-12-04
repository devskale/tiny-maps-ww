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
too: a module script served as anything else does not run). No other header is needed. On iOS also answer
`Range: bytes=...` on files with 206, `Content-Range` and `Accept-Ranges: bytes`: WebKit's audio element (the
sound effects) asks byte ranges.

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
- No answer at all, or an answer whose body breaks off (connection, DNS or TLS failure): ask once more, then 502. A
  service may close a connection the client still counts as open: `data.wien.gv.at` does that over HTTP/2, and
  without the second try the roadworks fail now and then. An answer with an error status is passed on, never asked
  again.
- The answer to the page: the service's status (never a 3xx, see above), its body unchanged, and its `Content-Type`
  when it sent one. No other header. Bodies reach about 2 MB (the live times of 120 platforms at once).
- Several requests run at the same time: answer each as it comes, none waits for another.

Android: `WebResourceResponse` needs a reason phrase and refuses 3xx codes; split `Content-Type` into the MIME type and
the charset (`application/json;charset=UTF-8` is `application/json` and `UTF-8`). `shouldInterceptRequest` runs off
the main thread, so the request to the service may block there. iOS: when WebKit stops a task
(`webView(_:stop:)`, the page gave up), cancel its request and never answer that task again.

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
- iOS: MapLibre finds its worker by itself only on http and https. On the app's own scheme the page names it
  (`tinymaps://app/maplibre-gl-worker.mjs?v=...`), so WebKit must load that module worker through the scheme handler.
  This is not tested yet: check that the map draws.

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
  a GET; a request longer than 7.8 KB (a drive of very roughly 50 to 100 km) is not sent, and that route has no sign.
- The list pages (`/orte`, `/en/places`), the sitemap and the link previews stay on the website.
- No web analytics.
- The Worker's per-address limits count per app: a guard for the services' fair use.
