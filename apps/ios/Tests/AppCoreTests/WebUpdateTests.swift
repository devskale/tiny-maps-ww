import Foundation
import XCTest
@testable import AppCore

final class WebUpdateTests: XCTestCase {
    let a = String(repeating: "a", count: 64), b = String(repeating: "b", count: 64), c = String(repeating: "c", count: 64)

    func manifest(_ files: [String: [Any]]) -> Data {
        try! JSONSerialization.data(withJSONObject: ["format": 1, "stamp": "20261207170000", "minNative": 1, "base": "https://maps.nenaj.at", "files": files])
    }

    func testParse() throws {
        let m = try XCTUnwrap(UpdateManifest.parse(manifest(["app.js": [a, 10, "/app.js"], "c/wien.html": [b, 20, "/app/f/\(b).html"]])))
        XCTAssertEqual(m.stamp, "20261207170000")
        XCTAssertEqual(m.files["c/wien.html"], .init(sha256: b, size: 20, source: "/app/f/\(b).html"))
        // anything off: no manifest at all
        XCTAssertNil(UpdateManifest.parse(manifest(["../x": [a, 1, "/x"]])))
        XCTAssertNil(UpdateManifest.parse(manifest(["x.js": ["short", 1, "/x.js"]])))
        XCTAssertNil(UpdateManifest.parse(manifest(["x.js": [a, 1, "https://elsewhere/x.js"]])))
        XCTAssertNil(UpdateManifest.parse(Data("{}".utf8)))
    }

    /// only what differs is fetched; what the update in use already has is taken over; what is gone is removed
    func testPlanFetchesOnlyWhatChanged() throws {
        let m = try XCTUnwrap(UpdateManifest.parse(manifest([
            "app.js": [b, 10, "/app.js"],            // changed since the bundle, not in the update in use
            "c/wien.html": [c, 20, "/app/f/c.html"], // changed, and the update in use has it already
            "data/x.json": [a, 30, "/data/x.json"],   // as in the bundle
        ])))
        let p = WebUpdate.plan(m, baseline: ["app.js": a, "c/wien.html": a, "data/x.json": a, "old.js": a], previous: ["c/wien.html": c])
        XCTAssertEqual(Set(p.fetch.keys), ["app.js"])
        XCTAssertEqual(p.reuse, ["c/wien.html": "c/wien.html"])
        XCTAssertEqual(p.removed, ["old.js"])
        XCTAssertEqual(p.bytes, 10)
    }

    func testFileView() {
        let v = FileView(bundle: URL(fileURLWithPath: "/b"), overlay: URL(fileURLWithPath: "/o"), own: ["app.js"], removed: ["old.js"])
        XCTAssertEqual(v.url("app.js")?.path, "/o/app.js")
        XCTAssertEqual(v.url("x.js")?.path, "/b/x.js")
        XCTAssertNil(v.url("old.js"))
    }

    func testStamps() {
        XCTAssertTrue(WebUpdate.newer("20261207170000", than: "20261207162414"))
        XCTAssertFalse(WebUpdate.newer("20261207162414", than: "20261207162414"))
    }
}
