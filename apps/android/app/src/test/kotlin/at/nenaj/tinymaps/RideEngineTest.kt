package at.nenaj.tinymaps

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

/** The rides of apps/ride-fixtures.json, as the iOS app's RideEngineTests runs them too */
class RideEngineTest {
    @Test
    fun fixtures() {
        // Gradle runs unit tests in the module's folder (apps/android/app)
        val doc = JSONObject(File("../../ride-fixtures.json").readText())
        val stopsJson = doc.getJSONArray("stops")
        val scenarios = doc.getJSONArray("scenarios")
        for (s in 0 until scenarios.length()) {
            val sc = scenarios.getJSONObject(s)
            val stops = List(stopsJson.length()) {
                val o = stopsJson.getJSONObject(it)
                RideEngine.Stop(o.getString("name"), o.getDouble("lat"), o.getDouble("lon"), o.getLong("eta"))
            }
            val exit = if (sc.isNull("exit")) null else sc.getInt("exit")
            val engine = RideEngine(stops, sc.getInt("next"), exit, sc.getBoolean("every"), 0)
            val said = mutableListOf<Int>()
            var done: String? = null
            val steps = sc.getJSONArray("steps")
            for (k in 0 until steps.length()) {
                val st = steps.getJSONObject(k)
                val t = st.getLong("t")
                val events = if (st.has("say")) engine.pageSays(st.getInt("say"), t) else {
                    val f = st.optJSONArray("fix")
                    val fix = f?.let { RideEngine.Fix(it.getDouble(0), it.getDouble(1), it.getDouble(2), t - st.optLong("fixAge", 0)) }
                    engine.tick(t, fix)
                }
                for (e in events) when (e) {
                    is RideEngine.Event.Announce -> said += e.i
                    is RideEngine.Event.Done -> done = e.reason
                    is RideEngine.Event.Next -> {}
                }
            }
            val want = sc.getJSONArray("announced").let { a -> List(a.length()) { a.getInt(it) } }
            val name = sc.getString("name")
            assertEquals(name, want, said)
            assertEquals(name, if (sc.isNull("done")) null else sc.getString("done"), done)
        }
    }
}
