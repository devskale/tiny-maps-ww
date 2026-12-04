# Privacy answers for the stores (drafted from the code, 2026-12-04)

What the apps do, as the code has it (docs/apps.md):

- No account, no analytics, no ads, no crash reporting of their own, no cookies, no advertising or device identifier.
- Nothing goes to a server of the owner. maps.nenaj.at and world.nenaj.at are never asked for data.
- The phone asks open services directly over https, each with its IP address; the app's own requests carry its user
  agent (nenaj-maps-app/1.0), the map tiles the WebView's (OS version, on Android the device model):
  OpenFreeMap (map tiles; which part of the map), Wiener Linien (departures, live times, trips:
  station numbers, coordinates of start and goal), FOSSGIS routing.openstreetmap.de and valhalla1.openstreetmap.de
  (routes: coordinates of start, goal and the route), Photon and Nominatim (search text from three letters; the
  coordinates of a point outside Austria for its address), nextbike and Stadt Wien (whole lists, nothing of the person).
- The location is used on the phone; it leaves the phone only as the start of a route the person asks for. While
  riding along with announcements it is used in the background, on the phone only.
- Settings and saved places stay in the app's storage on the phone.

## Apple: App Privacy

Apple counts data as collected when it leaves the device in a way that the developer or a partner can keep it longer
than it takes to answer the request. The app sends coordinates and search text to the services above to answer a
request at once, and the owner receives nothing; those services keep their own logs, which the owner neither controls
nor can see. The careful answer declares that:

Data Used to Track You: none.
Data Linked to You: none.
Data Not Linked to You:
- Location, Precise Location: App Functionality. (The start of a route the person asks for, sent to the routing
  services; Wiener Linien gets the coordinates of start and goal for a transit trip.)
- Search History: App Functionality. (What the person types into the search, sent to Photon and Nominatim.)

Not collected: Contact Info, Health and Fitness, Financial Info, Sensitive Info, Contacts, User Content, Browsing
History, Identifiers, Purchases, Usage Data, Diagnostics, Other Data.

The other possible answer is "Data Not Collected", since nothing is kept by the owner and every transfer answers a
request in real time. It is the owner's call; the careful answer above cannot be wrong.

Privacy policy URL: https://maps.nenaj.at/app/datenschutz (English: /app/privacy), once uploaded.

## Google Play: Data safety

Does your app collect or share any of the required user data types? Yes.
Is all of the user data collected by your app encrypted in transit? Yes (https only; no cleartext traffic).
Do you provide a way for users to request that their data is deleted? No data is kept by the developer: nothing to
delete beyond the app's own storage, which goes with uninstalling. Answer "No" and say so in the privacy policy (it
does).

Data types:
- Location, Approximate location and Precise location:
  Collected: yes. Shared: no (sent to a service provider to do what the person asked: a route).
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
