#if os(iOS)
import AppIntents

// The buttons of the Live Activities (the expanded Dynamic Island). The system runs them here, in the app, also while
// it is in the background or after starting it for this; the widget extension has a type of the same name for each
// (Sources/TinyMapsLive/LiveIntents.swift), which only gives the button its intent. Keep both files' type names the
// same. They are not offered in the Shortcuts app.

struct LiveEndNavIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Navigation beenden"
    static let isDiscoverable = false

    @MainActor
    func perform() async throws -> some IntentResult {
        await LiveController.shared.pressed(.endNav)
        return .result()
    }
}

struct LiveMuteNavIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Ansagen ein oder aus"
    static let isDiscoverable = false

    @MainActor
    func perform() async throws -> some IntentResult {
        await LiveController.shared.pressed(.muteNav)
        return .result()
    }
}

struct LiveEndRideIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Fahrt beenden"
    static let isDiscoverable = false

    @MainActor
    func perform() async throws -> some IntentResult {
        await LiveController.shared.pressed(.endRide)
        return .result()
    }
}

struct LiveNextDepartureIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Nächste Abfahrt"
    static let isDiscoverable = false

    @MainActor
    func perform() async throws -> some IntentResult {
        await LiveController.shared.pressed(.nextDeparture)
        return .result()
    }
}

struct LiveEndDepartureIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Abfahrt lösen"
    static let isDiscoverable = false

    @MainActor
    func perform() async throws -> some IntentResult {
        await LiveController.shared.pressed(.endDeparture)
        return .result()
    }
}

struct LiveEndFlightIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Folgen beenden"
    static let isDiscoverable = false

    @MainActor
    func perform() async throws -> some IntentResult {
        await LiveController.shared.pressed(.endFlight)
        return .result()
    }
}
#endif
