#if canImport(ActivityKit)
import ActivityKit

/// The one kind of Live Activity tiny maps has: what it is about never changes while it runs (`kind`), what it shows
/// does (`LiveState`). The app (LiveController) starts, updates and ends it; the widget extension (TinyMapsLive) draws
/// it in the Dynamic Island, on the lock screen and in StandBy.
public struct LiveAttributes: ActivityAttributes {
    public typealias ContentState = LiveState
    public var kind: LiveKind

    public init(kind: LiveKind) { self.kind = kind }
}
#endif
