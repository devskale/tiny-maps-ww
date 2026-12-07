import Foundation

/// What a geo-navigation:// link asks for. iOS hands these to the default navigation app (EU, iOS 18.4 and newer;
/// MapKit "Preparing your app to be the default navigation app"): /directions with a destination (and maybe a
/// source and waypoints), /place with a coordinate or an address. A place is an address, a place's name or
/// "latitude,longitude". No travel mode, no route preferences and no Apple place ids come along.
public enum GeoRequest: Equatable, Sendable {
    case directions(destination: GeoPlace, source: GeoPlace?, waypoints: [GeoPlace])
    case place(GeoPlace)
}

public enum GeoPlace: Equatable, Sendable {
    case coordinate(lat: Double, lon: Double)
    case words(String)

    /// "48.2085,16.3725" (latitude first, as Apple writes it) is a coordinate; anything else is words to search for
    public init?(_ raw: String?) {
        let text = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }
        let parts = text.split(separator: ",", omittingEmptySubsequences: false).map { $0.trimmingCharacters(in: .whitespaces) }
        if parts.count == 2, let lat = Double(parts[0]), let lon = Double(parts[1]), abs(lat) <= 90, abs(lon) <= 180,
           parts.allSatisfy({ $0.range(of: #"^[+-]?\d+(\.\d+)?$"#, options: .regularExpression) != nil }) {
            self = .coordinate(lat: lat, lon: lon)
        } else {
            self = .words(String(text.prefix(200)))
        }
    }
}

public enum GeoNavigation {
    public static let scheme = "geo-navigation"

    /// nil for anything that is not a geo-navigation link this app can follow
    public static func parse(_ url: URL) -> GeoRequest? {
        guard url.scheme?.lowercased() == scheme, let c = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        // geo-navigation:///directions?... and geo-navigation://directions?... alike
        let action = ((c.host ?? "") + c.path).trimmingCharacters(in: CharacterSet(charactersIn: "/")).lowercased()
        let items = c.queryItems ?? []
        let first = { (name: String) in items.first { $0.name.lowercased() == name }?.value }
        switch action {
        case "directions":
            guard let destination = GeoPlace(first("destination")) else { return nil }
            let waypoints = items.filter { $0.name.lowercased() == "waypoint" }.compactMap { GeoPlace($0.value) }
            return .directions(destination: destination, source: GeoPlace(first("source")), waypoints: waypoints)
        case "place":
            if let raw = first("coordinate"), case .coordinate? = GeoPlace(raw) { return GeoPlace(raw).map(GeoRequest.place) }
            return GeoPlace(first("address")).map(GeoRequest.place)
        default:
            return nil
        }
    }
}
