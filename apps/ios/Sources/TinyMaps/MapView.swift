#if os(iOS)
import AppCore
import Observation
import SwiftUI
import WebKit

/// What the SwiftUI side follows of the page: the world's night sky wants a light status bar, the maps of Austria a
/// dark one
@MainActor @Observable
final class PageState {
    var night = false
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
final class WebCoordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
    /// the world, as maps.nenaj.at opens, over the phone's own country (see the country script below)
    static let start = URL(string: "tinymaps://app/")!
    /// the sea around Austria (the page's own background): what shows before the first picture instead of white
    static let sea = UIColor(red: 46 / 255, green: 145 / 255, blue: 176 / 255, alpha: 1)

    let webView: WKWebView
    private let page: PageState
    private let files: AppSchemeHandler
    private let bridge = Bridge()
    private var watch: NSKeyValueObservation?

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
        case "maps.nenaj.at": app.percentEncodedPath = Self.sharedPage(c.percentEncodedPath)
        case "world.nenaj.at": app.percentEncodedPath = "/"
        default: return
        }
        app.percentEncodedQuery = c.percentEncodedQuery
        app.percentEncodedFragment = c.percentEncodedFragment
        if let u = app.url { webView.load(URLRequest(url: u)) }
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
            }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        followPage()
    }

    /* ---------- what stays in the app, what goes to Safari ---------- */

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if AppSchemeHandler.isApp(url) {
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
            if AppSchemeHandler.isApp(url) { webView.load(action.request) } else { leave(url) }
        }
        return nil
    }

    /// Other sites (OpenStreetMap, the services' pages, nenaj.at) open in Safari, mail and phone links in their apps
    private func leave(_ url: URL) {
        guard ["http", "https", "mailto", "tel"].contains(url.scheme?.lowercased() ?? "") else { return }
        UIApplication.shared.open(url)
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
#endif
