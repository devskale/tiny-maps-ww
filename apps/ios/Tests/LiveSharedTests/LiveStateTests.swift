import Foundation
import Testing
@testable import LiveShared

@Suite struct LiveStateTests {
    @Test func metresAsShown() {
        #expect(LiveState.Nav.shown(4) == 0)
        #expect(LiveState.Nav.shown(47) == 50)
        #expect(LiveState.Nav.shown(94) == 90)
        #expect(LiveState.Nav.shown(249) == 250)
        #expect(LiveState.Nav.shown(980) == 1000)
        #expect(LiveState.Nav.shown(1249) == 1200)
        #expect(LiveState.Nav.shown(-3) == 0)
    }

    @Test func arrows() {
        #expect(LiveState.Nav.arrow(type: "turn", mod: "right") == "right")
        #expect(LiveState.Nav.arrow(type: "turn", mod: "slight left") == "slight-left")
        #expect(LiveState.Nav.arrow(type: "end of road", mod: "sharp right") == "sharp-right")
        #expect(LiveState.Nav.arrow(type: "roundabout", mod: "right") == "roundabout")
        #expect(LiveState.Nav.arrow(type: "arrive", mod: "left") == "arrive")
        #expect(LiveState.Nav.arrow(type: "fork", mod: "") == "straight")
        #expect(LiveState.Nav.arrow(type: "turn", mod: "uturn") == "uturn")
    }

    @Test func arrivalToTheMinuteAndShare() {
        let now = Date(timeIntervalSince1970: 1_800_000_010)
        #expect(LiveState.Nav.arrival(now: now, secondsLeft: 700).timeIntervalSince1970.truncatingRemainder(dividingBy: 60) == 0)
        #expect(LiveState.Nav.left(4849) == 4800)
        #expect(LiveState.Nav.share(done: 310, total: 1000) == 0.32)
        #expect(LiveState.Nav.share(done: 5, total: 0) == 0)
        #expect(LiveState.Nav.share(done: 2000, total: 1000) == 1)
    }

    @Test func rideStrip() throws {
        let names = ["Margaretengürtel", "Pilgramgasse", "Kettenbrückengasse", "Karlsplatz", "Stadtpark", "Landstraße"]
        let etas: [Double?] = names.indices.map { 1_800_000_000_000 + Double($0) * 120_000 }
        let r = try #require(LiveState.Ride.make(line: "U4", colour: "#319F49", kind: "ubahn", towards: "Heiligenstadt", names: names,
                                                 etas: etas, next: 2, exit: 3, every: true))
        #expect(r.next == "Kettenbrückengasse")
        #expect(r.exit == "Karlsplatz")
        #expect(r.stopsLeft == 2)
        #expect(r.dots == 3)
        #expect(!r.alert && !r.round)
        #expect(r.colour == "#319f49")
        // the next stop is the one to get off at
        let a = try #require(LiveState.Ride.make(line: "U4", colour: "#319F49", kind: "ubahn", towards: "Heiligenstadt", names: names,
                                                 etas: etas, next: 3, exit: 3, every: false))
        #expect(a.alert && a.stopsLeft == 1 && a.dots == 2)
        // no exit chosen: to the terminus; an exit already behind counts as none
        let t = try #require(LiveState.Ride.make(line: "6", colour: "e3000f", kind: "tram", towards: "Burggasse", names: names,
                                                 etas: [], next: 1, exit: 0, every: true))
        #expect(t.exit == nil && t.stopsLeft == 5 && t.dots == 5 && t.round && t.nextAt == nil && !t.alert)
        #expect(LiveState.Ride.make(line: "6", colour: "", kind: "tram", towards: "", names: [], etas: [], next: 0, exit: nil, every: true) == nil)
    }

    @Test func departureFromThePage() throws {
        let at = 1_800_000_000_000.0
        let d = try #require(LiveState.Departure(page: ["line": "U1", "colour": "#E3000F", "kind": "departure", "vehicle": "rail", "towards": "Oberlaa",
                                                        "station": "Stephansplatz", "at": at, "live": true, "late": 3,
                                                        "later": [at + 240_000, at + 480_000, at + 720_000]]))
        #expect(d.at == Date(timeIntervalSince1970: at / 1000))
        #expect(d.later.count == 2 && d.live && d.late == 3 && !d.round)
        let n = try #require(d.following())
        #expect(n.at == d.later[0] && n.later == [d.later[1]] && n.late == 0)
        #expect(d.ahead(at: d.at.addingTimeInterval(-5)) == d)
        #expect(d.ahead(at: d.at.addingTimeInterval(5)) == n)
        #expect(d.ahead(at: d.at.addingTimeInterval(3600)) == nil)
        #expect(LiveState.Departure(page: ["line": "", "at": at]) == nil)
        #expect(LiveState.Departure(page: ["line": "U1"]) == nil)
    }

    @Test func flightFromThePage() throws {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let f = try #require(LiveState.Flight(page: ["callsign": "AUA451", "type": "Airbus A320", "from": "VIE", "to": "LHR", "fromCity": "Wien",
                                                     "toCity": "London", "lands": 1_800_005_700_000.0, "phase": "cruise", "altitude": 11_278.4,
                                                     "speed": 842.3, "progress": 0.4239], now: now))
        #expect(f.altitude == 11_300 && f.speed == 840 && f.progress == 0.42 && f.phase == "cruise")
        #expect(f.fresh(at: now.addingTimeInterval(60)) && !f.fresh(at: now.addingTimeInterval(120)))
        #expect(LiveState.Flight(page: ["callsign": "X", "phase": "orbit"], now: now)?.phase == "cruise")
        #expect(LiveState.Flight(page: [:], now: now) == nil)
    }

    @Test func colours() {
        #expect(LiveState.hex("#ABC") == "#aabbcc")
        #expect(LiveState.hex("nope") == "#ff3d8f")
        #expect(LiveState.darkInk(on: "#ffe14a"))
        #expect(!LiveState.darkInk(on: "#e3000f"))
    }

    /// The system keeps at most 4 KB of an activity's state: the fullest state of every kind stays far below
    @Test func staysSmallAndRoundTrips() throws {
        let long = String(repeating: "ß", count: 200)
        let date = Date(timeIntervalSince1970: 1_800_000_000)
        let names = Array(repeating: long, count: 40)
        let states = [
            LiveState(nav: .init(arrow: "slight-right", metres: 250, street: String(long.prefix(60)), thenArrow: "left", thenStreet: String(long.prefix(60)),
                                 goal: String(long.prefix(60)), arrive: date, leftMetres: 4800, progress: 0.62, muted: false, now: true)),
            LiveState(ride: LiveState.Ride.make(line: long, colour: "#319F49", kind: "ubahn", towards: long, names: names,
                                                etas: names.map { _ in 1_800_000_000_000 }, next: 3, exit: 30, every: true)),
            LiveState(departure: LiveState.Departure(page: ["line": long, "towards": long, "station": long, "at": 1_800_000_000_000.0,
                                                            "later": Array(repeating: 1_800_000_000_000.0, count: 9)])),
            LiveState(flight: LiveState.Flight(page: ["callsign": long, "type": long, "from": long, "to": long, "fromCity": long, "toCity": long,
                                                      "lands": 1_800_000_000_000.0, "departed": 1_800_000_000_000.0], now: date)),
        ]
        for s in states {
            let data = try JSONEncoder().encode(s)
            #expect(data.count < 2000)
            #expect(try JSONDecoder().decode(LiveState.self, from: data) == s)
        }
    }

    @Test func throttle() {
        var t = LiveThrottle(gap: 1)
        let t0 = Date(timeIntervalSince1970: 1_800_000_000)
        let a = LiveState(departure: .init(line: "U1", colour: "#e3000f", round: false, towards: "Oberlaa", station: "Stephansplatz", at: t0, live: true, late: 0, later: []))
        var b = a; b.departure?.late = 2
        var c = a; c.departure?.late = 4
        #expect(t.take(a, now: t0) == a)
        // the same again is nothing new
        #expect(t.take(a, now: t0.addingTimeInterval(5)) == nil)
        #expect(t.take(b, now: t0.addingTimeInterval(5)) == b)
        // too soon: kept, and handed out once the gap is over (the newest only)
        #expect(t.take(a, now: t0.addingTimeInterval(5.2)) == nil)
        #expect(t.take(c, now: t0.addingTimeInterval(5.4)) == nil)
        #expect(t.due(now: t0.addingTimeInterval(5.6)) == nil)
        #expect(t.due(now: t0.addingTimeInterval(6.1)) == c)
        #expect(t.due(now: t0.addingTimeInterval(8)) == nil)
        // an alert does not wait
        #expect(t.take(a, now: t0.addingTimeInterval(6.2), urgent: true) == a)
    }
}
