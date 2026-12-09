# Privacy answers for the stores (drafted from the code, 2026-12-09)

What the apps do, as the code has it (docs/apps.md):

- Free and non-commercial: no account, no analytics, no ads, no crash reporting of their own, no cookies, no
  advertising or device identifier.
- The app talks to my own servers (behind Cloudflare) for live data and updates:
  - `api.nenaj.at`: routes (including iOS re-routing while the screen is locked), address search, reverse geocoding,
    Wiener Linien departures, transit trips, disruptions and live times (including background ride-along polling every
    30 s), WienMobil Rad bikes, Stadt Wien roadworks, GeoSphere weather warnings, eHYD river levels, OpenHolidays, and
    Google Takeout address lookups. The server asks the open upstream services for everyone together, never passing on
    the user's IP address; it keeps no logs of IP addresses, search text or coordinates (only an in-memory daily keyed
    hash for rate limiting).
  - `air.nenaj.at` (aircraft), `rail.nenaj.at` (real-time European trains, and transit in Oslo, London, Zagreb and
    Krefeld), `charge.nenaj.at` (charging station status in Austria).
  - `maps.nenaj.at`: signed over-the-air updates of the bundled web pages/data (checked on open, at most every 3 min),
    plus speech recognition models, additional voices and offline map packs only when the user asks for them.
- The phone asks these services directly over https (each sees the device's IP address):
  - OpenFreeMap (`tiles.openfreemap.org`): vector map tiles and fonts (preloaded when idle).
  - Aerial, satellite and terrain tile servers when the user selects the Miniature or Realistic look (`basemap.at`,
    `mapsneu.wien.gv.at`, NASA GIBS, EOX, open regional aerial services, AWS Terrain Tiles while flying along).
  - Helsinki HSL (`wss://mqtt.hsl.fi`) when viewing Helsinki with transit on; Entur (`api.entur.io`) and TfL
    (`api.tfl.gov.uk`) only as fallback if `rail.nenaj.at` cannot be reached.
  - OpenStreetMap Notes (`api.openstreetmap.org`) only when the user submits "Something wrong?".
  - Fallback only while `api.nenaj.at` cannot be reached: `www.wienerlinien.at`, `routing.openstreetmap.de`,
    `valhalla1.openstreetmap.de`, `photon.komoot.io`, `gbfs.nextbike.net`, `data.wien.gv.at`, `warnungen.zamg.at`,
    `gis.lfrz.gv.at`, `openholidaysapi.org` (never Nominatim from the app; Google Takeout lookups are relay-only).
- The location is used on the phone; it leaves the phone only as the start of a route the person asks for (and rounded
  to ~1 km for destinations > 8 km away to name the destination's town). While riding along or navigating with the
  screen locked it is used in the background on the phone (re-routing sends the current coordinates to `api.nenaj.at`).
- Settings, saved places and optional "Explored" squares stay in the app's storage on the phone.

## Apple: App Privacy

Apple counts data as collected when it leaves the device in a way that the developer or a partner can keep it longer
than it takes to answer the request. Coordinates and search text go to `api.nenaj.at` (and to upstream services) to
answer a request at once; my server writes no logs of IP addresses, search text or coordinates, while Cloudflare and
upstream services handle requests under their own terms. The careful answer declares that:

Data Used to Track You: none.
Data Linked to You: none.
Data Not Linked to You:
- Location, Precise Location: App Functionality. (The start of a route or reroute the person asks for, sent to
  `api.nenaj.at` and forwarded to the routing services or Wiener Linien.)
- Search History: App Functionality. (What the person types into the search, sent to `api.nenaj.at` and answered by my
  own search Tachyon, or for aircraft to `air.nenaj.at`; Photon only as fallback if my geocoder does not answer.)

Not collected: Contact Info, Health and Fitness, Financial Info, Sensitive Info, Contacts, User Content, Browsing
History, Identifiers, Purchases, Usage Data, Diagnostics, Other Data.

The other possible answer is "Data Not Collected", since nothing is kept by the developer and every transfer answers a
request in real time. It is the owner's call; the careful answer above cannot be wrong.

Privacy policy URL: https://maps.nenaj.at/app/datenschutz (English: /app/privacy), once uploaded.

## Google Play: Data safety

Does your app collect or share any of the required user data types? Yes.
Is all of the user data collected by your app encrypted in transit? Yes (https only; no cleartext traffic).
Do you provide a way for users to request that their data is deleted? No personal data is kept by the developer:
nothing to delete beyond the app's own storage on the phone, which goes with uninstalling. Answer "No" and say so in
the privacy policy (it does).

Data types:
- Location, Approximate location and Precise location:
  Collected: yes. Shared: no (sent to `api.nenaj.at` / routing service to answer the route request).
  Processed ephemerally: yes. Required or optional: optional (the map works without the location).
  Purpose: App functionality.
- App activity, In-app search history:
  Collected: yes. Shared: no. Processed ephemerally: yes. Optional. Purpose: App functionality.

Not collected: Personal info, Financial info, Health and fitness, Messages, Photos and videos, Audio, Files and docs,
Calendar, Contacts, App info and performance, Device or other IDs, Web browsing.

Security practices: data encrypted in transit; no independent security review; the app follows Google's Families
Policy: not applicable (not aimed at children).

Foreground service declaration (Play Console, App content, Foreground service permissions): FOREGROUND_SERVICE_LOCATION
for "Riding along": the person starts it in the app; the notification shows the ride (line, direction, next stop, the
stop to get off at) with "Fahrt beenden"; it ends at the stop to get off at, at the last stop or when ended. It needs
the location to announce the stops at the right time while the app is not in front, also with the screen off. A short
video of the feature is asked for: record one on a phone or the emulator (the GPX ride in docs/apps.md shows it).

Location permissions declaration: the app asks only for the location while in use (no ACCESS_BACKGROUND_LOCATION);
none needed.
