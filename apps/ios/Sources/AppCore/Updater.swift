import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The core of the over-the-air updates of the web part (docs/apps.md, "Updates without the App Store"), without
/// WebKit, UIKit or CryptoKit so it is tested on Linux: the app (UpdateManager) brings the network, the SHA-256, the
/// signature check and the timers. Layout in `dir`: state.json, and one folder per update (<stamp>/files/<path> with the
/// files that differ from the bundle, <stamp>/index.json).
public final class Updater: @unchecked Sendable {
    public struct State: Codable, Equatable, Sendable {
        public var active: String?
        public var previous: String?
        public var pending: String?
        public var trial = false
        public var bad: [String] = []
        public var noticedNative: String?
        public var lastCheck: Date?
        public init() {}
    }

    public enum Outcome: Equatable, Sendable {
        case upToDate
        case unsigned(String)
        case needsNative(String, Int)
        case failed(String)
        case ready(String, fetched: Int, bytes: Int)
    }

    struct Index: Codable {
        var own: [String]
        var removed: [String]
        var files: [String: String]
    }

    public let dir: URL
    public let bundle: URL
    public let nativeLevel: Int
    public let base: URL
    let get: @Sendable (URL) async -> Data?
    let verify: @Sendable (_ signature: Data, _ data: Data) -> Bool
    let hash: @Sendable (Data) -> String
    public private(set) var state = State()
    private let fm = FileManager.default

    public init(dir: URL, bundle: URL, nativeLevel: Int, base: URL = URL(string: "https://maps.nenaj.at")!,
                get: @escaping @Sendable (URL) async -> Data?, verify: @escaping @Sendable (Data, Data) -> Bool,
                hash: @escaping @Sendable (Data) -> String) {
        self.dir = dir; self.bundle = bundle; self.nativeLevel = nativeLevel; self.base = base
        self.get = get; self.verify = verify; self.hash = hash
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        if let data = try? Data(contentsOf: dir.appendingPathComponent("state.json")), let s = try? JSONDecoder().decode(State.self, from: data) { state = s }
    }

    func save() {
        if let data = try? JSONEncoder().encode(state) { try? data.write(to: dir.appendingPathComponent("state.json"), options: .atomic) }
    }

    /* ---------- which files are served ---------- */

    /// At launch (or a safe moment): a fetched update is switched on, on trial until the page reports its map ready
    public func switchOn() -> FileView {
        if let p = state.pending, !state.bad.contains(p) {
            state.previous = state.active
            state.active = p
            state.trial = true
        }
        state.pending = nil
        save()
        return view(state.active)
    }

    public var hasPending: Bool { state.pending != nil }
    public var onTrial: Bool { state.trial }

    public func view(_ stamp: String?) -> FileView {
        guard let stamp, let idx = index(stamp) else { return FileView(bundle: bundle) }
        return FileView(bundle: bundle, overlay: dir.appendingPathComponent("\(stamp)/files"), own: Set(idx.own), removed: Set(idx.removed), stamp: stamp)
    }

    func index(_ stamp: String) -> Index? {
        guard let data = try? Data(contentsOf: dir.appendingPathComponent("\(stamp)/index.json")) else { return nil }
        return try? JSONDecoder().decode(Index.self, from: data)
    }

    /// the map is ready: an update on trial is kept, older ones go
    public func confirm() {
        guard state.trial else { return }
        state.trial = false
        save()
        let keep = Set([state.active, state.previous, state.pending].compactMap { $0 })
        for name in (try? fm.contentsOfDirectory(atPath: dir.path)) ?? [] where name != "state.json" && !keep.contains(name) {
            try? fm.removeItem(at: dir.appendingPathComponent(name))
        }
    }

    /// the map did not get ready on an update on trial: back to what was there, that stamp never again
    @discardableResult
    public func rollBack() -> FileView? {
        guard state.trial, let stamp = state.active else { return nil }
        state.bad.append(stamp)
        state.active = state.previous
        state.previous = nil
        state.trial = false
        save()
        return view(state.active)
    }

    /* ---------- looking for an update ---------- */

    lazy var baseline: (stamp: String, files: [String: String]) = {
        guard let data = try? Data(contentsOf: bundle.appendingPathComponent("phone/files.json")),
              let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return ("", [:]) }
        return (o["stamp"] as? String ?? "", o["files"] as? [String: String] ?? [:])
    }()

    public var current: String { state.pending ?? state.active ?? baseline.stamp }

    /// Looks once: version.json, then (newer, not bad) the manifest and its signature, then the files
    public func look(now: Date = Date()) async -> Outcome {
        guard let vdata = await get(base.appendingPathComponent("app/version.json")),
              let v = try? JSONSerialization.jsonObject(with: vdata) as? [String: Any], let stamp = v["stamp"] as? String else { return .failed("no version") }
        state.lastCheck = now
        save()
        guard WebUpdate.newer(stamp, than: current), !state.bad.contains(stamp) else { return .upToDate }
        guard let data = await get(base.appendingPathComponent("app/manifest.json")),
              let sigText = await get(base.appendingPathComponent("app/manifest.sig")),
              let sig = Data(base64Encoded: String(decoding: sigText, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)),
              verify(sig, data) else { return .unsigned(stamp) }
        guard let m = UpdateManifest.parse(data), m.stamp == stamp else { return .failed("manifest") }
        if m.minNative > nativeLevel {
            if state.noticedNative == stamp { return .needsNative(stamp, -1) }
            state.noticedNative = stamp
            save()
            return .needsNative(stamp, m.minNative)
        }
        return await fetch(m)
    }

    func fetch(_ m: UpdateManifest) async -> Outcome {
        let prevStamp = state.active
        let prev = prevStamp.flatMap(index)
        let plan = WebUpdate.plan(m, baseline: baseline.files, previous: prev?.files ?? [:])
        let target = dir.appendingPathComponent(m.stamp), partial = dir.appendingPathComponent(m.stamp + ".partial")
        try? fm.removeItem(at: partial)
        let files = partial.appendingPathComponent("files")
        do {
            for (path, _) in plan.reuse {
                guard let prevStamp else { break }
                let to = files.appendingPathComponent(path)
                try fm.createDirectory(at: to.deletingLastPathComponent(), withIntermediateDirectories: true)
                try fm.copyItem(at: dir.appendingPathComponent("\(prevStamp)/files/\(path)"), to: to)
            }
            for (path, f) in plan.fetch.sorted(by: { $0.key < $1.key }) {
                guard let url = URL(string: m.base + f.source), let data = await get(url), data.count == f.size, hash(data) == f.sha256 else {
                    throw CocoaError(.fileReadCorruptFile, userInfo: [NSFilePathErrorKey: path])
                }
                let to = files.appendingPathComponent(path)
                try fm.createDirectory(at: to.deletingLastPathComponent(), withIntermediateDirectories: true)
                try data.write(to: to)
            }
            var own: [String: String] = [:]
            for (path, f) in m.files where baseline.files[path] != f.sha256 { own[path] = f.sha256 }
            try fm.createDirectory(at: partial, withIntermediateDirectories: true)
            try JSONEncoder().encode(Index(own: Array(own.keys).sorted(), removed: Array(plan.removed).sorted(), files: own))
                .write(to: partial.appendingPathComponent("index.json"))
            try? fm.removeItem(at: target)
            try fm.moveItem(at: partial, to: target)
            state.pending = m.stamp
            save()
            return .ready(m.stamp, fetched: plan.fetch.count, bytes: plan.bytes)
        } catch {
            try? fm.removeItem(at: partial)
            return .failed("\(m.stamp): \(error)")
        }
    }
}
