package at.nenaj.tinymaps

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.FrameLayout
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

// the schemes a link may hand to another app: the browser, mail, the phone, a maps app
private val OUTSIDE = setOf("http", "https", "mailto", "tel", "geo")

// Android's location permissions; with either one the page gets the location (approximate is the user's choice)
private val LOCATION = arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)

// the city of the map once it is up (boot.js sets data-map="ready" when app.js has run), else ""
private const val MAP_READY =
    """(() => { const d = document.documentElement.dataset; return d.map === "ready" ? d.city || "?" : ""; })()"""

/**
 * tiny maps: one WebView with the site the app carries (docs/apps.md). The page runs worker.js itself; this side
 * serves its files and /__up/ (AppServer), gives the page the location when Android allows it, opens links to other
 * sites in the browser and goes back in the page's history with the back button.
 */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var server: AppServer
    private val debuggable by lazy { (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0 }

    // Back goes back in the page's history while there is one; after that Android's own back (and its animation)
    private val back = object : OnBackPressedCallback(false) {
        override fun handleOnBackPressed() {
            if (web.canGoBack()) web.goBack()
        }
    }

    // The page asked for the location before Android allowed it: Android asks now, and the answer goes to the page
    private var pending: Pair<String, GeolocationPermissions.Callback>? = null
    private val askLocation = registerForActivityResult(RequestMultiplePermissions()) { granted ->
        val (origin, callback) = pending ?: return@registerForActivityResult
        pending = null
        callback.invoke(origin, granted.values.any { it }, false)
    }

    // Riding along with announcements (the page's explainer said why): the location while the app is in use, and on
    // Android 13 and newer the notification that shows the ride. A ride already on gets its notification now
    private val askRide = registerForActivityResult(RequestMultiplePermissions()) { granted ->
        val location = LOCATION.any { granted[it] == true || checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
        toPage(JSONObject().put("kind", "ride.permission").put("granted", location))
        if (location && RideHub.ride != null) startForegroundService(Intent(this, RideService::class.java))
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        server = AppServer({ assets.open(it) }, debuggable)
        // debug builds: the page can be inspected from a computer (chrome://inspect)
        if (debuggable) WebView.setWebContentsDebuggingEnabled(true)
        // the page keeps its settings in localStorage and needs no cookie, nor does any service it reaches
        CookieManager.getInstance().setAcceptCookie(false)
        web = WebView(this)
        web.setBackgroundColor(getColor(R.color.sea))
        web.overScrollMode = View.OVER_SCROLL_NEVER
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            setGeolocationEnabled(true)
            // the page has a text size setting of its own
            textZoom = 100
            allowFileAccess = false
            allowContentAccess = false
        }
        web.webViewClient = Client()
        web.webChromeClient = Chrome()
        bridge()
        // The page between the status bar and the navigation bar: this WebView hands the page no safe-area insets
        // (seen on the Android 16 emulator: the search bar lay under the clock), so the app keeps the bars free itself,
        // in the HUD's dark ink
        val frame = FrameLayout(this)
        frame.setBackgroundColor(getColor(R.color.ink))
        frame.addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        frame.setOnApplyWindowInsetsListener { v, insets ->
            val bars = if (android.os.Build.VERSION.SDK_INT >= 30)
                insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
            else @Suppress("DEPRECATION") android.graphics.Insets.of(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        setContentView(frame)
        onBackPressedDispatcher.addCallback(this, back)
        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl(startUrl(intent))
    }

    // Austria; a link to maps.nenaj.at or world.nenaj.at opens the same view in the app (an app link, once the website
    // carries its assetlinks.json); a debug build opens the page its start names (am start ... --es page /wien)
    private fun startUrl(intent: Intent?): String {
        siteUrl(intent?.data)?.let { return it }
        val page = intent?.getStringExtra("page")?.takeIf { debuggable && it.startsWith("/") && !it.startsWith("//") }
        return ORIGIN + (page ?: "/")
    }

    private fun siteUrl(u: Uri?): String? {
        if (u == null || u.scheme != "https") return null
        val rest = (u.encodedQuery?.let { "?$it" } ?: "") + (u.encodedFragment?.let { "#$it" } ?: "")
        return when (u.host) {
            "maps.nenaj.at" -> ORIGIN + safePagePath(sharedPage(u.encodedPath ?: "")) + rest
            "world.nenaj.at" -> "$ORIGIN/welt$rest"
            else -> null
        }
    }

    // Internal app endpoints (/__up/, /asr/, /phone/) must never be navigated to as web pages
    private fun safePagePath(path: String): String {
        val p = path.ifEmpty { "/" }
        if (isInternalPath(p) || p.startsWith("//") || p.contains("..")) return "/"
        return p
    }

    private fun isInternalPath(path: String): Boolean =
        path == "/__up" || path.startsWith("/__up/") ||
            path == "/asr" || path.startsWith("/asr/") ||
            path == "/phone" || path.startsWith("/phone/")

    // a shared link /s/<page>?s=... (docs/link-previews.md): the page it names, as the website sends a browser on
    // (its hash opens the shared place; the query only carries the link preview)
    private fun sharedPage(path: String): String {
        val m = Regex("^/s/([a-z0-9-]{1,40})$").find(path) ?: return path.ifEmpty { "/" }
        return if (m.groupValues[1] == "welt") "/" else "/" + m.groupValues[1]
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        siteUrl(intent.data)?.let { web.loadUrl(it) }
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
        RideHub.pageVisible = true
    }

    override fun onPause() {
        web.onPause()
        RideHub.pageVisible = false
        super.onPause()
    }

    /* ---------- the page's channel to the app (res/raw/bridge.js): sharing and riding along ---------- */

    private fun bridge() {
        RideHub.debug = debuggable
        RideHub.toPage = pageSink
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            Log.w(TAG, "this WebView has no message listener: no share sheet, no announcements in the background")
            return
        }
        val origins = setOf(ORIGIN)
        WebViewCompat.addWebMessageListener(web, "tinymapsNative", origins) { _, message, origin, isMainFrame, _ ->
            if (!isMainFrame || origin.authority != HOST) return@addWebMessageListener
            val m = runCatching { JSONObject(message.data ?: "") }.getOrNull() ?: return@addWebMessageListener
            when (m.optString("op")) {
                "share" -> share(m)
                "ride.permission" -> {
                    val ask = LOCATION.toMutableList()
                    if (android.os.Build.VERSION.SDK_INT >= 33) ask += Manifest.permission.POST_NOTIFICATIONS
                    askRide.launch(ask.toTypedArray())
                }
                else -> if (m.optString("op").startsWith("ride.")) RideHub.fromPage(this, m)
            }
        }
        val script = resources.openRawResource(R.raw.bridge).bufferedReader().use { it.readText() }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) WebViewCompat.addDocumentStartJavaScript(web, script, origins)
        else Log.w(TAG, "this WebView cannot run a script before the page's own: no share sheet, no announcements")
    }

    private val pageSink: (JSONObject) -> Unit = { toPage(it) }

    private fun toPage(m: JSONObject) {
        web.evaluateJavascript("window.__tinymaps&&window.__tinymaps.answer($m)", null)
    }

    // the system's share sheet with the website's link to the same view (the page made it)
    private fun share(m: JSONObject) {
        val url = m.optString("url")
        val text = m.optString("text").takeIf { it.isNotEmpty() && it != url }
        val send = Intent(Intent.ACTION_SEND).setType("text/plain")
            .putExtra(Intent.EXTRA_TEXT, listOfNotNull(text, url.ifEmpty { null }).joinToString("\n"))
            .putExtra(Intent.EXTRA_TITLE, m.optString("title"))
        try {
            startActivity(Intent.createChooser(send, null))
            toPage(JSONObject().put("kind", "done").put("id", m.optInt("id")).put("ok", true))
        } catch (e: ActivityNotFoundException) {
            toPage(JSONObject().put("kind", "done").put("id", m.optInt("id")).put("ok", false))
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        // (a ride along goes on without the page: RideService and RideHub have all it needs)
        if (RideHub.toPage === pageSink) {
            RideHub.toPage = null
            RideHub.pageVisible = false
        }
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
        super.onDestroy()
    }

    private inner class Client : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            server.answer(request)

        // Links to other sites open in the browser (or the app that takes them); the app's own pages stay here
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if (url.scheme == "https" && url.authority == HOST) {
                return isInternalPath(url.encodedPath.orEmpty())
            }
            if (!request.isForMainFrame) return true
            if (url.scheme?.lowercase() in OUTSIDE) {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE))
                } catch (e: ActivityNotFoundException) {
                    Log.w(TAG, "no app opens $url")
                }
            }
            return true
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
            back.isEnabled = view.canGoBack()
        }

        override fun onPageFinished(view: WebView, url: String?) {
            back.isEnabled = view.canGoBack()
            if (debuggable) {
                Log.i(TAG, "page $url")
                watchMap(view, 0)
            }
        }

        // The page's renderer is gone (out of memory, a crash): the app starts the page again instead of closing
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            Log.w(TAG, "the page's renderer is gone (crashed: ${detail.didCrash()}), starting again")
            recreate()
            return true
        }
    }

    private inner class Chrome : WebChromeClient() {
        // The location button and navigation: the app's own pages get the location once Android allows it
        override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
            when {
                Uri.parse(origin).authority != HOST -> callback.invoke(origin, false, false)
                hasLocation() -> callback.invoke(origin, true, false)
                else -> {
                    pending?.let { (o, c) -> c.invoke(o, false, false) }
                    pending = Pair(origin, callback)
                    askLocation.launch(LOCATION)
                }
            }
        }

        override fun onGeolocationPermissionsHidePrompt() {
            pending = null
        }

        // debug builds: the page's console in the log (adb logcat -s TinyMaps)
        override fun onConsoleMessage(message: ConsoleMessage): Boolean {
            if (!debuggable) return false
            val priority = when (message.messageLevel()) {
                ConsoleMessage.MessageLevel.ERROR -> Log.ERROR
                ConsoleMessage.MessageLevel.WARNING -> Log.WARN
                else -> Log.INFO
            }
            val where = "${message.sourceId()}:${message.lineNumber()}"
            Log.println(priority, TAG, "console: ${message.message()} ($where)")
            return true
        }
    }

    private fun hasLocation() = LOCATION.any { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }

    // Debug builds: the log says when a map is up, with its city (the emulator test in .github/workflows/android.yml
    // waits for these lines)
    private fun watchMap(view: WebView, tries: Int) {
        view.evaluateJavascript(MAP_READY) { result ->
            val city = result?.takeIf { it.startsWith("\"") }?.trim('"').orEmpty()
            when {
                city.isNotEmpty() -> Log.i(TAG, "map ready: $city")
                tries < 240 -> view.postDelayed({ watchMap(view, tries + 1) }, 500)
                else -> Log.w(TAG, "no map after two minutes: ${view.url}")
            }
        }
    }
}
