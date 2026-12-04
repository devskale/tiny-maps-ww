tiny maps on your own computer / auf deinem eigenen Computer

Start / Starten
  Windows: double-click tiny-maps.exe / Doppelklick auf tiny-maps.exe
  macOS:   double-click tiny-maps (Terminal opens) / Doppelklick auf tiny-maps (Terminal öffnet sich)
  Linux:   ./tiny-maps

Without a terminal: the installers on the same download page start the maps from a small window.
Ohne Terminal: Die Installer auf derselben Downloadseite starten die Karten aus einem kleinen Fenster.

Your browser opens the map. Austria and its cities are on http://localhost:8787 (Vienna: /wien),
the world on http://localhost:8788. Close the window, or press Ctrl+C, to stop.
Dein Browser öffnet die Karte. Österreich und seine Städte: http://localhost:8787 (Wien: /wien),
die Welt: http://localhost:8788. Fenster schließen oder Strg+C beendet sie.

The first start / Der erste Start
  This file is not signed with a paid certificate, so the system asks once:
  Die Datei ist nicht mit einem kostenpflichtigen Zertifikat signiert, deshalb fragt das System einmal nach:
  Windows: "Windows protected your PC" -> More info -> Run anyway
           ("Der Computer wurde durch Windows geschützt" -> Weitere Informationen -> Trotzdem ausführen)
  macOS:   "cannot be opened" -> System Settings -> Privacy & Security -> Open Anyway, then open it again
           ("kann nicht geöffnet werden" -> Systemeinstellungen -> Datenschutz & Sicherheit -> Dennoch öffnen)

What still needs the internet / Was weiterhin Internet braucht
  The map tiles (OpenFreeMap), live departures (Wiener Linien), routes (FOSSGIS) and the address search
  (Photon, Nominatim) come from these open services, as on maps.nenaj.at. Everything else runs here.
  Kartenkacheln, Abfahrten, Routen und Adresssuche kommen wie online von diesen offenen Diensten.

How often the Öffis update / Wie oft sich die Öffis aktualisieren
  Live times are read every 30 s for the vehicles already on the map and after 10 s for new ones.
  Echtzeit alle 30 s für Fahrzeuge auf der Karte, nach 10 s für neue. Ändern / change:
  LIVE_EVERY=60 LIVE_FRESH=20 ./tiny-maps      (Windows PowerShell: $env:LIVE_EVERY=60; .\tiny-maps.exe)

Another port / Ein anderer Port
  PORT=9000 ./tiny-maps            (Windows PowerShell: $env:PORT=9000; .\tiny-maps.exe)
  NO_BROWSER=1 opens no browser / öffnet keinen Browser.

Source code, licence and data credits: https://github.com/marselnenaj/tiny-maps
Map data (c) OpenStreetMap contributors, ODbL.
