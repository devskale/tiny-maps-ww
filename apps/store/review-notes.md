# Notes for App Review (draft, not submitted)

- tiny maps is a map app. Its map, search, routes and navigation run as web code (HTML, CSS, JavaScript) inside the
  app's WKWebView, from files that come with the app.
- The web part is updated over the air: the app downloads newer versions of the same map's pages, scripts and data from
  maps.nenaj.at, checks each file against a list signed with the developer's key, and runs them in WebKit. This is
  within Apple Developer Program License Agreement section 3.3.1(B) (interpreted code downloaded and run by WebKit): the
  updates do not change the app's primary purpose or add features outside it, do not bypass signing or sandbox
  protections, and do not create a store for other applications; native features (location, Siri, navigation with the
  screen locked, the default navigation app) change only through App Store updates.
- Native features to check: Siri ("Navigiere mit tiny maps"), navigation that keeps announcing with the screen locked
  (location and audio background modes), the default navigation app setting in the EU (geo-navigation links),
  voice search with Apple's on-device speech recognition.
