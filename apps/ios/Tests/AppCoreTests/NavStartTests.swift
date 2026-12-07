import Foundation
import XCTest
@testable import AppCore

/// nav.start as the page sends it (recorded from site/app.js in a browser, apps/ios/Tests/nav.mjs): the app must read
/// every part of it, else it says nothing while the page leaves the announcements to it
final class NavStartTests: XCTestCase {
    func testThePagesMessageDecodes() throws {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("navstart.json")
        let m = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        XCTAssertTrue(JSONSerialization.isValidJSONObject(m["route"]!))
        let route = try JSONDecoder().decode(NavRoute.self, from: JSONSerialization.data(withJSONObject: m["route"]!))
        let phrases = try JSONDecoder().decode(NavPhrases.self, from: JSONSerialization.data(withJSONObject: m["phrases"]!))
        let e = NavEngine(route: route, profile: .car, phrases: phrases)
        XCTAssertGreaterThan(e.total, 100)
        XCTAssertFalse(e.sentences().isEmpty)
        print("sentences:", e.sentences().prefix(4))
    }
}
