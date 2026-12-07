#if os(iOS)
import AVFoundation

/// The app's audio session between announcements. On the website the page asks for "playback"
/// (navigator.audioSession.type), so its sounds (the siren of the wanted level, the cabin when flying along, the
/// radio, the chime) play also with the ring switch on silent; a page on the app's own address gets no such API, and
/// without a category of the app's own iOS would keep it silent on silent. So the app sets playback for the page,
/// mixed with other apps' music as on the website (its sounds are short). The announcements switch to a voice prompt
/// that ducks the music for each sentence and come back here after it (NavController, RideController), the voice
/// search records and comes back here too (MicController).
enum AudioSetup {
    static func base() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
            try session.setActive(true)
        } catch {
            tmLog("tiny maps audio: base session not set (%@)", "\(error)")
        }
    }

    /// after an announcement or a recording: back to the page's playback; deactivated (giving the other apps their
    /// volume back) only when nothing of the page plays, which iOS refuses with an error then, as wanted
    static func afterVoice() {
        let session = AVAudioSession.sharedInstance()
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        try? session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
        try? session.setActive(true)
    }
}
#endif
