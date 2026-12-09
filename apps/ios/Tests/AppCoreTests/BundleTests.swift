import Foundation
import XCTest
@testable import AppCore
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The router over a real bundle of scripts/app_bundle.py, when TINYMAPS_BUNDLE names one (the folder Web the app
/// carries): every route and every file is answered as the app will answer it.
final class BundleTests: XCTestCase {
    func bundle() throws -> URL {
        guard let path = ProcessInfo.processInfo.environment["TINYMAPS_BUNDLE"] else {
            throw XCTSkip("TINYMAPS_BUNDLE names no bundle (python3 -I scripts/app_bundle.py <dir>)")
        }
        return URL(fileURLWithPath: path, isDirectory: true)
    }

    func testEveryRouteAndEveryFile() throws {
        let root = try bundle()
        let manifest = try AppManifest.load(bundle: root)
        // (no Nominatim: only api.nenaj.at asks it, for everyone together; scripts/app_bundle.py NOT_ASKED)
        XCTAssertEqual(Set(manifest.upstream.hosts), ["www.wienerlinien.at", "routing.openstreetmap.de", "valhalla1.openstreetmap.de",
                                                      "photon.komoot.io", "gbfs.nextbike.net", "data.wien.gv.at",
                                                      "warnungen.zamg.at", "gis.lfrz.gv.at", "openholidaysapi.org",
                                                      "air.nenaj.at", "rail.nenaj.at", "charge.nenaj.at", "api.nenaj.at"])
        // tiny maps' own relays, the shared API among them, are asked as the website (and nothing else is)
        XCTAssertEqual(manifest.upstream.origins, ["air.nenaj.at": "https://maps.nenaj.at", "rail.nenaj.at": "https://maps.nenaj.at",
                                                   "charge.nenaj.at": "https://maps.nenaj.at", "api.nenaj.at": "https://maps.nenaj.at"])
        XCTAssertEqual(manifest.upstream.path, "/__up/")
        XCTAssertFalse(manifest.upstream.userAgent.lowercased().hasPrefix("tiny"))
        let isFile: @Sendable (String) -> Bool = { path in
            var folder: ObjCBool = false
            return FileManager.default.fileExists(atPath: root.appendingPathComponent(path).path, isDirectory: &folder) && !folder.boolValue
        }
        let router = Router(manifest: manifest, isFile: isFile)
        for (path, file) in manifest.routes {
            XCTAssertEqual(router.answer(method: "GET", url: "tinymaps://app" + path), .file(path: file, status: 200), path)
        }
        XCTAssertEqual(router.answer(method: "GET", url: "tinymaps://app/wien#map=15/48.2/16.37/0/0"), .file(path: "c/wien.html", status: 200))
        XCTAssertEqual(router.answer(method: "GET", url: "tinymaps://app/welt/"), .file(path: "c/welt.html", status: 200))
        XCTAssertEqual(router.answer(method: "GET", url: "tinymaps://app/"), .file(path: "c/welt.html", status: 200))
        XCTAssertEqual(router.answer(method: "GET", url: "tinymaps://app/oesterreich"), .file(path: "oesterreich.html", status: 200))

        // every file of the bundle by its own path (a path of the route table goes to its page: /index.html is
        // Austria), with a type of the table (only the models are octet-stream)
        let walker = FileManager.default.enumerator(at: root, includingPropertiesForKeys: [.isRegularFileKey])!
        var count = 0
        let rootPath = root.standardizedFileURL.path
        for case let url as URL in walker where (try? url.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true {
            let path = String(url.standardizedFileURL.path.dropFirst(rootPath.count + 1))
            let expected = manifest.routes["/" + path] ?? path
            XCTAssertEqual(router.answer(method: "GET", url: "tinymaps://app/" + path + "?v=1"), .file(path: expected, status: 200), path)
            let ext = String(path.split(separator: ".").last ?? "")
            XCTAssertNotNil(manifest.types[ext], "no type for \(path)")
            count += 1
        }
        XCTAssertGreaterThan(count, 1000)
        XCTAssertEqual(manifest.contentType(of: "phone/layer.mjs"), "text/javascript; charset=utf-8")
        XCTAssertEqual(manifest.contentType(of: "maplibre-gl-worker.mjs"), "text/javascript; charset=utf-8")
        // the pages are the app's: marked, with the layer first, without the analytics beacon
        let wien = try String(contentsOf: root.appendingPathComponent("c/wien.html"), encoding: .utf8)
        XCTAssertTrue(wien.contains("data-app=\"phone\""))
        XCTAssertTrue(wien.contains("src=\"/phone/layer.mjs\""))
        XCTAssertFalse(wien.contains("cloudflareinsights"))
        XCTAssertFalse(FileManager.default.fileExists(atPath: root.appendingPathComponent("sw.js").path))
    }

    /// URLSessionTransport against a server that answers with a redirect (TINYMAPS_REDIRECT_URL): handed back, not
    /// followed. Swift's Foundation on Linux is not the phone's, so this checks the code, not iOS.
    func testTheSessionFollowsNoRedirect() async throws {
        guard let address = ProcessInfo.processInfo.environment["TINYMAPS_REDIRECT_URL"], let url = URL(string: address) else {
            throw XCTSkip("TINYMAPS_REDIRECT_URL names no server")
        }
        let answer = try await URLSessionTransport().get(url, userAgent: "nenaj-maps-app/test", origin: nil, timeout: 10)
        XCTAssertTrue((300...399).contains(answer.status), "\(answer.status)")
        XCTAssertNotNil(answer.location)
    }
}
