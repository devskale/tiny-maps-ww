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

Coupled across feeds (7 Dec, later): `coupled` takes one station as two feeds list it (their stations within 400 m are
one) and two feeds' stop points within 150 m as one platform; where two portions join or part the feed may give each
its own track (ÖBB's EC 462 ends at Salzburg on track 6, the EN 40462 behind it leaves from track 7), so the stations in
between decide, and on a run of two stations the one where both stand together (these two loosenings only for two
long-distance trains). `rail_dups.py` counts portions coupled through a third (of three portions each is behind one
other only) as coupled. Austria and Germany (pinned): duplicates 28 to 9 (the same build counted the new way), trips
drawn coupled 216 to 223 (13 trips newly coupled, all long-distance: EC 462, EN 40465, EN 414, IC 407, NJ 236, NJ
40490, gtfs.de's ICE from Basel, Linz and Nürnberg, none lost), listed twice 46 to 51 (the ICE 117, 119 and 211 at
Klagenfurt, cut copies of one train, kept once; IC 407 from Salzburg and RJ 110 from Villach on the days the other copy
runs). Left: the night trains' portions from Wien Meidling to
Wien Hbf (EN 40467 beside EN 50237, EN 40416 and 40406 beside IC 406), Schwarzach to Bad Gastein (EN 40237 beside EN
40465), Bohumín, and NJ 237 at Freilassing.

## France and Eurostar (7 Dec)

SNCF's timetable (`fr`) holds TER, TGV INOUI, OUIGO, Intercités, Intercités de nuit, Lyria and the ICE it sells; the
service is only in the stop points' ids ("StopPoint:OCETGV INOUI-87686006"), the train number in trip_headsign
(`numbers: "head"`, `kinds`). Its TER (41,000 of 63,000 trips) is left out before pfaedle (rail_europe.py rail_only with
kinds): 2,249 long-distance trips in the week, matched in 96 s. Eurostar (`eu`) lists one trip per train and day, its
own courses without distances (matched again, `redraw`, pfaedle -D), times on Brussels' clock.

Merging, found with them:
- Eurostar is listed by no other feed (`alone`): never merged, never cut back. Before, a Eurostar to Köln was cut back in
  Germany wherever gtfs.de had any long-distance train at the same minute (Köln, Aachen), and a Eurostar and a TGV
  leaving Bruxelles-Midi for Lille in the same minute were made one train.
- Two trips with different train numbers are never one train.
- The cut-back on another feed's ground counts a station as the owner's only beside another such station (a single
  one, a train of the owner at Saarbrücken at the same minute, is another train), and keeps the run with the most
  stations on the trip's own ground (before, SNCF's ICE 9551 lost Paris and Forbach and kept Kaiserslautern to
  Frankfurt). On Austria and Germany alone: departures without a train 84 to 67, on the own ground 11 to 8, cut back 52
  to 41, duplicates unchanged (31).
- gtfs.de lists the line 82 trains in pieces, the French part under the agency SNCF ("ICE 82" Saarbrücken to Forbach,
  Paris to Saarbrücken): those are not TGVs; a merged train takes SNCF's category (TGV or ICE).

Test build (Austria 30 Nov, gtfs.de 7 Dec, SNCF and Eurostar 7 Dec): 14,676 trips of 4 feeds, 204 trains merged, 8
left apart; departures without a train 149 of 45,144 (on the trip's own ground: 8 gtfs.de ICE at Karlsruhe towards
Strasbourg, SNCF's ICE 9557 at Forbach, TGV 9854 at Lille Europe, plus Austria's 8); duplicates 41 (31 of Austria and
Germany, three Eurostars beside a DB ICE between Aachen, Köln and Essen at the same minute (different trains), the rest
ICE Paris to Frankfurt beside a gtfs.de piece); 254 files, 12.71 MB, 2.70 MB gzipped (largest n/2_48.json, Paris'
tracks, 896 KB, 181 KB gzipped).

## Luxembourg (7 Dec)

Test build (Austria, gtfs.de, SNCF, Eurostar, Luxembourg): 1,410 CFL trips in the week, 218 trains merged (14 more,
CFL's IC and RE with gtfs.de's to Trier and Koblenz and with SNCF's TGV), departures without a train 166 of 45,909
(149 without Luxembourg); open: CFL's TGV 9877 and 9879 lose Luxembourg Gare Centrale and Bettembourg where SNCF lists
them (on the own ground), not looked into yet.

## Out of draft (7 Dec)

Default build now: ÖBB, gtfs.de, SNCF, Eurostar, Fintraffic, Entur, NTA (Ireland), data.public.lu (Luxembourg);
Switzerland and Spain stay draft. Build of all eight with the code of this day (`work/ship3`; Austria and gtfs.de the
live build's own inputs, the others downloaded on 7 Dec): 24,457 trips, 218 trains merged from several feeds, 98 cut
back, 879 pairs running together (108 listed twice, 643 coupled behind another), 477 files, 16.52 MB, 3.41 MB
gzipped. Against the live Austria and Germany build (`20261207-fix1`) only the French border changed: 25 gtfs.de ICE
pieces between Paris, Strasbourg, Saarbrücken, Frankfurt and Stuttgart merged with SNCF's (now one train each with its
number, ICE 9550 to 9591), four of gtfs.de's Saarbrücken trains without Paris Est where SNCF's train runs, five more
coupled. Duplicates (`rail_dups.py`): 16, of them the 9 of Austria and Germany, three Eurostars beside a DB ICE at the
same minute between Aachen, Köln and Essen (different trains), ICE 9585 and 9591 beside a gtfs.de piece, and two CFL
TGVs beside SNCF's twin portions (TGV 9879 with 12189, 9896 with 12182: SNCF's two coupled sets, the CFL-merged one's
stops at the station rather than on SNCF's track). Counted within one feed too (`rail_dups.py` without the
different-source rule): 190 pairs, 136 of them already in the live build (Austria and Germany); open, mostly SNCF's
coupled TGV sets with two numbers whose merged half stands at the station's middle.

Courses off the tracks: pieces over 3 km whose quarter points lie more than 100 m from any OpenStreetMap track
(`tracks.json`): before matching Norway again 2,337 km of Norway's own courses (the Bergen, Dovre and Sørland lines
drawn straight across country), now 312 km (the Sørland line near Kristiansand, the Follo line's tunnel, which
`tracks.json` leaves out), Spain 663 km (draft), France, Finland, Ireland and Luxembourg none. Austria's live build
has 1,736 km of such pieces, from ÖBB's own feed: night trains drawn straight from Salzburg to Bruxelles (732 km),
Augsburg to Dortmund (431 km), Bratislava to Košice (315 km), Villach to Bologna (281 km), Graz to Ljubljana (104
km): one stop past the border is the next one the ÖBB feed lists, and its course there is a straight line (open).

Missing departures on the own ground (rail.py's check): CFL's TGV 9877 and 9879 at Luxembourg are drawn (merged with
SNCF's, from Luxembourg at 7:13 and 11:15); the check misses them because CFL lists Bettembourg-frontière, the border
point, as the next stop. Lille's TGV 9854 is fixed (Eurostar owns no ground). Open: eight gtfs.de ICE at Karlsruhe
towards Strasbourg and SNCF's ICE 9557 at Forbach. Switzerland was not rebuilt with the new merge rules this day.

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
| SNCF Voyageurs, TGV INOUI, OUIGO, Intercités, Lyria, ICE | ODbL 1.0 | SNCF Voyageurs | transport.data.gouv.fr (`Export_OpenData_SNCF_GTFS_NewTripId.zip`, daily); its special conditions allow the credit on a linked sources page; TER left out before pfaedle (`kinds`) |
| Fintraffic, VR's passenger trains | CC BY 4.0 | Fintraffic / digitraffic.fi | `rata.digitraffic.fi/api/v1/trains/gtfs-passenger-stops.zip`, built daily about 5:00; headers Digitraffic-User and Accept-Encoding gzip (else 406); its own courses measured (`shapes: "measure"`) |
| Entur: Vy, Flytoget, Go-Ahead Norge, SJ Nord | NLOD 2.0 | Entur | the per-operator files `rb_vyg`, `rb_flt`, `rb_goa`, `rb_sjn` (marduk-production, nightly; header ET-Client-Name) put together (`parts`); trains only, stop points per track; its own courses draw the long-distance lines straight between far stations (2,337 km over 100 m off OSM's tracks): matched again (`redraw`); no trip_short_name: the line from route_short_name, the number from the trip's id (`numbers: "line"`, `num_re`; Flytoget's the third number) |
| Renfe, long distance (draft) | CC BY 4.0 | Renfe Operadora | `ssl.renfe.com/gtransit/Fichero_AV_LD/google_transit.zip` from Renfe directly (its legal page: "Origen de los datos: Renfe Operadora", no implied endorsement); AVE, AVLO, AVANT, Euromed, Intercity kept (`cats`), Media Distancia left out before pfaedle; Cercanías (shapes, 300 MB unpacked) not yet |
| NTA, Irish Rail | CC BY 4.0 | National Transport Authority | `transportforireland.ie/transitData/Data/GTFS_Irish_Rail.zip`, no key; own courses (distances measured: the stop times have none); agency_timezone Europe/London (Dublin's clock) |
| data.public.lu, CFL's trains | CC BY 4.0 | Administration des transports publics (Luxembourg) | all of Luxembourg's public transport, weekly, a new address with every upload (`api`: the newest zip of the dataset); the trains kept by route name (`cats`); own courses, distances measured |
| Eurostar | Licence Ouverte 2.0 | Eurostar | transport.data.gouv.fr (`gtfs_static_commercial_v2.zip`); its courses have no distances along them: matched again (`redraw`) |
| opentransportdata.swiss GTFS (timetable year, permalink) | opentransportdata.swiss terms of use | opentransportdata.swiss (SBB) | free use with the source named; the terms ask for the newest data, refreshed at least twice a week (the timer does); all public transport, the trains kept before pfaedle (rail_europe.py rail_only) |
| courses matched with pfaedle | ODbL 1.0 | © OpenStreetMap contributors | the built files are a database derived from OSM: ODbL, see `SOURCES.txt` |

Share alike, agreed by the owner: ODbL for SNCF's timetables and every OSM-matched course, CC BY-SA 4.0 for
Slovenia's national GTFS. Each build's `SOURCES.txt` says which applies.

## Real time

`relay/rail.mjs`, the train relay (structure as `relay/air.mjs`): each feed read once for everyone at its own
interval, and only while someone looked at its trains in the last minute and a half (a view over its country, or its
trains asked for by number); a reading over five minutes old is not handed out; after failures a feed waits longer, up
to ten minutes. Never the Worker. The feeds (no key, no registration; details and quotes in the 2026-12-07 research):

| Feed (id) | What | Address | Interval | Licence, credit |
|---|---|---|---|---|
| Fintraffic (fi) | every train's GPS point | `rata.digitraffic.fi/api/v1/train-locations/latest`, header `Digitraffic-User: tiny-maps-relay`, gzip (mandatory; Deno's fetch asks for it) | 15 s (60 a minute allowed without the header, more with it) | CC BY 4.0, "Fintraffic / digitraffic.fi" |
| Entur (no) | positions of Vy, Flytoget, Go-Ahead (SJ Nord has none) | `api.entur.io/realtime/v1/gtfs-rt/vehicle-positions?datasource=VYG`, `FLT`, `GOA` (the national feed is 16 MB), header `ET-Client-Name: tiny_maps-relay` (company-application; a stable real name, random ones are prohibited) | 20 s (the feed every 15 s) | NLOD 2.0, "Entur" |
| Renfe (es) | positions, long distance and Cercanías | `gtfsrt.renfe.com/vehicle_positions_LD.pb`, `vehicle_positions.pb` | 30 s (files max-age 30) | CC BY 4.0, "Renfe Operadora" |
| SNCF (fr) | delays (TGV and Intercités for sure, TER not guaranteed; the next hour) | `proxy.transport.data.gouv.fr/resource/sncf-gtfs-rt-trip-updates` (the national access point's proxy) | 60 s (the feed every 2 min) | ODbL 1.0 (shown on a map, not passed on as a database), "SNCF Voyageurs" |
| Eurostar (eu) | delays | `integration-storage.dm.eurostar.com/gtfs-prod/gtfs_rt_v2.bin` | 60 s (the feed every 30 s) | Licence Ouverte 2.0, "Eurostar" |

The train number from the feed (Digitraffic's trainNumber, Entur's trip id as the timetable has it, Renfe's label,
SNCF's trip id "OCESN3970F...", Eurostar's "9006-1207").

The relay also hands on one city's whole feed as it comes (`GET /raw/<id>`, `RAW` in `relay/rail.mjs`, off with
`RAIL_RAW=off`): Oslo's buses, trams and T-bane (`no-rut`, Entur's TripUpdates of Ruter, about 200 KB, same client
name), read every 30 s for every map together while a map asked in the last minute and a half; the first map to ask
waits for the reading (12 s at most). Each map read it every minute straight from Entur before, every one under the
same `ET-Client-Name` (`site/data/feeds.json` "relay", `site/rt.mjs`); now only when the relay does not answer.
Zagreb's trams and buses (`hr-zet`, ZET's GTFS-Realtime, trip updates and vehicle positions in one reading of about
80 KB, Croatian Open Licence) the same way, every 30 s; ZET's server allows no other page to read it, so a Zagreb map
reads it only here and runs by the timetable when the relay does not answer (docs/zagreb.md).
Krefeld's trams and buses (`de-krefeld`, Transitous's `/api/v5/map/trips` for the city's box, JSON of about 15 KB,
DELFI's real time under CC BY-SA) the same way, but within a budget of 700 readings a UTC day: at most once a minute,
paced so the budget lasts the day; `/health` shows `raw.de-krefeld.today`, `budget` and `every` (docs/krefeld.md).
Berlin's U-Bahn, S-Bahn, trams and buses (`de-vbb`, VBB's official GTFS-Realtime TripUpdates under CC BY 4.0) the same
way, every 30 s (2 requests a minute, well within VBB's 7/min compressed limit), with direct CORS fallback when the
relay does not answer (docs/berlin.md).

London's buses (`GET /tfl?s=<stop>,...`, `TFL` in `relay/rail.mjs`, off with `RAIL_TFL=off`): TfL's arrival
predictions answer one stop a request (two ids in one are a 404) and are kept 30 s by TfL. Every London map asked TfL
itself for 8 stops every 45 s, without a key. Now a map asks the relay once per reading for those stops; the relay
reads a stop only when a map asks for it and its reading is 30 s old, once for every map together, all stops within
40 requests a minute (TfL's anonymous limit is 50; 400 with a free app key, whose limit is 500), at most 24 a minute
caused by one address, and pauses on a 429 for as long as TfL says. It hands out a stop's reading up to three minutes
old as `[line, vehicle, expected arrival]` rows (`site/rt.mjs` `tflRows`); none at all is a 503, which the map keeps
to (that reading fails, the buses run on as late as they were). A map asks TfL directly only when the relay cannot be
reached or answers 404. The key, when the owner registers one: `TFL_APP_KEY`, `TFL_KEY_FILE`, or `tfl.key` under
systemd's `$CREDENTIALS_DIRECTORY`; it goes only into TfL's address, never into a log line (scrubbed) or `/health`.

Checked by day on 7 Dec at 12:16, one request per address: Fintraffic 145 trains with positions (100 of them numbers
of the build; the rest freight and works trains); Entur 90 vehicles (Vy 66, Flytoget 15, Go-Ahead 9): Vy's vehicle id
is the train ("2234-2026-12-07" beside the trip "VYG:ServiceJourney:2234_905608-R"), Flytoget's and Go-Ahead's name
the unit ("78-08", "73-02"), so the number comes from the trip's id, which for Flytoget is the third number
("FLT:ServiceJourney:1-2614-3742-20261207": 3742; the timetable had all of Flytoget's trips as 2614, fixed in
`num_re`); Renfe 135 long-distance and 364 Cercanías positions, without a time of their own (the reading's taken),
104 numbers in the timetable (the rest Media Distancia and Cercanías); SNCF 1,405 trip updates, every stop of the
trip with its time and delay, those passed too (the delay now taken at the first stop still ahead: 151 trains late
against 79 by the first stop), 210 numbers of the build's long-distance trains; Eurostar 1,092 entities, 47 trains
with delays, no times: the start's and the end's delay by stop sequence (the end's taken), all 37 numbers in the
timetable (the probe script is not in the repository: relay/rail.mjs's own parsers run on the saved answers). The map (`site/rail.mjs`) asks, from zoom 13 as for the cities' real
time, for the numbers of the trains in view whose timetable comes from a feed with the same id (fi, no, es, fr, eu) and gets how late each runs or where it is;
`vehicles.mjs` (its `feed` hook, as `site/rt.mjs`) shifts the drawn train by its delay or draws it from its live
position. The card says "Live-Position", "pünktlich" or "{n} min später" and the feed's credit instead of "Nach
Fahrplan, nicht live" (texts there in all 53 languages already). The relay's address: `https://rail.nenaj.at` online
(CSP connect-src in `worker.js`, `scripts/pages.py`, `site/_headers`), `/rail` inside the portable app
(`local/serve.mjs`, off with `RAIL_RT=off` or `AIR=off`). Checked in `scripts/test_rail_relay.mjs` (no network: the
parser with a train 30 s early, numbers asked for, positions in view, no request while nobody looks) and once against
the live feeds on 7 Dec 03:30 (Finland 56 trains, Norway 9 with positions; Renfe, SNCF and Eurostar empty at night).

Not used: gtfs.de's real-time stream. Its page says "The feeds are published under a Creative Commons 4.0 (CC BY-SA
4.0) license." and "The realtime stream is aggregated from realtime data published by transportation companies under
an open license, or under a special agreement.", its agency table lists CC BY-SA, CC BY 4.0, DL-DE->BY-2.0, "special
agreement" and "Unbekannt", while the timetable it belongs to is CC BY 4.0. Until gtfs.de says which parts may be
shared on a public map, it stays out. Austria and Switzerland have no open real-time feed without a key.

### Deploying the train relay (on the VPS, beside the aircraft relay)

1. Files: `relay/rail.mjs` to `/opt/rail/relay/rail.mjs` (it imports nothing else).
2. A user and a unit, `/etc/systemd/system/rail-relay.service`:

```
[Unit]
Description=tiny maps train relay
After=network-online.target
Wants=network-online.target

[Service]
User=rail
Group=rail
WorkingDirectory=/opt/rail
Environment=RAIL_PORT=8792
Environment=RAIL_ORIGINS=https://maps.nenaj.at,https://world.nenaj.at
Environment=RAIL_TRUST_PROXY=1
Environment=DENO_DIR=/var/cache/rail-relay
CacheDirectory=rail-relay
ExecStart=/usr/local/bin/deno run --no-prompt --allow-net=rata.digitraffic.fi,api.entur.io,gtfsrt.renfe.com,proxy.transport.data.gouv.fr,integration-storage.dm.eurostar.com,api.tfl.gov.uk,www.zet.hr,api.transitous.org,127.0.0.1:8792 --allow-env=RAIL_PORT,RAIL_HOST,RAIL_ORIGINS,RAIL_SOURCES,RAIL_TRUST_PROXY,RAIL_CLIENT,RAIL_ENTUR_CLIENT --allow-read=/opt/rail /opt/rail/relay/rail.mjs
Restart=always
RestartSec=5
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
ProtectProc=invisible
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
CapabilityBoundingSet=
AmbientCapabilities=
SystemCallArchitectures=native
UMask=0077
MemoryMax=300M
TasksMax=64

[Install]
WantedBy=multi-user.target
```

   (`useradd --system --no-create-home --shell /usr/sbin/nologin rail`; the deno path as the aircraft relay's unit has it.)
3. `systemctl daemon-reload && systemctl enable --now rail-relay`; check `curl -s 127.0.0.1:8792/health`.
4. The public name: in the Cloudflare Tunnel that serves `air.nenaj.at`, an ingress rule `rail.nenaj.at` to
   `http://127.0.0.1:8792` and the DNS route (`cloudflared tunnel route dns <tunnel> rail.nenaj.at`); then
   `curl -s "https://rail.nenaj.at/?b=24,60,25.5,60.5&n=fi:3.5.6.8.22.23.24.25"` twice, 20 s apart: the second
   answer has Finland's trains (a feed is read only while the map asks for its trains by number; the first question
   starts it). `curl -s 127.0.0.1:8792/health` then shows fi read, the others not.
5. Then the site (the CSP names `https://rail.nenaj.at` already): relay first, so the map's questions do not fail
   meanwhile (they fail quietly, the trains stay by timetable).
6. London with a TfL app key, once the owner has registered one (not done; without it the relay keeps to 40 a
   minute): the key in `/etc/rail/tfl.key` (root, 600), and in the unit `LoadCredential=tfl.key:/etc/rail/tfl.key`,
   `CREDENTIALS_DIRECTORY` added to `--allow-env` and `/run/credentials` to `--allow-read` (a missing key file stops
   the unit from starting, so the line goes in only with the file); `systemctl daemon-reload`, restart.
   `/health` then shows `london.perMin` 400.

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
