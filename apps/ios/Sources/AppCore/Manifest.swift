import Foundation

/// phone/app.json, the one file of the bundle the app reads (written by scripts/app_bundle.py; what each field means is
/// in docs/apps.md): the route table, the services /__up/ may ask and the content types.
public struct AppManifest: Decodable, Sendable {
    public struct Upstream: Decodable, Sendable {
        public let path: String
        public let hosts: [String]
        public let userAgent: String
        public let timeoutSeconds: Double
        public let maxRedirects: Int
        /// host -> the Origin the request carries: tiny maps' own relays (aircraft, trains, charging) answer only the
        /// website's pages, so the app asks them as the website (docs/apps.md, "/__up/"). Older bundles have none
        public let origins: [String: String]?
    }

    /// files the bundle leaves out and the app fetches on first use from the website, then keeps (the voice search's
    /// speech models, 30 MB a language: site/asr). Older bundles have none
    public struct Remote: Decodable, Sendable {
        public let prefix: String
        public let base: String
    }

    public let remote: Remote?
    public let format: Int
    public let stamp: String
    public let notFound: String
    public let routes: [String: String]
    public let upstream: Upstream
    public let types: [String: String]

    /// The layout this app understands. A bundle of another format is refused rather than half understood.
    public static let format = 1

    public struct WrongFormat: Error, CustomStringConvertible {
        public let found: Int
        public var description: String { "phone/app.json has format \(found), this app reads \(AppManifest.format)" }
    }

    public static func load(bundle root: URL) throws -> AppManifest {
        let data = try Data(contentsOf: root.appendingPathComponent("phone/app.json"))
        let manifest = try JSONDecoder().decode(AppManifest.self, from: data)
        guard manifest.format == AppManifest.format else { throw WrongFormat(found: manifest.format) }
        return manifest
    }

    /// The Content-Type of a file of the bundle, by its extension (every file has one of these: the build checks it)
    public func contentType(of path: String) -> String {
        let ext = path.split(separator: "/").last.flatMap { name in name.contains(".") ? name.split(separator: ".").last : nil }
        return ext.flatMap { types[String($0)] } ?? "application/octet-stream"
    }
}
