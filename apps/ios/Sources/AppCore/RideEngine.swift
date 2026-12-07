import Foundation

/// When to announce which stop while riding along (docs/apps.md, "Riding along"); the same rules as the Android app's
/// RideEngine.kt, tested with the same rides (apps/ride-fixtures.json). No iOS in it, so `swift test` runs it on Linux.
///
/// A stop is announced when the vehicle has left the stop before it, as announcements on board are. Which stop was
/// left: with a fresh position (at most 30 s old, accurate to 150 m) the person was at a stop (within 60 m) and is now
/// more than 100 m from it, or is more than 150 m from the next stop and nearer to the one after it than those two are
/// to each other, less 50 m; a stop among the next four within 60 m is where the person is. Without one (the U-Bahn
/// underground, no location allowed): 20 s after the vehicle's time there, by its real time where known. Announced
/// are every stop or only the stop to get off at and the last one. The ride is over once the stop to get off at is
/// left or reached three minutes ago, at the last stop, or after 90 minutes without a stop left.
public final class RideEngine {
    public struct Stop: Sendable {
        public let name: String
        public let lat: Double
        public let lon: Double
        public var eta: Double?   // milliseconds since 1970
        public init(name: String, lat: Double, lon: Double, eta: Double?) {
            self.name = name; self.lat = lat; self.lon = lon; self.eta = eta
        }
    }

    public struct Fix: Sendable {
        public let lat: Double, lon: Double, accuracy: Double, time: Double
        public init(lat: Double, lon: Double, accuracy: Double, time: Double) {
            self.lat = lat; self.lon = lon; self.accuracy = accuracy; self.time = time
        }
    }

    public enum Event: Equatable, Sendable {
        /// say the announcement for stop i (exit: the stop to get off at; last: the line's last stop)
        case announce(Int, exit: Bool, last: Bool)
        /// the next stop is now i
        case next(Int)
        /// the ride is over: "exit", "terminus" or "timeout", at stop i
        case done(String, Int)
    }

    public private(set) var stops: [Stop]
    public private(set) var next: Int
    public var exit: Int?
    public var every: Bool
    public private(set) var announced: Set<Int> = []
    public private(set) var done = false
    private var atStop = -1
    private var arrivedExitAt = 0.0
    private var lastProgress: Double

    static let freshMs = 30_000.0, accurateM = 150.0, atM = 60.0, leftM = 100.0, pastM = 150.0, stretchM = 200.0
    static let leftAfterMs = 20_000.0, exitStayMs = 180_000.0, idleMs = 90 * 60_000.0

    public init(stops: [Stop], next: Int, exit: Int?, every: Bool, now: Double) {
        self.stops = stops
        self.next = min(max(next, 0), stops.count - 1)
        self.exit = exit
        self.every = every
        self.lastProgress = now
    }

    private var last: Int { stops.count - 1 }

    public func wanted(_ i: Int) -> Bool { every || i == exit || i == last }

    /// The page saw the vehicle leave the stop before i
    public func pageSays(_ i: Int, now: Double) -> [Event] {
        if done { return [] }
        var out: [Event] = []
        while next < min(i, last) && !done { advance(now, &out) }
        if !done { announce(&out) }
        return out
    }

    /// The vehicle's times as the page knows them now; next as far as the page saw it go
    public func times(next seen: Int, etas: [Double?], now: Double) -> [Event] {
        for (i, t) in etas.enumerated() where i <= last { if let t { stops[i].eta = t } }
        return pageSays(seen, now: now)
    }

    /// A new time for stop i: every stop after it moves by as much
    public func shift(from i: Int, eta: Double) {
        guard stops.indices.contains(i), let old = stops[i].eta else { return }
        let delta = eta - old
        for j in i...last { stops[j].eta = stops[j].eta.map { $0 + delta } }
    }

    public func tick(now: Double, fix: Fix?) -> [Event] {
        if done { return [] }
        var out: [Event] = []
        let fresh = fix.map { now - $0.time <= Self.freshMs && $0.accuracy <= Self.accurateM } ?? false
        // the position decides only on the stretch the vehicle is on now (from the stop it left to the next one): someone
        // waiting further ahead is not on it, and the times say when it left each stop until it comes near
        let onIt = fresh && fix.map(onStretch) == true
        if onIt, let fix {
            for j in next...min(next + 3, last) where Self.dist(fix, stops[j]) < Self.atM {
                while next < j && !done { advance(now, &out) }
                atStop = j
                break
            }
            while !done && next < last {
                let dNext = Self.dist(fix, stops[next])
                let leftIt = atStop == next && dNext > Self.leftM
                let pastIt = dNext > Self.pastM && Self.dist(fix, stops[next + 1]) < Self.dist(stops[next], stops[next + 1]) - 50
                if !leftIt && !pastIt { break }
                advance(now, &out)
            }
        } else {
            while !done && next < last, let eta = stops[next].eta, now > eta + Self.leftAfterMs { advance(now, &out) }
        }
        if done { return out }
        if exit == next && (onIt ? atStop == next : (stops[next].eta.map { now > $0 } ?? false)) {
            if arrivedExitAt == 0 { arrivedExitAt = now }
            if now - arrivedExitAt > Self.exitStayMs { return out + [finish("exit", next)] }
        }
        if next == last && (onIt ? atStop == last : (stops[last].eta.map { now > $0 + Self.leftAfterMs * 3 } ?? false)) {
            announce(&out)
            return out + [finish("terminus", last)]
        }
        announce(&out)
        if now - lastProgress > Self.idleMs { out.append(finish("timeout", next)) }
        return out
    }

    /// Within 200 m of the line from the stop the vehicle left last to the next one, or of the next stop itself
    private func onStretch(_ fix: Fix) -> Bool {
        let b = stops[next]
        if Self.dist(fix, b) < Self.stretchM { return true }
        if next == 0 { return false }
        let a = stops[next - 1]
        let kx = 111_320.0 * cos(a.lat * .pi / 180), ky = 110_540.0
        let bx = (b.lon - a.lon) * kx, by = (b.lat - a.lat) * ky
        let px = (fix.lon - a.lon) * kx, py = (fix.lat - a.lat) * ky
        let l2 = bx * bx + by * by
        let t = l2 == 0 ? 0 : min(1, max(0, (px * bx + py * by) / l2))
        return ((px - t * bx) * (px - t * bx) + (py - t * by) * (py - t * by)).squareRoot() < Self.stretchM
    }

    /// A ride kept from before the app was ended (iOS): where it was and what was said
    public func restore(next: Int, announced: Set<Int>) {
        self.next = min(max(next, 0), stops.count - 1)
        self.announced = announced
    }

    private func announce(_ out: inout [Event]) {
        let i = next
        if wanted(i) && announced.insert(i).inserted { out.append(.announce(i, exit: i == exit, last: i == last)) }
    }

    private func advance(_ now: Double, _ out: inout [Event]) {
        if next == exit {
            out.append(finish("exit", next))
            return
        }
        next += 1
        lastProgress = now
        out.append(.next(next))
    }

    private func finish(_ reason: String, _ i: Int) -> Event {
        done = true
        return .done(reason, i)
    }

    static func dist(_ a: Fix, _ b: Stop) -> Double { metres(a.lat, a.lon, b.lat, b.lon) }
    static func dist(_ a: Stop, _ b: Stop) -> Double { metres(a.lat, a.lon, b.lat, b.lon) }

    public static func metres(_ lat1: Double, _ lon1: Double, _ lat2: Double, _ lon2: Double) -> Double {
        let r = 6_371_000.0, p1 = lat1 * .pi / 180, p2 = lat2 * .pi / 180
        let dp = p2 - p1, dl = (lon2 - lon1) * .pi / 180
        let h = sin(dp / 2) * sin(dp / 2) + cos(p1) * cos(p2) * sin(dl / 2) * sin(dl / 2)
        return 2 * r * asin(sqrt(h))
    }
}
