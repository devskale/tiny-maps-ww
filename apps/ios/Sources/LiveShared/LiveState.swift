import Foundation

/// What a Live Activity of tiny maps shows (the Dynamic Island, the lock screen, StandBy): one value per kind, only what
/// is on screen now, never a route's line or a trip's stops (the system keeps at most 4 KB of it). Plain values, so
/// `swift test` reads and writes them on Linux; `LiveAttributes` (ActivityKit) wraps it for the app and the widget.
/// Design: Bogen file "tiny vienna", page "Dynamic Island". docs/apps.md, "Dynamic Island and Live Activities".
public enum LiveKind: String, Codable, Sendable, CaseIterable {
    /// turn by turn (NavController keeps it current, also with the screen locked)
    case nav
    /// riding along with a tram, bus or U-Bahn (RideController keeps it current)
    case ride
    /// a pinned departure of a station's board (counts down by itself)
    case departure
    /// an aircraft followed (current while the page is in front; its bar runs on by itself)
    case flight
}

public struct LiveState: Codable, Hashable, Sendable {
    public var nav: Nav?
    public var ride: Ride?
    public var departure: Departure?
    public var flight: Flight?

    public init(nav: Nav? = nil, ride: Ride? = nil, departure: Departure? = nil, flight: Flight? = nil) {
        self.nav = nav; self.ride = ride; self.departure = departure; self.flight = flight
    }

    /* ---------- navigation ---------- */

    public struct Nav: Codable, Hashable, Sendable {
        /// the move ahead: "right", "left", "slight-right", "slight-left", "sharp-right", "sharp-left", "straight",
        /// "uturn", "roundabout" or "arrive"
        public var arrow: String
        /// metres to it, rounded as shown (`shown`)
        public var metres: Int
        /// the street the move leads into ("" when it has no name)
        public var street: String
        /// the move after it, when there is one
        public var thenArrow: String?
        public var thenStreet: String?
        /// the destination's name ("" when it has none)
        public var goal: String
        public var arrive: Date
        /// metres still ahead on the route, rounded to 100
        public var leftMetres: Int
        /// the share of the route behind, 0 to 1 in steps of 0.02
        public var progress: Double
        public var muted: Bool
        /// the move is right ahead (the last distance band): the island opens once for it
        public var now: Bool

        public init(arrow: String, metres: Int, street: String, thenArrow: String? = nil, thenStreet: String? = nil, goal: String,
                    arrive: Date, leftMetres: Int, progress: Double, muted: Bool, now: Bool) {
            self.arrow = arrow; self.metres = metres; self.street = street; self.thenArrow = thenArrow; self.thenStreet = thenStreet
            self.goal = goal; self.arrive = arrive; self.leftMetres = leftMetres; self.progress = progress; self.muted = muted; self.now = now
        }

        /// Metres as the island shows them: steps of 10 below 100 m, of 50 below a kilometre, of 100 above, so the
        /// activity changes about once a second at most and not with every position
        public static func shown(_ metres: Double) -> Int {
            let m = max(0, metres)
            let step: Double = m < 100 ? 10 : m < 1000 ? 50 : 100
            return Int((m / step).rounded() * step)
        }

        /// The arrow for a move of the route (OSRM's type and modifier, as NavStep has them)
        public static func arrow(type: String, mod: String) -> String {
            if type == "arrive" { return "arrive" }
            if type == "roundabout" || type == "rotary" || type == "roundabout turn" || type == "exit roundabout" || type == "exit rotary" { return "roundabout" }
            switch mod {
            case "right": return "right"
            case "left": return "left"
            case "slight right": return "slight-right"
            case "slight left": return "slight-left"
            case "sharp right": return "sharp-right"
            case "sharp left": return "sharp-left"
            case "uturn": return "uturn"
            default: return "straight"
            }
        }

        /// The arrival to the minute and the way left to 100 m: seconds and metres would change the state with every
        /// position
        public static func arrival(now: Date, secondsLeft: Double) -> Date {
            Date(timeIntervalSince1970: ((now.timeIntervalSince1970 + max(0, secondsLeft)) / 60).rounded() * 60)
        }
        public static func left(_ metres: Double) -> Int { Int((max(0, metres) / 100).rounded() * 100) }
        public static func share(done: Double, total: Double) -> Double {
            guard total > 0 else { return 0 }
            return (min(1, max(0, done / total)) * 50).rounded() / 50
        }
    }

    /* ---------- riding along ---------- */

    public struct Ride: Codable, Hashable, Sendable {
        public var line: String
        /// the line's colour as on the map, "#rrggbb"
        public var colour: String
        /// a tram or a bus (a round badge), not the U-Bahn or a train (a square one)
        public var round: Bool
        public var towards: String
        public var next: String
        public var nextAt: Date?
        /// the stop to get off at, when one is chosen
        public var exit: String?
        public var exitAt: Date?
        /// stops still to go until the exit (or the terminus): 1 means the next stop is it
        public var stopsLeft: Int
        /// the dots of the strip: how many stops it shows (2 to 5, the last one the exit or the terminus) and how many
        /// of them the vehicle has left behind
        public var dots: Int
        public var passed: Int
        /// the next stop is the one to get off at: the island opens with a sound
        public var alert: Bool
        /// every stop is announced (else only the exit)
        public var every: Bool

        public init(line: String, colour: String, round: Bool, towards: String, next: String, nextAt: Date?, exit: String?, exitAt: Date?,
                    stopsLeft: Int, dots: Int, passed: Int, alert: Bool, every: Bool) {
            self.line = line; self.colour = colour; self.round = round; self.towards = towards; self.next = next; self.nextAt = nextAt
            self.exit = exit; self.exitAt = exitAt; self.stopsLeft = stopsLeft; self.dots = dots; self.passed = passed
            self.alert = alert; self.every = every
        }

        /// A ride's state from its stops: `next` is the index of the stop ahead, `exit` the one to get off at.
        /// Times are milliseconds since 1970, rounded to the minute for the strip (the countdown text runs by itself).
        public static func make(line: String, colour: String, kind: String, towards: String, names: [String], etas: [Double?],
                                next: Int, exit: Int?, every: Bool) -> Ride? {
            guard !names.isEmpty else { return nil }
            let last = names.count - 1, n = min(max(next, 0), last)
            // (an exit already behind is none: the ride goes on to the terminus)
            let goal = exit.flatMap { $0 >= n && $0 <= last ? $0 : nil }
            let end = goal ?? last
            let date = { (i: Int) -> Date? in
                guard i < etas.count, let ms = etas[i] else { return nil }
                return Date(timeIntervalSince1970: (ms / 60000).rounded() * 60)
            }
            let left = end - n + 1
            // the strip: the stop just left, then up to four ahead, the last dot the exit or the terminus
            let dots = min(5, max(2, left + 1))
            let passed = dots - min(left, dots - 1)
            return Ride(line: String(line.prefix(8)), colour: hex(colour), round: kind == "tram" || kind == "bus",
                        towards: String(towards.prefix(60)), next: String(names[n].prefix(60)), nextAt: date(n),
                        exit: goal.map { String(names[$0].prefix(60)) }, exitAt: goal.flatMap(date), stopsLeft: left,
                        dots: dots, passed: passed, alert: goal == n, every: every)
        }
    }

    /* ---------- a pinned departure ---------- */

    public struct Departure: Codable, Hashable, Sendable {
        public var line: String
        public var colour: String
        public var round: Bool
        public var towards: String
        public var station: String
        public var at: Date
        /// real time, not the timetable
        public var live: Bool
        /// minutes later than planned (0: on time or not known)
        public var late: Int
        /// the departures after it (two at most)
        public var later: [Date]

        public init(line: String, colour: String, round: Bool, towards: String, station: String, at: Date, live: Bool, late: Int, later: [Date]) {
            self.line = line; self.colour = colour; self.round = round; self.towards = towards; self.station = station
            self.at = at; self.live = live; self.late = late; self.later = later
        }

        /// The departure after this one, when the board knew one: what the "Nächste" button shows
        public func following() -> Departure? {
            guard let first = later.first else { return nil }
            var d = self
            d.at = first; d.later = Array(later.dropFirst()); d.late = 0
            return d
        }

        /// The first departure still ahead at `now` (the pinned one, else one of those after it); nil when all are gone
        public func ahead(at now: Date) -> Departure? {
            var d: Departure? = self
            while let x = d, x.at <= now { d = x.following() }
            return d
        }

        /// From the page's message: `at` and `later` in milliseconds since 1970, `vehicle` "tram", "bus" or "rail"
        public init?(page o: [String: Any]) {
            guard let line = o["line"] as? String, !line.isEmpty, let at = LiveState.number(o["at"]) else { return nil }
            self.init(line: String(line.prefix(8)), colour: LiveState.hex(o["colour"] as? String ?? ""),
                      round: ["tram", "bus"].contains(o["vehicle"] as? String ?? ""), towards: String((o["towards"] as? String ?? "").prefix(60)),
                      station: String((o["station"] as? String ?? "").prefix(60)), at: Date(timeIntervalSince1970: at / 1000),
                      live: o["live"] as? Bool ?? false, late: max(0, min(999, Int(LiveState.number(o["late"]) ?? 0))),
                      later: (o["later"] as? [Any] ?? []).compactMap { LiveState.number($0) }.prefix(2).map { Date(timeIntervalSince1970: $0 / 1000) })
        }
    }

    /* ---------- an aircraft followed ---------- */

    public struct Flight: Codable, Hashable, Sendable {
        public var callsign: String
        /// the aircraft's type as the card names it ("Airbus A320"; may be "")
        public var type: String
        /// where it comes from and goes to: the airports' codes and cities (each may be "")
        public var from: String
        public var to: String
        public var fromCity: String
        public var toCity: String
        public var departed: Date?
        public var lands: Date?
        /// "taxi", "takeoff", "climb", "cruise", "descent", "approach" or "landed"
        public var phase: String
        /// metres above the sea, rounded to 100
        public var altitude: Int
        /// km/h, rounded to 10
        public var speed: Int
        /// the share of the way behind, 0 to 1, at `asOf`
        public var progress: Double
        /// when the page last saw the aircraft
        public var asOf: Date

        public init(callsign: String, type: String, from: String, to: String, fromCity: String, toCity: String, departed: Date?, lands: Date?,
                    phase: String, altitude: Int, speed: Int, progress: Double, asOf: Date) {
            self.callsign = callsign; self.type = type; self.from = from; self.to = to; self.fromCity = fromCity; self.toCity = toCity
            self.departed = departed; self.lands = lands; self.phase = phase; self.altitude = altitude; self.speed = speed
            self.progress = progress; self.asOf = asOf
        }

        public static let phases = ["taxi", "takeoff", "climb", "cruise", "descent", "approach", "landed"]

        public init?(page o: [String: Any], now: Date) {
            guard let callsign = o["callsign"] as? String, !callsign.isEmpty else { return nil }
            let text = { (k: String, n: Int) in String((o[k] as? String ?? "").prefix(n)) }
            let date = { (k: String) in LiveState.number(o[k]).map { Date(timeIntervalSince1970: $0 / 1000) } }
            let phase = o["phase"] as? String ?? ""
            self.init(callsign: String(callsign.prefix(10)), type: text("type", 30), from: text("from", 4), to: text("to", 4),
                      fromCity: text("fromCity", 30), toCity: text("toCity", 30), departed: date("departed"), lands: date("lands"),
                      phase: Self.phases.contains(phase) ? phase : "cruise",
                      altitude: Int(((LiveState.number(o["altitude"]) ?? 0) / 100).rounded() * 100),
                      speed: Int(((LiveState.number(o["speed"]) ?? 0) / 10).rounded() * 10),
                      progress: (min(1, max(0, LiveState.number(o["progress"]) ?? 0)) * 100).rounded() / 100, asOf: now)
        }

        /// The values are from now (the page in front), not kept from before the app went to the background
        public func fresh(at now: Date) -> Bool { now.timeIntervalSince(asOf) < 90 }
    }

    /* ---------- reading the page's values ---------- */

    static func number(_ v: Any?) -> Double? {
        if let n = v as? NSNumber { return n.doubleValue.isFinite ? n.doubleValue : nil }
        if let d = v as? Double { return d.isFinite ? d : nil }
        if let i = v as? Int { return Double(i) }
        return nil
    }

    /// "#rrggbb" (or "#rgb") as "#rrggbb"; anything else is the map's route colour
    public static func hex(_ s: String) -> String {
        var h = s.trimmingCharacters(in: .whitespaces).lowercased()
        if h.hasPrefix("#") { h.removeFirst() }
        let ok = h.allSatisfy { $0.isHexDigit }
        if ok, h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
        return ok && h.count == 6 ? "#" + h : "#ff3d8f"
    }

    /// The red, green and blue of a "#rrggbb", 0 to 1
    public static func rgb(_ hex: String) -> (r: Double, g: Double, b: Double) {
        let h = Self.hex(hex).dropFirst()
        let v = UInt32(h, radix: 16) ?? 0xff3d8f
        return (Double((v >> 16) & 255) / 255, Double((v >> 8) & 255) / 255, Double(v & 255) / 255)
    }

    /// Black or white, whichever reads better on a badge of this colour
    public static func darkInk(on hex: String) -> Bool {
        let c = rgb(hex)
        let lin = { (v: Double) in v <= 0.03928 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
        return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b) > 0.45
    }
}

/// How often an activity is updated: only when what it shows changed, and not more often than every `gap` seconds;
/// an alert (the stop to get off at, the move right ahead) goes out at once. The system has a budget of updates per
/// hour, and each one wakes the screen's compositor.
public struct LiveThrottle: Sendable {
    public let gap: TimeInterval
    private var last: LiveState?
    private var sentAt: Date = .distantPast
    private var waiting: LiveState?

    public init(gap: TimeInterval = 1) { self.gap = gap }

    /// The state to send now, or nil (nothing changed, or it is too soon: it is kept and `due` hands it out later)
    public mutating func take(_ s: LiveState, now: Date, urgent: Bool = false) -> LiveState? {
        if s == last { waiting = nil; return nil }
        if !urgent, now.timeIntervalSince(sentAt) < gap { waiting = s; return nil }
        last = s; sentAt = now; waiting = nil
        return s
    }

    /// A state that waited for its turn, once the gap is over
    public mutating func due(now: Date) -> LiveState? {
        guard let w = waiting, now.timeIntervalSince(sentAt) >= gap else { return nil }
        return take(w, now: now)
    }

    public mutating func reset() { last = nil; waiting = nil; sentAt = .distantPast }
}
