import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// One answer of a service as it came, a redirect included: the client decides about redirects itself.
public struct UpstreamResponse: Sendable {
    public var status: Int
    public var contentType: String?
    public var location: String?
    public var body: Data

    public init(status: Int, contentType: String? = nil, location: String? = nil, body: Data = Data()) {
        self.status = status
        self.contentType = contentType
        self.location = location
        self.body = body
    }
}

/// One GET to a service that follows no redirect and reads the answer to its end. URLSessionTransport on the phone;
/// the tests put in their own.
public protocol UpstreamTransport: Sendable {
    /// origin: the Origin header for this one host, or nil for none
    func get(_ url: URL, userAgent: String, origin: String?, timeout: TimeInterval) async throws -> UpstreamResponse
}

/// What goes back to the page for a /__up/ request: the service's status, body and Content-Type, or the app's own
/// error (502, 504) as plain text.
public struct UpstreamReply: Sendable, Equatable {
    public let status: Int
    public let contentType: String?
    public let body: Data

    public init(status: Int, contentType: String?, body: Data) {
        self.status = status
        self.contentType = contentType
        self.body = body
    }

    static func plain(_ status: Int, _ text: String) -> UpstreamReply {
        UpstreamReply(status: status, contentType: "text/plain; charset=utf-8", body: Data(text.utf8))
    }
}

/// /__up/ as docs/apps.md has it, and local/phone/serve.mjs on a desktop computer: the app's user agent and nothing
/// of the page's request, redirects only to https addresses on the list (without a port, at most maxRedirects),
/// one time limit for the whole exchange, and one more try when a service gives no answer or its answer breaks off.
public struct UpstreamClient: Sendable {
    let hosts: Set<String>
    let origins: [String: String]
    let userAgent: String
    let timeout: Duration
    let maxRedirects: Int
    let transport: any UpstreamTransport

    public init(manifest: AppManifest, transport: any UpstreamTransport) {
        self.init(hosts: Set(manifest.upstream.hosts), origins: manifest.upstream.origins ?? [:], userAgent: manifest.upstream.userAgent,
                  timeout: .milliseconds(Int(manifest.upstream.timeoutSeconds * 1000)),
                  maxRedirects: manifest.upstream.maxRedirects, transport: transport)
    }

    init(hosts: Set<String>, origins: [String: String] = [:], userAgent: String, timeout: Duration, maxRedirects: Int, transport: any UpstreamTransport) {
        self.hosts = hosts
        self.origins = origins
        self.userAgent = userAgent
        self.timeout = timeout
        self.maxRedirects = maxRedirects
        self.transport = transport
    }

    /// The answer for the page, or nil when the page gave up on the request (the task was cancelled): then nothing
    /// may go back.
    public func ask(_ first: URL) async -> UpstreamReply? {
        let clock = ContinuousClock()
        let deadline = clock.now.advanced(by: timeout)
        for tries in 1... {
            var target = first
            do {
                for hops in 0... {
                    let left = clock.now.duration(to: deadline)
                    guard left > .zero else { throw Expired() }
                    let (url, agent, transport) = (target, userAgent, transport)
                    let origin = target.host.flatMap { origins[$0.lowercased()] }
                    let up = try await within(deadline) { try await transport.get(url, userAgent: agent, origin: origin, timeout: left.seconds) }
                    guard (300...399).contains(up.status) else {
                        return UpstreamReply(status: up.status, contentType: up.contentType, body: up.body)
                    }
                    // a redirect: followed only to another address on the list, and only so often
                    guard hops < maxRedirects, let next = follow(up.location, from: target) else {
                        return .plain(502, "redirected off the list")
                    }
                    target = next
                }
            } catch {
                if Task.isCancelled { return nil }
                if error is Expired || clock.now >= deadline { return .plain(504, "upstream timeout") }
                // no answer, or one that broke off, is asked once more: here an HTTP/2 connection to data.wien.gv.at
                // that had been idle for a moment broke off the requests sent on it (see docs/apps.md). Never an
                // answer with an error status: that went back above
                if tries < 2 { continue }
                return .plain(502, "upstream unreachable")
            }
        }
        return nil
    }

    /// Where a redirect leads, when that is an address the app may ask: https, a host on the list, no port, no
    /// user name
    func follow(_ location: String?, from target: URL) -> URL? {
        guard let location, let next = URL(string: location, relativeTo: target)?.absoluteURL,
              next.scheme?.lowercased() == "https", next.port == nil, next.user == nil, next.password == nil,
              let host = next.host?.lowercased(), hosts.contains(host) else { return nil }
        return next
    }
}

struct Expired: Error {}

/// work, given up when the deadline comes first (the clock is the one ask() measures with)
func within<T: Sendable>(_ deadline: ContinuousClock.Instant, _ work: @escaping @Sendable () async throws -> T) async throws -> T {
    try await withThrowingTaskGroup(of: T.self) { group in
        group.addTask { try await work() }
        group.addTask {
            try await Task.sleep(until: deadline, clock: .continuous)
            throw Expired()
        }
        defer { group.cancelAll() }
        guard let first = try await group.next() else { throw Expired() }
        return first
    }
}

extension Duration {
    var seconds: TimeInterval {
        let (s, atto) = components
        return TimeInterval(s) + TimeInterval(atto) / 1e18
    }
}

/// The phone's side of /__up/: an ephemeral session without a cookie store or a cache, that follows no redirect
/// itself (UpstreamClient checks every hop against the list).
public final class URLSessionTransport: UpstreamTransport, @unchecked Sendable {
    // immutable after init, and URLSession may be used from any thread
    private let session: URLSession

    public init() {
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.urlCache = nil
        config.urlCredentialStorage = nil
        config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        session = URLSession(configuration: config, delegate: NoRedirects(), delegateQueue: nil)
    }

    public func get(_ url: URL, userAgent: String, origin: String?, timeout: TimeInterval) async throws -> UpstreamResponse {
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: timeout)
        request.httpMethod = "GET"
        request.httpShouldHandleCookies = false
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        if let origin { request.setValue(origin, forHTTPHeaderField: "Origin") }
        let (body, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        // a session that followed a redirect after all would have asked an address nobody checked: handed back as a
        // redirect without an address, which the client refuses (502)
        if let final = http.url, final.host?.lowercased() != url.host?.lowercased() || final.path != url.path {
            return UpstreamResponse(status: 302, location: nil)
        }
        return UpstreamResponse(status: http.statusCode, contentType: http.value(forHTTPHeaderField: "Content-Type"),
                                location: http.value(forHTTPHeaderField: "Location"), body: body)
    }
}

/// Every redirect is handed back as it is, never followed by the session
private final class NoRedirects: NSObject, URLSessionTaskDelegate, Sendable {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
