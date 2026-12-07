"""python3 -I scripts/ride_fixtures.py (from the repository root) writes apps/ride-fixtures.json: rides the Android and iOS ride engines are tested with (RideEngineTest.kt,
RideEngineTests.swift). Five stops 500 m apart along a line due north in Wien; the vehicle needs 60 s between two."""
import json

LAT0, LON = 48.1800, 16.3400
STEP = 0.0045  # about 500 m of latitude
stops = [{"name": n, "lat": round(LAT0 + i * STEP, 6), "lon": LON, "eta": i * 60_000}
         for i, n in enumerate(["Matzleinsdorfer Platz", "Margaretengürtel", "Gumpendorfer Straße", "Westbahnhof", "Urban-Loritz-Platz"])]

def ride(t_from, t_to, every=5, stand=20):
    """Fixes of a vehicle at 500 m a minute that stands 20 s at each stop, from t_from to t_to seconds."""
    out = []
    for t in range(t_from, t_to + 1, every):
        leg, into = divmod(t, 60)
        frac = 0 if into < stand else (into - stand) / (60 - stand)
        lat = LAT0 + (leg + frac) * STEP
        out.append({"t": t * 1000, "fix": [round(lat, 6), LON, 10]})
    return out

def walk_off(t_from, at, metres=200, every=5):
    """Got off at stop `at` and walks east at 1.5 m/s."""
    out = []
    for k, t in enumerate(range(t_from, t_from + int(metres / 1.5), every)):
        out.append({"t": t * 1000, "fix": [round(LAT0 + at * STEP, 6), round(LON + (k * every * 1.5) / 74000, 6), 10]})
    return out

def wait_and_board(at, until, every=5):
    """Waits at stop `at` (the ride turned on there) until `until` seconds, then rides on to the next stop in 40 s."""
    out = [{"t": t * 1000, "fix": [round(LAT0 + at * STEP, 6), LON, 12]} for t in range(0, until, every)]
    for t in range(until, until + 40, every):
        out.append({"t": t * 1000, "fix": [round(LAT0 + (at + (t - until) / 40) * STEP, 6), LON, 12]})
    return out

scenarios = [
    {"name": "turned on at Gumpendorfer Straße while the vehicle is still before Margaretengürtel: the times until it comes near, then on board to Westbahnhof",
     "next": 1, "exit": 3, "every": False,
     "steps": wait_and_board(2, 140) + [{"t": t * 1000, "fix": [round(LAT0 + 3 * STEP, 6), LON, 12]} for t in range(180, 200, 5)]
     + walk_off(200, 3),
     "announced": [3], "done": "exit"},
    {"name": "every stop with a position, off at Westbahnhof and walking away", "next": 1, "exit": 3, "every": True,
     "steps": ride(0, 3 * 60 + 15) + walk_off(3 * 60 + 20, 3),
     "announced": [1, 2, 3], "done": "exit"},
    {"name": "only the stop to get off at, no position (the U-Bahn underground)", "next": 1, "exit": 3, "every": False,
     "steps": [{"t": t * 1000, "fix": None} for t in range(0, 260, 10)],
     "announced": [3], "done": "exit"},
    {"name": "the page in front says when the vehicle left a stop", "next": 1, "exit": None, "every": True,
     "steps": [{"t": 0, "fix": None}, {"t": 5000, "say": 2}, {"t": 6000, "say": 2}, {"t": 7000, "say": 3}],
     "announced": [1, 2, 3], "done": None},
    {"name": "no stop chosen, only the last one, to the end without a position", "next": 1, "exit": None, "every": False,
     "steps": [{"t": t * 1000, "fix": None} for t in range(0, 320, 10)],
     "announced": [4], "done": "terminus"},
    {"name": "a stale position does not count: the times decide", "next": 1, "exit": 2, "every": False,
     "steps": [{"t": t * 1000, "fix": [LAT0, LON, 10], "fixAge": 60000} for t in range(0, 160, 10)],
     "announced": [2], "done": "exit"},
]
json.dump({"_about": "Rides for the ride engines' tests (apps/android RideEngineTest, apps/ios RideEngineTests); written by a script, see docs/apps.md",
           "stops": stops, "scenarios": scenarios}, open("apps/ride-fixtures.json", "w"), ensure_ascii=False, indent=1)
print(len(scenarios), "scenarios")
