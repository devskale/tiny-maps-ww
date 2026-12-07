import Foundation

/// What the app answers a request of the page with, rule by rule as docs/apps.md ("Answering a request") has it and
/// local/phone/serve.mjs does on a desktop computer.
public enum Answer: Equatable, Sendable {
    /// a file of the bundle, by its path in the bundle; status 200, or 404 for the not-found page
    case file(path: String, status: Int)
    /// /__up/: a GET to this https address, for the page
    case upstream(URL)
    /// not in the bundle, fetched once from the website and kept (manifest.remote): the path, and where it comes from
    case remote(path: String, url: URL)
    /// refused before anything is read or asked: 403 (a host off the list), 405 (a method the app does not answer)
    case refused(status: Int, reason: String)
}

public struct Router: Sendable {
    public let manifest: AppManifest
    private let hosts: Set<String>
    private let isFile: @Sendable (String) -> Bool

    /// isFile says whether the bundle has a file (not a folder) at a path such as "c/wien.html"
    public init(manifest: AppManifest, isFile: @escaping @Sendable (String) -> Bool) {
        self.manifest = manifest
        self.hosts = Set(manifest.upstream.hosts)
        self.isFile = isFile
    }

    /// The answer to a request for an address of the app's own scheme, given as WebKit wrote it (still
    /// percent-encoded). The query and the fragment never choose a file; /__up/ passes its query on unchanged.
    public func answer(method: String, url: String) -> Answer {
        let (path, query) = Router.split(url)
        let up = manifest.upstream.path
        if path.hasPrefix(up) {
            // only GET: the layer in the page sends nothing else (Valhalla's one POST goes out as a GET)
            guard method == "GET" else { return .refused(status: 405, reason: "only GET") }
            let rest = path.dropFirst(up.count)
            let slash = rest.firstIndex(of: "/")
            let host = String(slash.map { rest[..<$0] } ?? rest)
            guard hosts.contains(host) else { return .refused(status: 403, reason: "not on the list") }
            // the rest of the path and the query go on exactly as they came: no decoding, no encoding again
            let rawPath = slash.map { String(rest[$0...]) } ?? "/"
            let address = "https://\(host)\(rawPath)" + (query.map { "?\($0)" } ?? "")
            guard let target = URL(string: address), target.host?.lowercased() == host else {
                return .refused(status: 403, reason: "not an address the app asks")
            }
            return .upstream(target)
        }
        guard method == "GET" || method == "HEAD" else { return .refused(status: 405, reason: "only GET") }
        // the pages by the route table, any other path as the file of that name, else the not-found page
        let decoded = path.removingPercentEncoding ?? ""
        let name = manifest.routes[decoded] ?? String(decoded.dropFirst())
        if Router.plain(name), isFile(name) { return .file(path: name, status: 200) }
        if let r = manifest.remote, decoded.hasPrefix(r.prefix), Router.plain(name), manifest.routes[decoded] == nil,
           let url = URL(string: r.base + "/" + name + (query.map { "?\($0)" } ?? "")) {
            return .remote(path: name, url: url)
        }
        return .file(path: manifest.notFound, status: 404)
    }

    /// The path and the query of an absolute address exactly as written, without the fragment. No URL type in
    /// between: it could decode them, tidy them up or refuse characters WebKit lets through.
    public static func split(_ url: String) -> (path: String, query: String?) {
        var rest = Substring(url)
        if let hash = rest.firstIndex(of: "#") { rest = rest[..<hash] }
        // after "scheme://", the authority ends where the path or the query begins
        if let scheme = rest.range(of: "://") {
            rest = rest[scheme.upperBound...]
            rest = rest[(rest.firstIndex { $0 == "/" || $0 == "?" } ?? rest.endIndex)...]
        }
        let mark = rest.firstIndex(of: "?")
        let path = String(mark.map { rest[..<$0] } ?? rest)
        let query = mark.map { String(rest[rest.index(after: $0)...]) }
        return (path.isEmpty ? "/" : path, query)
    }

    /// Every file of the bundle has a plain ASCII path (the build checks it), and none of its segments begins with
    /// a dot: anything else is no file of the bundle, whatever the disk holds ("..", ".git", a decoded "%2e%2e").
    static func plain(_ name: String) -> Bool {
        guard !name.isEmpty, name.utf8.allSatisfy({ c in
            (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A) || c == 0x2E || c == 0x5F || c == 0x2D || c == 0x2F
        }) else { return false }
        return !name.split(separator: "/", omittingEmptySubsequences: false).contains { $0.isEmpty || $0.hasPrefix(".") }
    }
}
