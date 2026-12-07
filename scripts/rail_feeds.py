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
           route_desc, the number in trip_short_name, the line in route_short_name: "IC" 712 on "IC1", Switzerland)
  filter   "rail": the feed holds all public transport; only its trains go to pfaedle (rail_europe.py)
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
}
