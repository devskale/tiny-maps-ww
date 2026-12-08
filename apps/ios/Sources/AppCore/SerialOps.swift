/// Operations that must never overlap, run one after another in the order they came, each to its end before the next
/// starts, also across their own suspension points (the voice search's speech recognition, SpeechController: a turn's
/// begin, finish and cancel each wait on Apple's analyzer; a tap that comes meanwhile must not start a second one
/// beside it). In AppCore so the order is tested on Linux.
@MainActor
public final class SerialOps {
    private var tail: Task<Void, Never>?
    /// operations added and not yet ended (the running one counts)
    public private(set) var waiting = 0

    public init() {}

    public func add(_ op: @escaping @MainActor () async -> Void) {
        let before = tail
        waiting += 1
        tail = Task { @MainActor in
            await before?.value
            await op()
            self.waiting -= 1
        }
    }

    /// returns once everything added so far has ended
    public func idle() async {
        while let t = tail {
            await t.value
            if tail == t { return }
        }
    }
}
