package at.nenaj.tinymaps

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.IBinder
import android.os.Looper
import android.util.Log

/**
 * Keeps a ride along going while the app is not in front (docs/apps.md, "Riding along"): a foreground service of the
 * type location with its notification ("Du fährst mit der 6 Richtung Burggasse-Stadthalle", the next stop, the stop to
 * get off at, End the ride, Only announce my stop). It takes the positions from Android's own LocationManager (GPS and
 * the network, no Google services) and hands them to RideHub, which ticks and announces. It is started while the app
 * is in front with the location allowed while in use; no background location permission is needed for that.
 */
class RideService : Service() {
    private lateinit var locations: LocationManager
    private val listener = LocationListener { l: Location ->
        RideHub.fix = RideEngine.Fix(l.latitude, l.longitude, if (l.hasAccuracy()) l.accuracy.toDouble() else 50.0, System.currentTimeMillis())
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        locations = getSystemService(LocationManager::class.java)
        val channel = NotificationChannel(CHANNEL, RideHub.ride?.labels?.channel ?: "Mitfahren", NotificationManager.IMPORTANCE_LOW)
        channel.setShowBadge(false)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    @SuppressLint("MissingPermission")
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            STOP -> { RideHub.end("stopped"); stopSelf(); return START_NOT_STICKY }
            EVERY -> RideHub.setEvery(!(RideHub.ride?.engine?.every ?: true))
        }
        if (RideHub.ride == null) { stopSelf(); return START_NOT_STICKY }
        val n = notification()
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) else startForeground(ID, n)
        } catch (e: Exception) {
            // (no location permission after all, or Android refused it from the background: the ride goes on while open)
            Log.w(TAG, "ride: no foreground service", e)
            stopSelf()
            return START_NOT_STICKY
        }
        RideHub.onChange = { getSystemService(NotificationManager::class.java).notify(ID, notification()) }
        if (RideHub.hasLocation(this)) {
            locations.removeUpdates(listener)
            for (p in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) {
                if (locations.isProviderEnabled(p)) locations.requestLocationUpdates(p, 2000L, 0f, listener, Looper.getMainLooper())
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        locations.removeUpdates(listener)
        RideHub.onChange = null
        super.onDestroy()
    }

    // (the app swiped away from the recent apps: the page goes, the ride and its notification stay until the stop to get
    // off at, the last stop or End the ride; everything it needs is here, the clips are files)

    private fun notification(): Notification {
        val r = RideHub.ride
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val action = { what: String, label: String ->
            Notification.Action.Builder(null, label, PendingIntent.getService(this, what.hashCode(), Intent(this, RideService::class.java).setAction(what),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)).build()
        }
        val labels = r?.labels
        val every = r?.engine?.every ?: true
        val b = Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_ride)
            .setContentTitle(RideHub.title())
            .setContentText(RideHub.text())
            .setStyle(Notification.BigTextStyle().bigText(RideHub.text()))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setCategory(Notification.CATEGORY_NAVIGATION)
            .setContentIntent(open)
            .addAction(action(STOP, labels?.end ?: "Fahrt beenden"))
            .addAction(action(EVERY, if (every) labels?.exitOnly ?: "Nur Ausstieg ansagen" else labels?.everyStop ?: "Jede Haltestelle ansagen"))
        runCatching { b.setColor(Color.parseColor(r?.colour ?: "#FF3D8F")) }
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
        return b.build()
    }

    companion object {
        const val CHANNEL = "ride"
        const val ID = 6
        const val STOP = "at.nenaj.tinymaps.ride.STOP"
        const val EVERY = "at.nenaj.tinymaps.ride.EVERY"
    }
}
