import Foundation
import XCTest
@testable import AppCore

/// The over-the-air updates end to end against a stand-in website: only changed files fetched, the switch on trial,
/// confirmed or rolled back (and never taken again), a bad signature, a file that does not match, a too old app
final class UpdaterTests: XCTestCase {
    // a stand-in for SHA-256 (CryptoKit is not on Linux): 64 hex digits from FNV-1a
    static func hash(_ d: Data) -> String {
        var h: UInt64 = 0xcbf29ce484222325
        for b in d { h = (h ^ UInt64(b)) &* 0x100000001b3 }
        return String(repeating: String(format: "%016llx", h), count: 4)
    }

    final class Site: @unchecked Sendable {
        var files: [String: Data] = [:]
        var asked: [String] = []
        func get(_ url: URL) -> Data? { asked.append(url.path); return files[url.path] }
    }

    var root: URL!
    var bundle: URL!

    override func setUp() {
        root = FileManager.default.temporaryDirectory.appendingPathComponent("updater-\(UUID().uuidString)")
        bundle = root.appendingPathComponent("Web")
        // the bundle: three files and its list
        write(bundle, "app.js", "old code")
        write(bundle, "c/wien.html", "old page")
        write(bundle, "data/big.json", "big data")
        let list = ["app.js": Self.hash(Data("old code".utf8)), "c/wien.html": Self.hash(Data("old page".utf8)), "data/big.json": Self.hash(Data("big data".utf8))]
        let json = try! JSONSerialization.data(withJSONObject: ["stamp": "20261207100000", "files": list])
        try! FileManager.default.createDirectory(at: bundle.appendingPathComponent("phone"), withIntermediateDirectories: true)
        try! json.write(to: bundle.appendingPathComponent("phone/files.json"))
    }

    override func tearDown() { try? FileManager.default.removeItem(at: root) }

    func write(_ dir: URL, _ path: String, _ text: String) {
        let u = dir.appendingPathComponent(path)
        try! FileManager.default.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true)
        try! Data(text.utf8).write(to: u)
    }

    /// publishes a version on the stand-in website as the deploy does
    func publish(_ site: Site, stamp: String, files: [String: String], minNative: Int = 1, signature: String = "good", corrupt: String? = nil) {
        var list: [String: [Any]] = [:]
        for (path, text) in files {
            let d = Data(text.utf8), h = Self.hash(d), src = "/app/f/\(h)"
            list[path] = [h, d.count, src]
            site.files[src] = path == corrupt ? Data("tampered".utf8) : d
        }
        let m = try! JSONSerialization.data(withJSONObject: ["format": 1, "stamp": stamp, "minNative": minNative, "base": "https://maps.nenaj.at", "files": list], options: .sortedKeys)
        site.files["/app/manifest.json"] = m
        site.files["/app/manifest.sig"] = Data(Data(signature.utf8).base64EncodedString().utf8)
        site.files["/app/version.json"] = try! JSONSerialization.data(withJSONObject: ["stamp": stamp])
    }

    func updater(_ site: Site, native: Int = 1) -> Updater {
        Updater(dir: root.appendingPathComponent("web"), bundle: bundle, nativeLevel: native,
                get: { site.get($0) }, verify: { sig, _ in sig == Data("good".utf8) }, hash: { Self.hash($0) })
    }

    func read(_ v: FileView, _ path: String) -> String? { v.url(path).flatMap { try? String(contentsOf: $0, encoding: .utf8) } }

    func testOnlyChangedFilesAreFetchedAndSwitchedOnTrial() async {
        let site = Site()
        // new code and a new page; the big data as before; a file the bundle did not have
        publish(site, stamp: "20261207110000", files: ["app.js": "new code", "c/wien.html": "new page", "data/big.json": "big data", "c/graz.html": "graz"])
        let u = updater(site)
        let out = await u.look()
        XCTAssertEqual(out, .ready("20261207110000", fetched: 3, bytes: 8 + 8 + 4))
        XCTAssertFalse(site.asked.contains { $0.contains(Self.hash(Data("big data".utf8))) }, "the unchanged file is not fetched")
        // not yet in use: the bundle is served until the switch
        XCTAssertEqual(read(u.view(u.state.active), "app.js"), "old code")
        let v = u.switchOn()
        XCTAssertTrue(u.onTrial)
        XCTAssertEqual(read(v, "app.js"), "new code")
        XCTAssertEqual(read(v, "c/graz.html"), "graz")
        XCTAssertEqual(read(v, "data/big.json"), "big data")
        u.confirm()
        XCTAssertFalse(u.onTrial)
        let r1 = await u.look()

        XCTAssertEqual(r1, .upToDate)
    }

    func testAPageThatDoesNotStartIsRolledBackAndNeverTakenAgain() async {
        let site = Site()
        publish(site, stamp: "20261207110000", files: ["app.js": "good code", "c/wien.html": "old page", "data/big.json": "big data"])
        let u = updater(site)
        _ = await u.look(); _ = u.switchOn(); u.confirm()
        // a second update, whose map does not get ready: back to the first, and the second never again
        publish(site, stamp: "20261207120000", files: ["app.js": "broken code", "c/wien.html": "old page", "data/big.json": "big data"])
        _ = await u.look()
        let v2 = u.switchOn()
        XCTAssertEqual(read(v2, "app.js"), "broken code")
        let back = u.rollBack()
        XCTAssertEqual(back.flatMap { read($0, "app.js") }, "good code")
        XCTAssertEqual(u.state.active, "20261207110000")
        XCTAssertEqual(u.state.bad, ["20261207120000"])
        let r2 = await u.look()

        XCTAssertEqual(r2, .upToDate)
        // a later fixed version is taken again, and the first update's file is taken over, not fetched
        publish(site, stamp: "20261207130000", files: ["app.js": "good code", "c/wien.html": "fixed page", "data/big.json": "big data"])
        site.asked = []
        let r3 = await u.look()

        XCTAssertEqual(r3, .ready("20261207130000", fetched: 1, bytes: 10))
    }

    func testABadSignatureOrAFileThatDoesNotMatchIsNotTaken() async {
        let site = Site()
        publish(site, stamp: "20261207110000", files: ["app.js": "new code"], signature: "forged")
        let u = updater(site)
        let r4 = await u.look()

        XCTAssertEqual(r4, .unsigned("20261207110000"))
        XCTAssertFalse(u.hasPending)
        publish(site, stamp: "20261207110000", files: ["app.js": "new code", "c/wien.html": "new page"], corrupt: "c/wien.html")
        guard case .failed = await u.look() else { return XCTFail("a file that does not match must stop the update") }
        XCTAssertFalse(u.hasPending)
        XCTAssertFalse(FileManager.default.fileExists(atPath: root.appendingPathComponent("web/20261207110000.partial").path))
    }

    func testAnAppTooOldKeepsItsWebPartAndSaysSoOnce() async {
        let site = Site()
        publish(site, stamp: "20261207110000", files: ["app.js": "needs more"], minNative: 2)
        let u = updater(site, native: 1)
        let r5 = await u.look()

        XCTAssertEqual(r5, .needsNative("20261207110000", 2))
        let r6 = await u.look()
        XCTAssertEqual(r6, .needsNative("20261207110000", -1))
        XCTAssertFalse(u.hasPending)
        XCTAssertEqual(read(u.switchOn(), "app.js"), "old code")
    }
}
