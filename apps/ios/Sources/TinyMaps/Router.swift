#if os(iOS)
import AppCore
import Foundation

/// Where Siri, the Shortcuts app and other apps (the default navigation app's geo-navigation:// links) send the map:
/// a page of the app with a fragment the page reads at its start (site/app.js): #ziel=<lon,lat>&zn=<name> for a known
/// place, #suche=<words> for a place by its words, with &navi&los for a navigation that starts by itself, #ort= for a
/// place to look at. The page is always loaded anew (a changed fragment alone would reach no part of the page that
/// reads it), on the map it shows now, the world when none is open yet.
@MainActor
final class AppRouter {
    static let shared = AppRouter()

    /// set by the web view once it exists; until then the request waits and the web view opens it instead of the start
    var load: ((URL) -> Void)? {
        didSet { if let load, let pending { self.pending = nil; load(pending) } }
    }
    /// the path of the map open now (tinymaps://app/wien ...), read when a request comes
    var currentPath: () -> String = { "/" }
    private(set) var pending: URL?
    private var count = 0

    enum Goal {
        /// a place known by its position
        case place(lon: Double, lat: Double, name: String?)
        /// a place by its words: the page searches as if they were typed
        case words(String)
    }

    /// A navigation to a place, started by itself after three seconds (the page's start sheet counts down)
    func navigate(to goal: Goal) {
        switch goal {
        case let .place(lon, lat, name):
            var p = [("ziel", Self.coord(lon, lat))]
            if let name, !name.isEmpty { p.append(("zn", name)) }
            open(p + [("navi", ""), ("los", "")])
        case let .words(text):
            open([("suche", text), ("navi", ""), ("los", "")])
        }
    }

    /// A place to look at: its card on the map
    func show(_ goal: Goal) {
        switch goal {
        case let .place(lon, lat, name):
            var p = [("ort", Self.coord(lon, lat))]
            if let name, !name.isEmpty { p.append(("name", name)) }
            open(p)
        case let .words(text):
            open([("suche", text)])
        }
    }

    private func open(_ params: [(String, String)]) {
        count += 1
        var path = currentPath()
        // (only a map page: the legal pages and the pixel map have none of this)
        if path.isEmpty || path.hasPrefix("/impressum") || path.hasPrefix("/datenschutz") || path.hasPrefix("/legal")
            || path.hasPrefix("/privacy") || path.hasPrefix("/pixel") { path = "/" }
        var c = URLComponents()
        c.scheme = AppSchemeHandler.scheme
        c.host = AppSchemeHandler.host
        c.path = path
        // (a query of its own each time: the web view loads the page anew even when only the fragment differs)
        c.percentEncodedQuery = "go=\(count)"
        c.percentEncodedFragment = params.map { $0.1.isEmpty ? Self.encode($0.0) : "\(Self.encode($0.0))=\(Self.encode($0.1))" }
            .joined(separator: "&")
        guard let url = c.url else { return }
        if let load { load(url) } else { pending = url }
    }

    /// as the page writes its own links: longitude first, five decimals
    nonisolated static func coord(_ lon: Double, _ lat: Double) -> String {
        String(format: "%.5f,%.5f", lon, lat)
    }

    /// percent-encoding as URLSearchParams reads it back (letters, digits and -._~ stay, a space is %20)
    nonisolated static func encode(_ s: String) -> String {
        var allowed = CharacterSet.alphanumerics.intersection(CharacterSet(charactersIn: Unicode.Scalar(0)..<Unicode.Scalar(128)))
        allowed.insert(charactersIn: "-._~,")
        return s.addingPercentEncoding(withAllowedCharacters: allowed) ?? ""
    }
}
#endif
