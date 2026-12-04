#if os(iOS)
import AppCore
import AudioToolbox
import AVFoundation
import CoreLocation
import UIKit

/// Riding along with the app closed (docs/apps.md, "Riding along"). The page hands over the trip and the announcements
/// it rendered with its own voice; this side says each one at the right stop over the person's music, also while the
/// page sleeps:
/// - Core Location in the background (UIBackgroundModes location, allowsBackgroundLocationUpdates, the blue indicator),
///   which keeps the app running for the ride with the permission "While Using"; with "Always" the next stops and the
///   stop to get off at are also monitored as regions, so the system wakes the app there should it have ended;
/// - the audio session is set to .playback with .duckOthers and .interruptSpokenAudioAndMixWithOthers only while an
///   announcement plays, then deactivated with .notifyOthersOnDeactivation, so the music comes back up;
/// - the page's clip, or the phone's own speech from its text when no clip came; three vibrations at the stop to get
///   off at; RideEngine (AppCore, the same rules and tests as Android) says when;
/// - while the page sleeps, the next two stops' real times from the Wiener Linien every 30 s.
@MainActor
final class RideController: NSObject, CLLocationManagerDelegate, AVAudioPlayerDelegate, AVSpeechSynthesizerDelegate {
    static let shared = RideController()

    /// messages to the page (the bridge sets it)
    var toPage: (([String: Any]) -> Void)?

    private struct Labels {
        var title = "", next = "Nächste Haltestelle: {stop}", lang = "de-AT"
        init(_ o: [String: Any]) {
            title = o["title"] as? String ?? ""
            next = o["next"] as? String ?? next
            lang = o["lang"] as? String ?? lang
        }
    }

    private final class Ride {
        let key: Double, line: String, labels: Labels, rbl: [[String]], engine: RideEngine
        var texts: [Int: String] = [:]
        var clips: [Int: URL] = [:]
        init(key: Double, line: String, labels: Labels, rbl: [[String]], engine: RideEngine) {
            self.key = key; self.line = line; self.labels = labels; self.rbl = rbl; self.engine = engine
        }
    }

    private var ride: Ride?
    private let location = CLLocationManager()
    private var fix: RideEngine.Fix?
    private var timer: Timer?
    private var lastPoll = Date.distantPast
    private var pageAsleep = false
    private var permissionAnswer = false

    private var player: AVAudioPlayer?
    private let speech = AVSpeechSynthesizer()
    private var queue: [(url: URL?, text: String, lang: String, strong: Bool)] = []
    private var speaking = false

    private let clipDir = FileManager.default.temporaryDirectory.appendingPathComponent("ride", isDirectory: true)

    override init() {
        super.init()
        location.delegate = self
        location.activityType = .otherNavigation
        location.desiredAccuracy = kCLLocationAccuracyBest
        location.distanceFilter = 10
        speech.delegate = self
        let center = NotificationCenter.default
        center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.pageAsleep = true }
        }
        center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.pageAsleep = false }
        }
    }

    /* ---------- the page's ops: ride.start, ride.clip, ride.say, ride.times, ride.exit, ride.stop, ride.hello,
       ride.permission ---------- */

    func fromPage(_ m: [String: Any]) {
        let now = Date().timeIntervalSince1970 * 1000
        switch m["op"] as? String {
        case "ride.permission":
            permissionAnswer = true
            if location.authorizationStatus == .notDetermined { location.requestWhenInUseAuthorization() } else { answerPermission() }
        case "ride.start":
            if let o = m["ride"] as? [String: Any] { start(o, now: now) }
        case "ride.clip":
            if let r = ride { clip(r, m) }
        case "ride.say":
            if let r = ride, let i = (m["i"] as? NSNumber)?.intValue { handle(r, r.engine.pageSays(i, now: now)) }
        case "ride.times":
            if let r = ride {
                let etas = (m["etas"] as? [Any] ?? []).map { ($0 as? NSNumber)?.doubleValue }
                handle(r, r.engine.times(next: (m["next"] as? NSNumber)?.intValue ?? r.engine.next, etas: etas, now: now))
            }
        case "ride.exit":
            if let r = ride {
                r.engine.exit = (m["exit"] as? NSNumber)?.intValue
                r.engine.every = m["every"] as? Bool ?? true
                watchRegions()
            }
        case "ride.stop":
            end(nil)
        case "ride.hello":
            if ride == nil { toPage?(["kind": "ride.ended"]) }
        default:
            break
        }
    }

    private func start(_ o: [String: Any], now: Double) {
        end(nil)
        let list = o["stops"] as? [[String: Any]] ?? []
        guard !list.isEmpty else { return }
        let stops = list.map {
            RideEngine.Stop(name: $0["name"] as? String ?? "", lat: ($0["lat"] as? NSNumber)?.doubleValue ?? 0,
                            lon: ($0["lon"] as? NSNumber)?.doubleValue ?? 0, eta: ($0["eta"] as? NSNumber)?.doubleValue)
        }
        let rbl = list.map { ($0["rbl"] as? [Any] ?? []).map { "\($0)" } }
        let engine = RideEngine(stops: stops, next: (o["next"] as? NSNumber)?.intValue ?? 0, exit: (o["exit"] as? NSNumber)?.intValue,
                                every: o["every"] as? Bool ?? true, now: now)
        ride = Ride(key: (o["key"] as? NSNumber)?.doubleValue ?? 0, line: o["line"] as? String ?? "",
                    labels: Labels(o["labels"] as? [String: Any] ?? [:]), rbl: rbl, engine: engine)
        try? FileManager.default.removeItem(at: clipDir)
        try? FileManager.default.createDirectory(at: clipDir, withIntermediateDirectories: true)
        startLocation()
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.tick() }
        }
        tick()
    }

    private func clip(_ r: Ride, _ m: [String: Any]) {
        guard let i = (m["i"] as? NSNumber)?.intValue, r.engine.stops.indices.contains(i) else { return }
        r.texts[i] = m["text"] as? String
        guard let wav = m["wav"] as? String, !wav.isEmpty, let data = Data(base64Encoded: wav) else { return }
        let url = clipDir.appendingPathComponent("\(i)-\(UUID().uuidString).wav")
        if (try? data.write(to: url)) != nil {
            if let old = r.clips[i] { try? FileManager.default.removeItem(at: old) }
            r.clips[i] = url
        }
    }

    private func tick() {
        guard let r = ride else { return }
        handle(r, r.engine.tick(now: Date().timeIntervalSince1970 * 1000, fix: fix))
        if ride === r, pageAsleep, Date().timeIntervalSince(lastPoll) > 30 { poll(r) }
    }

    private func handle(_ r: Ride, _ events: [RideEngine.Event]) {
        for e in events {
            guard ride === r else { return }
            switch e {
            case .announce(let i, let exit, _):
                let text = r.texts[i] ?? r.labels.next.replacingOccurrences(of: "{stop}", with: r.engine.stops[i].name) + "."
                say(url: r.clips[i], text: text, lang: r.labels.lang, strong: exit)
                toPage?(["kind": "ride.said", "i": i, "key": r.key])
            case .next:
                watchRegions()
            case .done(let reason, _):
                end(reason)
            }
        }
    }

    /// Ends the ride: by the page (reason nil) or the engine ("exit", "terminus", "timeout")
    func end(_ reason: String?) {
        guard let r = ride else { return }
        ride = nil
        timer?.invalidate()
        timer = nil
        location.stopUpdatingLocation()
        location.allowsBackgroundLocationUpdates = false
        for region in location.monitoredRegions where region.identifier.hasPrefix("ride-") { location.stopMonitoring(for: region) }
        if reason == nil { queue.removeAll(); player?.stop(); speech.stopSpeaking(at: .immediate); quiet() }
        if let reason { toPage?(["kind": "ride.ended", "key": r.key, "reason": reason]) }
        // after the first ride with announcements in the background, once: "Always" lets iOS wake the app at the stop
        if reason == "exit" || reason == "terminus", location.authorizationStatus == .authorizedWhenInUse,
           !UserDefaults.standard.bool(forKey: "askedAlways") {
            UserDefaults.standard.set(true, forKey: "askedAlways")
            location.requestAlwaysAuthorization()
        }
    }

    /* ---------- the position ---------- */

    private func startLocation() {
        switch location.authorizationStatus {
        case .authorizedAlways, .authorizedWhenInUse:
            location.allowsBackgroundLocationUpdates = true
            location.pausesLocationUpdatesAutomatically = false
            location.showsBackgroundLocationIndicator = true
            location.startUpdatingLocation()
            watchRegions()
        default:
            // without the location the ride is announced by the vehicle's times while the app is open
            break
        }
    }

    /// With "Always": the next stops and the stop to get off at as regions (iOS watches at most 20 per app)
    private func watchRegions() {
        guard let r = ride, location.authorizationStatus == .authorizedAlways,
              CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) else { return }
        for region in location.monitoredRegions where region.identifier.hasPrefix("ride-") { location.stopMonitoring(for: region) }
        let e = r.engine
        var watch = Array(e.next...min(e.next + 17, e.stops.count - 1))
        if let x = e.exit, !watch.contains(x) { watch.append(x) }
        for i in watch {
            let s = e.stops[i]
            let region = CLCircularRegion(center: CLLocationCoordinate2D(latitude: s.lat, longitude: s.lon), radius: i == e.exit ? 250 : 150,
                                          identifier: "ride-\(i)")
            region.notifyOnEntry = true
            region.notifyOnExit = true
            location.startMonitoring(for: region)
        }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        MainActor.assumeIsolated {
            if permissionAnswer, location.authorizationStatus != .notDetermined { answerPermission() }
            if ride != nil { startLocation() }
        }
    }

    private func answerPermission() {
        permissionAnswer = false
        let s = location.authorizationStatus
        toPage?(["kind": "ride.permission", "granted": s == .authorizedWhenInUse || s == .authorizedAlways])
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        MainActor.assumeIsolated {
            guard let l = locations.last(where: { $0.horizontalAccuracy >= 0 }) else { return }
            fix = RideEngine.Fix(lat: l.coordinate.latitude, lon: l.coordinate.longitude, accuracy: l.horizontalAccuracy,
                                 time: l.timestamp.timeIntervalSince1970 * 1000)
            tick()
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
        MainActor.assumeIsolated { tick() }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
        MainActor.assumeIsolated { tick() }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error) {}

    /* ---------- saying it over the music ---------- */

    private func say(url: URL?, text: String, lang: String, strong: Bool) {
        queue.append((url, text, lang, strong))
        if !speaking { playNext() }
    }

    private func playNext() {
        guard !queue.isEmpty else { quiet(); return }
        let item = queue.removeFirst()
        if !speaking {
            let session = AVAudioSession.sharedInstance()
            try? session.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
            try? session.setActive(true)
            speaking = true
        }
        if item.strong { vibrate() }
        if let url = item.url, let p = try? AVAudioPlayer(contentsOf: url) {
            p.delegate = self
            player = p
            if p.play() { return }
        }
        let u = AVSpeechUtterance(string: item.text)
        u.voice = AVSpeechSynthesisVoice(language: item.lang) ?? AVSpeechSynthesisVoice(language: String(item.lang.prefix(2)))
        speech.usesApplicationAudioSession = true
        speech.speak(u)
    }

    /// The announcement is over: the session goes, the other apps are told, the music comes back up
    private func quiet() {
        guard speaking else { return }
        speaking = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        MainActor.assumeIsolated { after() }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        MainActor.assumeIsolated { after() }
    }

    private func after() {
        // a short pause before the music comes back up, as after an announcement on board
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
            MainActor.assumeIsolated { self?.playNext() }
        }
    }

    private func vibrate() {
        for k in 0..<3 {
            DispatchQueue.main.asyncAfter(deadline: .now() + Double(k) * 0.55) {
                AudioServicesPlayAlertSound(kSystemSoundID_Vibrate)
            }
        }
    }

    /* ---------- the next stops' real times, while the page sleeps ---------- */

    private func poll(_ r: Ride) {
        lastPoll = Date()
        let e = r.engine
        guard let i = (e.next...min(e.next + 1, e.stops.count - 1)).first(where: { !r.rbl[$0].isEmpty && e.stops[$0].eta != nil }) else { return }
        var c = URLComponents(string: "https://www.wienerlinien.at/ogd_realtime/monitor")!
        c.queryItems = r.rbl[i].map { URLQueryItem(name: "stopId", value: $0) }
        guard let url = c.url else { return }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        req.setValue(Self.userAgent, forHTTPHeaderField: "User-Agent")
        let line = r.line, key = r.key
        Self.session.dataTask(with: req) { data, _, _ in
            let times = data.map { Self.departures($0, line: line) } ?? []
            Task { @MainActor in RideController.shared.realTimes(times, at: i, key: key) }
        }.resume()
    }

    private func realTimes(_ times: [Double], at i: Int, key: Double) {
        guard let r = ride, r.key == key, let eta = r.engine.stops[i].eta,
              let best = times.min(by: { abs($0 - eta) < abs($1 - eta) }), abs(best - eta) <= 5 * 60_000 else { return }
        r.engine.shift(from: i, eta: best)
    }

    nonisolated static func departures(_ data: Data, line: String) -> [Double] {
        guard let d = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let monitors = (d["data"] as? [String: Any])?["monitors"] as? [[String: Any]] else { return [] }
        let fmt = DateFormatter()
        fmt.locale = Locale(identifier: "en_US_POSIX")
        fmt.dateFormat = "yyyy-MM-dd'T'HH:mm:ss.SSSZ"
        var out: [Double] = []
        for m in monitors {
            for l in m["lines"] as? [[String: Any]] ?? [] where l["name"] as? String == line {
                for dep in (l["departures"] as? [String: Any])?["departure"] as? [[String: Any]] ?? [] {
                    let t = dep["departureTime"] as? [String: Any]
                    if let s = (t?["timeReal"] as? String) ?? (t?["timePlanned"] as? String), let date = fmt.date(from: s) {
                        out.append(date.timeIntervalSince1970 * 1000)
                    }
                }
            }
        }
        return out
    }

    // the same name towards the services as the page's /__up/ (scripts/app_bundle.py USER_AGENT)
    nonisolated static let userAgent = "nenaj-maps-app/1.0 (+https://github.com/marselnenaj/tiny-maps)"
    nonisolated static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpCookieStorage = nil
        c.urlCache = nil
        return URLSession(configuration: c)
    }()
}
#endif
