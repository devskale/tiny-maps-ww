import Foundation
import XCTest
@testable import AppCore

/// A drive along a made-up route: 1,000 m east, a left turn into the Hauptstraße, 500 m north to the destination
final class NavEngineTests: XCTestCase {
    static let phrases = NavPhrases(
        moves: ["turn|left": "Links abbiegen", "turn|right": "Rechts abbiegen", "arrive": "Ziel erreicht", "*": "Weiter"],
        ahead: "In {d} {what}{then}.", now: "Jetzt {what}{then}.", onto: "{what} in {street}", then: ", dann {next}",
        thenArrive: ", dann bist du am Ziel", goalAhead: "In {d} ist dein Ziel.", arrived: "Du hast dein Ziel erreicht.",
        rerouting: "Route wird neu berechnet.",
        dist: Dictionary(uniqueKeysWithValues: NavPhrases.spokenMetres.map { ("\($0)", "\($0) Metern") }))

    // metres to degrees around 48° N
    static let mx = 1 / (111_320 * cos(48.0 * .pi / 180)), my = 1 / 110_540.0
    static func at(_ east: Double, _ north: Double) -> [Double] { [16 + east * mx, 48 + north * my] }

    static let route = NavRoute(
        line: [at(0, 0), at(1000, 0), at(1000, 500)],
        steps: [NavStep(type: "depart", loc: at(0, 0)), NavStep(type: "turn", mod: "left", name: "Hauptstraße", loc: at(1000, 0)),
                NavStep(type: "arrive", loc: at(1000, 500))],
        seconds: 120)

    func drive(_ e: NavEngine, along points: [[Double]]) -> [NavEngine.Event] {
        points.flatMap { e.update(lon: $0[0], lat: $0[1]) }
    }

    func path(step: Double = 10) -> [[Double]] {
        stride(from: 0.0, through: 1000, by: step).map { Self.at($0, 0) } + stride(from: step, through: 500, by: step).map { Self.at(1000, $0) }
    }

    func testCarHearsEachBandOnceThenTheGoal() {
        let e = NavEngine(route: Self.route, profile: .car, phrases: Self.phrases)
        XCTAssertEqual(Int(e.total.rounded()), 1500)
        let said = drive(e, along: path())
        XCTAssertEqual(said, [
            .say("In 500 Metern links abbiegen in Hauptstraße.", cue: true),
            .say("In 200 Metern links abbiegen in Hauptstraße.", cue: true),
            .say("Jetzt links abbiegen in Hauptstraße.", cue: true),
            .say("In 200 Metern ist dein Ziel.", cue: true),
            .arrived("Du hast dein Ziel erreicht."),
        ])
        XCTAssertTrue(e.finished)
    }

    func testOnFootTheBandsAreShortAndTheGoalHasNoHeadsUp() {
        let e = NavEngine(route: Self.route, profile: .foot, phrases: Self.phrases)
        let said = drive(e, along: path(step: 5))
        XCTAssertEqual(said, [
            .say("In 80 Metern links abbiegen in Hauptstraße.", cue: true),
            .say("Jetzt links abbiegen in Hauptstraße.", cue: true),
            .arrived("Du hast dein Ziel erreicht."),
        ])
    }

    func testTwoMovesCloseTogetherAreOneSentence() {
        let r = NavRoute(line: [Self.at(0, 0), Self.at(1000, 0), Self.at(1000, 100), Self.at(1600, 100)],
                         steps: [NavStep(type: "depart", loc: Self.at(0, 0)), NavStep(type: "turn", mod: "left", loc: Self.at(1000, 0)),
                                 NavStep(type: "turn", mod: "right", name: "Ring", loc: Self.at(1000, 100)), NavStep(type: "arrive", loc: Self.at(1600, 100))],
                         seconds: 100)
        let e = NavEngine(route: r, profile: .car, phrases: Self.phrases)
        let said = drive(e, along: stride(from: 0.0, through: 1000, by: 10).map { Self.at($0, 0) })
        XCTAssertEqual(said.first, .say("In 500 Metern links abbiegen, dann rechts abbiegen.", cue: true))
        // the right turn comes 100 m after the left one: its far bands were said with it, only "now" is left for it
        XCTAssertFalse(drive(e, along: stride(from: 10.0, through: 60, by: 10).map { Self.at(1000, $0) })
            .contains(.say("In 200 Metern rechts abbiegen in Ring.", cue: true)))
    }

    func testOffTheRouteTwiceWantsANewRoute() {
        let e = NavEngine(route: Self.route, profile: .car, phrases: Self.phrases)
        _ = e.update(lon: Self.at(100, 0)[0], lat: Self.at(100, 0)[1])
        XCTAssertEqual(e.update(lon: Self.at(200, 120)[0], lat: Self.at(200, 120)[1]), [])
        XCTAssertEqual(e.update(lon: Self.at(220, 140)[0], lat: Self.at(220, 140)[1]), [.offRoute])
    }

    func testAStartAwayFromTheStreetIsNoDetour() {
        let e = NavEngine(route: Self.route, profile: .foot, phrases: Self.phrases)
        for _ in 0..<3 { XCTAssertEqual(e.update(lon: Self.at(0, 80)[0], lat: Self.at(0, 80)[1]), []) }
    }

    func testAMoveThatComesUpNearerSaysItsRealDistance() {
        XCTAssertEqual(NavEngine.spoken(480, band: 500), 500)
        XCTAssertEqual(NavEngine.spoken(320, band: 500), 300)
        XCTAssertEqual(NavEngine.spoken(120, band: 200), 100)
        XCTAssertEqual(NavEngine.spoken(40, band: 50), 50)
    }

    func testSentencesForThePageToRender() {
        let e = NavEngine(route: Self.route, profile: .car, phrases: Self.phrases)
        XCTAssertEqual(e.sentences(), ["In 500 Metern links abbiegen in Hauptstraße.", "In 200 Metern links abbiegen in Hauptstraße.",
                                       "Jetzt links abbiegen in Hauptstraße.", "In 200 Metern ist dein Ziel.", "Du hast dein Ziel erreicht."])
    }

    func testOSRMAnswer() throws {
        let json = """
        {"code":"Ok","routes":[{"duration":95.4,"geometry":{"coordinates":[[16.37,48.2],[16.371234567,48.2]]},
         "legs":[{"steps":[{"name":"","ref":"B1","maneuver":{"type":"depart","location":[16.37,48.2]}},
          {"name":"Ring","maneuver":{"type":"roundabout","modifier":"right","exit":2,"location":[16.371,48.2]}}]}]}]}
        """
        let r = try XCTUnwrap(NavEngine.route(fromOSRM: Data(json.utf8)))
        XCTAssertEqual(r.line[1], [16.37123, 48.2])
        XCTAssertEqual(r.steps, [NavStep(type: "depart", name: "B1", loc: [16.37, 48.2]),
                                 NavStep(type: "roundabout", mod: "right", exit: 2, name: "Ring", loc: [16.371, 48.2])])
        XCTAssertEqual(r.seconds, 95.4)
        XCTAssertNil(NavEngine.route(fromOSRM: Data(#"{"code":"NoRoute"}"#.utf8)))
    }
}
