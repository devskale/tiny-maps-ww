// German is written in the code and English comes from this file; the other 51 languages (the ones Omarchy speaks,
// Albanian, Bosnian and Serbian in Latin letters) come from /i18n/<code>.json, fetched once at start. The language
// follows ?lang= in the address, else the browser. Nothing is stored.
export const LANGS = [["de", "Deutsch"], ["en", "English"], ["sq", "Shqip"], ["ar", "العربية"], ["bn", "বাংলা"], ["bs", "Bosanski"], ["bg", "Български"], ["ca", "Català"],
  ["zh-CN", "简体中文"], ["zh-TW", "繁體中文"], ["hr", "Hrvatski"], ["cs", "Čeština"], ["da", "Dansk"], ["nl", "Nederlands"], ["et", "Eesti"],
  ["fil", "Filipino"], ["fi", "Suomi"], ["fr", "Français"], ["el", "Ελληνικά"], ["he", "עברית"], ["hi", "हिन्दी"], ["hu", "Magyar"],
  ["is", "Íslenska"], ["id", "Bahasa Indonesia"], ["ga", "Gaeilge"], ["it", "Italiano"], ["ja", "日本語"], ["ko", "한국어"], ["lv", "Latviešu"],
  ["lt", "Lietuvių"], ["ms", "Bahasa Melayu"], ["no", "Norsk"], ["fa", "فارسی"], ["pl", "Polski"], ["pt-BR", "Português (Brasil)"],
  ["pt", "Português (Portugal)"], ["ro", "Română"], ["ru", "Русский"], ["sr", "Српски"], ["sr-Latn", "Srpski (latinica)"], ["si", "සිංහල"], ["sk", "Slovenčina"],
  ["sl", "Slovenščina"], ["es-MX", "Español"], ["sw", "Kiswahili"], ["sv", "Svenska"], ["ta", "தமிழ்"], ["th", "ไทย"], ["tr", "Türkçe"],
  ["uk", "Українська"], ["ur", "اردو"], ["uz", "Oʻzbekcha"], ["vi", "Tiếng Việt"]];
const CODES = new Map(LANGS.map(([c]) => [c.toLowerCase(), c]));
// a browser language to one of ours: exact first, then by its first part (de-AT -> de, es-AR -> es-MX, nb -> no)
function match(tag) {
  const t = String(tag || "").toLowerCase().replace("_", "-");
  if (CODES.has(t)) return CODES.get(t);
  if (/^zh-(tw|hk|mo|hant)/.test(t)) return "zh-TW";
  if (/^sr-(latn|me)/.test(t) || t === "sh") return "sr-Latn";
  const base = t.split("-")[0];
  const alias = { zh: "zh-CN", pt: t === "pt" || t === "pt-pt" ? "pt" : "pt-BR", es: "es-MX", nb: "no", nn: "no", tl: "fil", iw: "he", in: "id" };
  // (hasOwn: "constructor" is a name every object answers to, and ?lang=constructor came out as a function)
  return (Object.hasOwn(alias, base) && alias[base]) || CODES.get(base) || null;
}
export const LANG = (() => {
  const q = new URLSearchParams(location.search).get("lang");
  if (q && match(q)) return match(q);
  // (the language picked in the settings is kept on the device and wins over the phone's own, also in the app and
  // after a link without ?lang=)
  let kept = null; try { kept = localStorage.getItem("tv-lang"); } catch {}
  if (kept && match(kept)) return match(kept);
  for (const l of navigator.languages?.length ? navigator.languages : [navigator.language]) { const m = match(l); if (m) return m; }
  return "en";
})();
export const LOCALE = LANG === "de" ? "de-AT" : LANG === "en" ? "en-GB" : LANG;
export const RTL = ["ar", "he", "fa", "ur"].includes(LANG);
// spoken announcements: German (tiny-voca-de), English (tiny-voca), and the voices of tts/vits.mjs
export const HAS_VOICE = ["de", "en", "tr", "pl", "hr", "bs", "sr", "sr-Latn"].includes(LANG);
// the name field of the map tiles for this language (OpenMapTiles name:xx), with Latin and local names after it
export const NAME_KEYS = { "zh-CN": ["name:zh", "name:zh-Hans"], "zh-TW": ["name:zh-Hant", "name:zh"], "pt-BR": ["name:pt"], "es-MX": ["name:es"], no: ["name:no", "name:nb"] }[LANG]
  || [`name:${LANG}`];
const V = new URL(import.meta.url).searchParams.get("v") || "";
const T = LANG === "de" || LANG === "en" ? null : await fetch(`/i18n/${LANG}.json?v=${V}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);

const EN = {
  "Als Stopp hinzufügen": "Add as a stop", "Stopp: {name}. Danach weiter nach {goal}.": "Stop: {name}. Then on to {goal}.", "zuletzt": "recent", "Parkplatz von {t}": "Parked at {t}", "Mein Parkplatz": "My parking spot", "Zuletzt gewählte Orte löschen": "Forget the last places", "Ziel erreicht. Parkplatz gemerkt, du findest ihn in der Suche.": "You have arrived. Your parking spot is kept, you find it in the search.",
  "Stopp erreicht. Danach geht es weiter nach {goal}.": "Stop reached. Next: {goal}.", "danach weiter nach {goal}": "then on to {goal}", "Auf „Hey Maps“ hören (Experiment)": "Listen for “Hey Maps” (Experiment)", "Ein Experiment: Sag während der Navigation „Hey Maps“ und dann, was du brauchst. Es überhört das manchmal und kann auch auf Gespräche oder das Radio reagieren. Das Mikrofon ist nur offen, solange die Navigation läuft. Alles wird auf deinem Gerät erkannt, nichts wird aufgenommen oder gesendet.": "An experiment: while navigating, say “Hey Maps” and then what you need. It sometimes misses that and may also react to conversation or the radio. The microphone is open only while the navigation runs. Everything is recognised on your device, nothing is recorded or sent.", "Das Mikrofon ist für diese Seite gesperrt.": "The microphone is blocked for this page.",
  "Führerstand": "Driver's cab", "Fahrgastraum": "Passenger room", "Nur Aussicht": "View only", "Alles wieder zeigen": "Show everything again", "Nur die Aussicht. Tippe auf die Ansicht, um alles wieder zu zeigen.": "Just the view. Tap the view to show everything again.", "Türen frei": "Doors open", "Türen zu": "Doors closed", "Richtung": "Towards",
  "Züge auf der Karte": "Trains on the map", "Nach Fahrplan, nicht live": "By timetable, not live", "Teil nach {a} und Teil nach {b}, Trennung in {at}": "Portion to {a} and portion to {b}, dividing at {at}", "Teil aus {a} und Teil aus {b}, vereint in {at}": "Portion from {a} and portion from {b}, joined at {at}", "Zugfahrpläne": "Train timetables", "verändert": "modified", "Heute gibt es keinen Zugfahrplan.": "There is no train timetable for today.", "Nächster Halt": "Next stop", "Fahrplan: {source}": "Timetable: {source}", "Fahrplan vom {date}, der neue ist noch nicht veröffentlicht": "Timetable of {date}, the new one is not published yet",
  "suche...": "searching...", "Suche Adresse...": "Searching for the address...", "Nichts gefunden.": "Nothing found.", "Enter: Adresse suchen": "Enter: search addresses",
  // HUD, planner, card, navigation (page markup)
  "3D-Häuser": "3D buildings", "Ab": "From", "An": "By", "Ansagen ein oder aus": "Voice on or off", "Mehr": "More", "Ansicht": "View", "Automatisch": "Automatic", "3D folgen": "3D follow", "Nah": "Close-up", "2D in Fahrtrichtung": "2D heading up", "2D Norden oben": "2D north up", "Ganze Route": "Whole route",
  "Auf der Karte wählen": "Pick on the map",
  "Auto": "Car", "Beenden": "End", "Datenschutz": "Privacy", "Datum und Uhrzeit": "Date and time", "Die Karte braucht JavaScript.": "The map needs JavaScript.",
  "GPS schwach": "Weak GPS", "Impressum": "Legal notice", "Jetzt": "Now", "Kamera": "Camera", "Karte verbessern": "Improve the map",
  "Kreisen": "Orbit", "Legende": "Legend", "Link zu dieser Ansicht kopieren": "Copy a link to this view", "Los": "Go", "Mein Standort": "My location",
  "Mein Standort als Start": "My location as start", "Meinen Standort verwenden": "Use my location", "Nach Norden drehen": "Turn to north",
  "Näher": "Closer", "Ort": "Place", "Quellen": "Sources", "Die Karte konnte nicht starten. Lade die Seite neu oder öffne sie in einem aktuellen Browser.": "The map could not start. Reload the page or open it in an up-to-date browser.", "Teilen": "Share", "Link kopieren": "Copy link", "Link kopiert": "Link copied", "Mit dem Handy scannen": "Scan with your phone", "Andere Apps": "Other apps", "{place} auf der Karte": "{place} on the map", "Route nach {goal}": "Route to {goal}", "Mitfahren: {line} Richtung {to}, ab {stop}": "Ride along: {line} towards {to}, from {stop}", "Die geteilte Fahrt ist vorbei. Du fährst in der nächsten mit.": "The shared trip is over. You are riding the next one.", "Gerade fährt keine {line} Richtung {to}.": "No {line} towards {to} is running right now.", "Adresse wird gesucht": "Looking up the address", "Keine Adresse hier": "No address here", "Adresse kopieren": "Copy the address", "Kopiert": "Copied", "Adressen in Österreich": "Addresses in Austria", "Suche, Routen und Live-Daten pausieren bis {time}": "Search, routes and live data are paused until {time}", "pausiert bis {time}": "paused until {time}", "Heute waren so viele Leute hier, dass der Server sein Tageslimit erreicht hat. Die Karte selbst funktioniert weiter.": "So many people came by today that the server has reached its daily limit. The map itself keeps working.", "tiny maps läuft auch auf deinem eigenen Computer": "tiny maps also runs on your own computer", "Dazu die Bögen der U-Bahn am Gürtel, mit den Zügen darauf.": "Also the U-Bahn's arches along the Gürtel, with the trains on them.", "{n} min später": "{n} min late", "Die nächste fährt {n} Minuten später als geplant.": "The next one runs {n} minutes later than planned.", "Fahrersicht": "Driver's view", "Von oben": "From above", "Werbung auf dieser Bim: {name}, eines meiner Open‑Source‑Projekte.": "Ad on this tram: {name}, one of my open‑source projects.", "Auf dieser Bim fährt {name} mit, eines meiner Open‑Source‑Projekte.": "This tram carries {name}, one of my open‑source projects.", "Seitenansicht": "Side view", "Folgen": "Follow", "Folgen beendet": "Stopped following", "{name} ist nicht mehr auf der Karte. Folgen beendet.": "{name} is no longer on the map. Stopped following.", "Nächste Haltestelle": "Next stop", "Bitte alle aussteigen.": "Please all get off.", "Umsteigen zu {lines}": "Change for {lines}", "Bewegung der Öffis": "Vehicle motion", "Flugzeuge auf der Karte": "Aircraft on the map", "Flugzeuge": "Aircraft", "Flugstrecken": "Flight routes", "Ankünfte": "Arrivals", "Abflüge": "Departures", "Landet in {place}": "Landing in {place}", "Startet in {place}": "Taking off from {place}", "gelandet": "landed", "gestartet": "departed", "rollt": "taxiing", "in {n} min": "in {n} min", "vor {n} min": "{n} min ago", "Höhe": "Altitude", "Tempo": "Speed", "Steigt": "Climbing", "Sinkt": "Descending", "Kurs": "Track", "Am Boden": "On the ground", "Von": "From", "Nach": "To", "Herkunft offen": "Origin unknown", "Ziel offen": "Destination unknown", "Aus den Positionen der Flugzeuge berechnet, kein Flugplan: Zeiten sind geschätzt, Rufzeichen sind nicht immer die Flugnummer.": "Worked out from the aircraft's positions, not a timetable: times are estimates, and a callsign is not always the flight number.", "Gerade keine Flüge in der Nähe.": "No flights nearby right now.", "Flugdaten gerade nicht abrufbar.": "Flight data is not available right now.", "Daten": "Data", "Nicht mehr im Empfang": "Out of range", "Sparsam": "Battery saver", "Langsam": "Slow", "Schnell": "Fast", "Flüssig": "Smooth", "Mitfahren": "Ride along", "Aussteigen": "Get off", "Tastatur": "Keyboard", "Karte verschieben mit W A S D oder den Pfeiltasten, drehen mit Q und E, kippen mit R und F.": "Move the map with W A S D or the arrow keys, turn it with Q and E, tilt it with R and F.", "Taste drücken": "Press a key", "Standard": "Default", "Bezirke, Baustellen und Baukörpermodell": "Districts, roadworks and building model", "Detaillierte Gebäude in Wien": "Detailed buildings in Vienna", "Das Baukörpermodell der Stadt Wien: jeder Gebäudeteil mit seiner echten Höhe. Lädt beim Heranzoomen mehr Daten.": "The City of Vienna's building model: every part of a building at its real height. Loads more data when you zoom in.", "Zuhause": "Home", "Arbeit": "Work", "Merken": "Save", "Gespeichert, nur auf diesem Gerät": "Saved, on this device only", "Nicht mehr gespeichert": "No longer saved", "davon E-Bikes: {n}": "e-bikes among them: {n}", "Abschnittskontrolle in {d}": "Average speed check in {d}", "Rotlichtkamera in {d}": "Red light camera in {d}", "Ende der Abschnittskontrolle": "End of the average speed check", "Radarstandorte ansagen": "Announce speed cameras", "Fixe Radarstandorte in Österreich aus OpenStreetMap. Die Daten können unvollständig oder veraltet sein, es gilt immer das erlaubte Tempo. In Deutschland und der Schweiz sind solche Warnungen beim Fahren verboten.": "Fixed speed camera locations in Austria from OpenStreetMap. The data may be incomplete or out of date; the speed limit always applies. In Germany and Switzerland such warnings are not allowed while driving.", "Radarbox in {d}": "Speed camera in {d}", "Stand: {d}": "As of {d}", "Radarstandorte": "Speed cameras", "Live-Position": "Live position", "Start {time}": "Take-off {time}", "Start ca. {time}": "Take-off about {time}", "Landung ca. {time}": "Landing about {time}", "vor {d}": "{d} ago", "vor ca. {d}": "about {d} ago", "noch ca. {d}": "about {d} to go", "Route nicht bekannt": "Route not known", "Ziel vermutlich {place}": "Destination probably {place}", "geschätzt": "estimated", "Gestartet in {place}": "Took off from {place}", "vermutlich aus {place}": "probably from {place}", "Nicht in Reichweite: die Karte kennt nur Flugzeuge dort, wo gerade jemand hinsieht.": "Not in range: the map only knows aircraft where someone is looking right now.", "Bei {airline} sind Rufzeichen keine Flugnummern: hier seine Flugzeuge in der Nähe.": "{airline} callsigns are not flight numbers: here are its aircraft nearby.", "Strecke davor geschätzt": "Earlier part estimated", "Für {cs} steht keine Route im Flugplan, die zu seinem Kurs passt.": "No route in the schedule data for {cs} fits its course.", "Seit {time} im Empfang": "Received since {time}", "Höhe und Tempo, letzte {n} min": "Altitude and speed, last {n} min", "Noch am Boden": "Still on the ground",
  // flying along with an aircraft, its card and the flight's history
  "Mitfliegen": "Fly along", "Mitfliegen: {cs}": "Fly along: {cs}", "Mitfliegen: {cs} nach {to}": "Fly along: {cs} to {to}",
  "Verfolger": "Chase", "Cockpit": "Cockpit", "Seite": "Side", "Ton im Flugzeug": "Sound in the aircraft", "Zurück zum Flugzeug": "Back to the aircraft", "Beschriftung": "Labels", "über": "over", "Ansicht zurücksetzen": "Reset view",
  "Streifen einklappen": "Fold the strip", "Streifen ausklappen": "Open the strip", "über {place}": "over {place}",
  "Dieser Flug ist gerade nicht im Empfang.": "This flight is out of range right now.", "{cs} ist nicht mehr im Empfang. Mitfliegen beendet.": "{cs} is out of range. Flying along has ended.", "{cs} steht an seiner Parkposition, der Transponder ist aus. Mitfliegen beendet.": "{cs} is at its parking position and its transponder is off. Flying along has ended.",
  "Parkt": "Parked", "{cs} ist gelandet, der Transponder ist jetzt aus. Mitfliegen beendet.": "{cs} has landed and its transponder is now off. Flying along has ended.", "Parkt in {place}": "Parked in {place}", "Rollt": "Taxiing", "Rollt in {place}": "Taxiing in {place}",
  "Steigflug": "Climbing", "Steigflug nach {place}": "Climbing, bound for {place}", "Steigt nach dem Start in {place}": "Climbing after take-off from {place}",
  "Startlauf": "Take-off roll", "Ausrollen": "Landing roll", "Rollt auf die Startbahn": "Lining up",
  "Reiseflug": "Cruising", "Sinkflug": "Descending", "Sinkflug nach {place}": "Descending to {place}", "Landeanflug": "Approach", "im Anflug": "on approach",
  "Landet in {place} in {n} min": "Landing in {place} in {n} min", "Durchstarten": "Going around", "Startet durch in {place}": "Going around at {place}",
  "Route": "Route", "Route auf der Karte": "Route on the map", "Der geflogene Weg": "The way flown so far", "Geflogen und weiter bis {place}": "Flown so far and on to {place}",
  "aus {place}": "from {place}", "betrieben von {airline}": "operated by {airline}", "Kennung {hex}": "Transponder address {hex}", "Transponder {code}": "Squawk {code}",
  "allgemeiner Notfall": "general emergency", "Funkausfall": "radio failure", "widerrechtlicher Eingriff": "unlawful interference",
  "aktualisiert vor {n} s": "updated {n} s ago", "vor {d}, letzte Messung": "last reading {d} ago", "keine aktuellen Daten": "no current data",
  "laut früheren Flügen dieses Flugzeugs": "from this aircraft's earlier flights", "laut letztem Flug ({cs}, {time})": "from its last flight ({cs}, {time})",
  "Zuletzt gelandet": "Last landed", "Heute schon geflogen": "Already flown today", "Heute schon geflogen: gerade nicht abrufbar": "Already flown today: not available right now",
  "Tagesverlauf": "Today's flights", "Tagesverlauf: gerade nicht abrufbar": "Today's flights: not available right now", "1 Flug, {time} in der Luft": "1 flight, {time} in the air", "{n} Flüge, {time} in der Luft": "{n} flights, {time} in the air", "Landung {time}": "Landing {time}", "In der Luft": "In the air", "Heute noch kein Flug gesehen.": "No flight seen today yet.", "zuletzt {time}": "last seen {time}", "Live verfolgen": "Follow live",
  "Gelandet und gestartet aus den Positionen der Flugzeuge.": "Landed and departed worked out from the aircraft's positions.", "Flugdaten von Avinor.": "Flight data from Avinor.",
  "planmäßig": "on schedule", "voraussichtlich {time}": "expected {time}", "neue Zeit": "new time", "gestrichen": "cancelled",
  "pünktlich wie üblich": "on time, as usual", "ca. {n} min früher als üblich": "about {n} min earlier than usual", "ca. {n} min später als üblich": "about {n} min later than usual",
  "Wie das Übliche entsteht": "How the usual time is worked out",
  "Üblich: die mittlere Landezeit dieses Flugs an den letzten Tagen, wie dieser Dienst sie selbst gesehen hat (mindestens drei Mal in zwei Wochen, gleiche Strecke).": "Usual: the median landing time of this flight on recent days, as this service saw it itself (at least three times in two weeks, same route).",
  "U-Bahn": "U-Bahn", "Endstation {stop}": "Last stop: {stop}", "{n} min später": "{n} min late", "{n} min früher": "{n} min early", "pünktlich": "on time", "klimatisiert": "air-conditioned", "Niederflur": "low-floor", "Rampe": "ramp", "im Stau": "in traffic", "Suchen": "Search", "Ort, Adresse oder Straße suchen": "Search a place, address or street", "Schriftgröße": "Text size", "Normal": "Normal", "Groß": "Large", "Sehr groß": "Extra large", "Richtung {to}": "towards {to}", "Nach Fahrplan": "By timetable", "Neue Version da": "New version", "Neu laden": "Reload", "Öffis auf der Karte": "Transit on the map", "{line} Richtung {to}. Nächster Halt: {next}. Position nach Fahrplan.": "{line} towards {to}. Next stop: {next}. Position by timetable.", "Einstellungen": "Settings", "Öffis und Flugzeuge": "Transit and aircraft", "Sprache und Schrift": "Language and text", "Mehr dazu": "More about this", "Kantenglättung": "Smooth edges", "Etwas mehr Arbeit für den Grafikchip, Handys können wärmer werden.": "A little more work for the graphics chip; phones may get warmer.", "Gilt nach dem Neuladen.": "Takes effect after a reload.", "Sprache": "Language", "Sprachansagen": "Voice guidance", "Die Ansagen spricht eine KI-Stimme, die direkt auf deinem Gerät läuft.": "The announcements are spoken by an AI voice that runs right on your device.", "Signalton": "Chime", "Stimme": "Voice", "Sprechtempo": "Speaking speed", "Klar": "Clear", "Nachrichten": "News", "Erzählend": "Storyteller", "Lebhaft": "Lively", "weiblich": "female", "männlich": "male", "{name}, {sex}": "{name}, {sex}", "Anhören: {voice}": "Listen: {voice}", "Zum Anhören: „{text}“": "Plays: “{text}”", "Barrierefrei": "Step-free", "Barrierefrei: ohne Stufen, Aufzüge statt Treppen, Niederflur-Fahrzeuge": "Step-free: no steps, lifts instead of stairs, low-floor vehicles", "Störung": "Disruption", "Aufzug außer Betrieb": "Lift out of order", "Baustelle": "Roadworks", "Freie Räder: {n}": "Free bikes: {n}", "Freie Plätze: {n}": "Free docks: {n}", "Baustellen auf dem Weg: {n}": "Roadworks on the way: {n}", "Abfahrten, Störungen und Öffi-Routen": "Departures, disruptions and transit routes", "Bezirke und Baustellen": "Districts and roadworks", "Leihräder": "Bike rental", "Von Marsel Nenaj": "By Marsel Nenaj", "Rad": "Bike", "Route hierher": "Route here", "Route planen": "Plan a route",
  // the iPhone's Dynamic Island (a departure pinned on a station's board)
  "In der Dynamic Island mitzählen": "Count down in the Dynamic Island", "Aus der Dynamic Island lösen": "Remove from the Dynamic Island",
  // riding along in the apps
  "Hier aussteigen": "Get off here", "Wo steigst du aus? Tippe auf deine Haltestelle.": "Where do you get off? Tap your stop.", "Jede Haltestelle ansagen": "Announce every stop", "Aus: nur die Haltestelle vor deiner": "Off: only the stop before yours", "Fahrt beenden": "End the ride", "Nächste Haltestelle: aussteigen": "Next stop: get off", "Du fährst mit der {line} Richtung {to}": "You are riding the {line} towards {to}", "Du fährst mit dem {line} Richtung {to}": "You are riding the {line} towards {to}", "Nächste Haltestelle: {stop}": "Next stop: {stop}", "Du steigst aus: {stop}, {time}": "You get off at {stop}, {time}", "Nur Ausstieg ansagen": "Only announce my stop", "Du bist in {stop} ausgestiegen.": "You got off at {stop}.", "Ansagen, während du Musik hörst": "Announcements while you listen to music", "Schließ die App ruhig. Vor jeder Haltestelle wird deine Musik kurz leiser, und du hörst die Ansage. Vor deiner Haltestelle kommt eine eigene Ansage, und das Handy vibriert.": "Go ahead and close the app. Before each stop your music gets quieter for a moment and you hear the announcement. Before your stop there is an announcement of its own, and the phone vibrates.", "Dafür braucht tiny maps deinen Standort, auch wenn die App geschlossen ist, bis du aussteigst. Er bleibt auf deinem Handy.": "For this tiny maps needs your location, also while the app is closed, until you get off. It stays on your phone.", "Standort erlauben": "Allow location", "Ohne Standort, nur bei offener App": "Without location, only while the app is open",
  "Route schließen": "Close route", "Schließen": "Close", "Start": "Start", "Start auf der Karte wählen": "Pick the start on the map", "Start hier": "Start here",
  "Start: Ort, Adresse oder Mein Standort": "Start: place, address or my location", "Suche": "Search", "Verkehrsmittel": "Mode",
  "Weiter weg": "Farther", "Woher?": "From where?", "Zeit": "Time", "Ziel": "Destination", "Ziel hier": "Destination here",
  "Ziel: Ort oder Adresse": "Destination: place or address", "Zu Fuß": "Walk", "Zu mir": "To me", "Zurück zu mir": "Back to me", "Zurück zum Fahrzeug": "Back to the vehicle", "Öffis": "Transit",
  // the map's look (Miniatur) and the photo mode
  "Kartenstil": "Map style", "Hitzeschutz": "Heat protection", "Nach 30 Min.": "After 30 min", "Aus": "Off", "Klare Formen wie im Videospiel. Lädt wenig Daten.": "Clean shapes like in a video game. Light on data.", "Spiel": "Game", "Miniatur": "Miniature", "Das Luftbild von basemap.at, bemalt wie ein Modell. Lädt mehr Daten.": "The aerial photo from basemap.at, painted like a model. Loads more data.", "Orthofoto": "Orthophoto", "in Wien": "in Vienna", "Foto machen": "Take a photo", "Fotomodus": "Photo mode", "Zieh den Streifen dorthin, wo es scharf sein soll": "Drag the strip to where it should be sharp", "Scharfer Streifen": "Sharp strip", "Unschärfe": "Blur", "Foto wird gerechnet": "Making the photo", "Speichern": "Save", "Das Foto ging nicht. Versuch es noch einmal.": "The photo did not work. Try again.",
  // charging stations (site/charging.mjs)
  "1 Ladepunkt": "1 charging point", "Als Stopp": "As a stop", "Als neues Ziel": "As new destination", "Am Ziel": "At destination",
  "Am Ziel: {goal}": "At the destination: {goal}", "Auf dem Weg": "On the way", "Auf dem Weg nach {goal}": "On the way to {goal}", "Bei mir": "Near me",
  "Der Betreiber meldet für diese Station gerade nichts.": "The operator is not reporting anything for this station right now.",
  "Die Live-Daten sind gerade nicht erreichbar.": "The live data cannot be reached right now.", "Freie Ladestation in der Nähe": "Free charger nearby",
  "Gerade ist hier keine Station als frei gemeldet. Die nächsten:": "No station here is reported free right now. The nearest:", "Hinfahren": "Go there",
  "In der Nähe ist gerade keine andere als frei gemeldet.": "No other one nearby is reported free right now.",
  "Keine Ladestation gefunden. Andere Filter?": "No charger found. Other filters?", "Laden kostenlos": "Charging is free", "Ladestation": "Charging station",
  "Ladestation erreicht. Danach geht es weiter nach {goal}.": "Charging station reached. Then on to {goal}.", "Ladestation inzwischen besetzt": "Charger now occupied",
  "Live-Daten der Betreiber gibt es hier noch nicht.": "There is no live data from the operators here yet.", "Nach Entfernung sortiert.": "Sorted by distance.",
  "Nur Stationen mit einem freien Punkt jetzt. Stand {t}.": "Only stations with a free point now. As of {t}.",
  "Nächste freie: {name}, {d} von dort": "Next free one: {name}, {d} from there",
  "Ob sie gerade frei sind, ist unbekannt.": "Whether they are free right now is unknown.", "Rund um die Kartenmitte": "Around the middle of the map",
  "Stand unbekannt": "Status unknown", "Stand von {t}, zu alt.": "Status from {t}, too old.", "Stand wird geladen": "Loading status", "Stand {t}.": "As of {t}.",
  "Stecker": "Plug", "Typ 1": "Type 1", "Typ 2": "Type 2", "Was hier steht, kommt aus OpenStreetMap.": "What you see here comes from OpenStreetMap.", "Wählen": "Choose",
  "ab": "Min.", "außer Betrieb": "out of order", "besetzt": "occupied", "in {d}": "in {d}", "{d} Umweg": "{d} detour", "{free} von {n} frei": "{free} of {n} free",
  "{n} Ladepunkte": "{n} charging points", "{n} außer Betrieb": "{n} out of order", "{n} besetzt": "{n} occupied",
  "frei": "free", "Auf der Karte:": "On the map:", "Preise bei Direktzahlung": "Prices when paying directly", "pro kWh": "per kWh", "pro Minute": "per minute", "Startgebühr": "Start fee", "Blockiergebühr pro Minute": "Blocking fee per minute", "Alle {n} anzeigen": "Show all {n}", "Kennung von Ladepunkt {n}": "ID of charging point {n}", "Kennung kopieren": "Copy ID", "Kennung kopiert": "ID copied", "{d} entfernt": "{d} away", "Ladepunkte {list}": "Charging points {list}", "Ladepunkt {n}": "Charging point {n}", "Alle besetzt": "All occupied", "Kein Live-Status": "No live status", "Details": "Details", "{p}/kWh": "{p}/kWh", "{p}/min": "{p}/min", "Blockiergebühr {p}/min": "Blocking fee {p}/min", "Stand {t}": "As of {t}", "reserviert": "reserved", "{n} reserviert": "{n} reserved", "Startgebühr {p}": "Start fee {p}", "{n} ohne Status": "{n} without status", "Ohne Gewähr: Für Störungen und Ausfälle der Live-Daten wird keine Haftung und keine Gewährleistung übernommen.": "No guarantee: no liability or warranty is accepted for disruptions or outages of the live data.",
  // credits
  "Alle Orte als Liste": "All places as a list", "Kartendaten": "Map data", "OpenStreetMap-Mitwirkende": "OpenStreetMap contributors",
  "Innere Stadt in Pixeln (Probe)": "Innere Stadt in pixels (test)", "Auto-, Rad- und Fußrouten": "Car, bike and walking routes",
  "Abfahrten und Öffi-Routen": "Departures and transit routes", "E-Ladestellen in Wien": "EV chargers in Vienna", "Bezirke": "Districts", "Stadtteile aus OpenStreetMap.": "Districts from OpenStreetMap.",
  "Idee und Farben nach": "Idea and colours after", "Karte": "Map",
  // favourites
  "Favorit": "Favourite", "Als Favorit speichern": "Save as a favourite", "Aus den Favoriten nehmen": "Remove from favourites", "Favoriten": "Favourites", "Straßen und Fassaden im Detail": "Detailed streets and facades", "Favoriten auf der Karte": "Favourites on the map", "Straßennamen": "Street names", "Zeigt beim Heranzoomen die Namen von Straßen, Plätzen, Parks und Gewässern.": "Shows the names of streets, squares, parks and water as you zoom in.", "Deine Favoriten bleiben nur auf diesem Gerät, in diesem Browser. Nichts davon geht an einen Server.": "Your favourites stay on this device only, in this browser. None of it goes to a server.", "Höchstens {n} gespeicherte Orte. Nimm zuerst einen heraus.": "At most {n} saved places. Remove one first.", "Noch keine Favoriten. Tippe im Kärtchen eines Ortes auf das Herz.": "No favourites yet. Tap the heart on a place's card.", "Zur Weltkarte mitnehmen": "Take them to the world map", "Zur Österreich-Karte mitnehmen": "Take them to the Austria map", "Nur auf diesem Gerät gespeichert. Die Weltkarte hat eine eigene Liste.": "Saved on this device only. The world map has its own list.", "Nur auf diesem Gerät gespeichert. Die Österreich-Karte hat eine eigene Liste.": "Saved on this device only. The Austria map has its own list.", "Meine Favoriten": "My favourites", "Favoriten zum Übernehmen: {n}": "Favourites to add: {n}", "Abbrechen": "Cancel", "Favoriten übernommen: {n}. Sie bleiben nur auf diesem Gerät.": "Favourites added: {n}. They stay on this device only.", "Gespeichert": "Saved",
  // favourites: taking them along, keeping them safe
  // the world on maps.nenaj.at (the move from world.nenaj.at, Miniatur there) and the import from Google Maps
  "Die Weltkarte ist jetzt hier. Favoriten von dort übernommen: {n}": "The world map lives here now. Favourites brought over: {n}", "Die Weltkarte ist jetzt hier. Deine Favoriten und Einstellungen sind mitgekommen.": "The world map lives here now. Your favourites and settings came along.", "Miniatur malt die ganze Welt aus Satellitenbildern, Länder mit freien Luftbildern ganz scharf. Anderswo kehrt ganz nah der Spiel-Look zurück.": "Miniature paints the whole world from satellite pictures, and countries with open aerial photos in sharp detail. Elsewhere the game look returns close up.", "Aus Google Maps laden": "Import from Google Maps", "Gespeicherte Orte und Listen aus Google Takeout.": "Saved places and lists from Google Takeout.", "Aus Google Maps": "From Google Maps", "Schritt {n}": "Step {n}", "Bei takeout.google.com nur „Gespeichert“ und „Maps (meine Orte)“ auswählen und exportieren.": "On takeout.google.com, select only “Saved” and “Maps (your places)” and export them.", "Die ZIP-Datei öffnen: deine Listen liegen dort als .csv, die gespeicherten Orte als .json.": "Open the ZIP file: your lists are in it as .csv files, your saved places as .json.", "Die Dateien hier wählen. Du siehst zuerst alle Orte und hakst ab, was mitkommt.": "Choose the files here. You first see every place and tick what comes along.", "Dateien wählen": "Choose files", "Die Dateien werden nur auf diesem Gerät gelesen. Nichts davon wird hochgeladen.": "The files are read on this device only. Nothing from them is uploaded.", "Orte von Google Maps": "Places from Google Maps", "Mit Position: {n}": "With a location: {n}", "Ohne Position: {n}": "Without a location: {n}", "Ohne Position suchen: {n}": "Look up the ones without a location: {n}", "Fragt die Adresssuche der Karte, einen Ort nach dem anderen. Nur Name und Adresse gehen dorthin.": "Asks the map's address search, one place at a time. Only the name and address go there.", "Alle auswählen": "Select all", "Ausgewählt: {n}": "Selected: {n}", "Schon da": "Already saved", "Ohne Position": "No location", "Nicht gefunden": "Not found", "Sucht": "Searching", "Wartet": "Waiting", "Suche {i} von {n}: {name}": "Looking up {i} of {n}: {name}", "Gefunden: {n}": "Found: {n}", "Nicht gefunden: {n}": "Not found: {n}", "Treffer: {n}": "Results: {n}", "Mit dem Rollstuhl zugänglich": "Wheelchair accessible", "Mit dem Rollstuhl teilweise zugänglich": "Partly wheelchair accessible", "Mit dem Rollstuhl nicht zugänglich": "Not wheelchair accessible", "Die Adresssuche ist gerade ausgelastet. Es geht gleich weiter.": "The address search is busy right now. It carries on in a moment.", "Überspringen": "Skip", "Anhalten": "Stop", "Höchstens {max} gespeicherte Orte: {n} davon passen nicht mehr dazu.": "At most {max} saved places: {n} of these no longer fit.", "In diesen Dateien sind keine Orte von Google Maps.": "These files hold no places from Google Maps.",
  "Mitnehmen und sichern": "Take along or back up", "QR-Code, Datei oder Link": "QR code, file or link",
  "Gerade nicht verfügbar. Lade die Seite neu.": "Not available right now. Reload the page.", "Zurück": "Back", "OK": "OK",
  "Zuhause und Arbeit mitnehmen": "Include home and work", "An: Zuhause und Arbeit gehen mit.": "On: home and work go along.",
  "Aus: nur die Herzen gehen mit.": "Off: only the hearts go along.",
  "Favoriten: {n}. Sie sind nur auf diesem Gerät gespeichert. So kommen sie auf ein anderes Handy oder in eine Datei.": "Favourites: {n}. They are saved on this device only. This is how they get to another phone or into a file.",
  "Noch keine Favoriten auf diesem Gerät. Eine gesicherte Liste kannst du hier laden.": "No favourites on this device yet. You can load a saved list here.",
  "QR-Code zeigen": "Show a QR code", "Das andere Handy scannt ihn mit der Kamera.": "The other phone scans it with its camera.",
  "Als Datei sichern": "Save as a file", "Zum Aufheben, auch für einen Computer.": "To keep, or for a computer.", "Datei laden": "Load a file",
  "Eine gesicherte Liste hier dazunehmen.": "Add a saved list here.", "Link senden": "Send a link",
  "Per Nachricht, an dich oder an andere.": "By message, to yourself or to others.",
  "Die Weltkarte hat eine eigene Liste.": "The world map keeps its own list.",
  "Die Österreich-Karte hat eine eigene Liste.": "The Austria map keeps its own list.", "QR-Code mit deinen Favoriten": "QR code with your favourites",
  "QR-Code für deine Favoriten": "QR code for your favourites",
  "Am anderen Handy die Kamera öffnen und auf den Code halten. Dort wird zuerst gefragt; was schon da ist, bleibt.": "On the other phone, open the camera and point it at the code. It asks first there; what is already saved stays.",
  "Zu viele für einen QR-Code": "Too many for one QR code", "Favoriten in deiner Liste": "favourites in your list",
  "Ein Code, den ein Handy sicher liest, fasst hier etwa {n}.": "A code that a phone reads reliably holds about {n} of them.",
  "Die Datei und der Link tragen die ganze Liste. Auf dem anderen Gerät öffnen, dort wird zuerst gefragt.": "The file and the link carry the whole list. Open it on the other device; it asks first there.",
  "Gesichert als {name}. Mit „Datei laden“ kommt die Liste zurück, auch auf einem anderen Gerät.": "Saved as {name}. “Load a file” brings the list back, on another device too.",
  "Diese Datei ist keine Favoriten-Liste von tiny maps.": "This file is not a tiny maps favourites list.",
  "In dieser Datei sind keine Favoriten.": "There are no favourites in this file.", "Favoriten übernehmen?": "Add these favourites?",
  "Favoriten im QR-Code: {n}": "Favourites in the QR code: {n}", "Favoriten im Link: {n}": "Favourites in the link: {n}",
  "Favoriten in der Datei: {n}": "Favourites in the file: {n}", "Neu für dieses Gerät: {n}": "New on this device: {n}",
  "Schon da: {n}": "Already here: {n}", "{names} und {n} mehr": "{names} and {n} more",
  "Zuhause und Arbeit bleiben, wie sie sind.": "Home and work stay as they are.",
  "Nichts Neues: alle sind schon da.": "Nothing new: they are all here already.",
  "Alles bleibt nur auf diesem Gerät.": "Everything stays on this device only.", "{n} übernehmen": "Add {n}",
  "Die Favoriten in diesem Link lassen sich nicht lesen. Ist er vollständig?": "The favourites in this link cannot be read. Is it complete?",
  // legend
  "Städte mit allen Details": "Cities with full detail", "Andere Städte": "Other cities", "Öffis in Europa": "Live transit in Europe", "Ganz Österreich": "All of Austria", "Ganze Welt": "The whole world", "Alle": "All",
  "Wahrzeichen und Öffis": "Landmarks and transit", "Essen": "Food", "Ausgehen und Kultur": "Going out and culture", "Einkaufen": "Shopping",
  "Unterwegs": "Out and about", "Freizeit": "Leisure",
  // messages and states
  "Dein Browser kann die Karte nicht zeichnen (WebGL fehlt).": "Your browser cannot draw the map (no WebGL).",
  "Karte von {city}. Ziehen zum Verschieben, Mausrad zum Zoomen, rechte Maustaste zum Drehen und Kippen. Klick setzt einen Wegpunkt.":
    "Map of {city}. Drag to move, scroll to zoom, right mouse button to turn and tilt. A click sets a waypoint.",
  "Punkt auf der Karte": "Point on the map", "kein Weg": "no route", "keine Route gefunden": "no route found", ", letztes Stück schieben": ", push the bike for the last bit",
  "Routenplaner schließen": "Close route planner", "Ziel löschen": "Clear destination", "Österreich": "Austria",
  "Jetzt offen": "Open now", "Jetzt geschlossen": "Closed now", "Küche: ": "Cuisine: ", "Betreiber: ": "Operator: ", "Platz für ein Taxi": "Space for one taxi", "Platz für {n} Taxis": "Space for {n} taxis",
  "Straßenbahn": "Tram", "Zug": "Train", "Andere": "Other", "Bus": "Bus", "Fußweg": "Walk",
  "Gerade keine Abfahrten.": "No departures right now.", "Abfahrten gerade nicht abrufbar, gleich nochmal probieren.": "Departures are not available right now, try again in a moment.",
  "keine Öffi-Verbindung": "no transit connection", "{a} bis {b}": "{a} to {b}", "Spätere Verbindungen": "Later connections", "zu Fuß": "walk",
  "Öffnen": "Open", "Dorthin": "Go there",
  "Du bist gerade nicht in {city}. Auf maps.nenaj.at siehst du dich überall in Österreich.": "You are not in {city} right now. On maps.nenaj.at you can see yourself anywhere in Austria.",
  "Du bist gerade nicht in {city}. Der Pfeil bleibt, wo er ist.": "You are not in {city} right now. The arrow stays where it is.",
  "Standort ist blockiert. Am iPhone: Einstellungen, dann Chrome bzw. Safari, dann Standort auf „Beim Verwenden“ und die Seite neu laden. Den Pfeil kannst du auch ziehen.":
    "Location is blocked. On an iPhone: Settings, then Chrome or Safari, then Location to “While Using”, and reload the page.",
  "Standort ist blockiert. Erlaube ihn für tiny maps in den Einstellungen deines Telefons oder zieh den Pfeil.":
    "Location is blocked. Allow it for tiny maps in your phone's settings.",
  "Standort nicht freigegeben. Erlaube ihn in den Website-Einstellungen deines Browsers oder zieh den Pfeil.": "Location not allowed. Allow it in your browser's site settings.",
  "Ungefährer Standort über deine Internetverbindung: {place}.": "Approximate location from your internet connection: {place}.",
  "Standort nicht freigegeben. Ungefährer Standort über deine Internetverbindung: {place}.": "Location not allowed. Approximate location from your internet connection: {place}.",
  "Standort gerade nicht verfügbar. Versuch es draußen noch einmal oder zieh den Pfeil.": "Location not available right now. Try again outdoors.",
  "{city} mit allen Details öffnen": "Open {city} with full detail", "Tipp auf die Karte, wo du losgehst.": "Tap the map where you start.",
  "Suche gerade nicht erreichbar.": "Search is not available right now.", "Für die Navigation brauche ich deinen echten Standort.": "Navigation needs your real location.",
  "Keine Route für die Navigation gefunden.": "No route found for navigation.", "Ziel erreicht.": "You have arrived.", "Stimme lädt": "Voice loading",
  "Ankunft {t}": "arrival {t}", "danach {m}": "then {m}", "in": "onto",
  "Gesucht": "Wanted", "Hör auf, oder ich ruf die Polizei!": "Stop it, or I'll call the police!", "Ich hab dich gewarnt.": "I warned you.", "Fahndung abgeschüttelt": "Lost them", "Die Erde ist flach": "The earth is flat", "Fahndungsstufe: Maximum": "Wanted level: maximum", "Zu schnell": "Too fast",
  "Fahndungsstufe {n} von {max}": "Wanted level {n} of {max}", "Fahndungslevel {n}": "Wanted level {n}",
  "Sprachansagen gibt es derzeit nur auf Deutsch.": "Voice guidance is only available in German for now.",
  "Länder als Insel": "Countries as an island", "Land suchen": "Find a country", "Nachbarn dazu": "Add neighbours", "Größen vergleichen": "Compare sizes", "Echte Lage": "Real places", "Ganze Welt": "Whole world", "Entfernen": "Remove",
  "Gerade ist sehr viel los. Bitte gleich nochmal probieren.": "It is very busy right now. Please try again in a moment.",
  // navigation: sharing it, the GPS looking, a new route, a navigation from a link
  "Navigation teilen": "Share the navigation", "Navigation nach {goal}": "Navigation to {goal}", "GPS sucht deinen Standort": "GPS is looking for your location", "Die Route startet, sobald er da ist": "The route starts as soon as it is found", "nach {goal}": "to {goal}", "GPS sucht, {n} s": "GPS searching, {n} s", "Standort nicht freigegeben": "Location not allowed", "Erlaube ihn für diese Seite in den Einstellungen des Browsers und versuch es noch einmal.": "Allow it for this site in your browser's settings and try again.", "Kein GPS-Signal": "No GPS signal", "Seit {n} s keine Position. Unter freiem Himmel geht es schneller.": "No position for {n} s. Under open sky it is faster.", "Nochmal versuchen": "Try again", "Abseits der Route": "Off the route", "Neue Route": "New route", "wird berechnet": "being calculated", "Keine Verbindung": "No connection", "Ich versuche es gleich wieder": "I will try again in a moment", "Geteilte Navigation": "Shared navigation", "Navigation": "Navigation", "Die Route beginnt an deinem Standort. Er bleibt auf diesem Gerät.": "The route starts at your location. It stays on this device.", "Navigation starten": "Start navigation", "Startet in {n} s": "Starts in {n} s", "iPhone-Stimme verwenden": "Use the iPhone voice", "Statt tiny voca spricht die Stimme von Apple. Sie klingt anders und spricht manche Orts- und Straßennamen nicht richtig aus.": "Apple's voice speaks instead of tiny voca. It sounds different and says some place and street names wrong.", "Siri und Kurzbefehle": "Siri and Shortcuts", "Als Navigations-App": "As the navigation app", "Navigation und Mitfahren sprechen weiter, auch mit dem iPhone in der Tasche. Musik wird dafür kurz leiser.": "Navigation and riding along keep talking, also with the iPhone in your pocket. Music goes quieter for a moment.", "Navigation fortsetzen": "Continue navigation", "Nur die Route ansehen": "Just view the route", "Hier läuft schon eine Navigation nach {goal}. Durch diese ersetzen?": "A navigation to {goal} is already running here. Replace it with this one?", "Ersetzen": "Replace", "Weiterfahren": "Keep going", "Die Navigation läuft jetzt in einem anderen Fenster.": "The navigation now runs in another window.",
  // telling OpenStreetMap that something is wrong (site/report.mjs)
  "Stimmt etwas nicht?": "Something wrong?", "Gibt es nicht mehr": "No longer there", "Öffnungszeiten falsch": "Wrong opening hours", "Name oder Adresse falsch": "Wrong name or address", "Anderes": "Something else", "Was weißt du? (freiwillig)": "What do you know? (optional)", "Wird als öffentliche Notiz auf openstreetmap.org gespeichert. Freiwillige prüfen sie und korrigieren die Karte. Schreib keine persönlichen Daten hinein.": "Saved as a public note on openstreetmap.org. Volunteers check it and fix the map. Do not write any personal details in it.", "Notiz senden": "Send note", "Wird gesendet": "Sending", "Nochmal senden": "Send again", "In OpenStreetMap bearbeiten": "Edit in OpenStreetMap", "Danke, Notiz gesendet": "Thanks, note sent", "Freiwillige von OpenStreetMap schauen sie sich an. Wird die Karte korrigiert, kommt die Änderung mit dem nächsten Update auch hierher.": "OpenStreetMap volunteers will look at it. When the map is fixed, the change comes here too with the next update.", "Notiz {n} auf openstreetmap.org": "Note {n} on openstreetmap.org", "Notiz auf openstreetmap.org ansehen": "View the note on openstreetmap.org", "Für diesen Ort hast du heute schon eine Notiz geschickt.": "You already sent a note about this place today.", "Notiz {n} ansehen": "View note {n}", "Du hast in der letzten Stunde schon {n} Notizen geschickt. Die nächste geht ab {time}.": "You have sent {n} notes in the last hour. The next one can go from {time}.", "Senden hat nicht geklappt": "Sending did not work", "OpenStreetMap ist gerade nicht erreichbar. Dein Text bleibt hier, versuch es gleich noch einmal oder melde es direkt auf openstreetmap.org.": "OpenStreetMap cannot be reached right now. Your text stays here: try again in a moment, or report it directly on openstreetmap.org.", "OpenStreetMap hat die Notiz gerade nicht angenommen. Versuch es später noch einmal oder melde es direkt auf openstreetmap.org.": "OpenStreetMap did not accept the note just now. Try again later, or report it directly on openstreetmap.org.", "Bei „Anderes“ schreib bitte kurz dazu, was nicht stimmt.": "For “Something else”, please add a few words on what is wrong.", "Auf openstreetmap.org melden": "Report it on openstreetmap.org",
  // offline maps (site/offline.mjs)
  "Kein Platz mehr auf dem Gerät. Gib Speicher frei und tipp auf Weiter.": "No space left on this device. Free some up and tap Continue.", "Kein Netz. Tipp auf Weiter, sobald du wieder online bist.": "No connection. Tap Continue once you are back online.", "Der Server antwortet gerade nicht. Versuch es später noch einmal.": "The server is not answering right now. Try again later.", "Die Karte von ganz Österreich, bis zur Ebene der Straßen": "The map of all of Austria, down to street level", "Alle Orte mit Öffnungszeiten, die Städte und der Fahrplan der Wiener Öffis": "Every place with opening hours, the cities and the Vienna public transport timetable", "Suche in den geladenen Orten, auch ohne Netz": "Search the downloaded places, even without a connection", "Jedes Haus, Hausnummern und Wege, bis ganz nah": "Every house, house numbers and paths, right up close", "Dazu Österreich, falls es noch nicht auf dem Gerät ist": "Plus Austria, if it is not on this device yet", "Die ganze Welt im Überblick: Länder, Städte und große Straßen": "The whole world at a glance: countries, cities and major roads", "Die Karte von {city} bis ganz nah": "The map of {city}, right up close", "Die Orte mit Öffnungszeiten": "The places with opening hours", "Der Fahrplan der Öffis": "The public transport timetable", "{name} laden": "Download {name}", "Stand {d}": "As of {d}", "Dazu einmal die Schrift der Karte, {size}": "Plus the map's lettering, once, {size}", "Du bist im Mobilnetz. {size} gehen von deinem Datenvolumen ab. Im WLAN ist es gratis.": "You are on mobile data. {size} will count against your data plan. On Wi-Fi it is free.", "Leg die Karte zuerst auf den Home-Bildschirm: Teilen, dann „Zum Home-Bildschirm“. Safari löscht sonst die Daten einer Seite, die du sieben Tage nicht öffnest.": "Add the map to your Home Screen first: Share, then “Add to Home Screen”. Otherwise Safari deletes the data of a site you have not opened for seven days.", "Laden, {size}": "Download, {size}", "{used} belegt, {free} frei": "{used} used, {free} free", "Der Browser löscht sie nicht von selbst, auch wenn das Gerät voll wird.": "The browser will not delete them by itself, even when the device gets full.", "Der Browser hat das abgelehnt. Er entscheidet selbst, meist dafür, wenn die Karte auf dem Home-Bildschirm liegt.": "The browser said no. It decides by itself, usually yes once the map is on your Home Screen.", "Stimme für Ansagen": "Voice for announcements", "mit Öffi-Fahrplan": "with public transport timetable", "Lädt: {done} von {total}": "Downloading: {done} of {total}", "noch etwa {n} min": "about {n} min left", "Pausieren": "Pause", "Pausiert bei {done} von {total}": "Paused at {done} of {total}", "Weiter laden": "Continue", "Auf dem Gerät, {size}": "On this device, {size}", "Löschen": "Delete", "Aktualisieren, {size}": "Update, {size}", "neuer Stand vom {d}": "new version from {d}", "Länder und Welt": "Countries and world", "Städte": "Cities", "Zusätze": "Extras", "Stand der Karten: {d}. Einmal im Monat gibt es neue.": "Maps as of {d}. New ones come once a month.", "Karten dauerhaft behalten": "Keep the maps for good", "Speicher": "Storage", "Lädt Karte, Orte und Fahrpläne auf dieses Gerät. Dann zeigt die Karte alles auch ohne Netz. Routen, die Suche im Netz und Live-Daten brauchen weiter Internet.": "Downloads the map, places and timetables to this device. Then the map shows everything without a connection too. Routes, online search and live data still need the internet.", "Dieser Browser kann keine Karten für offline speichern.": "This browser cannot save maps for offline use.", "Offline-Karten gibt es gerade nicht. Versuch es später noch einmal.": "Offline maps are not available right now. Try again later.", "Offline-Karten": "Offline maps", "Mit Straßendetail": "With street detail", "Welt-Übersicht": "World overview", "Karte, Orte, Fahrpläne": "map, places, timetables", "jedes Haus, Hausnummern, Wege": "every house, house numbers, paths", "Länder, Städte, große Straßen": "countries, cities, major roads", "jede Hausnummer, auch ohne Netz": "every house number, even offline", "jeder Gebäudeteil mit echter Höhe": "every part of a building at its real height",
  // the list "In der Nähe", the map as text (site/near.mjs)
  "In der Nähe": "Nearby", "Haltestellen": "Stops", "Sehenswertes": "Sights", "Arten": "Kinds", "Alle {n}": "All {n}", "{d} nördlich": "{d} north", "{d} nordöstlich": "{d} north-east", "{d} östlich": "{d} east", "{d} südöstlich": "{d} south-east", "{d} südlich": "{d} south", "{d} südwestlich": "{d} south-west", "{d} westlich": "{d} west", "{d} nordwestlich": "{d} north-west", "rollstuhlgerecht": "wheelchair accessible", "teilweise rollstuhlgerecht": "partly wheelchair accessible", "nicht rollstuhlgerecht": "not wheelchair accessible", "Rund um deinen Standort": "Around your location", "Hier ist nichts in der Nähe. Verschieb die Karte oder wähl eine andere Art.": "Nothing nearby here. Move the map or pick another kind.", "{where}: am nächsten {name}, {dir}.": "{where}: nearest is {name}, {dir}.", "Als Text: die Liste „In der Nähe“, Taste {key}.": "As text: the “Nearby” list, key {key}.", "Zur Liste „In der Nähe“": "Go to the “Nearby” list", "Die Liste kennt bisher nur Orte in Österreich.": "So far the list only knows places in Austria.",
};
// category names by key, and the Bundesländer
const CATS = { sehenswert: "Sights", aussicht: "Viewpoints", ubahn: "U-Bahn", fernbahnhof: "Long-distance stations", bahnhof: "S-Bahn, stations", tram: "Trams", bus: "Buses", flughafen: "Airports", taxi: "Taxi ranks", restaurant: "Restaurants",
  wirtshaus: "Taverns", kaffeehaus: "Coffee houses", heuriger: "Wine taverns", wuerstel: "Sausage stands", kebab: "Kebab", pizza: "Pizza",
  fastfood: "Fast food", eis: "Ice cream", baeckerei: "Bakeries", vegan: "Vegan", vegetarisch: "Vegetarian", koscher: "Kosher", halal: "Halal",
  bar: "Bars and pubs", club: "Clubs", theater: "Theatre and opera", kino: "Cinemas", museum: "Museums", bibliothek: "Libraries", kirche: "Places of worship",
  markt: "Markets", supermarkt: "Supermarkets", trafik: "Tobacconists (Trafik)", buch: "Bookshops", mode: "Fashion", friseur: "Hairdressers", tattoo: "Tattoo",
  hotel: "Hotels", trinkbrunnen: "Drinking fountains", wc: "Toilets", bankomat: "ATMs", apotheke: "Pharmacies", post: "Post offices", citybike: "Bike rental",
  laden: "EV charging", tanke: "Petrol stations", werkstatt: "Car repair", waschanlage: "Car washes", spital: "Hospitals", polizei: "Police", uni: "Universities", bad: "Pools", spielplatz: "Playgrounds",
  hundezone: "Dog zones", fitness: "Fitness", stadion: "Stadiums" };
const PLACES = { Wien: "Vienna", "Österreich": "Austria", Welt: "World", "Niederösterreich": "Lower Austria", "Oberösterreich": "Upper Austria", Steiermark: "Styria",
  Tirol: "Tyrol", "Kärnten": "Carinthia" };

// what a place serves, from OpenStreetMap ("cuisine": "italian", "coffee shop"), in German here and in English for
// the other languages' files to start from
const CUISINE_DE = { "regional": "Regional", "pizza": "Pizza", "italian": "Italienisch", "kebab": "Kebab", "burger": "Burger", "asian": "Asiatisch",
  "coffee shop": "Kaffeehaus", "heuriger": "Heuriger", "austrian": "Österreichisch", "chinese": "Chinesisch", "buschenschank": "Buschenschank",
  "cake": "Kuchen", "international": "International", "ice cream": "Eis", "turkish": "Türkisch", "indian": "Indisch", "sandwich": "Sandwiches",
  "sushi": "Sushi", "breakfast": "Frühstück", "japanese": "Japanisch", "greek": "Griechisch", "thai": "Thailändisch", "german": "Deutsch",
  "pasta": "Pasta", "sausage": "Würstel", "mexican": "Mexikanisch", "chicken": "Huhn", "vietnamese": "Vietnamesisch", "local": "Regional",
  "fish": "Fisch", "noodle": "Nudeln", "salad": "Salate", "italian pizza": "Italienische Pizza", "barbecue": "Barbecue", "seafood": "Meeresfrüchte",
  "steak house": "Steakhaus", "hot dog": "Hotdogs", "balkan": "Balkan", "ramen": "Ramen", "grill": "Grill", "american": "Amerikanisch",
  "mediterranean": "Mediterran", "pastry": "Mehlspeisen", "korean": "Koreanisch", "oriental": "Orientalisch", "dessert": "Desserts",
  "alpine hut": "Hüttenküche", "bubble tea": "Bubble Tea", "bistro": "Bistro", "tea": "Tee", "french": "Französisch", "arab": "Arabisch",
  "persian": "Persisch", "fine dining": "Gehobene Küche", "bowl": "Bowls", "snack": "Snacks", "juice": "Säfte", "donut": "Donuts",
  "falafel": "Falafel", "soup": "Suppen", "hawaiian": "Hawaiianisch", "fries": "Pommes", "tapas": "Tapas", "bagel": "Bagels", "spanish": "Spanisch",
  "coffee": "Kaffee", "syrian": "Syrisch", "nepalese": "Nepalesisch", "traditional": "Traditionell", "poke": "Poke", "schnitzel": "Schnitzel",
  "steak": "Steaks", "curry": "Curry", "crepe": "Crêpes", "waffle": "Waffeln", "croatian": "Kroatisch", "fast food": "Fast Food",
  "noodles": "Nudeln", "jause": "Jause", "lebanese": "Libanesisch", "afghan": "Afghanisch", "escalope": "Schnitzel", "toast": "Toast",
  "brunch": "Brunch", "wine": "Wein", "african": "Afrikanisch", "european": "Europäisch", "cafe": "Café", "brazilian": "Brasilianisch",
  "friture": "Frittiertes", "frozen yogurt": "Frozen Yogurt", "hungarian": "Ungarisch", "fish and chips": "Fish and Chips", "snacks": "Snacks",
  "polish": "Polnisch", "viennese": "Wienerisch", "latin american": "Lateinamerikanisch", "fusion": "Fusion", "bavarian": "Bayrisch", "pita": "Pita",
  "gyros": "Gyros", "irish": "Irisch", "georgian": "Georgisch", "organic": "Bio", "ukrainian": "Ukrainisch", "smoothies": "Smoothies",
  "taiwanese": "Taiwanesisch", "moroccan": "Marokkanisch", "wok": "Wok", "serbian": "Serbisch", "bowls": "Bowls", "middle eastern": "Nahöstlich",
  "tex-mex": "Tex-Mex", "pancake": "Palatschinken", "romanian": "Rumänisch", "sri lankan": "Sri-lankisch", "sausages": "Würstel",
  "snackbar": "Imbiss", "peruvian": "Peruanisch", "pakistani": "Pakistanisch", "ethiopian": "Äthiopisch", "russian": "Russisch", "diner": "Diner",
  "hotdog": "Hotdogs", "vegetarisch": "Vegetarisch", "vegan": "Vegan", "vegetarian": "Vegetarisch" };
const CUISINE_EN = { "regional": "Regional", "pizza": "Pizza", "italian": "Italian", "kebab": "Kebab", "burger": "Burgers", "asian": "Asian",
  "coffee shop": "Coffee shop", "heuriger": "Heuriger (wine tavern)", "austrian": "Austrian", "chinese": "Chinese",
  "buschenschank": "Buschenschank (wine tavern)", "cake": "Cake", "international": "International", "ice cream": "Ice cream", "turkish": "Turkish",
  "indian": "Indian", "sandwich": "Sandwiches", "sushi": "Sushi", "breakfast": "Breakfast", "japanese": "Japanese", "greek": "Greek", "thai": "Thai",
  "german": "German", "pasta": "Pasta", "sausage": "Sausages", "mexican": "Mexican", "chicken": "Chicken", "vietnamese": "Vietnamese",
  "local": "Local", "fish": "Fish", "noodle": "Noodles", "salad": "Salads", "italian pizza": "Italian pizza", "barbecue": "Barbecue",
  "seafood": "Seafood", "steak house": "Steakhouse", "hot dog": "Hot dogs", "balkan": "Balkan", "ramen": "Ramen", "grill": "Grill",
  "american": "American", "mediterranean": "Mediterranean", "pastry": "Pastries", "korean": "Korean", "oriental": "Middle Eastern",
  "dessert": "Desserts", "alpine hut": "Alpine hut food", "bubble tea": "Bubble tea", "bistro": "Bistro", "tea": "Tea", "french": "French",
  "arab": "Arab", "persian": "Persian", "fine dining": "Fine dining", "bowl": "Bowls", "snack": "Snacks", "juice": "Juices", "donut": "Doughnuts",
  "falafel": "Falafel", "soup": "Soups", "hawaiian": "Hawaiian", "fries": "Chips", "tapas": "Tapas", "bagel": "Bagels", "spanish": "Spanish",
  "coffee": "Coffee", "syrian": "Syrian", "nepalese": "Nepalese", "traditional": "Traditional", "poke": "Poke", "schnitzel": "Schnitzel",
  "steak": "Steaks", "curry": "Curry", "crepe": "Crêpes", "waffle": "Waffles", "croatian": "Croatian", "fast food": "Fast food",
  "noodles": "Noodles", "jause": "Jause (cold platter)", "lebanese": "Lebanese", "afghan": "Afghan", "escalope": "Schnitzel", "toast": "Toasties",
  "brunch": "Brunch", "wine": "Wine", "african": "African", "european": "European", "cafe": "Café", "brazilian": "Brazilian",
  "friture": "Fried food", "frozen yogurt": "Frozen yoghurt", "hungarian": "Hungarian", "fish and chips": "Fish and chips", "snacks": "Snacks",
  "polish": "Polish", "viennese": "Viennese", "latin american": "Latin American", "fusion": "Fusion", "bavarian": "Bavarian", "pita": "Pitta",
  "gyros": "Gyros", "irish": "Irish", "georgian": "Georgian", "organic": "Organic", "ukrainian": "Ukrainian", "smoothies": "Smoothies",
  "taiwanese": "Taiwanese", "moroccan": "Moroccan", "wok": "Wok", "serbian": "Serbian", "bowls": "Bowls", "middle eastern": "Middle Eastern",
  "tex-mex": "Tex-Mex", "pancake": "Pancakes", "romanian": "Romanian", "sri lankan": "Sri Lankan", "sausages": "Sausages", "snackbar": "Snack bar",
  "peruvian": "Peruvian", "pakistani": "Pakistani", "ethiopian": "Ethiopian", "russian": "Russian", "diner": "Diner", "hotdog": "Hot dogs",
  "vegetarisch": "Vegetarian", "vegan": "Vegan", "vegetarian": "Vegetarian" };

const fill = (out, vars) => { if (vars) for (const k in vars) out = out.split(`{${k}}`).join(vars[k]); return out; };
// a German text of the page in this language (English when a translation is missing)
export function t(s, vars) {
  return fill(LANG === "de" ? s : T?.ui?.[s] ?? EN[s] ?? s, vars);
}
export const catLabel = (key, label) => (LANG === "de" ? label : T?.cats?.[key] ?? CATS[key] ?? label);
// one of those words in this language; a word not in the tables made readable ("fish_and_chips" as "Fish and chips")
export function cuisineText(v) {
  const k = String(v).trim().toLowerCase().replace(/_/g, " ");
  const out = LANG === "de" ? CUISINE_DE[k] : T?.cuisine?.[k] ?? CUISINE_EN[k];
  return out ?? k.charAt(0).toUpperCase() + k.slice(1);
}
// a kind's English name, for the notes sent to OpenStreetMap (site/report.mjs), whose mappers read English
export const catEn = (key) => CATS[key] || "";
export const placeName = (name) => (LANG === "de" ? name : T?.places?.[name] ?? PLACES[name] ?? name);
// navigation phrases, written in English in the code ("Turn {dir}")
export const nav = (s, vars) => fill(T?.nav?.[s] ?? s, vars);
export const continent = (de, en) => (LANG === "de" ? de : T?.continents?.[de] ?? en);
export const tipText = (de, en) => (LANG === "de" ? de : T?.tips?.[de] ?? en);
// the spoken announcements of the other voices, written in English in the code ("Next stop: {stop}."). Stop, street and
// place names are German: they reach the voice between U+2068 and U+2069, so it can say them with German sounds
const NAME_VARS = new Set(["stop", "street"]);
export function voiceText(s, vars) {
  if (!T?.voice || !vars) return fill(T?.voice?.[s] ?? s, vars);
  const v = {};
  for (const k in vars) v[k] = NAME_VARS.has(k) && vars[k] ? `\u2068${vars[k]}\u2069` : vars[k];
  return fill(T.voice[s] ?? s, v);
}
// a number with its unit as said, in the right plural ("200 metrów", "2 kilometry", "1 minuta")
export function voiceCount(s, n) {
  const forms = T?.voice?.[s] ?? s;
  const f = typeof forms === "string" ? forms : forms[new Intl.PluralRules(LOCALE).select(n)] ?? forms.other;
  return fill(f, { n: n.toLocaleString(LOCALE) });
}

// the page's own text: every text node and label whose words are in the table
export function translatePage(root = document.body) {
  if (LANG === "de") return;
  const has = (k) => (T?.ui?.[k] ?? EN[k]) != null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const todo = [];
  while (walker.nextNode()) todo.push(walker.currentNode);
  for (const n of todo) {
    const m = n.data.match(/^(\s*[.,]?\s*)([\s\S]*?)(\s*[.,]?\s*)$/);
    if (!m || !m[2]) continue;
    const key = m[2].replace(/\s+/g, " "), whole = (m[2] + m[3]).trim().replace(/\s+/g, " ");
    // a sentence kept with its full stop ("... verboten.") is looked up with it, the stop stays the translation's
    if (whole !== key && has(whole)) n.data = m[1] + t(whole) + m[3].replace(/^\s*[.,]/, "");
    else if (has(key)) n.data = m[1] + t(key) + m[3];
    else if (placeName(key) !== key) n.data = m[1] + placeName(key) + m[3];
  }
  for (const el of root.querySelectorAll("[aria-label], [title], [placeholder]")) {
    for (const a of ["aria-label", "title", "placeholder"]) {
      const v = el.getAttribute(a);
      if (v && has(v)) el.setAttribute(a, t(v));
    }
  }
}
