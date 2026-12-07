import Foundation

/// Updates of the web part without the App Store (docs/apps.md, "Updates without the App Store"): the website's deploy
/// publishes a signed list of the bundle's files (scripts/app_manifest.py); the app fetches only the files whose content
/// differs from what it has, checks each, and serves them before the bundle's own.
public struct UpdateManifest: Sendable, Equatable {
    public struct File: Sendable, Equatable {
        public let sha256: String
        public let size: Int
        /// the address on the website, from its root ("/app.js", "/app/f/<sha>.html")
        public let source: String
    }

    public let format: Int
    public let stamp: String
    public let minNative: Int
    public let base: String
    public let files: [String: File]

    /// manifest.json as the deploy writes it; nil for anything else
    public static func parse(_ data: Data) -> UpdateManifest? {
        guard let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              (o["format"] as? NSNumber)?.intValue == 1, let stamp = o["stamp"] as? String, let base = o["base"] as? String,
              let minNative = (o["minNative"] as? NSNumber)?.intValue, let raw = o["files"] as? [String: [Any]] else { return nil }
        var files: [String: File] = [:]
        for (path, v) in raw {
            guard v.count == 3, let sha = v[0] as? String, let size = (v[1] as? NSNumber)?.intValue, let src = v[2] as? String,
                  sha.count == 64, src.hasPrefix("/"), WebUpdate.plain(path) else { return nil }
            files[path] = File(sha256: sha.lowercased(), size: size, source: src)
        }
        return UpdateManifest(format: 1, stamp: stamp, minNative: minNative, base: base, files: files)
    }
}

public enum WebUpdate {
    /// What an update needs: each file of the new version is either the bundle's own (same content), one an earlier
    /// update already has (same content), or fetched
    public struct Plan: Equatable, Sendable {
        /// path -> where to fetch it and what it must hash to
        public var fetch: [String: UpdateManifest.File] = [:]
        /// path -> the earlier update's copy to take over
        public var reuse: [String: String] = [:]
        /// the bundle's files the new version no longer has (answered as not found)
        public var removed: Set<String> = []
        public var bytes: Int { fetch.values.reduce(0) { $0 + $1.size } }
    }

    /// baseline: the bundle's own list (phone/files.json), path -> sha256; previous: the update in use, path -> sha256
    /// of the files it holds itself
    public static func plan(_ m: UpdateManifest, baseline: [String: String], previous: [String: String]) -> Plan {
        var p = Plan()
        for (path, f) in m.files {
            if baseline[path] == f.sha256 { continue }
            if previous[path] == f.sha256 { p.reuse[path] = path } else { p.fetch[path] = f }
        }
        p.removed = Set(baseline.keys).subtracting(m.files.keys)
        return p
    }

    /// stamps are yyyymmddHHMMSS: newer is larger
    public static func newer(_ a: String, than b: String) -> Bool {
        a.count == b.count ? a > b : a.count > b.count
    }

    /// a path of the app's files: plain ASCII, no empty or hidden segment (as the bundle's own, Router.plain)
    public static func plain(_ path: String) -> Bool { Router.plain(path) }
}

/// The files the app serves: an update's own (overlay) first, then the bundle's; a file the update removed is none
public struct FileView: Sendable {
    public let bundle: URL
    public let overlay: URL?
    public let own: Set<String>
    public let removed: Set<String>
    public let stamp: String?

    public init(bundle: URL, overlay: URL? = nil, own: Set<String> = [], removed: Set<String> = [], stamp: String? = nil) {
        self.bundle = bundle; self.overlay = overlay; self.own = own; self.removed = removed; self.stamp = stamp
    }

    /// the file on disk for a path of the bundle's layout, or nil
    public func url(_ path: String) -> URL? {
        if let overlay, own.contains(path) { return overlay.appendingPathComponent(path) }
        if removed.contains(path) { return nil }
        return bundle.appendingPathComponent(path)
    }
}
