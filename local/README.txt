tiny maps on your own computer / auf deinem eigenen Computer

This is the version without a window: it runs in a terminal. The installers on the same download page start the
same maps from a small window instead, with the same settings as buttons.
Das ist die Version ohne Fenster, sie läuft im Terminal. Die Installer auf derselben Downloadseite starten dieselben
Karten aus einem kleinen Fenster, mit denselben Einstellungen als Knöpfe.

Start / Starten
  Windows: double-click tiny-maps.exe / Doppelklick auf tiny-maps.exe
  macOS:   double-click tiny-maps (Terminal opens) / Doppelklick auf tiny-maps (Terminal öffnet sich)
  Linux:   ./tiny-maps

Your browser opens the map: the whole world on http://localhost:8787, the cities at their own address
(Vienna: /wien). Close the terminal window, or press Ctrl+C, to stop.
Dein Browser öffnet die Karte: die ganze Welt auf http://localhost:8787, die Städte unter ihrer eigenen
Adresse (Wien: /wien). Terminalfenster schließen oder Strg+C beendet sie.
It opens over Austria; COUNTRY=DE ./tiny-maps opens over Germany (any two-letter code), COUNTRY=XX the whole world.
Sie öffnet über Österreich; COUNTRY=DE ./tiny-maps über Deutschland (jeder Ländercode), COUNTRY=XX die ganze Welt.
(Port 8788, where the world was before, only hands your favourites and settings over to /.
Port 8788, wo die Welt vorher war, gibt nur noch deine Favoriten und Einstellungen an / weiter.)

The first start / Der erste Start
  This file is not signed with a paid certificate, so the system asks once.
  Die Datei ist nicht mit einem kostenpflichtigen Zertifikat signiert, deshalb fragt das System einmal nach.
  Windows: "Windows protected your PC", More info, Run anyway
           ("Der Computer wurde durch Windows geschützt", Weitere Informationen, Trotzdem ausführen)
  macOS:   a message says Apple could not check tiny-maps: close it with OK (macOS 14) or Done (macOS 15),
           then System Settings, Privacy & Security, Open Anyway, and open it again
           (Apple konnte tiny-maps nicht überprüfen: mit OK (macOS 14) oder Fertig (macOS 15) schließen,
           dann Systemeinstellungen, Datenschutz & Sicherheit, Dennoch öffnen, und noch einmal öffnen)

What still needs the internet / Was weiterhin Internet braucht
  The aircraft (adsb.fi, adsb.lol when adsb.fi fails; routes from standing data on GitHub) are read only while a map
  shows aircraft, at most once a second; AIR=off ./tiny-maps leaves them out. While you fly along, the airports'
  pressure (QNH) comes from aviationweather.gov, at most every 5 minutes; AIR_METAR=off leaves it out.
  Die Flugzeuge (adsb.fi, bei Ausfall adsb.lol; Flugstrecken von standing data auf GitHub) werden nur gelesen,
  solange eine Karte Flugzeuge zeigt, höchstens einmal pro Sekunde; AIR=off ./tiny-maps lässt sie weg. Beim
  Mitfliegen kommt der Luftdruck der Flughäfen (QNH) von aviationweather.gov, höchstens alle 5 Minuten;
  AIR_METAR=off lässt ihn weg.
  The map tiles (OpenFreeMap), live departures (Wiener Linien), routes (FOSSGIS) and the address search
  (Photon, Nominatim) come from these open services, as on maps.nenaj.at. Everything else runs here.
  Kartenkacheln, Abfahrten, Routen und Adresssuche kommen wie online von diesen offenen Diensten.
  The Miniatur look (settings) loads aerial photos from basemap.at and the City of Vienna (mapsneu.wien.gv.at), and on
  the world map satellite pictures from NASA (gibs.earthdata.nasa.gov) and EOX (tiles.maps.eox.at), only while it is chosen.
  Der Kartenstil Miniatur (Einstellungen) lädt Luftbilder von basemap.at und der Stadt Wien (mapsneu.wien.gv.at), auf
  der Weltkarte Satellitenbilder von NASA und EOX, nur solange er gewählt ist.

Transit updates / Öffis aktualisieren
  How often the live times in Vienna are read, in seconds: for the vehicles already on the map, and for new ones.
  Wie oft die Live-Zeiten in Wien gelesen werden, in Sekunden: für Fahrzeuge auf der Karte und für neue.
  Live (the default / Standard):  LIVE_EVERY=30  LIVE_FRESH=10
  Normal:                         LIVE_EVERY=60  LIVE_FRESH=20
  Saver / Sparsam:                LIVE_EVERY=120 LIVE_FRESH=25
  For example / zum Beispiel:  LIVE_EVERY=60 LIVE_FRESH=20 ./tiny-maps
  (Windows PowerShell: $env:LIVE_EVERY=60; $env:LIVE_FRESH=20; .\tiny-maps.exe)

Routes and search through a server / Routen und Suche über einen Server
  By default this program asks maps.nenaj.at's own server, api.nenaj.at, first (shared cache and rate limits for the
  open services), and falls back to asking the services itself only when api.nenaj.at cannot be reached (never
  Nominatim). API=https://your.server ./tiny-maps uses your own server running relay/api.mjs; API=off ./tiny-maps asks
  the open services directly without a relay.
  Standardmäßig fragt das Programm zuerst den Server von maps.nenaj.at, api.nenaj.at (gemeinsamer Cache und faire
  Limits gegenüber den offenen Diensten), und fragt die Dienste nur selbst, wenn api.nenaj.at nicht erreichbar ist (nie
  Nominatim). API=https://dein.server ./tiny-maps nutzt deinen eigenen Server mit relay/api.mjs; API=off ./tiny-maps
  fragt die offenen Dienste direkt ohne Relay.

Another port / Ein anderer Port
  When 8787 or 8788 is taken, it says so and stops; start it on another pair:
  Ist 8787 oder 8788 belegt, sagt es das und beendet sich; dann auf einem anderen Paar starten:
  PORT=9000 ./tiny-maps            (Windows PowerShell: $env:PORT=9000; .\tiny-maps.exe)
  NO_BROWSER=1 opens no browser / öffnet keinen Browser.

Source code, licence and data credits: https://github.com/marselnenaj/tiny-maps
Map data (c) OpenStreetMap contributors, ODbL.
