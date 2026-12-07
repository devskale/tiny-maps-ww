#if os(iOS)
import AppIntents

// The buttons of the Live Activities. The system runs a LiveActivityIntent in the app, not here: the app has a type of
// the same name for each (Sources/TinyMaps/LiveIntents.swift) and does the work; these only give the buttons their
// intent. Keep both files' type names the same.

struct LiveEndNavIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Navigation beenden"
    static let isDiscoverable = false
    func perform() async throws -> some IntentResult { .result() }
}

struct LiveMuteNavIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Ansagen ein oder aus"
    static let isDiscoverable = false
    func perform() async throws -> some IntentResult { .result() }
}

struct LiveEndRideIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Fahrt beenden"
    static let isDiscoverable = false
    func perform() async throws -> some IntentResult { .result() }
}

struct LiveNextDepartureIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Nächste Abfahrt"
    static let isDiscoverable = false
    func perform() async throws -> some IntentResult { .result() }
}

struct LiveEndDepartureIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Abfahrt lösen"
    static let isDiscoverable = false
    func perform() async throws -> some IntentResult { .result() }
}

struct LiveEndFlightIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Folgen beenden"
    static let isDiscoverable = false
    func perform() async throws -> some IntentResult { .result() }
}
#endif
