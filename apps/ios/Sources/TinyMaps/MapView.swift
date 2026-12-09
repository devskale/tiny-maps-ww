#if os(iOS)
import AppCore
import Observation
import ObjectiveC
import SwiftUI
import WebKit

/// What the SwiftUI side follows of the page: the world's night sky wants a light status bar, the maps of Austria a
/// dark one
@MainActor @Observable
final class PageState {
    var night = false
    /// the page's own colour (its theme-color) behind the status bar, as iOS draws it for the website's home-screen app
    var bar = Color(red: 46 / 255, green: 145 / 255, blue: 176 / 255)
    /// a link to the website opened in the app (onOpenURL), shown by the web view once
    var link: URL?
    /// one of the app's own sheets (Sheets.swift)
    var sheet: AppSheet?
}

/// The one web view of the app, edge to edge
struct MapView: UIViewRepresentable {
    let page: PageState

    func makeCoordinator() -> WebCoordinator { WebCoordinator(page: page) }
    func makeUIView(context: Context) -> WKWebView { context.coordinator.webView }
    func updateUIView(_ webView: WKWebView, context: Context) {
        guard let url = page.link else { return }
        context.coordinator.open(url)
        DispatchQueue.main.async { page.link = nil }
    }
}

@MainActor
final class WebCoordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    /// the world, as maps.nenaj.at opens, over the phone's own country (see the country script below)
    static let start = URL(string: "tinymaps://app/")!
    /// the sea around Austria (the page's own background): what shows before the first picture instead of white
    static let sea = UIColor(red: 46 / 255, green: 145 / 255, blue: 176 / 255, alpha: 1)

    let webView: WKWebView
    private let page: PageState
    private let files: AppSchemeHandler
    private let bridge = Bridge()
    private var watch: NSKeyValueObservation?
    private var offsetWatch: NSKeyValueObservation?
    private var keyboardWatch: [NSObjectProtocol] = []
    private var keyboardHeight = -1

    private func keyboard(_ frame: CGRect?) {
        var h = 0
        if let frame, let window = webView.window, !frame.isEmpty {
            let mine = webView.convert(webView.bounds, to: window)
            h = max(0, Int((mine.maxY - frame.minY).rounded()))
        }
        guard h != keyboardHeight else { return }
        keyboardHeight = h
        // (one line per change in the phone's log: what the page is told and what it was measured from)
        if let frame, let window = webView.window {
            let mine = webView.convert(webView.bounds, to: window), s = webView.safeAreaInsets
            tmLog("tiny maps keyboard: h %d, keyboard %@, web view %@, window %@, safe area top %.0f bottom %.0f", h,
                  NSCoder.string(for: frame), NSCoder.string(for: mine), NSCoder.string(for: window.bounds), s.top, s.bottom)
        } else {
            tmLog("tiny maps keyboard: h %d (hidden)", h)
        }
        bridge.send(["kind": "keyboard", "h": h])
        AccessoryFree.apply(to: webView)
    }

    init(page: PageState) {
        self.page = page
        // the bundle (scripts/app_bundle.py) is the folder Web in the app; without it there is no map to show
        guard let root = Bundle.main.url(forResource: "Web", withExtension: nil) else {
            fatalError("tiny maps: the folder Web is not in the app. Build it with scripts/app_bundle.py (docs/apps.md)")
        }
        let manifest: AppManifest
        // the web part: an update fetched over the air when there is one (UpdateManager), else the bundle's
        let updates = UpdateManager.shared
        var view = updates.launchView()
        do {
            let bundled = try AppManifest.load(bundle: root)
            if let m = updates.manifest(view) { manifest = m } else { view = FileView(bundle: root); manifest = bundled }
            files = AppSchemeHandler(view: view, manifest: manifest)
        } catch {
            fatalError("tiny maps: Web/phone/app.json: \(error)")
        }
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(files, forURLScheme: AppSchemeHandler.scheme)
        // the page keeps its settings (language, layers, sounds) in localStorage, on the device between launches
        config.websiteDataStore = .default()
        // sounds and spoken directions play inside the page, also when the navigation speaks without a tap
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // bridge.js before the page's own scripts, in every page of the app (docs/apps.md, "iOS")
        if let url = Bundle.module.url(forResource: "bridge", withExtension: "js"), let source = try? String(contentsOf: url, encoding: .utf8) {
            config.userContentController.addUserScript(WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        config.userContentController.add(WeakHandler(bridge), name: Bridge.name)
        // the country the world map opens over: online the Worker names the visitor's country on the page
        // (data-country), here the phone's region does, before the page's own scripts read it
        // the EU, where tiny maps may be the default navigation app: the page's settings offer it there
        let eu: Set<String> = ["AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU",
                               "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE"]
        if eu.contains(Locale.current.region?.identifier ?? "") {
            config.userContentController.addUserScript(WKUserScript(source: "document.documentElement.dataset.eu = '1';",
                                                                    injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        if let cc = Locale.current.region?.identifier, cc.count == 2, cc.allSatisfy({ $0.isASCII && $0.isUppercase }) {
            config.userContentController.addUserScript(WKUserScript(
                source: "if (location.pathname === '/' || location.pathname === '/index.html') document.documentElement.dataset.country = '\(cc)';",
                injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }

        webView = WKWebView(frame: .zero, configuration: config)
        // edge to edge: the page lays itself out under the status bar and the home indicator (viewport-fit=cover and
        // env(safe-area-inset-*)), so the scroll view must not add insets of its own
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        // the page never moves as a whole, and a swipe on the map is the map's
        webView.scrollView.bounces = false
        #if DEBUG
        // development builds only: Safari's Web Inspector and Tomacco's web_eval may look into the page
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif
        // The page is one screen that never scrolls or zooms as a whole (the map pans and zooms itself, its lists
        // scroll inside): the web view's own scrolling and zooming are off, so a focused field does not shove the
        // page up or zoom in. The keyboard then only shrinks the visual viewport, which the page measures (--kb in
        // app.js) to stand its sheets on the keyboard, as on the home-screen app
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.minimumZoomScale = 1
        webView.scrollView.maximumZoomScale = 1
        webView.scrollView.pinchGestureRecognizer?.isEnabled = false
        webView.allowsBackForwardNavigationGestures = false
        webView.allowsLinkPreview = false
        webView.isOpaque = false
        webView.backgroundColor = Self.sea
        webView.scrollView.backgroundColor = Self.sea
        #if DEBUG
        // Safari's Web Inspector on a Mac can look into a development build
        webView.isInspectable = true
        #endif
        super.init()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        bridge.webView = webView
        bridge.onSheet = { [weak page] in page?.sheet = $0 }
        // riding along: the ride's messages to this page (the ride itself outlives the page)
        RideController.shared.toPage = { [weak bridge] in bridge?.send($0) }
        // navigating: the app's announcements and its new routes to this page (the navigation outlives the page)
        NavController.shared.toPage = { [weak bridge] in bridge?.send($0) }
        LiveController.shared.toPage = { [weak bridge] in bridge?.send($0) }
        MicController.shared.toPage = { [weak bridge] in bridge?.send($0) }
        if #available(iOS 26, *) {
            SpeechController.shared.toPage = { [weak bridge] in bridge?.send($0) }
            SpeechController.shared.showSheet = { [weak page] in page?.sheet = $0 }
        }
        NavController.shared.userAgent = manifest.upstream.userAgent
        watch = webView.observe(\.url, options: [.initial, .new]) { [weak self] _, _ in
            MainActor.assumeIsolated { self?.followPage() }
        }
        // The keyboard: its height over the web view goes to the page at once, as --kb (bridge.js), where the planner
        // and the search stand on top of it; WebKit's own measure (the visual viewport) stays the full screen in an app
        // whose view the keyboard does not shrink. And no bar of arrows and "Done" above it: the keyboard's search key
        // is enough, as in Maps
        for name in [UIResponder.keyboardWillChangeFrameNotification, UIResponder.keyboardWillHideNotification] {
            keyboardWatch.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] note in
                let hide = note.name == UIResponder.keyboardWillHideNotification
                let end = (note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue ?? .zero
                MainActor.assumeIsolated { self?.keyboard(hide ? nil : end) }
            })
        }
        AccessoryFree.apply(to: webView)
        // (WebKit still scrolls its view to show a focused field even with scrolling off: back to the top at once)
        offsetWatch = webView.scrollView.observe(\.contentOffset, options: [.new]) { sv, _ in
            MainActor.assumeIsolated { if sv.contentOffset != .zero { sv.contentOffset = .zero } }
        }
        // Siri, the Shortcuts app and other apps open the map through the router (Router.swift); a request that came
        // before this web view existed (the app started for it) is opened instead of the start page
        let router = AppRouter.shared
        router.currentPath = { [weak webView] in
            guard let url = webView?.url, AppSchemeHandler.isApp(url) else { return "/" }
            return url.path.isEmpty ? "/" : url.path
        }
        if router.pending == nil { webView.load(URLRequest(url: Self.start)) }
        router.load = { [weak webView] url in webView?.load(URLRequest(url: url)) }
        // an update switched on or rolled back: the files change, the page loads again where it was
        updates.apply = { [weak self] v, m in
            guard let self else { return }
            self.files.setView(v, manifest: m)
            self.webView.reload()
        }
        updates.note = { [weak self] text in self?.notice(text) }
        // (the look for an update: each time the app comes to the front, TinyMapsApp; this one in case the first
        // active phase came before this view)
        Task { try? await Task.sleep(for: .seconds(10)); updates.check() }
    }

    /// a short native note (an update that needs a newer app)
    private func notice(_ text: String) {
        guard var top = webView.window?.rootViewController else { return }
        while let shown = top.presentedViewController { top = shown }
        let alert = UIAlertController(title: String(localized: "App-Update nötig"), message: text, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        top.present(alert, animated: true)
    }

    /// A link to the website (a universal link, once the site carries apple-app-site-association): the same view in
    /// the app, maps.nenaj.at/<path> as tinymaps://app/<path>, world.nenaj.at as the world (tinymaps://app/). A
    /// geo-navigation:// link (tiny maps as the default navigation app): a navigation to its destination, or the place
    func open(_ url: URL) {
        if let geo = GeoNavigation.parse(url) {
            follow(geo)
            return
        }
        guard url.scheme == "https", let c = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
        var app = URLComponents()
        app.scheme = AppSchemeHandler.scheme
        app.host = AppSchemeHandler.host
        switch c.host {
        case "maps.nenaj.at":
            let p = Self.sharedPage(c.percentEncodedPath)
            app.percentEncodedPath = Self.isInternalPath(p) ? "/" : p
        case "world.nenaj.at": app.percentEncodedPath = "/"
        default: return
        }
        app.percentEncodedQuery = c.percentEncodedQuery
        app.percentEncodedFragment = c.percentEncodedFragment
        if let u = app.url { webView.load(URLRequest(url: u)) }
    }

    /// Internal app endpoints (/__up/, /asr/, /phone/) must never be navigated to as web pages
    static func isInternalPath(_ path: String) -> Bool {
        path == "/__up" || path.hasPrefix("/__up/") ||
            path == "/asr" || path.hasPrefix("/asr/") ||
            path == "/phone" || path.hasPrefix("/phone/")
    }

    /// a shared link /s/<page>?s=... (docs/link-previews.md): the page it names, as the website sends a browser on (its
    /// hash opens the shared place; the query only carries the link preview)
    static func sharedPage(_ path: String) -> String {
        guard path.hasPrefix("/s/") else { return path.isEmpty ? "/" : path }
        let page = String(path.dropFirst(3))
        guard !page.isEmpty, page.count <= 40, page.allSatisfy({ $0.isASCII && ($0.isLowercase || $0.isNumber || $0 == "-") }) else { return "/" }
        return page == "welt" ? "/" : "/" + page
    }

    /// Another app asked for a route or a place. The route starts at the person's own position (a source another app
    /// names is not taken: the navigation follows where the phone is); stops on the way are not taken yet
    private func follow(_ geo: GeoRequest) {
        func goal(_ p: GeoPlace) -> AppRouter.Goal {
            switch p {
            case let .coordinate(lat, lon): .place(lon: lon, lat: lat, name: nil)
            case let .words(w): .words(w)
            }
        }
        switch geo {
        case let .directions(destination, _, _): AppRouter.shared.navigate(to: goal(destination))
        case let .place(p): AppRouter.shared.show(goal(p))
        }
    }

    /// The status bar over the page: light over a dark page (the world's night sky), dark over the maps of Austria.
    /// The page's own theme-color says which (scripts/pages.py writes it per page)
    private func followPage() {
        webView.evaluateJavaScript("document.querySelector('meta[name=theme-color]')?.content || ''") { [weak self] value, _ in
            MainActor.assumeIsolated {
                guard let self, let hex = (value as? String)?.trimmingCharacters(in: CharacterSet(charactersIn: "# ")), hex.count == 6,
                      let n = Int(hex, radix: 16) else { return }
                let r = Double((n >> 16) & 255), g = Double((n >> 8) & 255), b = Double(n & 255)
                let night = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.25
                if self.page.night != night { self.page.night = night }
                self.page.bar = Color(red: r / 255, green: g / 255, blue: b / 255)
            }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        followPage()
    }

    /* ---------- what stays in the app, what goes to Safari ---------- */

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        // a download of the page's own (a file it made, <a download>, a blob: address): kept and offered in the share
        // sheet, as Safari offers it in Downloads
        if action.shouldPerformDownload { return .download }
        guard let url = action.request.url else { return .cancel }
        if AppSchemeHandler.isApp(url) {
            if Self.isInternalPath(url.path) { return .cancel }
            // a page of the app that would open in a new window opens in this one
            if action.targetFrame == nil {
                webView.load(action.request)
                return .cancel
            }
            return .allow
        }
        if url.scheme?.lowercased() == "about", action.targetFrame != nil { return .allow }
        leave(url)
        return .cancel
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
                 windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if AppSchemeHandler.isApp(url) {
                if !Self.isInternalPath(url.path) { webView.load(action.request) }
            } else { leave(url) }
        }
        return nil
    }

    /// Other sites (OpenStreetMap, the services' pages, nenaj.at) open in Safari, mail and phone links in their apps
    private func leave(_ url: URL) {
        guard ["http", "https", "mailto", "tel"].contains(url.scheme?.lowercased() ?? "") else { return }
        UIApplication.shared.open(url)
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        response.canShowMIMEType ? .allow : .download
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    private var downloads: [ObjectIdentifier: URL] = [:]

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("download-\(UUID().uuidString)", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let base = (suggestedFilename as NSString).lastPathComponent
            .replacingOccurrences(of: "/", with: "-")
            .replacingOccurrences(of: ":", with: "-")
            .replacingOccurrences(of: "\0", with: "")
            .trimmingCharacters(in: CharacterSet(charactersIn: ". "))
        let name = base.isEmpty ? "tiny-maps" : String(base.prefix(120))
        let url = folder.appendingPathComponent(name)
        downloads[ObjectIdentifier(download)] = url
        return url
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let url = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let folder = url.deletingLastPathComponent()
        guard var top = webView.window?.rootViewController else {
            try? FileManager.default.removeItem(at: folder)
            return
        }
        while let shown = top.presentedViewController { top = shown }
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        ShareAnchor.place(sheet, in: webView)
        sheet.completionWithItemsHandler = { _, _, _, _ in
            try? FileManager.default.removeItem(at: folder)
        }
        top.present(sheet, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: any Error, resumeData: Data?) {
        if let url = downloads.removeValue(forKey: ObjectIdentifier(download)) {
            try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
        }
        tmLog("tiny maps download failed: %@", "\(error)")
    }

    /* ---------- the page's life ---------- */

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        bridge.pageGone()
        UpdateManager.shared.pageStarted()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // iOS ends the page's process when memory runs short (a 3D map left in the background): the map comes back
        // where it was instead of a white screen
        bridge.pageGone()
        if webView.url != nil { webView.reload() } else { webView.load(URLRequest(url: Self.start)) }
    }
}

/// WebKit puts a bar with arrows and "Done" over the keyboard of a web page's field (its content view's
/// inputAccessoryView). The content view gets a subclass of its own class once, whose inputAccessoryView is nil
@MainActor
enum AccessoryFree {
    static func apply(to webView: WKWebView) {
        guard let content = webView.scrollView.subviews.first(where: { String(describing: type(of: $0)).hasPrefix("WKContent") }) else { return }
        guard let base: AnyClass = object_getClass(content) else { return }
        let name = "\(NSStringFromClass(base))_TinyMapsNoAccessory"
        if NSStringFromClass(base) == name { return }
        var sub: AnyClass? = NSClassFromString(name)
        if sub == nil, let made = objc_allocateClassPair(base, name, 0) {
            let selector = #selector(getter: UIResponder.inputAccessoryView)
            let none: @convention(block) (AnyObject) -> UIView? = { _ in nil }
            if let method = class_getInstanceMethod(UIView.self, selector) {
                class_addMethod(made, selector, imp_implementationWithBlock(none), method_getTypeEncoding(method))
            }
            objc_registerClassPair(made)
            sub = made
        }
        if let sub { object_setClass(content, sub) }
    }
}
#endif
