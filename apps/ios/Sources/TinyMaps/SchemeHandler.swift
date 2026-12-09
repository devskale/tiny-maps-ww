#if os(iOS)
import AppCore
import Foundation
import WebKit

/// The app's own address, tinymaps://app (docs/apps.md): every page, every file of the bundle and /__up/ come from
/// here, and nothing else does. The files come from the bundle in the app (the folder Web, built by
/// scripts/app_bundle.py), /__up/ from the open services worker.js asks inside the page.
@MainActor
final class AppSchemeHandler: NSObject, WKURLSchemeHandler {
    nonisolated static let scheme = "tinymaps"
    nonisolated static let host = "app"

    // the files: an update's own first, then the bundle's (FileView, UpdateManager); replaced when an update is
    // switched on or rolled back, before the page loads again
    private var view: FileView
    private var router: Router
    private var upstream: UpstreamClient
    private var userAgent: String
    // the requests still being answered, by task: a task WebKit has stopped gets nothing more (WebKit would raise an
    // exception), and its request to a service is called off
    private var running: [ObjectIdentifier: Task<Void, Never>] = [:]

    init(view: FileView, manifest: AppManifest) {
        self.view = view
        self.router = Self.router(view, manifest)
        self.upstream = UpstreamClient(manifest: manifest, transport: URLSessionTransport())
        self.userAgent = manifest.upstream.userAgent
    }

    func setView(_ view: FileView, manifest: AppManifest) {
        self.view = view
        router = Self.router(view, manifest)
        upstream = UpstreamClient(manifest: manifest, transport: URLSessionTransport())
        userAgent = manifest.upstream.userAgent
    }

    private static func router(_ view: FileView, _ manifest: AppManifest) -> Router {
        Router(manifest: manifest) { path in
            guard let url = view.url(path) else { return false }
            var folder: ObjCBool = false
            return FileManager.default.fileExists(atPath: url.path, isDirectory: &folder) && !folder.boolValue
        }
    }

    nonisolated static func isApp(_ url: URL) -> Bool {
        url.scheme?.lowercased() == scheme && url.host?.lowercased() == host
    }

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        let request = task.request
        guard let url = request.url else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        let method = request.httpMethod ?? "GET"
        let answer = router.answer(method: method, url: url.absoluteString)
        let range = request.value(forHTTPHeaderField: "Range")
        let type = answer.filePath.map { router.manifest.contentType(of: $0) } ?? ""
        let (view, upstream, agent) = (self.view, self.upstream, self.userAgent)
        let key = ObjectIdentifier(task)
        running[key] = Task {
            let reply: Reply?
            switch answer {
            case .refused(let status, let reason):
                reply = .plain(status, reason)
            case .upstream(let target):
                reply = await upstream.ask(target).map { up in
                    let mime = up.contentType?.split(separator: ";", maxSplits: 1).first?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
                    if mime == "text/html" || mime == "application/xhtml+xml" || mime == "image/svg+xml" {
                        return Reply.plain(415, "unsupported upstream type")
                    }
                    var h: [String: String] = [
                        "Content-Security-Policy": "default-src 'none'; sandbox",
                        "X-Content-Type-Options": "nosniff",
                        "Content-Disposition": "attachment",
                    ]
                    if let ct = up.contentType { h["Content-Type"] = ct }
                    return Reply(status: up.status, headers: h, body: up.body)
                }
            case .remote(let path, let source):
                // fetched from the website the first time, then kept (RemoteFiles); not to be had: 404, as online
                if let file = await RemoteFiles.shared.file(path, from: source, userAgent: agent) {
                    reply = await Self.read(file, status: 200, type: type, range: range, head: method == "HEAD")
                } else {
                    reply = .plain(404, "not on this device and not to be had now")
                }
            case .file(let path, let status):
                if let file = view.url(path) {
                    reply = await Self.read(file, status: status, type: type, range: range, head: method == "HEAD")
                } else {
                    reply = .plain(404, "not found")
                }
            }
            // WebKit may have stopped the task meanwhile (the page gave up on it): then it gets nothing more
            guard running.removeValue(forKey: key) != nil else { return }
            guard let reply, let response = HTTPURLResponse(url: url, statusCode: reply.status, httpVersion: "HTTP/1.1", headerFields: reply.headers) else {
                task.didFailWithError(URLError(.cannotParseResponse))
                return
            }
            task.didReceive(response)
            if !reply.body.isEmpty { task.didReceive(reply.body) }
            task.didFinish()
        }
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {
        running.removeValue(forKey: ObjectIdentifier(task))?.cancel()
    }

    /// A file of the bundle, read away from the main thread (the voice's model is 20 MB). With a Range header the
    /// part asked for (206): the audio element asks its sound files in pieces.
    @concurrent
    private nonisolated static func read(_ file: URL, status: Int, type: String, range: String?, head: Bool) async -> Reply {
        guard let data = try? Data(contentsOf: file, options: .alwaysMapped) else { return .plain(500, "unreadable") }
        var headers = ["Content-Type": type, "Accept-Ranges": "bytes"]
        switch status == 200 ? ByteRange.parse(range, size: data.count) : .whole {
        case .whole:
            headers["Content-Length"] = String(data.count)
            return Reply(status: status, headers: headers, body: head ? Data() : data)
        case .part(let lower, let upper):
            headers["Content-Length"] = String(upper - lower + 1)
            headers["Content-Range"] = "bytes \(lower)-\(upper)/\(data.count)"
            return Reply(status: 206, headers: headers, body: head ? Data() : data.subdata(in: lower..<(upper + 1)))
        case .unsatisfiable:
            return Reply(status: 416, headers: ["Content-Range": "bytes */\(data.count)", "Content-Type": "text/plain; charset=utf-8"], body: Data())
        }
    }
}

/// One answer as it goes back to WebKit
struct Reply: Sendable {
    let status: Int
    let headers: [String: String]
    let body: Data

    static func plain(_ status: Int, _ text: String) -> Reply {
        Reply(status: status, headers: ["Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff"], body: Data(text.utf8))
    }
}

private extension Answer {
    var filePath: String? {
        if case .file(let path, _) = self { return path }
        if case .remote(let path, _) = self { return path }
        return nil
    }
}
#endif
