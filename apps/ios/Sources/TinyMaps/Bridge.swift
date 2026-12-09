#if os(iOS)
import CoreLocation
import UIKit
import WebKit

/// The app's side of bridge.js: the page's position requests answered from Core Location, its share and copy
/// requests by the system's share sheet and the pasteboard, its wake lock by keeping the screen on. By WebKit's rules
/// tinymaps://app is no secure context, which gives the page none of these (docs/apps.md, "No secure context").
@MainActor
final class Bridge: NSObject, WKScriptMessageHandler, CLLocationManagerDelegate {
    static let name = "tinymaps"
    weak var webView: WKWebView?
    /// the app's own sheets (Sheets.swift), asked for by the page's settings
    var onSheet: ((AppSheet) -> Void)?

    private let location = CLLocationManager()
    // the page's position requests still open (getCurrentPosition, watchPosition), by id: whether each wants the
    // precise position
    private var wanted: [Int: Bool] = [:]

    override init() {
        super.init()
        location.delegate = self
        location.activityType = .otherNavigation
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        // only the app's own pages, never a frame inside them. The page's address counts as well as its origin: should
        // WebKit spell the origin of a scheme of the app's own differently, the location button would otherwise wait
        // for an answer that never comes (the main frame shows nothing but the app's pages: see MapView.swift)
        let origin = message.frameInfo.securityOrigin
        let own = (origin.protocol == AppSchemeHandler.scheme && origin.host == AppSchemeHandler.host)
            || (message.frameInfo.request.url.map(AppSchemeHandler.isApp) ?? false)
        guard message.frameInfo.isMainFrame, own, let body = message.body as? [String: Any], let op = body["op"] as? String else { return }
        let id = (body["id"] as? NSNumber)?.intValue ?? 0
        switch op {
        case "geo.start":
            wanted[id] = (body["high"] as? Bool) ?? false
            locate(fresh: true)
        case "geo.stop":
            if wanted.removeValue(forKey: id) != nil { locate(fresh: false) }
        case "share":
            ShareAnchor.take(body["at"])
            share(id: id, url: body["url"] as? String ?? "", text: body["text"] as? String ?? "", files: body["files"] as? [[String: Any]] ?? [])
        case "anchor":
            ShareAnchor.take(body["at"])
        case "copy":
            UIPasteboard.general.string = body["text"] as? String ?? ""
            answer(["kind": "done", "id": id, "ok": true])
        case "awake":
            UIApplication.shared.isIdleTimerDisabled = (body["on"] as? Bool) ?? false
        case "app.sheet":
            if let which = AppSheet(rawValue: body["which"] as? String ?? "") { onSheet?(which) }
        case "voice.kind":
            VoiceChoice.system = (body["kind"] as? String) == "system"
        case "log":
            tmLog("tiny maps page %@: %@", body["level"] as? String ?? "", body["text"] as? String ?? "")
        case "page.ready":
            // the map is up (an update on trial is confirmed by this)
            UpdateManager.shared.pageReady()
        case "favs":
            // the saved places of the map, for Siri (Intents.swift)
            Places.update(body["list"])
        case let m where m.hasPrefix("speech."):
            // Apple's speech recognition for the voice search (SpeechController)
            if #available(iOS 26, *) { SpeechController.shared.fromPage(body) } else if op == "speech.check" {
                answer(["kind": "speech.status", "ok": false])
            }
        case let m where m.hasPrefix("mic."):
            // the voice search's microphone (MicController)
            MicController.shared.fromPage(body)
        case let nav where nav.hasPrefix("nav."):
            // navigation that goes on with the screen locked (NavController)
            NavController.shared.fromPage(body)
        case let live where live.hasPrefix("live."):
            // a pinned departure and an aircraft followed in the Dynamic Island (LiveController)
            LiveController.shared.fromPage(body)
        case let ride where ride.hasPrefix("ride."):
            // riding along with the app closed (RideController, docs/apps.md "Riding along")
            RideController.shared.fromPage(body)
        default:
            break
        }
    }

    /// A new page took the web view's place (or its process ended): whatever the old one asked for ends with it
    func pageGone() {
        MicController.shared.stop()
        wanted.removeAll()
        location.stopUpdatingLocation()
        UIApplication.shared.isIdleTimerDisabled = false
    }

    /* ---------- the position ---------- */

    /// Starts, tunes or stops Core Location for the requests open now. The permission is asked for at the first
    /// request, not when the app starts: the page asks only when the location button or navigation is pressed.
    private func locate(fresh: Bool) {
        guard !wanted.isEmpty else {
            location.stopUpdatingLocation()
            return
        }
        switch location.authorizationStatus {
        case .notDetermined:
            // the answer comes to locationManagerDidChangeAuthorization
            location.requestWhenInUseAuthorization()
        case .denied, .restricted:
            fail(code: 1)
        default:
            answer(["kind": "geo.granted", "ids": Array(wanted.keys)])
            location.desiredAccuracy = wanted.values.contains(true) ? kCLLocationAccuracyBest : kCLLocationAccuracyHundredMeters
            // a new request gets a position soon: Core Location starts over and hands one over at once
            if fresh { location.stopUpdatingLocation() }
            location.startUpdatingLocation()
        }
    }

    private func fail(code: Int) {
        let ids = Array(wanted.keys)
        // without permission every request ends; a position that is not there yet leaves the watches waiting
        if code == 1 {
            wanted.removeAll()
            location.stopUpdatingLocation()
        }
        answer(["kind": "geo.error", "ids": ids, "code": code])
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        // Core Location calls its delegate on the thread that made the manager: the main thread here
        MainActor.assumeIsolated {
            if location.authorizationStatus != .notDetermined, !wanted.isEmpty { locate(fresh: true) }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        MainActor.assumeIsolated {
            guard let fix = locations.last(where: { $0.horizontalAccuracy >= 0 }), !wanted.isEmpty else { return }
            let valid = { (value: Double, ok: Bool) -> Any in ok ? value : NSNull() }
            answer(["kind": "geo.position", "position": [
                "latitude": fix.coordinate.latitude, "longitude": fix.coordinate.longitude, "accuracy": fix.horizontalAccuracy,
                "altitude": valid(fix.altitude, fix.verticalAccuracy > 0), "altitudeAccuracy": valid(fix.verticalAccuracy, fix.verticalAccuracy > 0),
                // Core Location says -1 for a direction or speed it does not know; the page wants null then
                "heading": valid(fix.course, fix.course >= 0), "speed": valid(fix.speed, fix.speed >= 0),
                "timestamp": (fix.timestamp.timeIntervalSince1970 * 1000).rounded(),
            ] as [String: Any]])
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error) {
        let code = (error as? CLError)?.code
        MainActor.assumeIsolated {
            // "not known yet": Core Location keeps trying, and the page's own time limit decides
            if code == .locationUnknown || wanted.isEmpty { return }
            fail(code: code == .denied ? 1 : 2)
        }
    }

    /* ---------- the share sheet ---------- */

    private func share(id: Int, url: String, text: String, files: [[String: Any]]) {
        // files from the page (the photo mode's picture, the favourites' file): written to a folder of their own,
        // shared as files with their names (capped at 8 files / 25 MB total and cleaned up after sharing)
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("share-\(UUID().uuidString)", isDirectory: true)
        var fileURLs: [URL] = []
        var totalBytes = 0
        for f in files.prefix(8) {
            guard let b64 = f["data"] as? String, b64.count <= 34 * 1024 * 1024, let data = Data(base64Encoded: b64) else { continue }
            guard totalBytes + data.count <= 25 * 1024 * 1024 else { continue }
            let raw = ((f["name"] as? String ?? "file") as NSString).lastPathComponent
                .replacingOccurrences(of: "/", with: "-")
                .replacingOccurrences(of: ":", with: "-")
                .replacingOccurrences(of: "\0", with: "")
                .trimmingCharacters(in: CharacterSet(charactersIn: ". "))
            let name = raw.isEmpty ? "tiny-maps" : String(raw.prefix(120))
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let u = folder.appendingPathComponent(name)
            if (try? data.write(to: u)) != nil {
                fileURLs.append(u)
                totalBytes += data.count
            }
        }
        // Only http/https URLs may be handed to the share sheet (never file:// or arbitrary schemes)
        let safeURL = URL(string: url).flatMap { u -> URL? in
            guard let scheme = u.scheme?.lowercased(), scheme == "http" || scheme == "https" else { return nil }
            return u
        }
        // (with files the page's link and text are left out: the file is what is shared, as on the website)
        let items: [Any] = fileURLs.isEmpty ? (safeURL.map { [$0] } ?? []) + (text.isEmpty ? [] : [text]) : fileURLs
        guard let webView, !items.isEmpty, var top = webView.window?.rootViewController else {
            if !fileURLs.isEmpty { try? FileManager.default.removeItem(at: folder) }
            answer(["kind": "done", "id": id, "ok": false])
            return
        }
        while let shown = top.presentedViewController { top = shown }
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        ShareAnchor.place(sheet, in: webView)
        sheet.completionWithItemsHandler = { [weak self] _, completed, _, _ in
            if !fileURLs.isEmpty { try? FileManager.default.removeItem(at: folder) }
            MainActor.assumeIsolated { self?.answer(["kind": "done", "id": id, "ok": completed]) }
        }
        top.present(sheet, animated: true)
    }

    /// A message of the app's own to the page (riding along), a "tinymaps" event there
    func send(_ message: [String: Any]) { answer(message) }

    /// One message to bridge.js in the page
    private func answer(_ message: [String: Any]) {
        webView?.callAsyncJavaScript("window.__tinymaps?.answer(m)", arguments: ["m": message], in: nil, in: .page, completionHandler: nil)
    }
}

/// Where a share sheet comes from on an iPad (a popover there): the button the finger last pressed, as the page
/// reported it (CSS pixels are the web view's points, the page never zooms), else the middle of the map
@MainActor
enum ShareAnchor {
    private static var rect: CGRect?
    static func take(_ value: Any?) {
        guard let r = value as? [String: Any], let x = r["x"] as? Double, let y = r["y"] as? Double,
              let w = r["w"] as? Double, let h = r["h"] as? Double, w >= 0, h >= 0 else { return }
        rect = CGRect(x: x, y: y, width: max(w, 1), height: max(h, 1))
    }
    static func place(_ sheet: UIViewController, in view: UIView) {
        guard let popover = sheet.popoverPresentationController else { return }
        popover.sourceView = view
        if let r = rect, view.bounds.intersects(r) {
            popover.sourceRect = r
        } else {
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            popover.permittedArrowDirections = []
        }
    }
}

/// WKUserContentController keeps its message handlers for as long as it lives: this one holds the bridge weakly, so
/// the web view and the bridge can go
@MainActor
final class WeakHandler: NSObject, WKScriptMessageHandler {
    private weak var target: (any WKScriptMessageHandler)?

    init(_ target: any WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}
#endif
