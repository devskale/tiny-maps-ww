import XCTest
@testable import AppCore

final class ByteRangeTests: XCTestCase {
    func testRanges() {
        let size = 1000
        let cases: [(String?, ByteRange)] = [
            (nil, .whole),
            ("bytes=0-99", .part(lower: 0, upper: 99)),
            ("bytes=0-1", .part(lower: 0, upper: 1)),
            ("bytes=0-0", .part(lower: 0, upper: 0)),
            ("bytes=500-", .part(lower: 500, upper: 999)),
            ("bytes=990-2000", .part(lower: 990, upper: 999)),
            ("bytes=-100", .part(lower: 900, upper: 999)),
            ("bytes=-2000", .part(lower: 0, upper: 999)),
            ("BYTES=1-2", .part(lower: 1, upper: 2)),
            (" bytes = 1 - 2 ", .whole),
            ("bytes= 1-2", .part(lower: 1, upper: 2)),
            // past the end
            ("bytes=1000-", .unsatisfiable),
            ("bytes=5000-6000", .unsatisfiable),
            ("bytes=-0", .unsatisfiable),
            // what the app does not take apart: the whole file
            ("bytes=5-1", .whole),
            ("bytes=0-1,5-6", .whole),
            ("items=0-1", .whole),
            ("bytes=a-b", .whole),
            ("bytes=-", .whole),
            ("bytes=", .whole),
            ("bytes=1", .whole),
            ("bytes=99999999999999999999999-", .whole),
        ]
        for (header, expected) in cases {
            XCTAssertEqual(ByteRange.parse(header, size: size), expected, header ?? "nil")
        }
    }

    func testEmptyFile() {
        XCTAssertEqual(ByteRange.parse("bytes=0-", size: 0), .unsatisfiable)
        XCTAssertEqual(ByteRange.parse("bytes=-1", size: 0), .unsatisfiable)
        XCTAssertEqual(ByteRange.parse(nil, size: 0), .whole)
    }
}
