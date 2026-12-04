package at.nenaj.tinymaps

import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * When to announce which stop while riding along (docs/apps.md, "Riding along"). Pure: no Android in it, so a unit
 * test runs it on the computer with the same fixtures as the iOS app's RideEngine.swift (apps/ride-fixtures.json).
 *
 * A stop is announced when the vehicle has left the stop before it, as announcements on board are: the next stop is
 * the one after the last stop left. Which stop was left:
 * - with a fresh position (at most 30 s old, accurate to 150 m): the person was at a stop (within 60 m) and is now
 *   more than 100 m from it, or is more than 150 m from the next stop and nearer to the one after it than those two
 *   are to each other, less 50 m. A stop among the next four within 60 m is where the person is, also when stops
 *   in between were missed (a tunnel, a phone that slept);
 * - without one (the U-Bahn underground, no location allowed): 20 s after the vehicle's time there, by its real time
 *   where known.
 * Announced are every stop (every) or only the stop to get off at (exit) and the last stop. The ride is over once the
 * stop to get off at is left or reached three minutes ago, at the last stop, or after 90 minutes without a stop left.
 */
class RideEngine(
    val stops: List<Stop>,
    next: Int,
    var exit: Int?,
    var every: Boolean,
    now: Long,
) {
    data class Stop(val name: String, val lat: Double, val lon: Double, var eta: Long?)
    data class Fix(val lat: Double, val lon: Double, val accuracy: Double, val time: Long)

    sealed interface Event {
        /** Say the announcement for stop i (exit: the stop to get off at; last: the last stop of the line) */
        data class Announce(val i: Int, val exit: Boolean, val last: Boolean) : Event
        /** The next stop is now i */
        data class Next(val i: Int) : Event
        /** The ride is over: "exit", "terminus" or "timeout", at stop i */
        data class Done(val reason: String, val i: Int) : Event
    }

    var next = next.coerceIn(0, stops.lastIndex)
        private set
    val announced = mutableSetOf<Int>()
    var done = false
        private set
    private var atStop = -1
    private var arrivedExitAt = 0L
    private var lastProgress = now

    private val last get() = stops.lastIndex

    fun wanted(i: Int) = every || i == exit || i == last

    /** The page saw the vehicle leave the stop before i (it is in front and draws the vehicle) */
    fun pageSays(i: Int, now: Long): List<Event> {
        if (done) return emptyList()
        val out = mutableListOf<Event>()
        while (next < i.coerceAtMost(last) && !done) advance(now, out)
        if (!done) announce(out)
        return out
    }

    /** The vehicle's times as the page or the Wiener Linien know them now; next as far as the page saw it go */
    fun times(nextSeen: Int, etas: List<Long?>, now: Long): List<Event> {
        etas.forEachIndexed { i, t -> if (i <= last && t != null) stops[i].eta = t }
        return pageSays(nextSeen, now)
    }

    /** A new time for stop i: every stop after it moves by as much (the vehicle runs that much later or earlier) */
    fun shiftFrom(i: Int, eta: Long) {
        val old = stops.getOrNull(i)?.eta ?: return
        val delta = eta - old
        for (j in i..last) stops[j].eta = stops[j].eta?.plus(delta)
    }

    fun setExit(exit: Int?, every: Boolean) {
        this.exit = exit
        this.every = every
    }

    fun tick(now: Long, fix: Fix?): List<Event> {
        if (done) return emptyList()
        val out = mutableListOf<Event>()
        val fresh = fix != null && now - fix.time <= FRESH_MS && fix.accuracy <= ACCURATE_M
        // the position says where the vehicle is only when the person is on the stretch it is on now (from the stop it
        // left to the next one): someone who turned the ride on at a stop further ahead and waits there for the
        // vehicle is not on it, and the times say when it left each stop until it comes near
        val onIt = fresh && fix != null && onStretch(fix)
        if (onIt && fix != null) {
            // where the person is: a stop among the next four within 60 m
            for (j in next..minOf(next + 3, last)) {
                if (dist(fix, stops[j]) < AT_M) {
                    while (next < j && !done) advance(now, out)
                    if (atStop != j) atStop = j
                    break
                }
            }
            // left the next stop
            while (!done && next < last) {
                val dNext = dist(fix, stops[next])
                val leftIt = atStop == next && dNext > LEFT_M
                val pastIt = dNext > PAST_M && dist(fix, stops[next + 1]) < dist(stops[next], stops[next + 1]) - 50
                if (!leftIt && !pastIt) break
                advance(now, out)
            }
        } else {
            while (!done && next < last) {
                val eta = stops[next].eta ?: break
                if (now <= eta + LEFT_AFTER_MS) break
                advance(now, out)
            }
        }
        if (done) return out
        // at the stop to get off at for three minutes: off the vehicle by then
        if (exit == next && (if (onIt) atStop == next else (stops[next].eta?.let { now > it } ?: false))) {
            if (arrivedExitAt == 0L) arrivedExitAt = now
            if (now - arrivedExitAt > EXIT_STAY_MS) return out + finish("exit", next)
        }
        // at the last stop
        if (next == last && (if (onIt) atStop == last else (stops[last].eta?.let { now > it + LEFT_AFTER_MS * 3 } ?: false))) {
            announce(out)
            return out + finish("terminus", last)
        }
        announce(out)
        if (now - lastProgress > IDLE_MS) out += finish("timeout", next)
        return out
    }

    // within 200 m of the line from the stop the vehicle left last to the next one, or of the next stop itself
    private fun onStretch(fix: Fix): Boolean {
        val b = stops[next]
        if (dist(fix, b) < STRETCH_M) return true
        if (next == 0) return false
        val a = stops[next - 1]
        // metres east and north of a, flat over the few hundred metres between two stops
        val kx = 111_320.0 * kotlin.math.cos(a.lat * PI / 180)
        val ky = 110_540.0
        val bx = (b.lon - a.lon) * kx
        val by = (b.lat - a.lat) * ky
        val px = (fix.lon - a.lon) * kx
        val py = (fix.lat - a.lat) * ky
        val l2 = bx * bx + by * by
        val t = if (l2 == 0.0) 0.0 else ((px * bx + py * by) / l2).coerceIn(0.0, 1.0)
        return sqrt((px - t * bx) * (px - t * bx) + (py - t * by) * (py - t * by)) < STRETCH_M
    }

    private fun announce(out: MutableList<Event>) {
        val i = next
        if (wanted(i) && announced.add(i)) out += Event.Announce(i, i == exit, i == last)
    }

    private fun advance(now: Long, out: MutableList<Event>) {
        if (next == exit) {
            out += finish("exit", next)
            return
        }
        next++
        lastProgress = now
        out += Event.Next(next)
    }

    private fun finish(reason: String, i: Int): Event {
        done = true
        return Event.Done(reason, i)
    }

    companion object {
        const val FRESH_MS = 30_000L
        const val ACCURATE_M = 150.0
        const val AT_M = 60.0
        const val LEFT_M = 100.0
        const val PAST_M = 150.0
        const val STRETCH_M = 200.0
        const val LEFT_AFTER_MS = 20_000L
        const val EXIT_STAY_MS = 180_000L
        const val IDLE_MS = 90 * 60_000L

        fun dist(a: Fix, b: Stop) = metres(a.lat, a.lon, b.lat, b.lon)
        fun dist(a: Stop, b: Stop) = metres(a.lat, a.lon, b.lat, b.lon)

        fun metres(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
            val r = 6_371_000.0
            val p1 = lat1 * PI / 180
            val p2 = lat2 * PI / 180
            val dp = p2 - p1
            val dl = (lon2 - lon1) * PI / 180
            val h = sin(dp / 2) * sin(dp / 2) + cos(p1) * cos(p2) * sin(dl / 2) * sin(dl / 2)
            return 2 * r * asin(sqrt(h))
        }
    }
}
