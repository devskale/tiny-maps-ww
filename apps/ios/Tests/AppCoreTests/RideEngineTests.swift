import AppCore
import Foundation
import XCTest

/// The rides of apps/ride-fixtures.json, as the Android app's RideEngineTest runs them too
final class RideEngineTests: XCTestCase {
    func testFixtures() throws {
        let url = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
            .appendingPathComponent("../../../ride-fixtures.json").standardizedFileURL
        let doc = try XCTUnwrap(try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        let stopsJson = try XCTUnwrap(doc["stops"] as? [[String: Any]])
        for sc in try XCTUnwrap(doc["scenarios"] as? [[String: Any]]) {
            let name = sc["name"] as? String ?? ""
            let stops = stopsJson.map {
                RideEngine.Stop(name: $0["name"] as! String, lat: ($0["lat"] as! NSNumber).doubleValue,
                                lon: ($0["lon"] as! NSNumber).doubleValue, eta: ($0["eta"] as? NSNumber)?.doubleValue)
            }
            let engine = RideEngine(stops: stops, next: (sc["next"] as! NSNumber).intValue, exit: (sc["exit"] as? NSNumber)?.intValue,
                                    every: sc["every"] as! Bool, now: 0)
            var said: [Int] = []
            var done: String?
            for st in sc["steps"] as! [[String: Any]] {
                let t = (st["t"] as! NSNumber).doubleValue
                let events: [RideEngine.Event]
                if let say = st["say"] as? NSNumber {
                    events = engine.pageSays(say.intValue, now: t)
                } else {
                    let f = st["fix"] as? [NSNumber]
                    let age = (st["fixAge"] as? NSNumber)?.doubleValue ?? 0
                    let fix = f.map { RideEngine.Fix(lat: $0[0].doubleValue, lon: $0[1].doubleValue, accuracy: $0[2].doubleValue, time: t - age) }
                    events = engine.tick(now: t, fix: fix)
                }
                for e in events {
                    switch e {
                    case .announce(let i, _, _): said.append(i)
                    case .done(let reason, _): done = reason
                    case .next: break
                    }
                }
            }
            XCTAssertEqual(said, (sc["announced"] as! [NSNumber]).map(\.intValue), name)
            XCTAssertEqual(done, sc["done"] as? String, name)
        }
    }
}
