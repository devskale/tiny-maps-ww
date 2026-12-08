import Foundation
import XCTest
@testable import AppCore

/// The over-the-air updates end to end against a stand-in website: only changed files fetched, the switch on trial,
/// confirmed or rolled back (tried once more, then never taken again), a new bundle installed, a bad signature, a file that does not match, a too old app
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
        install(stamp: "20261207100000", files: ["app.js": "old code", "c/wien.html": "old page", "data/big.json": "big data"])
    }

    /// the app's bundle as an install brings it: its files and phone/files.json
    func install(stamp: String, files: [String: String]) {
        try? FileManager.default.removeItem(at: bundle)
        var list: [String: String] = [:]
        for (path, text) in files { write(bundle, path, text); list[path] = Self.hash(Data(text.utf8)) }
        let json = try! JSONSerialization.data(withJSONObject: ["stamp": stamp, "files": list])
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
        // a second update, whose map does not get ready: back to the first, tried once more at the next switch, and
        // after a second time never again
        publish(site, stamp: "20261207120000", files: ["app.js": "broken code", "c/wien.html": "old page", "data/big.json": "big data"])
        _ = await u.look()
        let v2 = u.switchOn()
        XCTAssertEqual(read(v2, "app.js"), "broken code")
        let back = u.rollBack()
        XCTAssertEqual(back.flatMap { read($0, "app.js") }, "good code")
        XCTAssertEqual(u.state.active, "20261207110000")
        XCTAssertEqual(u.state.bad, [])
        XCTAssertEqual(u.state.pending, "20261207120000", "a first failure waits for one more try")
        XCTAssertEqual(read(u.switchOn(), "app.js"), "broken code")
        XCTAssertTrue(u.onTrial)
        let back2 = u.rollBack()
        XCTAssertEqual(back2.flatMap { read($0, "app.js") }, "good code")
        XCTAssertEqual(u.state.active, "20261207110000")
        XCTAssertEqual(u.state.bad, ["20261207120000"])
        XCTAssertFalse(u.hasPending)
        let r2 = await u.look()

        XCTAssertEqual(r2, .upToDate)
        // a later fixed version is taken again, and the first update's file is taken over, not fetched
        publish(site, stamp: "20261207130000", files: ["app.js": "good code", "c/wien.html": "fixed page", "data/big.json": "big data"])
        site.asked = []
        let r3 = await u.look()

        XCTAssertEqual(r3, .ready("20261207130000", fetched: 1, bytes: 10))
    }

    func testASlowStartIsForgivenOnceAndConfirmedTheNextTime() async {
        let site = Site()
        publish(site, stamp: "20261207110000", files: ["app.js": "new code", "c/wien.html": "old page", "data/big.json": "big data"])
        let u = updater(site)
        _ = await u.look(); _ = u.switchOn()
        // (the map not ready within the time: back to the bundle, the update waits)
        XCTAssertEqual(u.rollBack().flatMap { read($0, "app.js") }, "old code")
        XCTAssertTrue(u.hasPending)
        // the next launch: on trial again, and this time the map gets ready
        let u2 = updater(site)
        XCTAssertEqual(read(u2.switchOn(), "app.js"), "new code")
        u2.confirm()
        XCTAssertEqual(u2.state.active, "20261207110000")
        XCTAssertEqual(u2.state.strikes, [:])
        XCTAssertEqual(u2.state.bad, [])
    }

    func testANewBundleDropsUpdatesFetchedForTheOldOne() async {
        let site = Site()
        publish(site, stamp: "20261207110000", files: ["app.js": "update code", "c/wien.html": "old page", "data/big.json": "big data"])
        let u = updater(site)
        _ = await u.look(); _ = u.switchOn(); u.confirm()
        XCTAssertNotNil(u.state.lastCheck)
        // a development build made after that deploy: its own files are served, the update goes, and the next look is
        // not held back by the last one's time
        install(stamp: "20261207120000", files: ["app.js": "dev code", "c/wien.html": "dev page", "data/big.json": "big data"])
        let u2 = updater(site)
        XCTAssertNil(u2.state.active)
        XCTAssertNil(u2.state.lastCheck)
        let v0 = u2.switchOn()
        XCTAssertEqual(read(v0, "app.js"), "dev code")
        XCTAssertEqual(read(v0, "c/wien.html"), "dev page")
        XCTAssertFalse(FileManager.default.fileExists(atPath: root.appendingPathComponent("web/20261207110000").path))
        let r = await u2.look()
        XCTAssertEqual(r, .upToDate)
        // a later deploy reaches it, fetched against this bundle (the page differs from the development build's)
        publish(site, stamp: "20261207130000", files: ["app.js": "dev code", "c/wien.html": "old page", "data/big.json": "big data"])
        let r2 = await u2.look()
        XCTAssertEqual(r2, .ready("20261207130000", fetched: 1, bytes: 8))
        let v = u2.switchOn()
        XCTAssertEqual(read(v, "app.js"), "dev code")
        XCTAssertEqual(read(v, "c/wien.html"), "old page")
    }

    func testABundleOlderThanTheUpdateStillDropsAnUpdateFetchedAgainstAnother() async {
        let site = Site()
        publish(site, stamp: "20261207110000", files: ["app.js": "update code", "c/wien.html": "old page", "data/big.json": "big data"])
        let u = updater(site)
        _ = await u.look(); _ = u.switchOn(); u.confirm()
        // (a build from a branch made before that deploy, whose page differs: the update fetched for the other bundle
        // would leave this bundle's page in place of the deploy's)
        install(stamp: "20261207103000", files: ["app.js": "branch code", "c/wien.html": "branch page", "data/big.json": "big data"])
        let u2 = updater(site)
        XCTAssertNil(u2.state.active)
        let r = await u2.look()
        XCTAssertEqual(r, .ready("20261207110000", fetched: 2, bytes: 11 + 8))
        let v = u2.switchOn()
        XCTAssertEqual(read(v, "app.js"), "update code")
        XCTAssertEqual(read(v, "c/wien.html"), "old page")
    }

    func testABadSignatureOrAFileThatDoesNotMatchIsNotTaken() async {
        let site = Site()
        publish(site, stamp: "20261207110000", files: ["app.js": "new code"], signature: "forged")
        let u = updater(site)
        let r4 = await u.look()

        XCTAssertEqual(r4, .unsigned("20261207110000"))
        XCTAssertFalse(u.hasPending)
        publish(site, stamp: "20261207110000", files: ["app.js": "new code", "c/wien.html": "new page"], corrupt: "c/wien.html")
        guard case let .failed(why) = await u.look() else { return XCTFail("a file that does not match must stop the update") }
        // (the outcome says which file, from where, and what was wrong with it: here its content, same size)
        XCTAssertTrue(why.hasPrefix("20261207110000: c/wien.html from /app/f/") && why.contains("SHA-256"), why)
        // a file the website does not answer
        publish(site, stamp: "20261207110000", files: ["app.js": "new code", "c/wien.html": "new page"])
        site.files = site.files.filter { !$0.key.hasPrefix("/app/f/") || $0.value != Data("new page".utf8) }
        guard case let .failed(why2) = await u.look() else { return XCTFail("a missing file must stop the update") }
        XCTAssertTrue(why2.contains("c/wien.html") && why2.contains("no answer"), why2)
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
