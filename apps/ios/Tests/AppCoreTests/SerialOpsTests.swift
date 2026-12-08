import XCTest
@testable import AppCore

/// The speech recognition's operations one at a time: a begin that waits on the analyzer is not overtaken by the
/// cancel and the next begin that rapid taps send after it
@MainActor
final class SerialOpsTests: XCTestCase {
    @MainActor final class Log {
        var lines: [String] = []
        var running = 0, most = 0
    }

    func testOperationsRunInOrderAndNeverOverlap() async {
        let ops = SerialOps()
        let log = Log()
        func op(_ name: String, _ ms: Int) -> @MainActor () async -> Void {
            {
                log.running += 1; log.most = max(log.most, log.running)
                log.lines.append(name + " in")
                try? await Task.sleep(for: .milliseconds(ms))
                log.lines.append(name + " out")
                log.running -= 1
            }
        }
        // (taps: begin, cancel, begin, finish, cancel; the first begin the slowest)
        ops.add(op("begin1", 60))
        ops.add(op("cancel1", 5))
        ops.add(op("begin2", 30))
        ops.add(op("finish2", 10))
        ops.add(op("cancel2", 1))
        XCTAssertEqual(ops.waiting, 5)
        await ops.idle()
        XCTAssertEqual(log.most, 1, "never two at once")
        XCTAssertEqual(log.lines, ["begin1 in", "begin1 out", "cancel1 in", "cancel1 out", "begin2 in", "begin2 out",
                                   "finish2 in", "finish2 out", "cancel2 in", "cancel2 out"])
        XCTAssertEqual(ops.waiting, 0)
    }

    func testAnOperationAddedWhileOthersRunWaitsForThem() async {
        let ops = SerialOps()
        let log = Log()
        for i in 0..<20 {
            ops.add {
                if i % 3 == 0 { try? await Task.sleep(for: .milliseconds(3)) }
                log.lines.append("\(i)")
                // (one added from inside a running one goes after everything already there)
                if i == 5 { ops.add { log.lines.append("late") } }
            }
        }
        await ops.idle()
        XCTAssertEqual(log.lines, (0..<20).map { "\($0)" } + ["late"])
    }
}
