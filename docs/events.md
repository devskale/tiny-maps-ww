# Events on the map

Things that happen at a time and place, shown only while they are on or about to begin: Christmas markets, the
Silvesterpfad, the flea market, big dates of the year. Design: Bogen file "tiny vienna" (szjbxk3gj6), page "Events"
(the blip by day and by night, the label, the card, the states, the legend row and the switch, a written spec).

## What is on the map

| State | When | Blip | Label |
|---|---|---|---|
| live | open now | Lucide-style line-art pictogram per kind (pine tree, sparkles, snowflake, crown, flag, price tag, tent), 6.4 px dark ink outline and 2.4 px coloured stroke matching all other map blips | "bis 21:00" (after midnight "bis 02:00"), green dot; "seit 14:00" where no end is published; "bis 23. Dez." for a run of whole days |
| soon | opens within the hour | same line-art pictogram with a dashed gold ring | "ab 19:30" in gold |
| later | its first opening within a day, or a later day of a market within three hours of opening | same line-art pictogram in muted silver-grey (`#AEBBCD`) with dark ink outline | "Heute ab 21:00", "Morgen ab 10:00" in grey |

Closed days and nights have no blip. The blips show from zoom 11, the labels from zoom 13, over the place blips
without pushing any away. The label is drawn into the blip's picture in the browser (`site/events.mjs`, `labelled`),
in the page's font at the size of the setting "Schriftgröße", so every language and script shows (MapLibre's glyphs
would not have all of them). The selected event gets the pink ring of a selected place.

A tap opens the place card: status ("Jetzt offen", "Schließt um 21:00" within the hour, "Öffnet um 19:30", "Heute ab
...", "Morgen ab ..."), "Heute" with today's hours, "Termine" with the dates (two dates and a dash, nothing to
translate), the place, for Stadt Wien's markets their hours as Stadt Wien words them, a short description, the
organiser's page, the source ("Datenquelle: Stadt Wien – data.wien.gv.at" word for word where it is theirs) and "Ohne
Gewähr, es gilt die Seite des Veranstalters." Route there and sharing as for a place; a shared link opens the event's
card again while the list has it. The search finds events by name (on now or starting within a week); "In der Nähe"
lists the events shown now first, with their label.

The status follows the same rules as a place's opening hours (`openNow`, `openSoon` in `site/app.js`: within the hour
"Schließt um", "Öffnet um"), worked out from each day's own spans rather than from a weekly rule.

### On by default

The layer is on unless switched off (setting "Events", the legend's row "Events", `tv-events` in the browser). It stays
calm: `scripts/events.py` prints the most events on one day in the next year (20 on 12 December 2026, all of Austria,
most of them in Vienna; in other months mostly fewer than five), each only while it is on, the diamonds only from city
zoom and the labels only close up. On a phone's screen of the Innere Stadt at 15:30 on a Saturday in Advent that is
five diamonds among some two hundred place blips.

## Sources

| Source | What | Licence, checked | Fetched |
|---|---|---|---|
| Stadt Wien, "Weihnachtsmärkte und Silvesterstände Standorte Wien" (data.gv.at 16c7fa5b-e2ac-4558-b76c-506766d3949d), WFS `ogdwien:ADVENTMARKTOGD` | 16 markets: name, address, point, `DATUM` ("13.11. bis 24.12.2026"), `OEFFNUNGSZEIT` as free text, link, whether it is also a New Year's Eve market | CC BY 4.0 (each distribution on data.gv.at, read 2026-12-09); credit "Datenquelle: Stadt Wien – data.wien.gv.at" (digitales.wien.gv.at/ogd-nutzungsbedingungen/, read 2026-12-09) | at deploy, when the last download is older than 12 hours |
| Stadt Wien, Silvesterpfad, WFS `ogdwien:SILVESPFADPKTOGD` (and `SILVESPFADLINOGD`, not used) | the stages (type 1, 8 points, with their music as description), toilets and first aid (left out); no date | the same | the same |
| `data/events.json`, kept by hand | 12 entries: dates, hours, place, the organiser's page and the day it was read | facts from the organisers' own pages; no wording, pictures or whole calendars copied | in the repository |

The points of the hand-kept entries come from data, never from memory: Stadt Wien's layers (Rathausplatz, the flea
market, the marathon's 2026 route for its start) and the map's own places (`site/data/*/pois.json`, `site/data/at/c`).

### The markets' hours

Stadt Wien gives the hours as German free text ("Montag bis Donnerstag von 11 bis 21 Uhr, Freitag bis Sonntag und 8.
Dezember (Feiertag) von 10 bis 22 Uhr"). `scripts/events.py` reads it into rules per date: time spans ("von 10 bis 22
Uhr", "11 bis 21 Uhr"), the words before each (dates, date ranges, "ab 25.12. täglich", weekdays and their ranges,
"Feiertag" as Austria's public holidays), a span without words for the whole run, weekdays alone for the last date
range named. Only the run named by `DATUM` counts (the Rathausplatz's text names hours to 26.12., its `DATUM` ends on
24.12.). Words it cannot place are printed and the text stays on the card as it is; a market without readable hours
shows on every day of its run. `EVENTS_TABLE=1 python3 -I scripts/events.py` prints every market's days as read (all
16 checked on 2026-12-09, including 8.12., 24.12. to 26.12. and 31.12.).

### Failures

A download that fails keeps the last one (`data/wien/events-*.ogd.json`, not in git); with none at all the last
build's events of that source stay. `scripts/deploy.sh` runs the step with `|| echo`, so a failing step keeps the last
`site/data/events.json` (in git) and the deploy goes on. The file has no build date in it and is left out of the data
version (`scripts/stamp.py`): a new date of a market does not make every visitor download the map's data again; the
page asks for it with the code's stamp.

The markets' list changes a few times a season. Nothing here changes by the hour, so there is no relay; a source that
did (a daily event calendar) would belong in the API relay with a short cache, see "Left out".

## The hand-kept list (`data/events.json`)

Each entry: `id`, `name`, `kind` (advent, silvester, eis, ball, lauf, floh, fest), `from`, `to`, `hours` (`[[from, to,
"Mo-Su" | "Sa" | ..., "10:00-22:00" | "14:00-" (no end published) | "closed"]]`, later rules win; `null` when the page
gives no hours: the event is on all day), `place`, `at` and `at_src`, `desc` (my own words), `url`, `src` (the page
read), `checked`, `note`. No entry without a date published on the organiser's page.

Read on 2026-12-09:

| Entry | Organiser's page | Dates and hours |
|---|---|---|
| Flohmarkt am Naschmarkt | wien.gv.at/freizeit/einkaufen/maerkte/flohmarkt/ | Saturdays 06:30-15:00, no market on 25. and 26.12., 1. and 6.1.; renew every December |
| Salzburger Christkindlmarkt | christkindlmarkt.co.at | 19.11.2026 to 1.1.2027, Mo-Th 10:00-20:30, Fr 10:00-21:00, Sa 09:00-21:00, Su and holidays 09:00-20:30, 24.12. 09:00-15:00, 25./26.12. 11:00-18:00, 31.12. 10:00-18:00 (the stalls; some food stalls to 01:00), 1.1. 11:00-18:00 |
| Christkindlmarkt Altstadt Innsbruck | christkindlmarkt.cc (IAI Veranstaltungs GmbH) | 13.11. to 23.12.2026, daily 11:00-21:00 |
| Christkindlmarkt am Linzer Hauptplatz, Weihnachtsmarkt im Volksgarten | christkindlmarkt-linz.at | 21.11. (the second-to-last Saturday of November) to 23.12.2026, the guaranteed 11:00-19:00 (open "09:00 bis längstens 22:00"); the optional 24.12. left out |
| Silvesterpfad | wienersilvesterpfad.at | 31.12.2026 from 14:00 (the page's countdown); no end published for 2026 (to confirm: last year until about 2:00) |
| Wiener Eistraum | wienereistraum.com | 22.1. to 7.3.2027, daily 10:00-22:00 |
| Wiener Opernball | opernball.at | 4.2.2027, 20:15; the schedule page names no year, so no end |
| Vienna City Marathon | vienna-marathon.com | 18.4.2027, start from 09:00 in waves, finish closes 15:30; start Wagramer Straße/Reichsbrücke |
| Donauinselfest | donauinselfest.at | 25. to 27.6.2027; hours to confirm |
| Salzburger Festspiele | salzburgerfestspiele.at | 16.7. to 29.8.2027 |
| Bregenzer Festspiele | bregenzerfestspiele.com | 21.7. to 23.8.2027 |

## Left out, and why

- **Lange Nacht der Museen 2027, Regenbogenparade 2027, Wiener Festwochen 2027**: no date on the organisers' pages yet.
- **Bergiselspringen (Vierschanzentournee, Innsbruck)**: the page names 2 and 3 January but no year.
- **Grazer Christkindlmarkt**: dates only on Graz Tourismus's page; the organiser's (Holding Graz) refused the request.
- **Neujahrskonzert**: an indoor concert with a start and no published end; a blip all day would mislead.
- **Ars Electronica 2027, Frequency 2027**: no place on the page (Ars Electronica), no point in our data (Frequency's
  Green Park).
- **Eistraum am Christkindlmarkt** (the rink inside the Rathausplatz market): the market's blip marks the square.
- **Stadt Wien's markets** (`MARKTOGD`, `MAERKTEOGD`): names and points, no days or hours; the map shows them as
  places from OpenStreetMap. **Kultursommer** (`KULTURSOMMEROGD`): stages without dates. **Christbaumsammelstellen**
  (`CHRISTBAUMOGD`, dated, 6 points): not an event. **Mobile Problemstoffsammlung** (`PROSAMOBILOEFFZEITOGD`, dated
  slots): not an event. **Vienna City Marathon route** (`MARATHONOGD`): the 2026 route; it can be drawn on race day
  once Stadt Wien publishes 2027's.
- **"Veranstaltungen Wien"** (Stadt Wien's event database): discontinued since December 2025, a new interface is
  announced; scraping wien.gv.at/veranstaltungen is not done.
- **Linztermine** (Stadt Linz, data.gv.at, CC BY 4.0, a full event calendar as XML): its hosts did not answer on
  2026-12-09 (timeouts from here, also outside the sandbox), so its terms could not be read today; not used. It changes
  daily: if it is used later, through the API relay with a short cache, not at deploy.
- **Graz, Salzburg, Innsbruck** on data.gv.at: no dated event dataset found (Graz has Christmas tree collection points).
- **Wikidata** (CC0): searched for events in Austria dated from December 2026: only year-precision entries without
  coordinates (sports competitions, elections, "Neujahrskonzert 2027" on 1.1.2027 without a place). Nothing to show.
- **OpenStreetMap**: markets and venues are places already; it carries no event dates.
- Ticketmaster, Songkick, Bandsintown and scraping of event sites: not used (legal review of 2026-12-09, section 5.1).

## Privacy

The page fetches one more file from its own server (`/data/events.json`) and keeps one more setting in the browser
(`tv-events`, "off" when switched off). Nothing about the visitor goes anywhere. The privacy page (kept outside the
repository) needs one word: in "Speicher in deinem Browser", the list "was die Karte zeigt (Öffis, Züge, Flugzeuge und
ihre Flugrouten, Straßennamen, Favoriten, Events, ...)".
