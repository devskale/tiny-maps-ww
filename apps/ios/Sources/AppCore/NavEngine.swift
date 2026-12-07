import Foundation

/// Turn by turn in the app, also with the screen locked (docs/apps.md, "Navigation with the screen locked"; Bogen file
/// "tiny vienna", page "iOS App"). The same rules as the page's navigation (site/app.js navUpdate and announce): the
/// position projected onto the route, a move announced once per distance band (a car 500, 200 and 50 m ahead, a bike
/// 200, 60 and 15, on foot 80 and 15), two moves close together said as one sentence, the destination once ahead
/// (car and bike) and on arrival, off the route twice in a row means a new route. The words come from the page in its
/// language (NavPhrases), so the app says what the page would.
public struct NavStep: Codable, Equatable, Sendable {
    public var type: String
    public var mod: String
    public var exit: Int
    public var name: String
    /// where the move is: [longitude, latitude]
    public var loc: [Double]

    public init(type: String, mod: String = "", exit: Int = 0, name: String = "", loc: [Double]) {
        self.type = type; self.mod = mod; self.exit = exit; self.name = name; self.loc = loc
    }
}

public struct NavRoute: Codable, Equatable, Sendable {
    /// [[longitude, latitude]]
    public var line: [[Double]]
    public var steps: [NavStep]
    public var seconds: Double

    public init(line: [[Double]], steps: [NavStep], seconds: Double) {
        self.line = line; self.steps = steps; self.seconds = seconds
    }
}

/// The sentences of the page's language, with {what}, {then}, {d}, {street} and {next} in them
public struct NavPhrases: Codable, Equatable, Sendable {
    /// a move by "type|mod|exit", "type|mod" or "type" ("turn|right" = "Rechts abbiegen"); "*" when none fits
    public var moves: [String: String]
    /// "In {d} {what}{then}."
    public var ahead: String
    /// "Jetzt {what}{then}."
    public var now: String
    /// "{what} in {street}"
    public var onto: String
    /// ", dann {next}"
    public var then: String
    /// ", dann bist du am Ziel"
    public var thenArrive: String
    /// "In {d} ist dein Ziel."
    public var goalAhead: String
    /// "Du hast dein Ziel erreicht."
    public var arrived: String
    /// "Route wird neu berechnet."
    public var rerouting: String
    /// a distance as said, by metres: "200" = "200 Metern"
    public var dist: [String: String]

    public init(moves: [String: String], ahead: String, now: String, onto: String, then: String, thenArrive: String,
                goalAhead: String, arrived: String, rerouting: String, dist: [String: String]) {
        self.moves = moves; self.ahead = ahead; self.now = now; self.onto = onto; self.then = then
        self.thenArrive = thenArrive; self.goalAhead = goalAhead; self.arrived = arrived; self.rerouting = rerouting; self.dist = dist
    }

    func move(_ s: NavStep) -> String {
        moves["\(s.type)|\(s.mod)|\(s.exit)"] ?? moves["\(s.type)|\(s.mod)"] ?? moves[s.type] ?? moves["*"] ?? ""
    }

    /// the distances the app may say (the bands; the others the page sends as well)
    public static let spokenMetres: [Int] = [15, 50, 60, 80] + Array(stride(from: 100, through: 500, by: 50))
}

public final class NavEngine {
    public enum Profile: String, Sendable { case car, bike, foot }

    public enum Event: Equatable, Sendable {
        /// an announcement (cue: the chime before it, as the page rings it before a move)
        case say(String, cue: Bool)
        /// off the route twice in a row: a new route is wanted (at most every 20 s)
        case offRoute
        case arrived(String)
    }

    struct Move {
        let step: NavStep
        let at: Double
        let k: Int
    }

    public let profile: Profile
    public private(set) var route: NavRoute
    public let phrases: NavPhrases
    private var cum: [Double] = [0]
    private var moves: [Move] = []
    private var said = Set<String>()
    /// metres along the route, where the person was last
    public private(set) var done: Double?
    private var joined = false
    private var off = 0
    public private(set) var finished = false

    public var bands: [Double] {
        switch profile {
        case .car: [500, 200, 50]
        case .bike: [200, 60, 15]
        case .foot: [80, 15]
        }
    }

    public init(route: NavRoute, profile: Profile, phrases: NavPhrases) {
        self.profile = profile
        self.phrases = phrases
        self.route = route
        load(route)
    }

    /// A new route (the page planned again, or the app did): the announcements start over on it
    public func load(_ r: NavRoute) {
        route = r
        cum = [0]
        for i in stride(from: 1, to: r.line.count, by: 1) {
            cum.append(cum[i - 1] + Self.dist(r.line[i - 1], r.line[i]))
        }
        done = nil; joined = false; off = 0; said.removeAll()
        // a street that only changes its name, or "carry on straight", is no move: it is neither shown nor said
        moves = r.steps.enumerated()
            .filter { _, s in s.type != "depart" && s.type != "new name" && !(s.type == "continue" && (s.mod.isEmpty || s.mod == "straight")) }
            .map { k, s in Move(step: s, at: s.loc.count == 2 ? nearest(s.loc, near: nil).at : 0, k: k) }
    }

    public var total: Double { cum.last ?? 0 }
    public var left: Double { max(0, total - (done ?? 0)) }
    /// seconds left, as the page shows them: the route's time by the share of the way still ahead
    public var secondsLeft: Double { route.seconds * left / max(1, total) }

    /// The move ahead of the last position with the metres to it, and the move after it: what the Live Activity shows
    /// (LiveController). nil once no move is left
    public var ahead: (step: NavStep, metres: Double, then: NavStep?)? {
        let at = done ?? 0
        for (i, m) in moves.enumerated() where m.at > at + 8 {
            return (m.step, m.at - at, i + 1 < moves.count ? moves[i + 1].step : nil)
        }
        return nil
    }

    /// Every sentence this route may need, the nearest moves first: the page renders them with its voice ahead
    public func sentences(limit: Int = 40) -> [String] {
        var out: [String] = [], seen = Set<String>()
        for (i, m) in moves.enumerated() {
            let after = i + 1 < moves.count ? moves[i + 1] : nil
            for (bi, b) in bands.enumerated() {
                if m.step.type == "arrive" && (bands.count < 3 || bi != 1) { continue }
                if let t = sentence(m, after: after, metres: b, now: bi == bands.count - 1), seen.insert(t).inserted { out.append(t) }
            }
            if out.count >= limit { break }
        }
        if seen.insert(phrases.arrived).inserted { out.append(phrases.arrived) }
        return Array(out.prefix(limit))
    }

    /// One position: what to say, whether a new route is wanted, whether the person arrived
    public func update(lon: Double, lat: Double, accuracy: Double = 0) -> [Event] {
        guard !finished, route.line.count >= 2 else { return [] }
        let n = nearest([lon, lat], near: done)
        done = n.at
        let limit: Double = profile == .foot ? 35 : 50
        // counted only once the person was on it: a start inside a building or a courtyard is no detour
        if n.d <= limit { joined = true }
        off = joined && n.d > limit ? off + 1 : 0
        if off >= 2 {
            off = 0
            return [.offRoute]
        }
        // arrived: at the end of the route (the pin itself may lie off the street, in a park or a courtyard)
        if left < 25 && n.d < 60 {
            finished = true
            return [.arrived(phrases.arrived)]
        }
        var next: Move?, after: Move?
        for (i, m) in moves.enumerated() where m.at > n.at + 8 {
            next = m
            after = i + 1 < moves.count ? moves[i + 1] : nil
            break
        }
        guard let next else { return [] }
        return announce(next, after: after, metres: next.at - n.at)
    }

    private func announce(_ next: Move, after: Move?, metres: Double) -> [Event] {
        // one announcement per band: the band the move is in now. A move that first comes up already close is
        // announced once there, not again for every band it has skipped
        guard let band = bands.reversed().first(where: { metres <= $0 }) else { return [] }
        let key = { (m: Move, b: Double) in "\(m.k)|\(Int(b))" }
        if said.contains(key(next, band)) { return [] }
        for b in bands where b >= band { said.insert(key(next, b)) }
        // the destination: one heads-up (car 200 m, bike 60 m), then "arrived" as the person gets there
        if next.step.type == "arrive" && (bands.count < 3 || band != bands[1]) { return [] }
        let now = band == bands.last
        if let after, after.at - next.at < joinGap {
            let gap = after.at - next.at
            for b in bands where b >= gap || now { said.insert(key(after, b)) }
        }
        // the distance said: the band's, so the sentence is one the page rendered ahead (also with the screen locked)
        let spoken = Self.spoken(metres, band: band)
        guard let text = sentence(next, after: after, metres: spoken, now: now) else { return [] }
        return [.say(text, cue: true)]
    }

    private var joinGap: Double { profile == .car ? 150 : profile == .bike ? 60 : 30 }

    static func spoken(_ metres: Double, band: Double) -> Double { band }

    func sentence(_ m: Move, after: Move?, metres: Double, now: Bool) -> String? {
        let d = phrases.dist[String(Int(metres))] ?? "\(Int(metres))"
        if m.step.type == "arrive" { return phrases.goalAhead.replacingOccurrences(of: "{d}", with: d) }
        var what = phrases.move(m.step)
        if !m.step.name.isEmpty { what = phrases.onto.replacingOccurrences(of: "{what}", with: what).replacingOccurrences(of: "{street}", with: m.step.name) }
        var then = ""
        if let after, after.at - m.at < joinGap {
            then = after.step.type == "arrive" ? phrases.thenArrive : phrases.then.replacingOccurrences(of: "{next}", with: Self.low(phrases.move(after.step)))
        }
        return (now ? phrases.now : phrases.ahead)
            .replacingOccurrences(of: "{what}", with: Self.low(what))
            .replacingOccurrences(of: "{then}", with: then)
            .replacingOccurrences(of: "{d}", with: d)
    }

    static func low(_ s: String) -> String { s.isEmpty ? s : s.prefix(1).lowercased() + s.dropFirst() }

    /* ---------- the route's geometry, as site/app.js measures it ---------- */

    static let kx = 111_320 * cos(48.2 * .pi / 180), ky = 110_540.0

    static func dist(_ a: [Double], _ b: [Double]) -> Double {
        let kx = 111_320 * cos((a[1] + b[1]) / 2 * .pi / 180)
        return hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * ky)
    }

    /// the closest point on the route's line, not just its nearest corner; near: metres along the route where the
    /// person was last, so only the stretch around it is searched (a route that passes a street twice is not mistaken
    /// for its other pass), the whole line when nothing is close there
    func nearest(_ p: [Double], near: Double?) -> (d: Double, at: Double) {
        let L = route.line
        guard L.count >= 2 else { return (L.first.map { Self.dist(p, $0) } ?? .infinity, 0) }
        let kx = 111_320 * cos(p[1] * .pi / 180), ky = Self.ky
        var best = (d: Double.infinity, at: 0.0)
        for i in 0..<(L.count - 1) {
            if let near, cum[i + 1] < near - 250 || cum[i] > near + 400 { continue }
            let ax = (L[i][0] - p[0]) * kx, ay = (L[i][1] - p[1]) * ky
            let bx = (L[i + 1][0] - p[0]) * kx, by = (L[i + 1][1] - p[1]) * ky
            let dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy
            let t = len2 > 0 ? max(0, min(1, -(ax * dx + ay * dy) / len2)) : 0
            let d = hypot(ax + dx * t, ay + dy * t)
            if d < best.d { best = (d, cum[i] + (cum[i + 1] - cum[i]) * t) }
        }
        if near != nil && best.d > 60 { return nearest(p, near: nil) }
        return best
    }

    /* ---------- a new route without the page (it sleeps while the screen is locked) ---------- */

    /// The routing service's address for a new route from here (FOSSGIS OSRM, as worker.js asks it)
    public static func osrmURL(profile: Profile, from: [Double], to: [Double]) -> URL? {
        let name = ["car": "routed-car", "bike": "routed-bike", "foot": "routed-foot"][profile.rawValue]!
        let f = { (p: [Double]) in String(format: "%.5f,%.5f", p[0], p[1]) }
        return URL(string: "https://routing.openstreetmap.de/\(name)/route/v1/driving/\(f(from));\(f(to))?overview=full&geometries=geojson&steps=true")
    }

    /// OSRM's answer as the page's route (worker.js carRoute with steps=1), or nil
    public static func route(fromOSRM data: Data) -> NavRoute? {
        guard let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any], o["code"] as? String == "Ok",
              let r = (o["routes"] as? [[String: Any]])?.first,
              let coords = (r["geometry"] as? [String: Any])?["coordinates"] as? [[Double]], coords.count >= 2 else { return nil }
        let round5 = { (v: Double) in (v * 100_000).rounded() / 100_000 }
        let legs = r["legs"] as? [[String: Any]] ?? []
        let steps: [NavStep] = (legs.first?["steps"] as? [[String: Any]] ?? []).compactMap { s in
            guard let m = s["maneuver"] as? [String: Any], let type = m["type"] as? String, let loc = m["location"] as? [Double] else { return nil }
            let name = (s["name"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? (s["ref"] as? String) ?? ""
            return NavStep(type: type, mod: m["modifier"] as? String ?? "", exit: (m["exit"] as? NSNumber)?.intValue ?? 0, name: name, loc: loc.map(round5))
        }
        return NavRoute(line: coords.map { $0.map(round5) }, steps: steps, seconds: (r["duration"] as? NSNumber)?.doubleValue ?? 0)
    }
}
