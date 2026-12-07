#if os(iOS)
import AppIntents
import Foundation

/* Siri and the Shortcuts app (Bogen file "tiny vienna", page "iOS App"). A sentence for Siri can hold no free words,
   only a value Siri knows beforehand: so "Navigiere mit tiny maps" asks "Wohin?" and takes any words, and the saved
   places of the map (home, work, the favourites, sent by the page: Places) can be named in the sentence itself. The
   sentences are German in the source (the app's development language) and English in en.lproj/AppShortcuts.strings. */

/// The saved places of the map, as the page last sent them (bridge op "favs"). Kept on the device for Siri, which may
/// ask while the app is closed.
enum Places {
    struct Saved: Codable, Sendable {
        let kind: String
        let name: String
        let pos: [Double]
    }

    private static let key = "tinymaps.places"

    static func all() -> [Saved] {
        guard let data = UserDefaults.standard.data(forKey: key), let list = try? JSONDecoder().decode([Saved].self, from: data) else { return [] }
        return list.filter { $0.pos.count == 2 }
    }

    /// from the page; Siri learns the new names when they changed
    static func update(_ raw: Any?) {
        guard let raw, let data = try? JSONSerialization.data(withJSONObject: raw),
              let list = try? JSONDecoder().decode([Saved].self, from: data) else { return }
        let old = UserDefaults.standard.data(forKey: key)
        let new = (try? JSONEncoder().encode(list)) ?? Data()
        guard old != new else { return }
        UserDefaults.standard.set(new, forKey: key)
        TinyMapsShortcuts.updateAppShortcutParameters()
    }

    static func first(kind: String) -> Saved? { all().first { $0.kind == kind } }
}

/// A saved place of the map, for Siri and the Shortcuts app
struct PlaceEntity: AppEntity {
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Ort"
    static let defaultQuery = PlaceQuery()

    let id: String
    let name: String
    let lon: Double
    let lat: Double

    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }

    init(_ saved: Places.Saved) {
        let words = ["home": String(localized: "Zuhause"), "work": String(localized: "Arbeit")]
        name = saved.kind == "star" ? saved.name : (words[saved.kind] ?? saved.name)
        lon = saved.pos[0]
        lat = saved.pos[1]
        id = "\(saved.kind):\(AppRouter.coord(lon, lat))"
    }
}

struct PlaceQuery: EntityQuery {
    func entities(for identifiers: [String]) async throws -> [PlaceEntity] {
        Places.all().map(PlaceEntity.init).filter { identifiers.contains($0.id) }
    }

    func suggestedEntities() async throws -> [PlaceEntity] {
        Places.all().map(PlaceEntity.init).filter { !$0.name.isEmpty }
    }
}

/// "Navigiere mit tiny maps": Siri asks where to, any words
struct NavigateIntent: AppIntent {
    static let title: LocalizedStringResource = "Navigieren"
    static let description = IntentDescription("Startet eine Navigation zu einem Ort, einer Adresse oder einer Haltestelle.")
    static let openAppWhenRun = true

    @Parameter(title: "Ziel", requestValueDialog: "Wohin?")
    var destination: String

    @MainActor
    func perform() async throws -> some IntentResult {
        AppRouter.shared.navigate(to: .words(destination))
        return .result()
    }
}

/// "Navigiere mit tiny maps zu <Ort>": a saved place
struct NavigateToPlaceIntent: AppIntent {
    static let title: LocalizedStringResource = "Zu einem gespeicherten Ort navigieren"
    static let openAppWhenRun = true

    @Parameter(title: "Ort")
    var place: PlaceEntity

    @MainActor
    func perform() async throws -> some IntentResult {
        AppRouter.shared.navigate(to: .place(lon: place.lon, lat: place.lat, name: place.name))
        return .result()
    }
}

/// "Navigiere mit tiny maps nach Hause"
struct NavigateHomeIntent: AppIntent {
    static let title: LocalizedStringResource = "Nach Hause navigieren"
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        AppRouter.shared.navigate(to: Places.first(kind: "home").map { .place(lon: $0.pos[0], lat: $0.pos[1], name: String(localized: "Zuhause")) }
            ?? .words(String(localized: "Zuhause")))
        return .result()
    }
}

/// "Navigiere mit tiny maps zur Arbeit"
struct NavigateWorkIntent: AppIntent {
    static let title: LocalizedStringResource = "Zur Arbeit navigieren"
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        AppRouter.shared.navigate(to: Places.first(kind: "work").map { .place(lon: $0.pos[0], lat: $0.pos[1], name: String(localized: "Arbeit")) }
            ?? .words(String(localized: "Arbeit")))
        return .result()
    }
}

/// "Zeig <Ort> in tiny maps": a saved place on the map, its card open
struct ShowPlaceIntent: AppIntent {
    static let title: LocalizedStringResource = "Ort auf der Karte zeigen"
    static let openAppWhenRun = true

    @Parameter(title: "Ort")
    var place: PlaceEntity

    @MainActor
    func perform() async throws -> some IntentResult {
        AppRouter.shared.show(.place(lon: place.lon, lat: place.lat, name: place.name))
        return .result()
    }
}

/// "Beende die Navigation in tiny maps": also with the iPhone locked, without opening the app
struct StopNavigationIntent: AppIntent {
    static let title: LocalizedStringResource = "Navigation beenden"
    static let openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let was = NavController.shared.active
        NavController.shared.stop("siri")
        return .result(dialog: was ? "Navigation beendet." : "Es läuft keine Navigation.")
    }
}

struct TinyMapsShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: NavigateIntent(), phrases: [
            "Navigiere mit \(.applicationName)",
            "Starte eine Navigation mit \(.applicationName)",
        ], shortTitle: "Navigieren", systemImageName: "location.north.line")
        AppShortcut(intent: NavigateHomeIntent(), phrases: [
            "Navigiere mit \(.applicationName) nach Hause",
            "Bring mich mit \(.applicationName) nach Hause",
        ], shortTitle: "Nach Hause", systemImageName: "house")
        AppShortcut(intent: NavigateWorkIntent(), phrases: [
            "Navigiere mit \(.applicationName) zur Arbeit",
        ], shortTitle: "Zur Arbeit", systemImageName: "briefcase")
        AppShortcut(intent: NavigateToPlaceIntent(), phrases: [
            "Navigiere mit \(.applicationName) zu \(\.$place)",
            "Navigiere mit \(.applicationName) nach \(\.$place)",
        ], shortTitle: "Zu einem Ort", systemImageName: "heart")
        AppShortcut(intent: StopNavigationIntent(), phrases: [
            "Beende die Navigation in \(.applicationName)",
            "Stopp die Navigation in \(.applicationName)",
        ], shortTitle: "Navigation beenden", systemImageName: "xmark.circle")
        AppShortcut(intent: ShowPlaceIntent(), phrases: [
            "Zeig \(\.$place) in \(.applicationName)",
        ], shortTitle: "Ort zeigen", systemImageName: "map")
    }
}
#endif
