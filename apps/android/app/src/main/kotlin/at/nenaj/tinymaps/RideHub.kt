package at.nenaj.tinymaps

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.concurrent.thread
import kotlin.math.abs

/**
 * One ride along at a time (docs/apps.md, "Riding along"): what the page handed over (the trip, its stops and times,
 * the announcements), the engine that says when which stop is due, and the announcer. It ticks every second on the
 * main thread for as long as the ride lasts. With the location allowed, RideService keeps the app running in the
 * background with its notification and hands in the positions; without, the ride is announced while the app is open.
 * While the page sleeps, the next two stops' real times are asked via api.nenaj.at every 30 s.
 */
object RideHub {
    class Labels(o: JSONObject) {
        val title = o.optString("title")
        val next = o.optString("next", "Nächste Haltestelle: {stop}")
        val exit = o.optString("exit", "Du steigst aus: {stop}, {time}")
        val end = o.optString("end", "Fahrt beenden")
        val exitOnly = o.optString("exitOnly", "Nur Ausstieg ansagen")
        val everyStop = o.optString("everyStop", "Jede Haltestelle ansagen")
        val channel = o.optString("channel", "Mitfahren")
        val done = o.optString("done", "Du bist in {stop} ausgestiegen.")
        val terminus = o.optString("terminus", "Endstation {stop}")
        val lang = o.optString("lang", "de-AT")
    }

    class Ride(val key: Long, val line: String, val colour: String, val labels: Labels, val rbl: List<List<String>>, val engine: RideEngine) {
        val texts = mutableMapOf<Int, String>()
        val clips = mutableMapOf<Int, File>()
    }

    private val main = Handler(Looper.getMainLooper())
    private lateinit var app: Context
    private var announcer: Announcer? = null
    var ride: Ride? = null
        private set
    @Volatile var fix: RideEngine.Fix? = null
    var pageVisible = true
    var debug = false

    /** messages to the page (MainActivity sets it while it has a page) */
    var toPage: ((JSONObject) -> Unit)? = null
    /** the notification's text changed (RideService sets it) */
    var onChange: (() -> Unit)? = null

    private var lastPoll = 0L
    private val tick = object : Runnable {
        override fun run() {
            val r = ride ?: return
            handle(r, r.engine.tick(System.currentTimeMillis(), fix))
            if (ride === r && !pageVisible && System.currentTimeMillis() - lastPoll > 30_000) poll(r)
            if (ride === r) main.postDelayed(this, 1000)
        }
    }

    fun hasLocation(c: Context) = listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
        .any { c.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }

    /** An op of the page: ride.start, ride.clip, ride.say, ride.times, ride.exit, ride.stop, ride.hello */
    fun fromPage(context: Context, m: JSONObject) {
        app = context.applicationContext
        val r = ride
        runCatching {
            when (m.optString("op")) {
                "ride.start" -> start(m.getJSONObject("ride"))
                "ride.clip" -> if (r != null) clip(r, m)
                "ride.say" -> if (r != null) handle(r, r.engine.pageSays(m.optInt("i"), System.currentTimeMillis()))
                "ride.times" -> if (r != null) {
                    val etas = m.optJSONArray("etas") ?: JSONArray()
                    handle(r, r.engine.times(m.optInt("next"), List(etas.length()) { if (etas.isNull(it)) null else etas.getLong(it) }, System.currentTimeMillis()))
                }
                "ride.exit" -> if (r != null) {
                    val rawExit = if (m.isNull("exit")) null else m.optInt("exit", -1).takeIf { it in r.engine.stops.indices }
                    r.engine.setExit(rawExit, m.optBoolean("every", true))
                    onChange?.invoke()
                }
                "ride.stop" -> end(null)
                // the page is in front again: a ride the app ended meanwhile is over for the page too
                "ride.hello" -> if (r == null) send(JSONObject().put("kind", "ride.ended"))
            }
        }.onFailure { e ->
            Log.w(TAG, "ride: bad page message", e)
        }
    }

    private val rblDigits = Regex("^\\d{1,12}$")

    private fun start(o: JSONObject) {
        end(null)
        val stopsJson = o.getJSONArray("stops")
        if (stopsJson.length() == 0 || stopsJson.length() > 300) return
        val stops = List(stopsJson.length()) {
            val s = stopsJson.getJSONObject(it)
            RideEngine.Stop(s.getString("name"), s.getDouble("lat"), s.getDouble("lon"), if (s.isNull("eta")) null else s.getLong("eta"))
        }
        val rbl = List(stopsJson.length()) { i ->
            val a = stopsJson.getJSONObject(i).optJSONArray("rbl") ?: JSONArray()
            List(minOf(a.length(), 16)) { a.get(it).toString() }.filter { rblDigits.matches(it) }
        }
        val next = o.optInt("next", 0).coerceIn(stops.indices)
        val exit = if (o.isNull("exit")) null else o.optInt("exit", -1).takeIf { it in stops.indices }
        val engine = RideEngine(stops, next, exit, o.optBoolean("every", true), System.currentTimeMillis())
        val r = Ride(o.optLong("key"), o.optString("line"), o.optString("colour"), Labels(o.optJSONObject("labels") ?: JSONObject()), rbl, engine)
        clipDir().deleteRecursively()
        clipDir().mkdirs()
        ride = r
        fix = null
        announcer = announcer ?: Announcer(app).also { a -> if (debug) a.log = { Log.i(TAG, "ride: $it") } }
        if (debug) Log.i(TAG, "ride: start ${r.line} towards ${o.optString("towards")}, next ${engine.next} ${stops[engine.next].name}, ${stops.size} stops, location ${hasLocation(app)}")
        // with the location allowed: on in the background too, with the notification; else while the app is open
        if (hasLocation(app)) app.startForegroundService(Intent(app, RideService::class.java))
        main.removeCallbacks(tick)
        main.post(tick)
    }

    private fun clipDir() = File(app.cacheDir, "ride")

    private fun clip(r: Ride, m: JSONObject) {
        val i = m.optInt("i", -1)
        if (i !in r.engine.stops.indices) return
        r.texts[i] = m.optString("text")
        val wav = m.optString("wav")
        if (wav.isEmpty() || wav.length > 4 * 1024 * 1024) return
        val f = File(clipDir(), "$i-${System.nanoTime()}.wav")
        try {
            f.writeBytes(Base64.decode(wav, Base64.DEFAULT))
            r.clips.put(i, f)?.delete()
        } catch (e: Exception) {
            Log.w(TAG, "clip $i not kept", e)
        }
    }

    private fun handle(r: Ride, events: List<RideEngine.Event>) {
        for (e in events) {
            if (ride !== r) return
            when (e) {
                is RideEngine.Event.Announce -> {
                    sayWhenReady(r, e, System.currentTimeMillis())
                    send(JSONObject().put("kind", "ride.said").put("i", e.i).put("key", r.key))
                    onChange?.invoke()
                }
                is RideEngine.Event.Next -> {
                    if (debug) Log.i(TAG, "ride: next ${e.i} ${r.engine.stops[e.i].name}")
                    onChange?.invoke()
                }
                is RideEngine.Event.Done -> {
                    if (debug) Log.i(TAG, "ride: over (${e.reason}) at ${r.engine.stops[e.i].name}")
                    end(e.reason)
                }
            }
        }
    }

    // The first announcement of a ride comes at once, before the page can have rendered its clip: it waits up to 8 s
    // for the clip (the page renders the next stop right after the stop to get off at), then the phone's speech says it
    private fun sayWhenReady(r: Ride, e: RideEngine.Event.Announce, since: Long) {
        if (ride !== r) return
        val clip = r.clips[e.i]
        if (clip == null && System.currentTimeMillis() - since < 8000 && pageVisible) {
            main.postDelayed({ sayWhenReady(r, e, since) }, 400)
            return
        }
        val text = r.texts[e.i] ?: (r.labels.next.replace("{stop}", r.engine.stops[e.i].name) + ".")
        announcer?.say(clip, text, r.labels.lang, e.exit)
    }

    /** Ends the ride: by the page (reason null), the engine ("exit", "terminus", "timeout") or the notification ("stopped") */
    fun end(reason: String?) {
        val r = ride ?: return
        ride = null
        main.removeCallbacks(tick)
        // (an announcement still playing ends as it is: the stop to get off at must be heard)
        if (reason == null || reason == "stopped") announcer?.stop()
        app.stopService(Intent(app, RideService::class.java))
        if (reason != null) send(JSONObject().put("kind", "ride.ended").put("key", r.key).put("reason", reason))
    }

    fun setEvery(every: Boolean) {
        val r = ride ?: return
        r.engine.setExit(r.engine.exit, every)
        send(JSONObject().put("kind", "ride.exit").put("exit", r.engine.exit ?: JSONObject.NULL).put("every", every))
        onChange?.invoke()
    }

    private fun send(m: JSONObject) {
        toPage?.invoke(m)
    }

    /* ---------- the notification's words ---------- */

    fun title(): String = ride?.labels?.title.orEmpty()

    fun text(): String {
        val r = ride ?: return ""
        val e = r.engine
        val parts = mutableListOf(r.labels.next.replace("{stop}", e.stops[e.next].name) + ".")
        e.exit?.let { x ->
            val t = e.stops[x].eta?.let { SimpleDateFormat("HH:mm", Locale.ROOT).format(Date(it)) } ?: ""
            parts += r.labels.exit.replace("{stop}", e.stops[x].name).replace("{time}", t).trimEnd(',', ' ') + "."
        }
        return parts.joinToString(" ")
    }

    /* ---------- the next stops' real times, while the page sleeps ---------- */

    private fun poll(r: Ride) {
        lastPoll = System.currentTimeMillis()
        val e = r.engine
        val ask = (e.next..minOf(e.next + 1, e.stops.lastIndex)).filter { r.rbl[it].isNotEmpty() && e.stops[it].eta != null }
        if (ask.isEmpty()) return
        val line = r.line
        thread(name = "ride-live") {
            for (i in ask) {
                val ids = r.rbl[i].joinToString(",")
                val times = try { departures("https://api.nenaj.at/api/live?rbl=$ids", line) } catch (ex: Exception) { null } ?: continue
                main.post {
                    if (ride !== r) return@post
                    val eta = e.stops[i].eta ?: return@post
                    val best = times.minByOrNull { abs(it - eta) } ?: return@post
                    if (abs(best - eta) <= 5 * 60_000) {
                        if (debug) Log.i(TAG, "ride: real time at ${e.stops[i].name} moves by ${(best - eta) / 1000} s")
                        e.shiftFrom(i, best)
                        onChange?.invoke()
                    }
                }
                break
            }
        }
    }

    // the departures of the line at those platforms via api.nenaj.at/api/live ([rbl, line, plannedSec, realSec, ...]),
    // as milliseconds since 1970 (real where known, else planned)
    private fun departures(url: String, line: String): List<Long> {
        val c = URL(url).openConnection() as HttpURLConnection
        c.setRequestProperty("User-Agent", USER_AGENT)
        c.setRequestProperty("Origin", API_ORIGIN)
        c.connectTimeout = 10_000
        c.readTimeout = 10_000
        c.useCaches = false
        try {
            if (c.responseCode != 200) return emptyList()
            val rows = JSONArray(c.inputStream.bufferedReader().use { it.readText() })
            val out = mutableListOf<Long>()
            for (k in 0 until rows.length()) {
                val row = rows.optJSONArray(k) ?: continue
                if (row.length() >= 4 && row.optString(1) == line) {
                    val sec = row.optLong(3, -1L)
                    if (sec > 0L) out += sec * 1000L
                }
            }
            return out
        } finally {
            c.disconnect()
        }
    }

    // the same name towards the services as the page's /__up/ (scripts/app_bundle.py USER_AGENT)
    private const val USER_AGENT = "nenaj-maps-app/1.0 (+https://github.com/marselnenaj/tiny-maps)"
    private const val API_ORIGIN = "https://maps.nenaj.at"
}
