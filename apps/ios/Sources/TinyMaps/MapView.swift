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
    /// Austria, as maps.nenaj.at opens; the page flies into the cities and moves on to /welt by itself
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
        do {
            files = AppSchemeHandler(root: root, manifest: try AppManifest.load(bundle: root))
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
        // riding along: the ride's messages to this page (the ride itself outlives the page)
        RideController.shared.toPage = { [weak bridge] in bridge?.send($0) }
        watch = webView.observe(\.url, options: [.initial, .new]) { [weak self] _, _ in
            MainActor.assumeIsolated { self?.followPage() }
        }
        webView.load(URLRequest(url: Self.start))
    }

    /// A link to the website (a universal link, once the site carries apple-app-site-association): the same view in
    /// the app, maps.nenaj.at/<path> as tinymaps://app/<path>, world.nenaj.at as tinymaps://app/welt
    func open(_ url: URL) {
        guard url.scheme == "https", let c = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
        var app = URLComponents()
        app.scheme = AppSchemeHandler.scheme
        app.host = AppSchemeHandler.host
        switch c.host {
        case "maps.nenaj.at": app.percentEncodedPath = c.percentEncodedPath.isEmpty ? "/" : c.percentEncodedPath
        case "world.nenaj.at": app.percentEncodedPath = "/welt"
        default: return
        }
        app.percentEncodedQuery = c.percentEncodedQuery
        app.percentEncodedFragment = c.percentEncodedFragment
        if let u = app.url { webView.load(URLRequest(url: u)) }
    }

    private func followPage() {
        let night = webView.url?.path.hasPrefix("/welt") ?? false
        if page.night != night { page.night = night }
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
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // iOS ends the page's process when memory runs short (a 3D map left in the background): the map comes back
        // where it was instead of a white screen
        bridge.pageGone()
        if webView.url != nil { webView.reload() } else { webView.load(URLRequest(url: Self.start)) }
    }
}
#endif
