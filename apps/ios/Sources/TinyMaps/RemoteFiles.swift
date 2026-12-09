#if os(iOS)
import CryptoKit
import Foundation

/// Files the bundle leaves out (manifest.remote): the voice search's speech models, about 30 MB per language. The page
/// asks for them as for any file of the app (/asr/<lang>/<file>, after its own question with the size); the first time
/// the app fetches them from the website (static files, no Worker request) and keeps them in Application Support, so
/// the voice search works offline afterwards. Each model file is checked against the SHA-256 that /asr/manifest.json
/// names, fetched anew when there is a network, the kept one otherwise; a file that does not match is not served.
actor RemoteFiles {
    static let shared = RemoteFiles()

    private let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("remote", isDirectory: true)
    private let session: URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.urlCache = nil
        return URLSession(configuration: cfg, delegate: NoRedirects(), delegateQueue: nil)
    }()
    private var running: [String: Task<URL?, Never>] = [:]
    private var checked: [String: String] = [:]      // path -> sha256 of the kept file, this session
    private var manifest: [String: String]?           // "asr/de/encoder.onnx" -> sha256

    /// The kept file for a path such as "asr/de/encoder.onnx", fetched first if needed; nil when it cannot be had
    func file(_ path: String, from url: URL, userAgent: String) async -> URL? {
        guard !path.isEmpty, !path.hasPrefix("/"), !path.split(separator: "/").contains(where: { $0.isEmpty || $0.hasPrefix(".") }) else { return nil }
        if let t = running[path] { return await t.value }
        let t = Task { await self.fetch(path, from: url, userAgent: userAgent) }
        running[path] = t
        let out = await t.value
        running[path] = nil
        return out
    }

    private func fetch(_ path: String, from url: URL, userAgent: String) async -> URL? {
        let local = dir.appendingPathComponent(path)
        let isManifest = path == "asr/manifest.json"
        if isManifest {
            // the manifest: fresh when the network answers, the kept one otherwise
            if let data = await get(url, userAgent: userAgent, maxBytes: 1 << 20), (try? JSONSerialization.jsonObject(with: data)) != nil {
                write(data, to: local)
                manifest = Self.hashes(data, base: path)
            }
            return FileManager.default.fileExists(atPath: local.path) ? local : nil
        }
        // Fail closed: never serve or persist a remote model file without an expected SHA-256 from the manifest
        guard let want = await expected(path, near: url, userAgent: userAgent) else { return nil }
        if FileManager.default.fileExists(atPath: local.path), sha(local, path) == want { return local }
        guard let data = await get(url, userAgent: userAgent, maxBytes: 128 << 20) else { return nil }
        guard Self.hex(SHA256.hash(data: data)) == want else { return nil }
        write(data, to: local)
        checked[path] = want
        return local
    }

    /// what the manifest says a model file must hash to (the manifest beside it: asr/manifest.json)
    private func expected(_ path: String, near url: URL, userAgent: String) async -> String? {
        let top = String(path.prefix { $0 != "/" })
        if manifest == nil {
            let local = dir.appendingPathComponent("\(top)/manifest.json")
            if !FileManager.default.fileExists(atPath: local.path), var c = URLComponents(url: url, resolvingAgainstBaseURL: false) {
                c.path = "/\(top)/manifest.json"
                c.query = nil
                if let u = c.url { _ = await fetch("\(top)/manifest.json", from: u, userAgent: userAgent) }
            }
            if let data = try? Data(contentsOf: local) { manifest = Self.hashes(data, base: "\(top)/manifest.json") }
        }
        return manifest?[path]
    }

    private func sha(_ file: URL, _ path: String) -> String? {
        if let s = checked[path] { return s }
        guard let data = try? Data(contentsOf: file, options: .alwaysMapped) else { return nil }
        let s = Self.hex(SHA256.hash(data: data))
        checked[path] = s
        return s
    }

    private func write(_ data: Data, to file: URL) {
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: file, options: .atomic)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var f = file
        try? f.setResourceValues(values)
    }

    private func get(_ url: URL, userAgent: String, maxBytes: Int) async -> Data? {
        guard url.scheme?.lowercased() == "https" else { return nil }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 120)
        req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        guard let (data, response) = try? await session.data(for: req),
              (response as? HTTPURLResponse)?.statusCode == 200,
              data.count <= maxBytes else { return nil }
        return data
    }

    /// asr/manifest.json: {"models": {"de": {"files": {"encoder.onnx": {"sha256": ...}}}}} -> "asr/de/encoder.onnx": sha
    static func hashes(_ data: Data, base: String) -> [String: String] {
        let top = String(base.prefix { $0 != "/" })
        guard let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any], let models = o["models"] as? [String: Any] else { return [:] }
        var out: [String: String] = [:]
        for (lang, m) in models {
            for (name, f) in ((m as? [String: Any])?["files"] as? [String: Any]) ?? [:] {
                if let s = (f as? [String: Any])?["sha256"] as? String { out["\(top)/\(lang)/\(name)"] = s.lowercased() }
            }
        }
        return out
    }

    static func hex(_ d: SHA256.Digest) -> String { d.map { String(format: "%02x", $0) }.joined() }
}
#endif
