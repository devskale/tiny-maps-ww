import Foundation
import XCTest
@testable import AppCore

final class GeoNavigationTests: XCTestCase {
    func parse(_ s: String) -> GeoRequest? { GeoNavigation.parse(URL(string: s)!) }

    func testDirectionsToCoordinate() {
        XCTAssertEqual(parse("geo-navigation:///directions?destination=48.2085,16.3725"),
                       .directions(destination: .coordinate(lat: 48.2085, lon: 16.3725), source: nil, waypoints: []))
    }

    func testDirectionsToAnAddressWithSourceAndWaypoints() {
        let r = parse("geo-navigation:///directions?source=Westbahnhof&destination=Stephansplatz%201,%20Wien&waypoint=48.2,16.3&waypoint=Karlsplatz")
        XCTAssertEqual(r, .directions(destination: .words("Stephansplatz 1, Wien"), source: .words("Westbahnhof"),
                                      waypoints: [.coordinate(lat: 48.2, lon: 16.3), .words("Karlsplatz")]))
    }

    func testHostFormAndCase() {
        XCTAssertEqual(parse("GEO-NAVIGATION://directions?Destination=Prater"),
                       .directions(destination: .words("Prater"), source: nil, waypoints: []))
    }

    func testPlaces() {
        XCTAssertEqual(parse("geo-navigation:///place?coordinate=47.0707,15.4395"), .place(.coordinate(lat: 47.0707, lon: 15.4395)))
        XCTAssertEqual(parse("geo-navigation:///place?address=Hauptplatz%201,%20Graz"), .place(.words("Hauptplatz 1, Graz")))
        // a coordinate parameter that is no coordinate: the address, when there is one
        XCTAssertEqual(parse("geo-navigation:///place?coordinate=nowhere&address=Linz"), .place(.words("Linz")))
    }

    func testNotFollowed() {
        XCTAssertNil(parse("geo-navigation:///directions"))
        XCTAssertNil(parse("geo-navigation:///search?q=x"))
        XCTAssertNil(parse("https://maps.nenaj.at/directions?destination=x"))
        // numbers that are not a place on Earth are words
        XCTAssertEqual(GeoPlace("123,456"), .words("123,456"))
        XCTAssertNil(GeoPlace("  "))
    }
}
