# Voice commands and comfort while navigating

A microphone in the navigation's bar: tap, say one short command, get one short answer, shown and said with the
navigation's voice. A stop on the way (fuel, a supermarket, a pharmacy, a toilet, a cash machine, a charger) is a
choice of up to three places with their detour, answered by voice or by a tap. The speech is recognised on the device
with the voice search's model (docs/voice-search.md), in the iOS app with Apple's recognition on the iPhone; no audio
leaves the device. With "Hey Maps" switched on the tap is not needed (docs/wake-word.md).

Design: Bogen, file "tiny vienna", page "Komfort" (the states and a written spec).

## Where it works

- The microphone: German and English, the two languages that have both a speech model and a voice of the map
  (`voiceCommands()` in `site/app.js`). The first tap without the model on the device asks with the voice search's own
  question and its size.
- The stop chips ("Mehr", the pin with a plus), the long press and the empty search: every language, no microphone.

## Commands

`site/voice-command-parse.mjs` decides what a phrase means (pure functions, `node scripts/test_voice_command.mjs`).
All four readings of the speech model are tried in its order; the first that is a command wins.

| say | what happens |
|---|---|
| "Stopp Tankstelle", "Füge einen Stopp hinzu: Supermarkt", "Ich brauche eine Toilette", "nächste Apotheke", "Bankomat" | the choice of stops, below |
| "nächste Ladestation" | by car in Austria the list of free chargers on the way (docs/charging.md); elsewhere chargers as places |
| "Stopp überspringen", "ohne Zwischenstopp" | the stop is dropped, on to the destination |
| "Wie lange noch", "Wann bin ich da", "Wie weit" | "Noch 12 Minuten. Ankunft um 18 Uhr 42." |
| "Wo bin ich" | the nearest address (the register's files, on the device) or the street of the route |
| "Nochmal", "Nächste Abbiegung", "Wie bitte" | the next move with its distance |
| "Zu Fuß weiter", "Mit dem Rad weiter", "Mit dem Auto" | the same destination planned anew for that way to travel |
| "Nach Hause", "Bring mich zur Arbeit" | the saved home or workplace as the new destination |
| "Teile meine Ankunftszeit" | the share menu with the navigation's link (a browser shares only from a tap, so one tap follows) |
| "Stimme aus", "Stimme an", "Leiser", "Lauter" | the voice off or on; three steps of volume, kept in the browser |
| "Navigation beenden" | asked once, "Navigation beenden?", "ja" or "nein" |
| "Hilfe" | the list of commands on screen (not read out) |
| "Abbrechen" | closes |

English the same ("Stop at a gas station", "How long", "Where am I", "Repeat", "Continue on foot", "Take me home",
"Share my arrival time", "Mute", "Stop navigation").

What keeps a drive safe from a misheard phrase: ending the navigation and a new destination (home, work) need the
whole phrase to be the command, ending is asked back once, and a reading the model barely believes is treated as
nothing heard (the voice search's own guard). Over the speech bench's 2,943 stored readings (place names, wishes to
go somewhere, phone-banking phrases) 56 are taken for a command, all of them a kind of place ("Apotheke zur
Kaisermühle" asks for a pharmacy on the way) or an answer of the search's dialog ("Zu Fuß."); none would end a
navigation or change its destination (`node scripts/test_voice_command.mjs <folder of stored readings>`).

## Speaking and listening

Replies go through the navigation's own voice queue (`speak` in `site/app.js`), so in the iOS app the app says them
like every announcement. While the microphone is open the queue waits (`voiceHold`): a turn announcement due in that
moment is said right after, not lost and not heard by the microphone. A question is said first, then the microphone
opens (the queue tells when a sentence is over; in the app, which does not report it, from the sentence's length).
Spoken turns are short: at most three places are named, each with the first words of its name and its minutes.
With the voice switched off the answers are shown only and the choice is still heard.

## A stop on the way

`stopsAlong(kind)` in `site/app.js`: the places of that kind this page has loaded (the map's own data, nothing is
asked of a server; on a long drive across Austria or on the world map that is what lies in the parts of the map seen
so far, so a stop far ahead may be missing and "Keine Tankstelle am Weg gefunden" can be wrong there), within reach of the rest of the route (1.5 km by car, 600 m by bike, 300 m on foot), not behind
you. For each: how far ahead, how far off the route, and about how long the detour takes: there and back at a side
street's pace (30 km/h by car), by car 45 s more for stopping and starting. The three with the smallest detour, the
one that comes sooner first among equals; two of one name within 150 m are one row. The minutes are an estimate,
shown as "+3 min"; the real route is planned once for the stop that is chosen.

The chosen stop becomes the navigation's destination and the destination it had is kept behind it: in the address
too (`nach`, `nn`), so a reload on the way to the stop keeps both. At the stop the navigation ends ("Du hast den
Stopp erreicht"), the kept destination is the planner's goal, one tap on "Los" goes on. One stop at a time: another stop
replaces the one before it, and a stop chosen on the way to a charger stop replaces the charger (the destination
kept behind the charger comes after the new stop). A charger chosen on the way to a stop is not chained either: the
destination comes right after the charger.

## Without the voice

- "Mehr" in the navigation's bar: "Stopp am Weg" opens the kinds as chips, then the same choice to tap.
- A long press on the map while navigating: "Als Stopp hinzufügen" (the address there as its name).
- The empty search: the kinds of place as quick choices (the nearest five), home, work and the favourites, the five
  places chosen last and, for a day after a drive ended, "Parkplatz von 14:12". The last places and the parking spot
  are kept only in this browser (`tv-recent`, `tv-parked`, the spot deleted once it is a day old); "Zuletzt gewählte
  Orte löschen" forgets them.

## Tests

- `node scripts/test_voice_command.mjs [stored readings]`: the phrases, what must never be a command, the answers.
- `node scripts/test_nav_comfort.mjs <playwright-core index.mjs> <base url>`: a simulated drive in the browser against
  a local server (the position is set, the route API is answered by the test with a straight line): each command, a
  stop by voice and by tap, the reload, arriving at the stop, the long press, the parking spot, the empty search;
  with `KWS=<folder>` the wake word. What was "heard" is handed to the page as text (`?test`), so no microphone and no
  speech model is needed; the recognition itself is covered by `scripts/test_voice_search.mjs`.

## Not built

- "Route ohne Autobahn": the route service has no way to avoid a kind of road yet.
- "Wann fährt die nächste 13A", "nächste U-Bahn nach ...": needs the departures of a stop found by voice; the parts
  exist (the stop's card), the spoken answer does not.
- The stop's minutes from real routes (two route requests per candidate): left out for the daily request budget.
