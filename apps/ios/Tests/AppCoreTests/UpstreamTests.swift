import Foundation
import XCTest
@testable import AppCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// A stand-in for the network: each GET is answered by the script, by the number of the call (1, 2, ...)
final class FakeTransport: UpstreamTransport, @unchecked Sendable {
    private let lock = NSLock()
    private var calls: [(url: URL, userAgent: String, timeout: TimeInterval)] = []
    private var sentOrigins: [String?] = []
    private let script: @Sendable (URL, Int) async throws -> UpstreamResponse

    init(_ script: @escaping @Sendable (URL, Int) async throws -> UpstreamResponse) {
        self.script = script
    }

    var asked: [(url: URL, userAgent: String, timeout: TimeInterval)] { lock.withLock { calls } }
    var origins: [String?] { lock.withLock { sentOrigins } }

    func get(_ url: URL, userAgent: String, origin: String?, timeout: TimeInterval) async throws -> UpstreamResponse {
        let n = lock.withLock { calls.append((url, userAgent, timeout)); sentOrigins.append(origin); return calls.count }
        return try await script(url, n)
    }
}

let agent = "nenaj-maps-app/1.0 (+https://github.com/marselnenaj/tiny-maps)"
let first = URL(string: "https://photon.komoot.io/api/?q=Wien&limit=8")!

func client(_ transport: FakeTransport, timeout: Duration = .seconds(20)) -> UpstreamClient {
    UpstreamClient(hosts: ["photon.komoot.io", "www.wienerlinien.at"], userAgent: agent, timeout: timeout, maxRedirects: 3, transport: transport)
}

func redirect(_ to: String?) -> UpstreamResponse { UpstreamResponse(status: 301, location: to, body: Data("moved".utf8)) }
let ok = UpstreamResponse(status: 200, contentType: "application/json;charset=UTF-8", body: Data("[1]".utf8))

final class UpstreamTests: XCTestCase {
    /// tiny maps' own relays are asked as the website (they answer only its pages); every other service gets no Origin
    func testTheRelaysAreAskedAsTheWebsite() async {
        let t = FakeTransport { _, _ in ok }
        let c = UpstreamClient(hosts: ["air.nenaj.at", "photon.komoot.io"], origins: ["air.nenaj.at": "https://maps.nenaj.at"],
                               userAgent: agent, timeout: .seconds(20), maxRedirects: 3, transport: t)
        _ = await c.ask(URL(string: "https://air.nenaj.at/?b=16,48,17,49&z=9")!)
        _ = await c.ask(first)
        XCTAssertEqual(t.origins, ["https://maps.nenaj.at", nil])
    }

    func testTheAnswerGoesBackAsItCame() async {
        let t = FakeTransport { _, _ in ok }
        let reply = await client(t).ask(first)
        XCTAssertEqual(reply, UpstreamReply(status: 200, contentType: "application/json;charset=UTF-8", body: Data("[1]".utf8)))
        XCTAssertEqual(t.asked.count, 1)
        XCTAssertEqual(t.asked[0].url, first)
        XCTAssertEqual(t.asked[0].userAgent, agent)
        XCTAssertTrue(t.asked[0].timeout > 19 && t.asked[0].timeout <= 20, "\(t.asked[0].timeout)")
    }

    func testAnErrorStatusIsPassedOnAndNotAskedAgain() async {
        let t = FakeTransport { _, _ in UpstreamResponse(status: 503, contentType: nil, body: Data()) }
        let reply = await client(t).ask(first)
        XCTAssertEqual(reply?.status, 503)
        XCTAssertNil(reply?.contentType)
        XCTAssertEqual(t.asked.count, 1)
    }

    func testRedirectsWithinTheList() async {
        let t = FakeTransport { _, n in
            switch n {
            case 1: redirect("https://www.wienerlinien.at/ogd_realtime/monitor?stopId=1")
            case 2: redirect("/ogd_realtime/monitor?stopId=2")
            default: ok
            }
        }
        let reply = await client(t).ask(first)
        XCTAssertEqual(reply?.status, 200)
        XCTAssertEqual(t.asked.map(\.url.absoluteString), [first.absoluteString, "https://www.wienerlinien.at/ogd_realtime/monitor?stopId=1",
                                                           "https://www.wienerlinien.at/ogd_realtime/monitor?stopId=2"])
    }

    func testRedirectsOffTheListAre502() async {
        for to in ["https://example.com/", "http://photon.komoot.io/api/", "https://photon.komoot.io:8443/api/",
                   "https://user@photon.komoot.io/api/", "ftp://photon.komoot.io/", nil] {
            let t = FakeTransport { _, _ in redirect(to) }
            let reply = await client(t).ask(first)
            XCTAssertEqual(reply?.status, 502, to ?? "no Location")
            XCTAssertEqual(reply.map { String(decoding: $0.body, as: UTF8.self) }, "redirected off the list")
            XCTAssertEqual(t.asked.count, 1, "not followed: \(to ?? "no Location")")
        }
    }

    func testAtMostThreeRedirects() async {
        let three = FakeTransport { _, n in n <= 3 ? redirect("https://photon.komoot.io/api/?hop=\(n)") : ok }
        let reply3 = await client(three).ask(first)
        XCTAssertEqual(reply3?.status, 200)
        XCTAssertEqual(three.asked.count, 4)
        let four = FakeTransport { _, n in redirect("https://photon.komoot.io/api/?hop=\(n)") }
        let reply4 = await client(four).ask(first)
        XCTAssertEqual(reply4?.status, 502)
        XCTAssertEqual(four.asked.count, 4)
    }

    func testNoAnswerIsAskedOnceMore() async {
        let t = FakeTransport { _, n in
            if n == 1 { throw URLError(.networkConnectionLost) }
            return ok
        }
        let reply = await client(t).ask(first)
        XCTAssertEqual(reply?.status, 200)
        XCTAssertEqual(t.asked.count, 2)
        // the second try starts from the first address again, with what is left of the time
        XCTAssertEqual(t.asked[1].url, first)
        XCTAssertTrue(t.asked[1].timeout <= t.asked[0].timeout)
    }

    func testTwiceNoAnswerIs502() async {
        let t = FakeTransport { _, _ in throw URLError(.cannotConnectToHost) }
        let reply = await client(t).ask(first)
        XCTAssertEqual(reply?.status, 502)
        XCTAssertEqual(reply.map { String(decoding: $0.body, as: UTF8.self) }, "upstream unreachable")
        XCTAssertEqual(t.asked.count, 2)
    }

    func testOneTimeLimitForTheWholeExchange() async {
        // a service that never answers: 504 when the time is up, and no second try after it
        let slow = FakeTransport { _, _ in
            try await Task.sleep(for: .seconds(30))
            return ok
        }
        let start = ContinuousClock.now
        let reply = await client(slow, timeout: .milliseconds(400)).ask(first)
        XCTAssertEqual(reply?.status, 504)
        XCTAssertEqual(slow.asked.count, 1)
        XCTAssertLessThan(ContinuousClock.now - start, .seconds(3))

        // a first try that fails late leaves the second only the rest of the time
        let late = FakeTransport { _, n in
            if n == 1 {
                try await Task.sleep(for: .milliseconds(300))
                throw URLError(.networkConnectionLost)
            }
            try await Task.sleep(for: .seconds(30))
            return ok
        }
        let start2 = ContinuousClock.now
        let reply2 = await client(late, timeout: .milliseconds(500)).ask(first)
        XCTAssertEqual(reply2?.status, 504)
        XCTAssertEqual(late.asked.count, 2)
        XCTAssertLessThan(late.asked[1].timeout, 0.3)
        XCTAssertLessThan(ContinuousClock.now - start2, .seconds(3))
    }

    func testAPageThatGaveUpGetsNothing() async {
        let slow = FakeTransport { _, _ in
            try await Task.sleep(for: .seconds(30))
            return ok
        }
        let c = client(slow)
        let asking = Task { await c.ask(first) }
        try? await Task.sleep(for: .milliseconds(200))
        asking.cancel()
        let reply = await asking.value
        XCTAssertNil(reply)
        XCTAssertEqual(slow.asked.count, 1)
    }
}
