import Foundation
import XCTest
@testable import AppCore

/// A manifest as scripts/app_bundle.py writes it, cut down to what the tests ask
let testManifest: AppManifest = {
    let json = """
    {"format": 1, "stamp": "test", "notFound": "404.html", "remote": {"prefix": "/asr/", "base": "https://maps.nenaj.at"},
     "routes": {"/": "c/oesterreich.html", "/index.html": "c/oesterreich.html", "/wien": "c/wien.html", "/wien/": "c/wien.html",
                "/welt": "c/welt.html", "/welt/": "c/welt.html", "/pixel/": "pixel/index.html"},
     "upstream": {"path": "/__up/", "hosts": ["photon.komoot.io", "routing.openstreetmap.de", "valhalla1.openstreetmap.de", "www.wienerlinien.at"],
                  "userAgent": "nenaj-maps-app/1.0 (+https://github.com/marselnenaj/tiny-maps)", "timeoutSeconds": 20, "maxRedirects": 3},
     "types": {"html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8", "mp3": "audio/mpeg"}}
    """
    return try! JSONDecoder().decode(AppManifest.self, from: Data(json.utf8))
}()

let testFiles: Set<String> = ["c/oesterreich.html", "c/wien.html", "c/welt.html", "pixel/index.html", "404.html", "app.js",
                              "phone/layer.mjs", "phone/app.json", "sfx/horn.mp3"]
let router = Router(manifest: testManifest) { testFiles.contains($0) }

final class RouterTests: XCTestCase {
    func get(_ path: String) -> Answer { router.answer(method: "GET", url: "tinymaps://app" + path) }

    /// the speech models are not in the bundle: fetched from the website by their own path, with the query
    func testFilesFromTheWebsite() {
        XCTAssertEqual(get("/asr/de/encoder.onnx?v=abc"), .remote(path: "asr/de/encoder.onnx", url: URL(string: "https://maps.nenaj.at/asr/de/encoder.onnx?v=abc")!))
        XCTAssertEqual(get("/asr/manifest.json"), .remote(path: "asr/manifest.json", url: URL(string: "https://maps.nenaj.at/asr/manifest.json")!))
        // nothing that is not a plain path, and nothing outside the prefix
        XCTAssertEqual(get("/asr/../app.js"), .file(path: "404.html", status: 404))
        XCTAssertEqual(get("/other/x.onnx"), .file(path: "404.html", status: 404))
    }

    func testPagesByTheRouteTable() {
        XCTAssertEqual(get("/"), .file(path: "c/oesterreich.html", status: 200))
        XCTAssertEqual(get(""), .file(path: "c/oesterreich.html", status: 200))
        XCTAssertEqual(get("/index.html"), .file(path: "c/oesterreich.html", status: 200))
        XCTAssertEqual(get("/wien"), .file(path: "c/wien.html", status: 200))
        XCTAssertEqual(get("/wien/#map=15/48.20850/16.37250/0/0"), .file(path: "c/wien.html", status: 200))
        XCTAssertEqual(get("/welt/?test=1"), .file(path: "c/welt.html", status: 200))
        XCTAssertEqual(get("/pixel/"), .file(path: "pixel/index.html", status: 200))
    }

    func testFilesByTheirPath() {
        XCTAssertEqual(get("/app.js?v=922ef09b83e5"), .file(path: "app.js", status: 200))
        XCTAssertEqual(get("/phone/layer.mjs"), .file(path: "phone/layer.mjs", status: 200))
        XCTAssertEqual(get("/sfx/horn.mp3"), .file(path: "sfx/horn.mp3", status: 200))
        XCTAssertEqual(router.answer(method: "HEAD", url: "tinymaps://app/app.js"), .file(path: "app.js", status: 200))
        // decoded once: an escaped letter is the letter
        XCTAssertEqual(get("/app%2Ejs"), .file(path: "app.js", status: 200))
    }

    func testEverythingElseIsTheNotFoundPage() {
        for path in ["/nothing-here", "/pixel", "/c/", "/wien/extra", "/APP.JS"] {
            XCTAssertEqual(get(path), .file(path: "404.html", status: 404), path)
        }
    }

    func testNothingOutsideTheBundle() {
        // dot segments, hidden files, escaped slashes and dots, empty segments, characters no file of the bundle has
        for path in ["/../etc/passwd", "/%2e%2e/etc/passwd", "/phone/../app.js", "/phone/%2E%2E/app.js", "/.git/config",
                     "/phone/.hidden", "//app.js", "/app.js%00", "/a%20b", "/%E2%86%97", "/app.js%2F", "/%zz", "/c\\wien.html"] {
            XCTAssertEqual(get(path), .file(path: "404.html", status: 404), path)
        }
    }

    func testOnlyGetAndHead() {
        for method in ["POST", "PUT", "DELETE", "OPTIONS", "PATCH"] {
            XCTAssertEqual(router.answer(method: method, url: "tinymaps://app/app.js"), .refused(status: 405, reason: "only GET"), method)
        }
    }

    func testUpstreamKeepsPathAndQueryExactly() {
        let cases = [
            "/__up/photon.komoot.io/api/?q=Mariahilfer%20Stra%C3%9Fe%20120&lang=de&limit=8": "https://photon.komoot.io/api/?q=Mariahilfer%20Stra%C3%9Fe%20120&lang=de&limit=8",
            // a name may come twice, and the order stays
            "/__up/www.wienerlinien.at/ogd_realtime/monitor?stopId=4111&stopId=4118&activateTrafficInfo=stoerungkurz":
                "https://www.wienerlinien.at/ogd_realtime/monitor?stopId=4111&stopId=4118&activateTrafficInfo=stoerungkurz",
            // JSON as Valhalla takes it on a GET: still encoded, nothing decoded and encoded again
            "/__up/valhalla1.openstreetmap.de/trace_attributes?json=%7B%22shape%22%3A%5B%7B%22lat%22%3A48.2%2C%22lon%22%3A16.37%7D%5D%7D":
                "https://valhalla1.openstreetmap.de/trace_attributes?json=%7B%22shape%22%3A%5B%7B%22lat%22%3A48.2%2C%22lon%22%3A16.37%7D%5D%7D",
            "/__up/routing.openstreetmap.de/routed-car/route/v1/driving/16.37250,48.20850;16.34900,48.19650?overview=full&steps=true":
                "https://routing.openstreetmap.de/routed-car/route/v1/driving/16.37250,48.20850;16.34900,48.19650?overview=full&steps=true",
            "/__up/photon.komoot.io": "https://photon.komoot.io/",
            "/__up/photon.komoot.io?q=x": "https://photon.komoot.io/?q=x",
            "/__up/photon.komoot.io/api/?q=x#not-sent": "https://photon.komoot.io/api/?q=x",
        ]
        for (path, expected) in cases {
            guard case .upstream(let url) = get(path) else { return XCTFail("not asked: \(path)") }
            XCTAssertEqual(url.absoluteString, expected)
        }
    }

    func testUpstreamOnlyForTheListAndOnlyGet() {
        for path in ["/__up/example.com/", "/__up/maps.nenaj.at/api/live2?rbl=1", "/__up/world.nenaj.at/", "/__up/PHOTON.KOMOOT.IO/api/",
                     "/__up/photon.komoot.io:8443/api/", "/__up/photon.komoot.io@example.com/", "/__up/photon.komoot.io%2Fexample.com/",
                     "/__up//photon.komoot.io/", "/__up/"] {
            XCTAssertEqual(get(path), .refused(status: 403, reason: "not on the list"), path)
        }
        XCTAssertEqual(router.answer(method: "POST", url: "tinymaps://app/__up/photon.komoot.io/api/?q=x"), .refused(status: 405, reason: "only GET"))
        XCTAssertEqual(router.answer(method: "HEAD", url: "tinymaps://app/__up/photon.komoot.io/api/?q=x"), .refused(status: 405, reason: "only GET"))
    }

    func testSplit() {
        XCTAssertTrue(Router.split("tinymaps://app/a/b?c=d#e") == ("/a/b", "c=d"))
        XCTAssertTrue(Router.split("tinymaps://app?c=d") == ("/", "c=d"))
        XCTAssertTrue(Router.split("tinymaps://app") == ("/", nil))
        XCTAssertTrue(Router.split("tinymaps://app/a?") == ("/a", ""))
        XCTAssertTrue(Router.split("tinymaps://app/a#b?c") == ("/a", nil))
    }

    func testContentTypes() {
        XCTAssertEqual(testManifest.contentType(of: "c/wien.html"), "text/html; charset=utf-8")
        XCTAssertEqual(testManifest.contentType(of: "phone/layer.mjs"), "text/javascript; charset=utf-8")
        XCTAssertEqual(testManifest.contentType(of: "sfx/horn.mp3"), "audio/mpeg")
        XCTAssertEqual(testManifest.contentType(of: "LICENSE"), "application/octet-stream")
        XCTAssertEqual(testManifest.contentType(of: "a.b/file"), "application/octet-stream")
    }
}
