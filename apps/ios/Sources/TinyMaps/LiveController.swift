#if os(iOS)
import ActivityKit
import AppCore
import AppIntents
import LiveShared
import UIKit

/// The app's Live Activities: the Dynamic Island, the lock screen, StandBy (docs/apps.md, "Dynamic Island and Live
/// Activities"; Bogen file "tiny vienna", page "Dynamic Island"). One activity per kind at most:
///
/// - a navigation and a ride along are kept current by the app itself (NavController and RideController tell this
///   class after every position and every second), so they stay right with the screen locked and the page asleep;
/// - a pinned departure and an aircraft followed come from the page (`live.start`, `live.update`, `live.end`) and are
///   current while the page is in front; their countdown and their bar run by themselves after that.
///
/// Everything is local: no push, no server. An update goes out only when what is shown changed, once a second at most
/// (LiveThrottle). An activity can only be started while the app is in front; iOS ends one after eight hours.
@MainActor
final class LiveController {
    static let shared = LiveController()
    /// messages to the page (the bridge sets it)
    var toPage: (([String: Any]) -> Void)?
    /// the destination's name, from the page's nav.start
    var navGoal = ""

    enum Press { case endNav, muteNav, endRide, nextDeparture, endDeparture, endFlight }

    private var throttle: [LiveKind: LiveThrottle] = [:]
    private var shown: [LiveKind: LiveState] = [:]
    /// what an alert was last given for, so each comes once
    private var alerted: [LiveKind: String] = [:]
    /// ended with a button of the island while the page slept: told to the page when it is back (live.hello)
    private var pressedEnd = Set<LiveKind>()
    /// the aircraft followed has landed and its activity was ended for that
    private var landed = false
    private var ops: [@MainActor () async -> Void] = []
    private var pumping = false
    private var sweeper: Timer?

    private init() {
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { LiveController.shared.sweep() }
        }
    }

    private static let buttons: [any LiveActivityIntent.Type] = [
        LiveEndNavIntent.self, LiveMuteNavIntent.self, LiveEndRideIntent.self, LiveNextDepartureIntent.self,
        LiveEndDepartureIntent.self, LiveEndFlightIntent.self,
    ]
    private var allowed: Bool { ActivityAuthorizationInfo().areActivitiesEnabled }

    // ActivityKit's own calls, off the main actor (an Activity is not Sendable: each call finds it again by its kind)
    private nonisolated static func running(_ kind: LiveKind) -> Activity<LiveAttributes>? {
        Activity<LiveAttributes>.activities.first { $0.attributes.kind == kind && $0.activityState != .ended && $0.activityState != .dismissed }
    }
    /// the state the kind's running activity shows, nil when none runs
    private nonisolated static func state(_ kind: LiveKind) -> LiveState? { running(kind)?.content.state }
    private nonisolated static func update(_ kind: LiveKind, _ s: LiveState, stale: Date?, score: Double, alert: (title: String, body: String)?) async -> Bool {
        guard let a = running(kind) else { return false }
        let config = alert.map { AlertConfiguration(title: LocalizedStringResource(stringLiteral: $0.title), body: LocalizedStringResource(stringLiteral: $0.body), sound: .default) }
        await a.update(ActivityContent(state: s, staleDate: stale, relevanceScore: score), alertConfiguration: config)
        return true
    }
    private nonisolated static func finish(_ kind: LiveKind, last: LiveState?, linger: TimeInterval) async {
        for a in Activity<LiveAttributes>.activities where a.attributes.kind == kind {
            if let last, linger > 0 {
                await a.end(ActivityContent(state: last, staleDate: nil), dismissalPolicy: .after(Date().addingTimeInterval(linger)))
            } else {
                await a.end(nil, dismissalPolicy: .immediate)
            }
        }
    }

    /// At the app's start: what a run before left behind and nothing keeps current any more ends. A ride along that
    /// RideController took up again keeps its activity.
    func boot() {
        // (named here so the linker keeps them: nothing else in the app refers to the buttons' intents, and iOS looks
        // them up by name when a button of the island is pressed)
        _ = Self.buttons.count
        run { [self] in
            for kind in LiveKind.allCases {
                let was = Self.state(kind)
                let kept = (kind == .ride && RideController.shared.active) || (kind == .nav && NavController.shared.active)
                    || (kind == .departure && was?.departure?.ahead(at: Date()) != nil)
                if kept { shown[kind] = was } else { await Self.finish(kind, last: nil, linger: 0) }
            }
            watch()
        }
    }

    /* ---------- start, update, end ---------- */

    /// Shows this state: starts the kind's activity when there is none (only possible in front), else updates it
    /// (`mayStart` false: an update from the page for an activity a button of the island has ended meanwhile is dropped)
    private func set(_ kind: LiveKind, _ state: LiveState, stale: Date?, urgent: Bool = false, mayStart: Bool = true,
                     alert: (title: String, body: String)? = nil) {
        guard allowed else { return }
        let now = Date()
        guard let s = throttle[kind, default: LiveThrottle()].take(state, now: now, urgent: urgent || alert != nil) else { return }
        shown[kind] = s
        run { [self] in
            // (a low score for the flight: when two activities run, the navigation or the ride gets the island)
            let score: Double = kind == .flight ? 20 : kind == .departure ? 60 : 100
            if await Self.update(kind, s, stale: stale, score: score, alert: alert) {
                // (updated)
            } else if mayStart, UIApplication.shared.applicationState == .active {
                do {
                    _ = try Activity<LiveAttributes>.request(attributes: LiveAttributes(kind: kind),
                                                             content: ActivityContent(state: s, staleDate: stale, relevanceScore: score), pushType: nil)
                } catch {
                    NSLog("tiny maps live: %@ not started: %@", kind.rawValue, String(describing: error))
                    forget(kind, s)
                }
            } else {
                // (no activity and not in front, where one could start: the same state is tried again later)
                forget(kind, s)
            }
            watch()
        }
    }

    /// A state that was not shown after all is not remembered as shown, so the next one like it is sent
    private func forget(_ kind: LiveKind, _ s: LiveState) {
        guard shown[kind] == s else { return }
        shown[kind] = nil
        throttle[kind]?.reset()
    }

    /// Ends the kind's activity: at once, or with a last state that stays on the lock screen for `linger` seconds
    private func end(_ kind: LiveKind, last: LiveState? = nil, linger: TimeInterval = 0) {
        throttle[kind] = nil
        shown[kind] = nil
        alerted[kind] = nil
        run { [self] in
            await Self.finish(kind, last: last, linger: linger)
            watch()
        }
    }

    /// One after the other: an update that overtook the one before it would show the older state last
    private func run(_ op: @escaping @MainActor () async -> Void) {
        ops.append(op)
        guard !pumping else { return }
        pumping = true
        Task { @MainActor in
            while !ops.isEmpty { await ops.removeFirst()() }
            pumping = false
        }
    }

    /// While a departure is pinned or a state waits for its turn, the app looks every few seconds (as long as iOS
    /// lets it run): a departure that left a minute ago ends, a state that came too soon goes out
    private func watch() {
        let needed = shown[.departure] != nil || !throttle.isEmpty
        if needed, sweeper == nil {
            sweeper = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { _ in MainActor.assumeIsolated { LiveController.shared.sweep() } }
        } else if !needed {
            sweeper?.invalidate()
            sweeper = nil
        }
    }

    /// Whatever is over ends; called when the app comes to the front, by the timer above and with every position of a
    /// navigation or a ride (the only times the app runs in the background)
    func sweep() {
        let now = Date()
        if let d = shown[.departure]?.departure ?? Self.state(.departure)?.departure {
            let lastOne = d.later.last ?? d.at
            if now.timeIntervalSince(lastOne) > 60 { end(.departure); toPage?(["kind": "live.ended", "which": "departure"]) }
        }
        if let f = shown[.flight]?.flight, let lands = f.lands, now.timeIntervalSince(lands) > 20 * 60, !f.fresh(at: now) { end(.flight) }
        for kind in LiveKind.allCases {
            guard let s = throttle[kind]?.due(now: now) else { continue }
            // (taken out of the throttle already: sent as it is)
            throttle[kind]?.reset()
            set(kind, s, stale: staleDate(kind, s), mayStart: kind == .nav || kind == .ride)
        }
    }

    private func staleDate(_ kind: LiveKind, _ s: LiveState) -> Date? {
        switch kind {
        // the view is drawn again at this time: the departure after the pinned one, or "abgefahren"
        case .departure: s.departure.map { $0.ahead(at: Date())?.at ?? $0.at }
        // the values count as old from here on: the view shows the landing time instead of height and speed
        case .flight: s.flight.map { $0.asOf.addingTimeInterval(90) }
        case .nav: Date().addingTimeInterval(180)
        case .ride: Date().addingTimeInterval(600)
        }
    }

    /* ---------- a navigation (NavController) ---------- */

    /// After every position of a navigation: the move ahead, the metres to it, the arrival
    func nav(_ engine: NavEngine, muted: Bool) {
        sweep()
        guard !engine.finished, let ahead = engine.ahead else { return }
        let now = Date()
        let isNow = ahead.metres <= (engine.bands.last ?? 50)
        let state = LiveState(nav: .init(
            arrow: LiveState.Nav.arrow(type: ahead.step.type, mod: ahead.step.mod), metres: LiveState.Nav.shown(ahead.metres),
            street: String(ahead.step.name.prefix(60)),
            thenArrow: ahead.then.map { LiveState.Nav.arrow(type: $0.type, mod: $0.mod) }, thenStreet: ahead.then.map { String($0.name.prefix(60)) },
            goal: String(navGoal.prefix(60)), arrive: LiveState.Nav.arrival(now: now, secondsLeft: engine.secondsLeft),
            leftMetres: LiveState.Nav.left(engine.left), progress: LiveState.Nav.share(done: engine.done ?? 0, total: engine.total),
            muted: muted, now: isNow))
        // with the announcements off, the island opens with a sound for the move right ahead, once per move; with them
        // on, the voice says it and the island stays as it is
        var alert: (String, String)?
        let key = "\(ahead.step.loc)"
        if isNow, muted, alerted[.nav] != key {
            alerted[.nav] = key
            alert = (ahead.step.name.isEmpty ? String(localized: "Jetzt abbiegen") : ahead.step.name, String(localized: "Jetzt abbiegen"))
        }
        set(.nav, state, stale: staleDate(.nav, state), alert: alert)
    }

    /// The navigation is over: at the destination its last picture stays for two minutes, else it goes at once
    func navEnded(arrived: Bool) {
        if arrived, var last = shown[.nav] {
            last.nav?.arrow = "arrive"; last.nav?.metres = 0; last.nav?.thenArrow = nil; last.nav?.thenStreet = nil
            last.nav?.street = navGoal; last.nav?.progress = 1; last.nav?.leftMetres = 0; last.nav?.now = false
            end(.nav, last: last, linger: 120)
        } else {
            end(.nav)
        }
        navGoal = ""
    }

    /* ---------- a ride along (RideController) ---------- */

    /// Every second of a ride along: the line, the next stop, the stop to get off at. `trip` is the page's ride.start
    func ride(_ trip: [String: Any], _ engine: RideEngine) {
        sweep()
        guard !engine.done, let r = LiveState.Ride.make(
            line: trip["line"] as? String ?? "", colour: trip["colour"] as? String ?? "", kind: trip["kind"] as? String ?? "",
            towards: trip["towards"] as? String ?? "", names: engine.stops.map(\.name), etas: engine.stops.map(\.eta),
            next: engine.next, exit: engine.exit, every: engine.every) else { return }
        // the stop to get off at is next: the island opens with a sound, once
        var alert: (String, String)?
        if r.alert, alerted[.ride] != r.next {
            alerted[.ride] = r.next
            alert = (String(localized: "Hier aussteigen"), r.next)
        }
        let state = LiveState(ride: r)
        set(.ride, state, stale: staleDate(.ride, state), alert: alert)
    }

    /// The ride is over: after getting off (or at the terminus) its last picture stays for a minute
    func rideEnded(_ reason: String?) {
        if reason == "exit" || reason == "terminus", let last = shown[.ride] { end(.ride, last: last, linger: 60) } else { end(.ride) }
    }

    /* ---------- from the page: a pinned departure, an aircraft followed ---------- */

    func fromPage(_ m: [String: Any]) {
        let kind = LiveKind(rawValue: m["kind"] as? String ?? "")
        switch m["op"] as? String {
        case "live.start", "live.update":
            let now = Date(), start = m["op"] as? String == "live.start"
            switch kind {
            case .departure:
                guard let d = LiveState.Departure(page: m), d.ahead(at: now) != nil else { end(.departure); return }
                let s = LiveState(departure: d)
                set(.departure, s, stale: staleDate(.departure, s), mayStart: start)
            case .flight:
                guard let f = LiveState.Flight(page: m, now: now) else { return }
                if start { landed = false }
                if f.phase == "landed" {
                    // landed: the last picture stays for five minutes (ended once, though the page goes on telling)
                    if !landed, shown[.flight] != nil { landed = true; end(.flight, last: LiveState(flight: f), linger: 300) }
                } else if !landed {
                    let s = LiveState(flight: f)
                    set(.flight, s, stale: staleDate(.flight, s), mayStart: start)
                }
            default: break   // a navigation and a ride are the app's own
            }
        case "live.end":
            if kind == .departure || kind == .flight, let kind { end(kind) }
        case "live.hello":
            // the page is back in front: which activities run, and which a button of the island ended meanwhile
            sweep()
            let running = [LiveKind.departure, .flight].filter { shown[$0] != nil || Self.state($0) != nil }.map(\.rawValue)
            toPage?(["kind": "live.state", "running": running, "ended": pressedEnd.map(\.rawValue), "allowed": allowed])
            pressedEnd.removeAll()
        default: break
        }
    }

    /* ---------- the island's buttons (LiveIntents.swift) ---------- */

    func pressed(_ p: Press) async {
        switch p {
        case .endNav:
            if NavController.shared.active { NavController.shared.stop("island") } else { end(.nav) }
        case .muteNav:
            let on = NavController.shared.muted   // (muted now: the press switches the announcements on)
            NavController.shared.fromPage(["op": "nav.voice", "on": on])
            toPage?(["kind": "nav.voice", "on": on])
            if var s = shown[.nav] { s.nav?.muted = !on; set(.nav, s, stale: staleDate(.nav, s), urgent: true) }
        case .endRide:
            if RideController.shared.active { RideController.shared.end("island") } else { end(.ride) }
        case .nextDeparture:
            let d = shown[.departure]?.departure ?? Self.state(.departure)?.departure
            if let next = d?.ahead(at: Date())?.following() ?? d?.following() {
                let s = LiveState(departure: next)
                set(.departure, s, stale: staleDate(.departure, s), urgent: true)
            }
        case .endDeparture:
            end(.departure)
            pressedEnd.insert(.departure)
            toPage?(["kind": "live.ended", "which": "departure"])
        case .endFlight:
            end(.flight)
            pressedEnd.insert(.flight)
            toPage?(["kind": "live.ended", "which": "flight"])
        }
        // (the system shows the island's new state once the intent returns: what was queued goes out first)
        while pumping { try? await Task.sleep(for: .milliseconds(20)) }
    }
}
#endif
