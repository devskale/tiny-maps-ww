package at.nenaj.tinymaps

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Log
import java.io.File
import java.util.Locale

/**
 * Says a stop's announcement over whatever else plays: the app asks for the audio focus for a moment
 * (AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK), Android makes the music quieter, the clip plays, the focus goes back and the
 * music comes back up. The clip is the page's own voice (a WAV the page rendered); without one the phone's speech
 * engine says the text. The stop to get off at vibrates three times as well. One announcement at a time, in order.
 */
class Announcer(private val context: Context) {
    private val main = Handler(Looper.getMainLooper())
    private val audio = context.getSystemService(AudioManager::class.java)
    private val attrs = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build()
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
        .setAudioAttributes(attrs)
        .setOnAudioFocusChangeListener { }
        .build()

    private data class Item(val clip: File?, val text: String, val lang: String, val strong: Boolean)

    private val queue = ArrayDeque<Item>()
    private var busy = false
    private var player: MediaPlayer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val ttsWaiting = mutableListOf<() -> Unit>()

    /** for the test on the emulator: what was said, as the log shows it (debug builds) */
    var log: ((String) -> Unit)? = null

    fun say(clip: File?, text: String, lang: String, strong: Boolean) {
        queue.addLast(Item(clip?.takeIf { it.isFile && it.length() > 44 }, text, lang, strong))
        if (!busy) playNext()
    }

    fun stop() {
        queue.clear()
        player?.release()
        player = null
        tts?.stop()
        if (busy) audio.abandonAudioFocusRequest(focus)
        busy = false
    }

    fun shutdown() {
        stop()
        tts?.shutdown()
        tts = null
        ttsReady = false
    }

    private fun playNext() {
        val item = queue.removeFirstOrNull()
        if (item == null) {
            if (busy) audio.abandonAudioFocusRequest(focus)
            busy = false
            return
        }
        if (!busy) {
            val got = audio.requestAudioFocus(focus)
            log?.invoke("focus ${if (got == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) "granted" else "refused"} (transient, may duck)")
            busy = true
        }
        if (item.strong) vibrate()
        log?.invoke("say ${if (item.clip != null) "clip" else "speech"}: ${item.text}")
        if (item.clip != null && playClip(item.clip)) return
        speak(item)
    }

    private fun playClip(file: File): Boolean = try {
        val p = MediaPlayer()
        p.setAudioAttributes(attrs)
        p.setDataSource(file.path)
        p.setOnCompletionListener { done(it) }
        p.setOnErrorListener { mp, _, _ -> done(mp); true }
        p.prepare()
        p.start()
        player = p
        true
    } catch (e: Exception) {
        Log.w(TAG, "clip did not play", e)
        false
    }

    private fun done(p: MediaPlayer) {
        p.release()
        if (player === p) player = null
        // a short pause before the music comes back up, as after an announcement on board
        main.postDelayed({ playNext() }, 300)
    }

    private fun speak(item: Item) {
        withTts {
            val engine = tts
            if (engine == null || !ttsReady) {
                playNext()
                return@withTts
            }
            engine.language = Locale.forLanguageTag(item.lang)
            engine.setAudioAttributes(attrs)
            val id = "ride-${System.nanoTime()}"
            engine.speak(item.text, TextToSpeech.QUEUE_FLUSH, Bundle(), id)
        }
    }

    private fun withTts(then: () -> Unit) {
        if (tts != null && ttsReady) return then()
        ttsWaiting += then
        if (tts != null) return
        tts = TextToSpeech(context) { status ->
            main.post {
                ttsReady = status == TextToSpeech.SUCCESS
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) {}
                    override fun onDone(utteranceId: String?) { main.postDelayed({ playNext() }, 300) }
                    @Deprecated("Deprecated in Java")
                    override fun onError(utteranceId: String?) { main.post { playNext() } }
                })
                val waiting = ttsWaiting.toList()
                ttsWaiting.clear()
                waiting.forEach { it() }
            }
        }
    }

    private fun vibrate() {
        val pattern = longArrayOf(0, 280, 160, 280, 160, 280)
        val v = if (Build.VERSION.SDK_INT >= 31) context.getSystemService(VibratorManager::class.java)?.defaultVibrator
        else @Suppress("DEPRECATION") context.getSystemService(Vibrator::class.java)
        v?.vibrate(VibrationEffect.createWaveform(pattern, -1))
    }
}
