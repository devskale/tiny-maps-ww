import Foundation

/// One byte range of a file, from a request's Range header. WebKit's media loader asks the sound files of an audio
/// element (the radio's announcements, /sfx/*.mp3) in pieces and may refuse to play an answer without them, so files
/// are answered by range when asked that way. Only one range: a list of several is answered with the whole file,
/// as RFC 9110 lets a server do.
public enum ByteRange: Equatable, Sendable {
    /// no range asked, or one the app does not take apart: the whole file, status 200
    case whole
    /// bytes lower...upper of the file (both included), status 206
    case part(lower: Int, upper: Int)
    /// a range that starts past the end of the file, status 416
    case unsatisfiable

    public static func parse(_ header: String?, size: Int) -> ByteRange {
        guard let header else { return .whole }
        let spec = header.trimmingCharacters(in: .whitespaces)
        guard spec.lowercased().hasPrefix("bytes=") else { return .whole }
        let set = spec.dropFirst("bytes=".count).trimmingCharacters(in: .whitespaces)
        guard !set.contains(","), let dash = set.firstIndex(of: "-") else { return .whole }
        let first = set[..<dash].trimmingCharacters(in: .whitespaces), last = set[set.index(after: dash)...].trimmingCharacters(in: .whitespaces)
        guard first.allSatisfy(\.isASCIIDigit), last.allSatisfy(\.isASCIIDigit), !(first.isEmpty && last.isEmpty) else { return .whole }
        if first.isEmpty {
            // the last n bytes
            guard let n = Int(last) else { return .whole }
            if n == 0 || size == 0 { return .unsatisfiable }
            return .part(lower: max(0, size - n), upper: size - 1)
        }
        guard let lower = Int(first) else { return .whole }
        if lower >= size { return .unsatisfiable }
        guard !last.isEmpty else { return .part(lower: lower, upper: size - 1) }
        guard let upper = Int(last) else { return .part(lower: lower, upper: size - 1) }
        if upper < lower { return .whole }
        return .part(lower: lower, upper: min(upper, size - 1))
    }
}

private extension Character {
    var isASCIIDigit: Bool { isASCII && isNumber }
}
