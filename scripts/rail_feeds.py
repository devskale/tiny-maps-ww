"""The timetables the trains are built from (scripts/rail.py, scripts/fetch_rail.py): one entry per feed, with what
the map's card says about it (credit, licence, the dataset's page) and how to read it. Only feeds a free public
website may use as they are: a stated open licence, no key, no registration, no terms to accept on download (see
docs/trains-europe.md for the feeds left out and why, and the ones that need an account).

Per feed:
  name     the short name in the build's log
  url      the file (a zip with the GTFS files at the top or in one folder)
  credit, licence, licence_url, source: the card's source line and the README's credits
  tz       the feed's time zone (its times are moved to Vienna's clock, the map's: within the EU the difference
           is the same all year)
  country  ISO 3166 alpha-3 code: whose holidays the reference week avoids; owner: the countries where this feed's
           trains are the ones drawn (a train listed by two feeds is drawn from the one that owns the ground it runs
           on, see rail.py merge)
  numbers  where a trip's category and number are: "trip" (trip_short_name "RJX 862", ÖBB), "route" (the category
           and the line in route_short_name, "ICE 22", no train numbers: gtfs.de), "desc" (the category in
           route_desc, the number in trip_short_name, the line in route_short_name: "IC" 712 on "IC1", Switzerland),
           "head" (the number in trip_headsign, the category by the service its stop points name, kinds: SNCF's
           "StopPoint:OCETGV INOUI-87686006"; trips of a service not in kinds are left out), "short" (the number in
           trip_short_name, the category cat for all, the line the route's agency: Eurostar)
  kinds    for "head": the service in the stop point's id -> [category, the line as the type picks by it]
  rename   for "trip": a category -> [the category the build gives it, the line as signed] (Finland's Pendolino "S
           23": PEN, a long-distance train, signed S); a trip_short_name "G (HL 8192)" is the line G of the category HL
  headers  sent with the download (Digitraffic-User)
  shapes "measure": its own courses, measured (rail_europe.py measure: they lack shape_dist_traveled)
  alone    True: no other feed lists its trains (Eurostar): never merged with another feed's, never cut back on
           another feed's ground
  filter   "rail": the feed holds all public transport; only its trains go to pfaedle (rail_europe.py), and of a feed
           with kinds only the trips of those services
  redraw   True: its own courses are dropped and matched again by pfaedle (shapes "match"): Eurostar's have no
           distances along them
  draft    True: left out of the default build (rail_europe.py) until its trains are checked on the map
  shapes   "feed": its own courses (shapes.txt with shape_dist_traveled); "match": none, matched onto
           OpenStreetMap's railways by pfaedle (fetch_rail.py)
  keep     "box": its trains inside box (W, S, E, N) and one stop beyond; "all": every train of the feed
  side     which way trains pass each other on a line with two tracks: "left" or "right" (the side they keep to)
  share    "by-sa" when what is built from it must be shared alike (its licence), else absent
"""

FEEDS = {
    "at": {
        "name": "ÖBB",
        "url": "https://static.web.oebb.at/open-data/soll-fahrplan-gtfs/GTFS_Fahrplan_{year}.zip",
        "page": "https://data.oebb.at/de/datensaetze~soll-fahrplan-gtfs~",
        "credit": "ÖBB-Personenverkehr AG", "licence": "CC BY 4.0", "licence_url": "https://creativecommons.org/licenses/by/4.0/",
        "source": "https://data.oebb.at/de/datensaetze~soll-fahrplan-gtfs~",
        "tz": "Europe/Vienna", "country": "AUT", "owner": ["AUT"], "numbers": "trip", "shapes": "feed",
        "keep": "box", "box": (9.45, 46.35, 17.2, 49.05), "side": "left",
    },
    "de-fv": {
        "name": "gtfs.de Fernverkehr",
        "url": "https://download.gtfs.de/germany/fv_free/latest.zip",
        "credit": "DELFI e.V., GTFS.de", "licence": "CC BY 4.0", "licence_url": "https://creativecommons.org/licenses/by/4.0/",
        "source": "https://gtfs.de/en/feeds/de_fv/",
        "tz": "Europe/Berlin", "country": "DEU", "owner": ["DEU"], "numbers": "route", "shapes": "match",
        "keep": "all", "side": "right", "collapse": True,
    },
    # Switzerland: the timetable year's GTFS of opentransportdata.swiss (SBB for the Swiss public transport), through
    # its permalink (a redirect to the current file); its terms ask for the newest data, refreshed at least twice a
    # week (the timer does). All of Switzerland's public transport: rail_europe.py keeps the trains before pfaedle
    # (filter). Stop points per platform (platform_code); no courses
    "ch": {
        "name": "opentransportdata.swiss",
        "url": "https://data.opentransportdata.swiss/en/dataset/timetable-{year}-gtfs2020/permalink",
        "page": "https://data.opentransportdata.swiss/en/dataset/timetable-{year}-gtfs2020",
        "credit": "opentransportdata.swiss (SBB)", "licence": "opentransportdata.swiss terms of use",
        "licence_url": "https://opentransportdata.swiss/en/terms-of-use/",
        "source": "https://opentransportdata.swiss/en/",
        "tz": "Europe/Zurich", "country": "CHE", "owner": ["CHE", "LIE"], "numbers": "desc", "shapes": "match",
        "keep": "box", "box": (5.95, 45.81, 10.5, 47.81), "side": "left", "filter": "rail",
        # (not in the default build until its trains have been checked on the map from 13 December: FEEDS=at,de-fv,ch)
        "draft": True,
    },
    # France: SNCF Voyageurs' timetables of the TGV INOUI, OUIGO, Intercités, Lyria and the ICE it sells (TER left
    # out: kinds), through transport.data.gouv.fr (ODbL 1.0, the owner agreed to share alike; the national access
    # point's special conditions: the credit may sit on a linked sources page). The train number in trip_headsign,
    # the service in the stop points' ids; no courses, no platforms. Daily, about 6 MB
    "fr": {
        "name": "SNCF",
        "url": "https://eu.ftp.opendatasoft.com/sncf/plandata/Export_OpenData_SNCF_GTFS_NewTripId.zip",
        "page": "https://transport.data.gouv.fr/datasets/horaires-sncf",
        "credit": "SNCF Voyageurs", "licence": "ODbL 1.0", "licence_url": "https://opendatacommons.org/licenses/odbl/1-0/",
        "source": "https://transport.data.gouv.fr/datasets/horaires-sncf",
        "tz": "Europe/Paris", "country": "FRA", "owner": ["FRA", "MCO"], "numbers": "head", "shapes": "match",
        "kinds": {"TGV INOUI": ["TGV", "TGV INOUI"], "OUIGO": ["OUIGO", "OUIGO"], "INTERCITES": ["IC", "Intercités"],
                  "INTERCITES de nuit": ["ICN", "Intercités de nuit"], "ICE": ["ICE", "ICE"], "Lyria": ["TGV", "Lyria"]},
        "keep": "all", "side": "left", "filter": "rail", "share": "by-sa",
    },
    # Finland: Fintraffic's GTFS of VR's passenger trains (CC BY 4.0, Digitraffic: the header Digitraffic-User asked
    # for; built daily at about 5:00). Its own courses (without distances: measured, rail_europe.py measure) and stop
    # points per track (platform_code; "_0" a station's unknown track). The commuter trains' trip_short_name "G (HL
    # 8192)": the line G, the category HL, the number; the Pendolino's "S 23" is long-distance (renamed PEN, signed S)
    "fi": {
        "name": "Fintraffic",
        "url": "https://rata.digitraffic.fi/api/v1/trains/gtfs-passenger-stops.zip",
        # (gzip must be accepted, else 406; the zip comes as it is)
        "headers": {"Digitraffic-User": "tiny-maps-build", "Accept-Encoding": "gzip"},
        "page": "https://www.digitraffic.fi/en/railway-traffic/",
        "credit": "Fintraffic / digitraffic.fi", "licence": "CC BY 4.0", "licence_url": "https://creativecommons.org/licenses/by/4.0/",
        "source": "https://www.digitraffic.fi/en/railway-traffic/",
        "tz": "Europe/Helsinki", "country": "FIN", "owner": ["FIN"], "numbers": "trip", "shapes": "measure",
        "rename": {"S": ["PEN", "S"], "PYO": ["PYO", "P"]},
        "keep": "all", "side": "right",
    },
    # Norway: Entur's GTFS per operator (NLOD 2.0; the header ET-Client-Name asked for): Vy (with Vy Tåg's Swedish
    # trains), Flytoget, Go-Ahead Norge, SJ Nord, put together (rail_europe.py fetch, parts). Trains only; own courses
    # with distances, stop points per track (NSR:Quay, platform_code). No trip_short_name: the line in
    # route_short_name ("R14", "F4", "FLY1"; its letters the category, F the long-distance trains), the train number
    # from the trip's id ("VYG:ServiceJourney:1002_791877-R": 1002, "GOA:ServiceJourney:707-LOD_73724-R": 707;
    # Flytoget's "FLT:ServiceJourney:1-2614-3742-20261207": 3742, its departure, 2614 the same in every trip), as
    # Entur's live positions have it (checked 7 Dec by day: Vy's vehicle id "2234-2026-12-07" beside the trip
    # "2234_905608-R"; Flytoget's and Go-Ahead's vehicle ids name the unit, "78-08", "73-02")
    "no": {
        "name": "Entur",
        "parts": [f"https://storage.googleapis.com/marduk-production/outbound/gtfs/rb_{o}-aggregated-gtfs.zip" for o in ("vyg", "flt", "goa", "sjn")],
        "headers": {"ET-Client-Name": "tiny_maps-build"},
        "page": "https://developer.entur.org/stops-and-timetable-data",
        "credit": "Entur", "licence": "NLOD 2.0", "licence_url": "https://data.norge.no/nlod/en/2.0",
        "source": "https://developer.entur.org/stops-and-timetable-data",
        "tz": "Europe/Oslo", "country": "NOR", "owner": ["NOR"], "numbers": "line", "num_re": r"ServiceJourney:(?:\d+-\d+-)?(\d+)[_-]",
        # (its own courses are drawn straight between far stations on the long-distance lines (7 Dec: 2,337 km more
        # than 100 m off OpenStreetMap's tracks, the Bergen line across the mountains): matched again, as Eurostar's)
        "shapes": "match", "redraw": True, "keep": "all", "side": "left",
    },
    # Spain: Renfe's long-distance timetable (CC BY 4.0, data.renfe.com; its legal page asks for "Origen de los
    # datos: Renfe Operadora" and no implied endorsement), taken from Renfe directly (the national access point's copy
    # needs an account and its own credit). The product in route_short_name (cats; its regional trains, Media
    # Distancia, left out before pfaedle), the number in trip_short_name; no courses, no platforms. Daily
    "es": {
        "name": "Renfe",
        "url": "https://ssl.renfe.com/gtransit/Fichero_AV_LD/google_transit.zip",
        "page": "https://data.renfe.com/dataset/horarios-de-alta-velocidad-larga-distancia-y-media-distancia",
        "credit": "Renfe Operadora", "licence": "CC BY 4.0", "licence_url": "https://creativecommons.org/licenses/by/4.0/",
        "source": "https://data.renfe.com/",
        "tz": "Europe/Madrid", "country": "ESP", "owner": ["ESP"], "numbers": "short", "cat": "",
        "cats": {"AVE": "AVE", "AVLO": "AVLO", "AVANT": "AVANT", "AVANT EXP": "AVANT", "AVE Euromed": "EUROMED", "Intercity": "IC"},
        "shapes": "match", "keep": "all", "side": "right", "filter": "rail",
        # (draft still: pfaedle finds no way between some stations and draws them straight, 663 km in 15 pieces more
        # than 100 m off OpenStreetMap's tracks on 7 Dec: Antequera-Santa Ana to Córdoba (97 km, the Madrid to
        # Málaga and Granada AVE), to Granada (86 km), to Málaga, Murcia to Lorca)
        "draft": True,
    },
    # Ireland: the National Transport Authority's GTFS of Irish Rail (CC BY 4.0, "attributed to the National Transport
    # Authority"; no key). Own courses (their distances measured again: the stop times have none), no platforms. The
    # product in route_short_name (DART, InterCity, "rail" the commuter and Enterprise trains), Irish Rail's train
    # code in trip_short_name (A165). Its agency_timezone says Europe/London: the same clock as Dublin's
    "ie": {
        "name": "NTA (Irish Rail)",
        "url": "https://www.transportforireland.ie/transitData/Data/GTFS_Irish_Rail.zip",
        "page": "https://www.transportforireland.ie/transitData/PT_Data.html",
        "credit": "National Transport Authority", "licence": "CC BY 4.0", "licence_url": "https://creativecommons.org/licenses/by/4.0/",
        "source": "https://www.transportforireland.ie/transitData/PT_Data.html",
        "tz": "Europe/Dublin", "country": "IRL", "owner": ["IRL"], "numbers": "short", "cat": "",
        "cats": {"DART": "DART", "InterCity": "IC", "rail": "Commuter"},
        "shapes": "measure", "keep": "all", "side": "left",
    },
    # Luxembourg: the national GTFS of all public transport (CC BY 4.0, Administration des transports publics, on
    # data.public.lu; weekly, a new address each time: api); CFL's trains kept (cats by route_short_name, the rest left
    # out). Own courses without distances (measured), no platforms; agency_timezone Europe/Berlin (Luxembourg's clock)
    "lu": {
        "name": "data.public.lu (CFL)",
        "api": "https://data.public.lu/api/1/datasets/horaires-et-arrets-des-transport-publics-gtfs/",
        "page": "https://data.public.lu/fr/datasets/horaires-et-arrets-des-transport-publics-gtfs/",
        "credit": "Administration des transports publics (Luxembourg)", "licence": "CC BY 4.0", "licence_url": "https://creativecommons.org/licenses/by/4.0/",
        "source": "https://data.public.lu/fr/datasets/horaires-et-arrets-des-transport-publics-gtfs/",
        "tz": "Europe/Luxembourg", "country": "LUX", "owner": ["LUX"], "numbers": "short", "cat": "",
        "cats": {"TGV": "TGV", "TER": "TER", "RE": "RE", "RB": "RB", "IC": "IC"},
        "shapes": "measure", "keep": "all", "side": "left",
    },
    # Eurostar: London, Paris, Bruxelles, Amsterdam, Köln and Dortmund, and the Alps in winter (Licence Ouverte 2.0,
    # transport.data.gouv.fr). Its courses lack distances along them: matched again. Times on Brussels' clock
    "eu": {
        "name": "Eurostar",
        "url": "https://integration-storage.dm.eurostar.com/gtfs-prod/gtfs_static_commercial_v2.zip",
        "page": "https://transport.data.gouv.fr/datasets/eurostar-gtfs-plan-de-transport-et-temps-reel",
        "credit": "Eurostar", "licence": "Licence Ouverte 2.0", "licence_url": "https://www.etalab.gouv.fr/licence-ouverte-open-licence/",
        "source": "https://transport.data.gouv.fr/datasets/eurostar-gtfs-plan-de-transport-et-temps-reel",
        # (owner of no ground: listed by no other feed, it never cuts another's train back; a TGV to Bruxelles lost
        # its last stop where a Eurostar stood at Lille Europe in the same minute)
        "tz": "Europe/Brussels", "country": "FRA", "owner": [], "numbers": "short", "cat": "EST",
        "shapes": "match", "redraw": True, "keep": "all", "side": "left", "alone": True,
    },
}
