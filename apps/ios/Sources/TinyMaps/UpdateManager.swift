#if os(iOS)
import AppCore
import CryptoKit
import Foundation

/// Updates of the web part without the App Store (docs/apps.md, "Updates without the App Store"). Every website deploy
/// publishes /app/version.json, /app/manifest.json and its Ed25519 signature /app/manifest.sig (scripts/app_manifest.py);
/// the public key is in Info.plist (TinyMapsUpdateKey). At launch and at most every 6 h while in front the app looks; a
/// newer stamp whose signature holds and whose minNative this app meets is fetched (Updater in AppCore: only the files
/// whose content differs, each checked against its SHA-256, into Application Support/web, out of the backup). It is
/// switched on at the next launch, or when the app goes to the background with no navigation or ride along running.
/// After a switch the page must report its map ready within 30 s; else the app goes back to what it had and never
/// takes that stamp again.
@MainActor
final class UpdateManager {
    static let shared = UpdateManager()

    let core: Updater
    private var checking = false
    private var trialTimer: Task<Void, Never>?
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
        // (updates only over Wi-Fi or a network without a data cap: an update with new pages is several MB)
        let config = URLSessionConfiguration.ephemeral
        config.allowsExpensiveNetworkAccess = false
        config.allowsConstrainedNetworkAccess = false
        config.urlCache = nil
        let session = URLSession(configuration: config)
        core = Updater(dir: dir, bundle: bundle, nativeLevel: Self.nativeLevel,
                       get: { url in
                           var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 60)
                           req.setValue("nenaj-maps-app/1.0 (+https://github.com/marselnenaj/tiny-maps)", forHTTPHeaderField: "User-Agent")
                           guard let (data, r) = try? await session.data(for: req), (r as? HTTPURLResponse)?.statusCode == 200 else { return nil }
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
        if let s = v.stamp { tmLog("tiny maps update: web part %@%@", s, core.onTrial ? " (on trial)" : "") }
        return v
    }

    /// the manifest (phone/app.json) of a view
    func manifest(_ v: FileView) -> AppManifest? {
        guard let url = v.url("phone/app.json"), let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(AppManifest.self, from: data)
    }

    /// the page started loading: an update on trial must report its map ready within 30 s
    func pageStarted() {
        trialTimer?.cancel()
        guard core.onTrial else { return }
        trialTimer = Task { [weak self] in
            try? await Task.sleep(for: .seconds(30))
            guard !Task.isCancelled, let self, let v = self.core.rollBack() else { return }
            tmLog("tiny maps update: rolled back, the map was not ready within 30 s")
            if let m = self.manifest(v) { self.apply?(v, m) }
        }
    }

    func pageReady() {
        trialTimer?.cancel()
        guard core.onTrial else { return }
        core.confirm()
        tmLog("tiny maps update: confirmed")
    }

    func switchIfSafe(busy: Bool) {
        guard core.hasPending, !busy else { return }
        let v = launchView()
        if let m = manifest(v) { apply?(v, m) }
    }

    func check(force: Bool = false) {
        guard !checking else { return }
        if !force, let last = core.state.lastCheck, Date().timeIntervalSince(last) < 6 * 3600 { return }
        checking = true
        Task {
            let outcome = await core.look()
            checking = false
            tmLog("tiny maps update: %@", "\(outcome)")
            if case let .needsNative(_, need) = outcome, need > 0 {
                note?(String(localized: "Eine neue Version der Karte braucht ein Update der App. Bis dahin bleibt diese Version."))
            }
        }
    }
}
#endif
