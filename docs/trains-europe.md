# Trains across Europe (state 2026-12-07)

Austria's trains by timetable (ÖBB GTFS) are extended country by country. The feeds are listed in
`scripts/rail_feeds.py`; only feeds a free public website may use as they are (a stated open licence, no key, no
registration, no terms accepted on download) go in.

## How it is built

`RAIL_HOME=/mnt/linux-data/tiny-maps/rail-eu python3 -I scripts/rail_europe.py` (everything on the data disk):

1. OpenStreetMap: the Geofabrik extract of Europe (about 36 GB, refreshed monthly), filtered with osmium to the
   railways (about 400 MB), and from that `rail_osm.py extract`: the railway tunnels, the lines without overhead wire,
   the running tracks.
2. Each feed downloaded. Feeds without courses (gtfs.de) are matched onto the railways with pfaedle (GPL tool, run
   locally, about 75 s for Germany's long-distance trains).
3. `scripts/rail.py --out RAIL_HOME/site/<build> feed=zip ...`: every feed's reference week (the first week from today
   without a national holiday), the times on Vienna's clock, a train listed by two feeds drawn once (below), the
   patterns, platforms, coupled portions, tracks per one-degree region (`n/`), regional trains per region (`r/`),
   long-distance trains per five-degree tile (`l/`), `index.json` with each feed's credit, licence and days, and
   `SOURCES.txt`.
4. The check: every feed there, none with fewer than 80 % of the patterns of the last good build, no file over 20
   MB. Only then is `site/data/rail-eu` linked to the new build. Otherwise the old link stays and an ntfy note goes
   out. Old builds are kept (about 8 MB each now); delete them by hand when the disk fills.

`scripts/rail_update.sh` (the user timer, `scripts/systemd/tiny-maps-rail.*`) runs this twice a week and deploys with
`scripts/deploy.sh`, but only from a clean checkout on main matching origin/main (see there).

Austria alone, as before, still builds into `site/data/rail` (in git): `python3 -I scripts/fetch_rail.py`. The map
uses `site/data/rail-eu` where the deploy has it, else that.

## A train in two feeds

ÖBB lists a Railjet to München up to the first stop past the border; gtfs.de lists it from München on (and many
foreign trains on their German runs). Trips of different feeds that stand at the same station (within 800 m) at the
same minute (within two) and at the next station too (among the next three) are one train; the strongest pairs
first, never two trips of one feed in one train. Each station comes from the feed that owns the ground (ÖBB in
Austria, gtfs.de in Germany), elsewhere from the trip that runs furthest. Number and category from a feed with
train numbers (ÖBB), the destination where the train ends in any of them, the courses stretch by stretch from a trip
that lists both stations. A trip left over on another feed's ground where that feed has a train of its kind at the
same station and minute (one portion of a night train) is cut back to the first station there; so is the station
at either end of what is left where that feed's train stands at the station beside it at the same time (ÖBB's stop one
past the border, Freilassing, where gtfs.de's train runs on from Salzburg). A trip ending or starting one station on
another feed's ground loses that station on the same rule. A failed merge is tried once more without the stations a
feed lists only on another feed's ground. A trip running with a merged train of its own feed at two stations in a row
at different stop points (the other portion of a night train, ÖBB's EN 414 beside the merged NJ 236) is cut back the
same way; at the same stop points the two are drawn coupled. Test build (Austria 30 Nov, gtfs.de 7 Dec): 108 trains
merged, 182 cut back; long-distance trips of different sources leaving one station for the same next one in the same
minute 44 pairs before, 26 after (none Linz-Salzburg-Freilassing of the ICE 1212/1214 and EC 1213 any more, nor the
EN 414; the rest night train portions, most abroad: Břeclav, Bohumín, Gliwice, Salzburg-Freilassing).

Day by day (7 Dec): trips are only one train on the days both run, and a feed may list one train as two trips on
different days (ÖBB's EC 1218 on weekdays and on Saturdays): both join gtfs.de's daily one, each on its days. A group is
merged weekday by weekday from the trips that run on that day; a day with one trip alone keeps that trip as its feed
lists it. The cutting back goes by weekday too: a portion is cut only on the days the other train runs (a daily one
beside a train merged Monday to Friday runs whole at the weekend), and a trip cut differently on different days becomes
one copy per way. The covered station at a run's end is not dropped on the trip's own ground (there it is where the
portion parts from the other). The other-portion rule needs the same merged train at two stations in a row in the
same order: before, an ICE 211 passing the other way at Hallein and Golling cut ÖBB's IR 711 to 719 from Wörgl at
Golling every day.

The check (rail.py, printed with every build; RAIL_DEBUG=n lists them): every long-distance departure of the feeds
must still have a train leaving there within two minutes and 1.5 km that reaches the trip's next station within three
minutes, on each of its days. Missing ones on another feed's ground are dropped on purpose (the owner lists the train
there without that station or not on that day); on the trip's own ground they are faults. Pinned test build (Austria
30 Nov, gtfs.de 7 Dec), departures without a train on some of their days, of 32,399: the code before 170 (none on the
own ground, but only because merged trains ran on all the days of the longest trip, which drew some trains on days
they do not run); now 84, 11 of them on the trip's own ground (ÖBB's EC 1210, 1216 and 1218 at Wels, EC 115 at
Villach, EC 463 at Wien, RJX 68 at Salzburg, NJ 236 at Freilassing on Sundays, ICE 216 at Bregenz on Sundays, three
gtfs.de ICE at Passau on Sundays: not looked into yet). Duplicates (`scripts/rail_dups.py BUILD`: trips of different
sources leaving one station for the same next one in the same minute on a common day, not drawn coupled): 10 before,
31 now: more trains are merged (173 against 107), and where one portion of a night train is merged with gtfs.de's and
its other portion is not, the two are no longer found coupled (EN 40417 beside IC 417 from Wien, EN 40462 beside EC
462, NJ 236 and EN 414 at Salzburg-Freilassing); a merged train's portions should be coupled across feeds (open).

## Far out

From far out (the long-distance trains alone, below zoom 9) the map needs no fine tracks. `rail.py` writes the
long-distance trains' stretches once more, coarse (`f/<x>_<y>.json` per five-degree tile, simplified to 80 m and stored
to 1e-4 degrees), and a stretch running within 120 m of another of its tile all along (the same line from another track
of a big station, or another feed's course of it: 2,287 of 4,186) as that one's number. Each long-distance train lies
in one file only, its home tile's (the middle of its box); the index's `via` names per tile the files of the trains
reaching into it. `rail.mjs` decodes a long-distance train on the fine stretches where loaded, else the coarse ones,
and from zoom 9 loads the fine ones of the one-degree regions in view and decodes the trains there again
(`vehicles.swap`). A build from before (Austria in git: no `coarse`, no `via`) loads as before. Germany and Austria from
zoom 6.8 (the five-degree tiles 1 to 3 by 9 to 10): before 1.49 MB gzipped (l 356 KB, n 1,136 KB), now 309 KB (l 160 KB
in 10 files, f 149 KB in 13). Tried and dropped: breaking the stretches also where courses meet or part, so a line into
a big station's tracks is kept once; it halved the points but tripled the stretches and doubled the l files that list
them.

## Measured

- pfaedle against ÖBB's own courses (400 random courses, 1.55 million points): 84 % within 5 m, 91 % within 10 m,
  96 % within 25 m, 98 % within 100 m. The misses: the wrong one of two parallel lines (the Inntal line against
  its tunnel line near Jenbach, the Marchegger Ast, Wien Hbf's approaches).
- Austria and Germany's long-distance trains: 4875 patterns, 201 files, 7.8 MB (1.7 MB gzipped), largest file
  444 KB. The deploy had 11,160 files before (limit 20,000).
- Platforms: gtfs.de gives one stop point per station for most stations (platform codes on 80 of 1,273 long-distance
  stops). OpenStreetMap's numbered tracks beside a platform (`rail_osm.py stations`: 49,451 in Europe) give the big
  stations (six such tracks and more) their tracks: `rail_osm.py assign`, after pfaedle, gives each train one of its
  own while it stands there (gtfs.de's platform where named; one it can reach from its course 900 m before and leave
  for its course 900 m after; through ahead of turning back; coupled portions together), and `rail.py` takes its
  course along OSM's tracks into it (`rail_osm.Throats`). pfaedle itself could not be steered there: stop points on
  the tracks left its courses a median 7 to 60 m beside them. Test build: trains on a track of their own beside the
  station 514 to 282, none in Frankfurt, Köln, Leipzig, München, Hamburg and Berlin Hbf; 350 stops without a way into
  their track keep the course as matched. Frankfurt's OSM track numbers are the operational ones (101 to 531).

## Licences

| Feed | Licence | Credit on the card | Notes |
|---|---|---|---|
| ÖBB GTFS Fahrplan | CC BY 4.0 | ÖBB-Personenverkehr AG | download page asks to accept the portal's terms (accepted by the map's owner) |
| gtfs.de long-distance (fv_free) | CC BY 4.0 | DELFI e.V., GTFS.de | attributions.txt also names OpenStreetMap contributors |
| courses matched with pfaedle | ODbL 1.0 | © OpenStreetMap contributors | the built files are a database derived from OSM: ODbL, see `SOURCES.txt` |

Share alike, agreed by the owner: ODbL for SNCF's timetables and every OSM-matched course, CC BY-SA 4.0 for
Slovenia's national GTFS. Each build's `SOURCES.txt` says which applies.

## Real time

Not yet built. Through a train relay on the VPS (like `relay/air.mjs`: one fetch per feed for everyone, within each
source's limits), never the Worker. Planned without asking anyone: Fintraffic (GPS and delays), Entur (delays,
positions of Vy and Flytoget, `ET-Client-Name` header), SNCF and Eurostar GTFS-RT delays, Renfe positions. Not used:
gtfs.de's real-time stream. Its page says "The feeds are published under a Creative Commons 4.0 (CC BY-SA 4.0)
license." and "The realtime stream is aggregated from realtime data published by transportation companies under an
open license, or under a special agreement.", its agency table lists CC BY-SA, CC BY 4.0, DL-DE->BY-2.0, "special
agreement" and "Unbekannt", while the timetable it belongs to is CC BY 4.0. Until gtfs.de says which parts may be
shared on a public map, it stays out. Austria has no open real-time feed.

## Possible later, with an account or a key (not done)

DELFI national GTFS (login; Germany's platforms and its own OSM courses), Trafiklab (Sweden, key; GTFS Regional has
courses and platforms), opentransportdata.swiss GTFS-RT (key), NTA GTFS-R (Ireland, key), Network Rail and RDG
(Great Britain, registration), PKP PLK (Poland, application), MÁV (Hungary, application), Spain's national access
point (account), NJ Transit, Metra real time, 511.org (Caltrain), Transport for NSW, Victoria's DTP, Metlink,
Auckland Transport real time, Taiwan's TDX, Japan's ODPT.

## Left out until the operator answers (no licence stated, or terms that do not fit)

CP (Portugal), HŽPP (Croatia), Elron / the Estonian ministry, visimarsrutai.lt (Lithuania), CIS JŘ (Czechia),
SNCB (Belgium: licence page behind a captcha, reportedly a signed licence), the Italian access point (Trenitalia
NeTEx, no licence), Irish Rail's live positions, Amtrak, Brightline. Not open at all: Metrolink's real time, ODPT's
challenge licence. VIA Rail, Transperth and MTA files were downloaded during the research (where downloading counts as
accepting their terms) and SEPTA's past its form: not used until the owner decides.

Requests to send (short; German where the operator answers in German):

- **CP (Portugal), English:** "Hello, I run tiny maps (maps.nenaj.at), a free, non-commercial open-source map that
  shows trains moving by their timetable. Your GTFS file at publico.cp.pt/gtfs/gtfs.zip has no licence stated. May I
  use it on the map, with the credit 'CP – Comboios de Portugal' on each train and a link to your data? Is there a
  licence (for example CC BY 4.0) I should name? Thank you very much."
- **HŽPP (Croatia), English:** "Hello, I run tiny maps (maps.nenaj.at), a free, non-commercial open-source map that
  shows trains moving by their timetable. Your GTFS file at hzpp.hr/Media/Default/GTFS/GTFS_files.zip is listed on
  data.gov.hr with 'Licence not specified'. May I use it on the map, with the credit 'HŽ Putnički prijevoz' on each
  train and a link to your data? Is there a licence (for example CC BY 4.0) I should name? Thank you very much."
- **Estonia (Regionaal- ja Põllumajandusministeerium), English:** "Hello, I run tiny maps (maps.nenaj.at), a free,
  non-commercial open-source map that shows trains moving by their timetable. Your national GTFS, with Elron's trains,
  is described as freely available to all. Does that mean an open licence such as CC BY 4.0, and which credit should
  I show on each train? Thank you very much."
- **Lithuania (LTG Link, cc visimarsrutai.lt), English:** "Hello, I run tiny maps (maps.nenaj.at), a free,
  non-commercial open-source map that shows trains moving by their timetable. Are LTG Link's passenger trains
  published as GTFS (or another open timetable format), and under which licence? I would show 'LTG Link' as the
  credit on each train, with a link to the data. Thank you very much."
- **Správa železnic (Czechia), English:** "Hello, I run tiny maps (maps.nenaj.at), a free, non-commercial open-source
  map that shows trains moving by their timetable. The national timetable files at
  portal.cisjr.cz/pub/draha/celostatni/szdc/ have no licence stated. May I show the passenger trains from them on the
  map, with the credit 'Správa železnic' on each train and a link to the portal? Is there a licence I should name?
  Thank you very much."
- **SNCB / NMBS (Belgium), English:** "Hello, I run tiny maps (maps.nenaj.at), a free, non-commercial open-source map
  that shows trains moving by their timetable. May I use your static GTFS (transportdata.be) on the map, with the
  credit 'SNCB/NMBS' on each train and a link to your data, without a signed licence? If one is needed, could you tell
  me its terms? Thank you very much."
- **Trenitalia and Italo (via the Italian access point), English:** "Hello, I run tiny maps (maps.nenaj.at), a free,
  non-commercial open-source map that shows trains moving by their timetable. The NeTEx timetables on Italy's national
  access point (cciss.it) have no licence stated. May I show your long-distance and regional trains from them, with
  your name as the credit on each train and a link to the data? Is there a licence, or a GTFS, you would point me to?
  Thank you very much."
- **Irish Rail, English:** "Hello, I run tiny maps (maps.nenaj.at), a free, non-commercial open-source map that shows
  trains moving by their timetable. May I show the train positions from api.irishrail.ie/realtime on the map, fetched
  once a minute by one server for all visitors, with the credit 'Iarnród Éireann / Irish Rail' and a link to your
  API? Is there a licence I should name? Thank you very much."
- **Amtrak, English:** "Hello, I run tiny maps (maps.nenaj.at), a free, non-commercial open-source map that shows
  trains moving by their timetable. May I use your GTFS (content.amtrak.com/content/gtfs/GTFS.zip) on the map, with
  the credit 'Amtrak' on each train and a link to your data? Is there a written licence I should name? Thank you very
  much."
