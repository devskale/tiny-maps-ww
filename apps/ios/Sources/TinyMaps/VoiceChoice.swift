#if os(iOS)
import Foundation

/// Which voice the app speaks with (the page's setting "iPhone-Stimme verwenden", sent as voice.kind): the page's own
/// voice (tiny-voca-de, tiny-voca and the others), rendered as clips by the page, is the voice. Apple's speech says a
/// sentence only when the person chose it; without that, a sentence without its clip is not said (and logged).
enum VoiceChoice {
    private static let key = "tinymaps.voice.system"
    static var system: Bool {
        get { UserDefaults.standard.bool(forKey: key) }
        set { UserDefaults.standard.set(newValue, forKey: key) }
    }
}
#endif
