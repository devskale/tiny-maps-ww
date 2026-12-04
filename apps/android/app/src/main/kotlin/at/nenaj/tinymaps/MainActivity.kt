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
        setContentView(web)
        onBackPressedDispatcher.addCallback(this, back)
        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl(startUrl())
    }

    // Austria; a debug build opens the page its start names (the emulator test: am start ... --es page /wien)
    private fun startUrl(): String {
        val page = intent.getStringExtra("page")?.takeIf { debuggable && it.startsWith("/") && !it.startsWith("//") }
        return ORIGIN + (page ?: "/")
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
    }

    override fun onPause() {
        web.onPause()
        super.onPause()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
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
            if (url.scheme == "https" && url.authority == HOST) return false
            if (!request.isForMainFrame) return false
            if (url.scheme in OUTSIDE) {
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
