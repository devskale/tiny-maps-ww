#if os(iOS)
import AppCore
import CryptoKit
import Foundation
import UIKit

/// Updates of the web part without the App Store (docs/apps.md, "Updates without the App Store"). Every website deploy
/// publishes /app/version.json, /app/manifest.json and its Ed25519 signature /app/manifest.sig (scripts/app_manifest.py);
/// the public key is in Info.plist (TinyMapsUpdateKey). Each time the app comes to the front (at launch too), at most
/// every 3 minutes, the app looks; a newer stamp whose signature holds and whose minNative this app meets is fetched
/// (Updater in AppCore: only the files whose content differs, each checked against its SHA-256, into Application
/// Support/web, out of the backup). It is switched on at the next launch, or when the app goes to the background with
/// no navigation or ride along running (at once when the fetch ends with the app already in the background). After a
/// switch the page must report its map ready within 30 s of time in front (a reload begun in the background waits for
/// the app to come back); else the app goes back to what it had and tries the stamp once more at the next switch, and
/// after a second failure never again.
@MainActor
final class UpdateManager {
    static let shared = UpdateManager()

    let core: Updater
    private var checking = false
    /// the app in front (scenePhase active): the trial's 30 s count only then
    private var inFront = true
    private var trialTimer: Task<Void, Never>?
    /// a page on trial has started loading and has not reported its map ready yet
    private var trialArmed = false
    /// of the trial's 30 s, the time already spent in front, and since when the clock runs
    private var trialSpent: TimeInterval = 0
    private var trialSince: Date?
    static let trialTime: TimeInterval = 30
    /// how soon after the last look the next one may come
    static let minInterval: TimeInterval = 180
    /// the view and manifest to switch the scheme handler to and reload (set by the web view)
    var apply: ((FileView, AppManifest) -> Void)?
    /// a note to the person (an update that needs a newer app)
    var note: ((String) -> Void)?

    static let nativeLevel = (Bundle.main.object(forInfoDictionaryKey: "TinyMapsNativeLevel") as? NSNumber)?.intValue ?? 1

    private init() {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("web", isDirectory: true)
        let bundle = Bundle.main.url(forResource: "Web", withExtension: nil) ?? Bundle.main.bundleURL.appendingPathComponent("Web")
        let key = (Bundle.main.object(forInfoDictionaryKey: "TinyMapsUpdateKey") as? String)
            .flatMap { Data(base64Encoded: $0) }.flatMap { try? Curve25519.Signing.PublicKey(rawRepresentation: $0) }
        // (allow cellular now that OTA deltas are compact ~1-3 MB; still respect Low Data Mode)
        let config = URLSessionConfiguration.ephemeral
        config.allowsExpensiveNetworkAccess = true
        config.allowsConstrainedNetworkAccess = false
        config.httpMaximumConnectionsPerHost = 6
        config.urlCache = nil
        // (no redirect is followed: an update's file comes from the address the signed manifest names, or not at all)
        let session = URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
        core = Updater(dir: dir, bundle: bundle, nativeLevel: Self.nativeLevel,
                       get: { url in
                           var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 60)
                           req.setValue("nenaj-maps-app/1.0 (+https://github.com/marselnenaj/tiny-maps)", forHTTPHeaderField: "User-Agent")
                           // (an answer that is not the file is in the log with what came instead: the status, a
                           // redirect, the type)
                           let (data, r): (Data, URLResponse)
                           do { (data, r) = try await session.data(for: req) } catch {
                               tmLog("tiny maps update: %@: %@", url.path, error.localizedDescription)
                               return nil
                           }
                           let http = r as? HTTPURLResponse, code = http?.statusCode ?? 0
                           if code != 200 || r.url?.path != url.path {
                               tmLog("tiny maps update: %@ answered %d from %@, %@, %d bytes%@", url.path, code, r.url?.path ?? "?",
                                     http?.value(forHTTPHeaderField: "Content-Type") ?? "?", data.count,
                                     http?.value(forHTTPHeaderField: "Location").map { ", redirect to " + $0 + " not followed" } ?? "")
                           }
                           guard code == 200 else { return nil }
                           return data
                       },
                       verify: { sig, data in key?.isValidSignature(sig, for: data) ?? false },
                       hash: { data in SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined() })
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var d = dir
        try? d.setResourceValues(values)
    }

    func launchView() -> FileView {
        let v = core.switchOn()
        // (every launch says what it serves: the update's stamp, or the bundle's)
        tmLog("tiny maps update: serving %@ (bundle %@)%@", v.stamp ?? "the bundle", core.bundleStamp, core.onTrial ? ", on trial" : "")
        return v
    }

    /// the manifest (phone/app.json) of a view
    func manifest(_ v: FileView) -> AppManifest? {
        guard let url = v.url("phone/app.json"), let data = try? Data(contentsOf: url),
              let m = try? JSONDecoder().decode(AppManifest.self, from: data),
              m.format == AppManifest.format else { return nil }
        return m
    }

    /// what a reload would break: a navigation or a ride along running
    private var busy: Bool { NavController.shared.active || RideController.shared.active }

    /// the app came to the front or went to the background (TinyMapsApp, scenePhase)
    func phase(active: Bool, background: Bool) {
        if active {
            inFront = true
            runTrialClock()
            check()
        } else {
            inFront = false
            stopTrialClock()
            if background { switchIfSafe() }
        }
    }

    /// the page started loading: an update on trial must report its map ready within 30 s in front
    func pageStarted() {
        stopTrialClock()
        trialSpent = 0
        trialArmed = core.onTrial
        runTrialClock()
    }

    func pageReady() {
        stopTrialClock()
        trialArmed = false
        guard core.onTrial else { return }
        core.confirm()
        tmLog("tiny maps update: %@ confirmed, the map was ready", core.state.active ?? "?")
    }

    private func runTrialClock() {
        guard trialArmed, inFront, trialTimer == nil else { return }
        trialSince = Date()
        let left = max(5, Self.trialTime - trialSpent)
        trialTimer = Task { [weak self] in
            try? await Task.sleep(for: .seconds(left))
            guard !Task.isCancelled, let self else { return }
            self.trialTimer = nil
            self.trialArmed = false
            let stamp = self.core.state.active ?? "?"
            guard let v = self.core.rollBack() else { return }
            tmLog("tiny maps update: rolled back from %@, the map was not ready within %.0f s in front; %@", stamp, Self.trialTime,
                  self.core.state.bad.contains(stamp) ? "the second time: never again" : "tried once more at the next switch")
            if let m = self.manifest(v) { self.apply?(v, m) }
        }
    }

    private func stopTrialClock() {
        if let since = trialSince { trialSpent += Date().timeIntervalSince(since) }
        trialSince = nil
        trialTimer?.cancel()
        trialTimer = nil
    }

    /// a fetched update switched on now, unless a navigation or a ride along runs
    func switchIfSafe() {
        guard core.hasPending else { return }
        if busy { tmLog("tiny maps update: %@ waits, a navigation or ride runs", core.state.pending ?? "?"); return }
        let v = launchView()
        if let m = manifest(v) { apply?(v, m) }
    }

    func check(force: Bool = false) {
        guard !checking else { return }
        if !force, let last = core.state.lastCheck, Date().timeIntervalSince(last) < Self.minInterval { return }
        checking = true
        let had = core.current
        // Ask iOS for background execution time so an in-flight OTA fetch finishes cleanly if the user locks/switches apps
        var bgId: UIBackgroundTaskIdentifier = .invalid
        bgId = UIApplication.shared.beginBackgroundTask(withName: "tiny-maps-ota") {
            if bgId != .invalid { UIApplication.shared.endBackgroundTask(bgId); bgId = .invalid }
        }
        Task {
            defer {
                checking = false
                if bgId != .invalid { UIApplication.shared.endBackgroundTask(bgId); bgId = .invalid }
            }
            let outcome = await core.look()
            tmLog("tiny maps update: %@ (had %@)", "\(outcome)", had)
            if case let .needsNative(_, need) = outcome, need > 0 {
                note?(String(localized: "Eine neue Version der Karte braucht ein Update der App. Bis dahin bleibt diese Version."))
            }
            // (fetched while the app went to the background: switched on there and then)
            if case .ready = outcome, !inFront { switchIfSafe() }
        }
    }
}

/// The updates' requests follow no redirect: a 3xx is the answer and fails the file (an update file is a blob the
/// asset server must hand out as it is; on 2026-12-08 it answered every .html with a 307 and an empty body, and the
/// next address is nothing the signed manifest names)
final class NoRedirects: NSObject, URLSessionTaskDelegate, Sendable {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest) async -> URLRequest? { nil }
}
#endif
