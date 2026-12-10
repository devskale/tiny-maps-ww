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
        /// how often each stamp's map did not get ready on trial: the first time it is tried once more, the second
        /// time it is bad (a start that was merely slow, a phone busy with something else, is not the end of it)
        public var strikes: [String: Int] = [:]
        /// the bundle's stamp these updates were fetched against (a new install of the app brings another bundle)
        public var bundle: String?
        public init() {}

        // (every field may be missing: a state.json written by an older app keeps what it has)
        public init(from decoder: any Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            active = try c.decodeIfPresent(String.self, forKey: .active)
            previous = try c.decodeIfPresent(String.self, forKey: .previous)
            pending = try c.decodeIfPresent(String.self, forKey: .pending)
            trial = try c.decodeIfPresent(Bool.self, forKey: .trial) ?? false
            bad = try c.decodeIfPresent([String].self, forKey: .bad) ?? []
            noticedNative = try c.decodeIfPresent(String.self, forKey: .noticedNative)
            lastCheck = try c.decodeIfPresent(Date.self, forKey: .lastCheck)
            strikes = try c.decodeIfPresent([String: Int].self, forKey: .strikes) ?? [:]
            bundle = try c.decodeIfPresent(String.self, forKey: .bundle)
        }
    }

    public enum Outcome: Equatable, Sendable {
        case upToDate
        case unsigned(String)
        case needsNative(String, Int)
        case failed(String)
        case ready(String, fetched: Int, bytes: Int)
    }

    /// a file of an update that could not be taken, and why
    struct FileProblem: Error, CustomStringConvertible {
        let path: String, source: String, what: String
        var description: String { "\(path) from \(source): \(what)" }
    }

    struct Index: Codable {
        var own: [String]
        var removed: [String]
        var files: [String: String]
        /// the bundle's stamp the update was fetched against: its own files are those that differ from that bundle
        var bundle: String?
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
        fitBundle()
    }

    /// The app was installed again (an App Store update, a development build): an update fetched for the bundle before
    /// holds only the files that differed from that bundle, so over another bundle it would mix two versions. Updates
    /// not newer than the bundle, or fetched against another one, go; the next look fetches what is newer again (at
    /// once: the last look's time goes too). Stamps marked bad that are not newer than the bundle are forgotten.
    func fitBundle() {
        let b = baseline.stamp
        let fits = { (s: String?) -> Bool in
            guard let s else { return true }
            return WebUpdate.newer(s, than: b) && self.index(s)?.bundle == b
        }
        var changed = false
        if !fits(state.active) { state.active = nil; state.trial = false; changed = true }
        if !fits(state.previous) { state.previous = nil; changed = true }
        if !fits(state.pending) { state.pending = nil; changed = true }
        if state.bundle != b {
            state.bundle = b
            state.lastCheck = nil
            state.bad = state.bad.filter { WebUpdate.newer($0, than: b) }
            state.strikes = state.strikes.filter { WebUpdate.newer($0.key, than: b) }
            changed = true
        }
        guard changed else { return }
        save()
        prune()
    }

    /// the folders of updates no longer named in the state go (including stale .partial folders from other stamps)
    func prune(keepPartial: String? = nil) {
        var keep = Set([state.active, state.previous, state.pending].compactMap { $0 })
        if let kp = keepPartial { keep.insert(kp) }
        for name in (try? fm.contentsOfDirectory(atPath: dir.path)) ?? [] where name != "state.json" && !keep.contains(name) {
            try? fm.removeItem(at: dir.appendingPathComponent(name))
        }
    }

    /// the stamp of the bundle inside the app
    public var bundleStamp: String { baseline.stamp }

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
        if let a = state.active { state.strikes[a] = nil }
        save()
        prune()
    }

    /// The map did not get ready on an update on trial: back to what was there. The first time the stamp waits to be
    /// switched on once more (pending again, at the next safe moment or launch); the second time it is bad, never
    /// taken again
    @discardableResult
    public func rollBack() -> FileView? {
        guard state.trial, let stamp = state.active else { return nil }
        let n = (state.strikes[stamp] ?? 0) + 1
        state.strikes[stamp] = n
        if n >= 2 {
            state.bad.append(stamp)
            state.strikes[stamp] = nil
        } else if state.pending == nil {
            state.pending = stamp
        }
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
        let target = dir.appendingPathComponent(m.stamp), partialName = m.stamp + ".partial"
        let partial = dir.appendingPathComponent(partialName)
        // keep any already-verified files in partial for THIS stamp so an interrupted download resumes cleanly;
        // drop stale .partial folders from older stamps
        prune(keepPartial: partialName)
        let files = partial.appendingPathComponent("files")
        do {
            for (path, _) in plan.reuse {
                guard let prevStamp else { break }
                let to = files.appendingPathComponent(path)
                if fm.fileExists(atPath: to.path) { continue }
                try fm.createDirectory(at: to.deletingLastPathComponent(), withIntermediateDirectories: true)
                try fm.copyItem(at: dir.appendingPathComponent("\(prevStamp)/files/\(path)"), to: to)
            }
            // filter out files already downloaded & verified inside partial from an earlier interrupted run
            var remaining: [(String, UpdateManifest.File)] = []
            for (path, f) in plan.fetch.sorted(by: { $0.key < $1.key }) {
                let to = files.appendingPathComponent(path)
                if let existing = try? Data(contentsOf: to), existing.count == f.size, hash(existing) == f.sha256 {
                    continue
                }
                remaining.append((path, f))
            }
            // fetch up to 6 files concurrently (dramatically faster than 1-by-1 sequential HTTP!)
            let concurrency = 6
            let getFn = self.get, hashFn = self.hash, baseStr = m.base
            try await withThrowingTaskGroup(of: (String, Data).self) { group in
                var idx = 0
                func enqueue() {
                    guard idx < remaining.count else { return }
                    let (path, f) = remaining[idx]
                    idx += 1
                    group.addTask {
                        guard let url = URL(string: baseStr + f.source) else { throw FileProblem(path: path, source: f.source, what: "no address") }
                        guard let data = await getFn(url) else { throw FileProblem(path: path, source: f.source, what: "no answer (not 200)") }
                        guard data.count == f.size else { throw FileProblem(path: path, source: f.source, what: "\(data.count) bytes, not \(f.size)") }
                        let h = hashFn(data)
                        guard h == f.sha256 else { throw FileProblem(path: path, source: f.source, what: "SHA-256 \(h.prefix(12)), not \(f.sha256.prefix(12))") }
                        return (path, data)
                    }
                }
                for _ in 0..<min(concurrency, remaining.count) { enqueue() }
                while let (path, data) = try await group.next() {
                    let to = files.appendingPathComponent(path)
                    try fm.createDirectory(at: to.deletingLastPathComponent(), withIntermediateDirectories: true)
                    try data.write(to: to, options: .atomic)
                    enqueue()
                }
            }
            var own: [String: String] = [:]
            for (path, f) in m.files where baseline.files[path] != f.sha256 { own[path] = f.sha256 }
            try fm.createDirectory(at: partial, withIntermediateDirectories: true)
            try JSONEncoder().encode(Index(own: Array(own.keys).sorted(), removed: Array(plan.removed).sorted(), files: own, bundle: baseline.stamp))
                .write(to: partial.appendingPathComponent("index.json"))
            try? fm.removeItem(at: target)
            try fm.moveItem(at: partial, to: target)
            state.pending = m.stamp
            save()
            return .ready(m.stamp, fetched: plan.fetch.count, bytes: plan.bytes)
        } catch {
            // keep partial intact so already-verified files are reused on the next attempt!
            return .failed("\(m.stamp): \(error)")
        }
    }
}
