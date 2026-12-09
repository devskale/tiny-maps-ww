package at.nenaj.tinymaps

import android.net.Uri
import android.util.Log
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.SequenceInputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ScheduledThreadPoolExecutor
import java.util.concurrent.ThreadFactory
import java.util.concurrent.TimeUnit

/** The app's one address: the pages, every file of the bundle and /__up/ all come from it (docs/apps.md). */
const val HOST = "appassets.androidplatform.net"
const val ORIGIN = "https://$HOST"
const val TAG = "TinyMaps"

/**
 * The native side of docs/apps.md: answers every request of the page to the app's address. The bundle
 * (scripts/app_bundle.py) lies in the APK's assets as www/, and its phone/app.json says which path is which page,
 * what each kind of file is, and which services /__up/ may ask. worker.js runs inside the page, so a request to /api/
 * never comes here. WebView asks from several threads at once, and every answer is made on the thread that asks.
 * read opens a file of the APK's assets (AssetManager.open); log writes every answer of /__up/ to the log.
 */
class AppServer(private val read: (String) -> InputStream, private val log: Boolean) {
    private val app = JSONObject(read("$ROOT/phone/app.json").bufferedReader().use { it.readText() })

    init {
        check(app.getInt("format") == 1) { "app bundle of format ${app.getInt("format")}: this app reads format 1" }
    }

    private val routes = app.getJSONObject("routes").strings()
    private val types = app.getJSONObject("types").strings()
    private val notFound = app.getString("notFound")
    private val upstream = app.getJSONObject("upstream")
    private val upPath = upstream.getString("path")
    private val hosts = upstream.getJSONArray("hosts").let { a -> List(a.length()) { a.getString(it) }.toSet() }
    private val userAgent = upstream.getString("userAgent")
    // tiny maps' own relays (aircraft, trains, charging) answer only the website's pages: asked with its Origin
    private val origins = upstream.optJSONObject("origins")?.let { o -> o.keys().asSequence().associateWith { o.getString(it) } } ?: emptyMap()
    private val timeLimit = upstream.getLong("timeoutSeconds") * 1000
    private val maxRedirects = upstream.getInt("maxRedirects")

    // The bundle's pages and files on the app's domain (androidx.webkit); the handler gets the path without its
    // first slash, percent-decoded once
    private val files = WebViewAssetLoader.Builder()
        .setDomain(HOST)
        .addPathHandler("/") { path -> file("/$path") }
        .build()

    /** The answer to a request of the page, or null for every other address (the map tiles: from the internet). */
    fun answer(request: WebResourceRequest): WebResourceResponse? {
        val url = request.url
        if (url.scheme != "https" || url.authority != HOST) return null
        return try {
            when {
                url.encodedPath.orEmpty().startsWith(upPath) -> {
                    val dest = request.requestHeaders["Sec-Fetch-Dest"]?.lowercase()
                    val mode = request.requestHeaders["Sec-Fetch-Mode"]?.lowercase()
                    when {
                        request.isForMainFrame || dest == "document" || mode == "navigate" -> plain(403, "not for navigation")
                        request.method == "GET" -> ask(url)
                        else -> plain(405, "only GET")
                    }
                }
                request.method != "GET" && request.method != "HEAD" -> plain(405, "only GET")
                else -> files.shouldInterceptRequest(url) ?: plain(404, "not found")
            }
        } catch (e: RuntimeException) {
            // an answer whatever went wrong: an exception thrown here would close the app
            Log.e(TAG, "no answer for ${url.encodedPath}", e)
            plain(500, "error")
        }
    }

    // A page by the route table, any other path as the file of that name, anything else the not-found page
    private fun file(path: String): WebResourceResponse {
        val name = routes[path] ?: path.removePrefix("/")
        bundled(name)?.let { return respond(200, "OK", name, it) }
        return respond(404, "Not Found", notFound, bundled(notFound) ?: ByteArrayInputStream(ByteArray(0)))
    }

    // A file of the bundle; never a path with an empty segment or a segment that begins with a dot ("..", ".git")
    private fun bundled(name: String): InputStream? {
        if (name.isEmpty() || name.split('/').any { it.isEmpty() || it.startsWith('.') }) return null
        return try {
            read("$ROOT/$name")
        } catch (e: IOException) {
            null
        }
    }

    // Every file goes out as the type its extension has in app.json: a module script as anything else does not run
    private fun respond(status: Int, reason: String, name: String, body: InputStream): WebResourceResponse {
        val (mime, charset) = contentType(types[name.substringAfterLast('.', "")] ?: "application/octet-stream")
        return WebResourceResponse(mime, charset, status, reason, emptyMap<String, String>(), body)
    }

    // /__up/<host><path>?<query> is a GET to https://<host><path>?<query>, path and query exactly as they came (still
    // percent-encoded), and only to the hosts on the bundle's list
    private fun ask(url: Uri): WebResourceResponse {
        val rest = url.encodedPath.orEmpty().substring(upPath.length)
        val host = rest.substringBefore('/')
        if (host !in hosts) return plain(403, "not on the list")
        val path = rest.substring(host.length).ifEmpty { "/" }
        val query = url.encodedQuery
        val target = "https://$host$path" + (if (query == null) "" else "?$query")
        val t0 = now()
        val answer = askTwice(target, t0 + timeLimit)
        if (log) Log.i(TAG, "up ${answer.statusCode} $host$path ${now() - t0}ms")
        return answer
    }

    // No answer at all, or one whose body breaks off, is asked once more on a new connection, within the same time
    // limit: Deno's client lost idle connections to data.wien.gv.at that way (docs/apps.md). An answer with an error
    // status goes to the page as it is
    private fun askTwice(target: String, deadline: Long): WebResourceResponse {
        for (attempt in 1..2) {
            try {
                return exchange(target, deadline)
            } catch (e: OffTheList) {
                return plain(502, "redirected off the list")
            } catch (e: IOException) {
                if (now() >= deadline) return plain(504, "upstream timeout")
                if (attempt == 2) return plain(502, "upstream unreachable")
            }
        }
        return plain(502, "upstream unreachable")
    }

    // One try: the request with the app's own user agent and nothing else of the page's (no other header, no cookie,
    // no cache), its redirects (only to https addresses on the list, at most maxRedirects), then the answer. URL's
    // constructors are deprecated in favour of URI, which refuses characters a query may carry as they came ({, |)
    @Suppress("DEPRECATION")
    private fun exchange(first: String, deadline: Long): WebResourceResponse {
        var target = URL(first)
        var hops = 0
        while (true) {
            val left = deadline - now()
            if (left <= 0) throw IOException("time limit")
            val conn = target.openConnection() as HttpURLConnection
            conn.connectTimeout = left.toInt()
            conn.readTimeout = left.toInt()
            conn.instanceFollowRedirects = false
            conn.useCaches = false
            conn.setRequestProperty("User-Agent", userAgent)
            origins[target.host.orEmpty().lowercase()]?.let { conn.setRequestProperty("Origin", it) }
            // the time limit holds for the whole exchange: when it runs out, the connection is closed under the read
            val watch = watchdog.schedule(Runnable { conn.disconnect() }, left, TimeUnit.MILLISECONDS)
            try {
                val status = conn.responseCode
                if (status in 300..399) {
                    val location = conn.getHeaderField("Location")
                    conn.disconnect()
                    val next = if (location == null) null else URL(target, location)
                    if (next == null || next.protocol != "https" || (next.port != -1 && next.port != 443) ||
                        next.host.orEmpty().lowercase() !in hosts || hops == maxRedirects
                    ) throw OffTheList()
                    target = next
                    hops++
                    continue
                }
                if (status !in 100..599) throw IOException("no status line")
                val type = conn.contentType
                val (mime, charset) = if (type == null) Pair(null, null) else contentType(type)
                if (mime != null && mime.lowercase() in BLOCKED_UPSTREAM_MIMES) {
                    conn.disconnect()
                    return plain(415, "unsupported upstream type")
                }
                val stream = if (status >= 400) conn.errorStream else conn.inputStream
                val body = keep(stream ?: ByteArrayInputStream(ByteArray(0)))
                val phrase = reason(status, conn.responseMessage)
                return WebResourceResponse(mime, charset, status, phrase, UPSTREAM_HEADERS, body)
            } catch (e: IOException) {
                conn.disconnect()
                throw e
            } finally {
                watch.cancel(false)
            }
        }
    }

    // The answer is read here before it goes to the page, up to KEEP bytes, so that a body that breaks off can still
    // be asked again. Every answer measured was far smaller (docs/apps.md); a larger one streams on as it comes
    private fun keep(input: InputStream): InputStream {
        val kept = ByteArrayOutputStream()
        val buffer = ByteArray(64 * 1024)
        while (kept.size() < KEEP) {
            val n = input.read(buffer)
            if (n < 0) {
                input.close()
                return ByteArrayInputStream(kept.toByteArray())
            }
            kept.write(buffer, 0, n)
        }
        return SequenceInputStream(ByteArrayInputStream(kept.toByteArray()), input)
    }

    private class OffTheList : Exception()

    private companion object {
        // the bundle's folder in the APK's assets
        const val ROOT = "www"

        // milliseconds on a clock that only goes forward, for the time limit
        fun now() = System.nanoTime() / 1_000_000
        const val KEEP = 4 shl 20
        val BLOCKED_UPSTREAM_MIMES = setOf("text/html", "application/xhtml+xml", "image/svg+xml")
        val UPSTREAM_HEADERS = mapOf(
            "Content-Security-Policy" to "default-src 'none'; sandbox",
            "X-Content-Type-Options" to "nosniff",
            "Content-Disposition" to "attachment",
        )
        val REASONS = mapOf(403 to "Forbidden", 404 to "Not Found", 405 to "Method Not Allowed",
            415 to "Unsupported Media Type", 500 to "Internal Server Error", 502 to "Bad Gateway", 504 to "Gateway Timeout")
        // closes a connection when its time is up: one thread for all of them
        val watchdog = ScheduledThreadPoolExecutor(1, ThreadFactory { task ->
            Thread(task, "tiny-maps-time-limit").apply { isDaemon = true }
        }).apply { removeOnCancelPolicy = true }

        fun plain(status: Int, text: String) = WebResourceResponse("text/plain", "utf-8", status,
            REASONS[status] ?: "Error", emptyMap<String, String>(), ByteArrayInputStream(text.toByteArray()))

        // "text/html; charset=utf-8" is the MIME type "text/html" and the charset "utf-8": WebResourceResponse takes
        // them apart, for the bundle's files as for the services' answers
        fun contentType(value: String): Pair<String?, String?> {
            val parts = value.split(';').map { it.trim() }
            val charset = parts.drop(1).firstOrNull { it.startsWith("charset=", ignoreCase = true) }
            return Pair(parts[0].ifEmpty { null }, charset?.substring("charset=".length)?.trim('"'))
        }

        // the service's own reason phrase when WebResourceResponse takes it (plain ASCII, not empty)
        fun reason(status: Int, phrase: String?) =
            phrase?.takeIf { it.isNotBlank() && it.all { c -> c in ' '..'~' } } ?: if (status < 400) "OK" else "Error"
    }
}

// an object of app.json whose values are all strings (the route table, the content types)
private fun JSONObject.strings(): Map<String, String> = keys().asSequence().associateWith { getString(it) }
