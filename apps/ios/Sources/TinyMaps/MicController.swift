#if os(iOS)
import AVFoundation
import Foundation

/// The microphone for the page's voice search (site/voice-search.mjs). A page on tinymaps://app is no secure context,
/// so WebKit gives it no getUserMedia; the app records instead and hands the page the samples at 16 kHz, mono,
/// Float32, about every 64 ms (bridge.js window.__tinymaps.mic). The speech is recognised in the page, on the phone;
/// nothing is kept here. Recording runs only between mic.start and mic.stop (the page ends it after the speech, at
/// a tap, or after 15 s at most). Rapid taps: each start and stop takes a new number (turn), and a start whose
/// permission answer comes after a later stop or start does nothing; there is never more than one engine.
@MainActor
final class MicController {
    static let shared = MicController()
    var toPage: (([String: Any]) -> Void)?
    /// the recording's blocks in the microphone's own format, for Apple's speech recognition (SpeechController)
    var onBuffer: ((AVAudioPCMBuffer) -> Void)?

    private var engine: AVAudioEngine?
    private static let rate = 16_000.0
    /// the latest start or stop: a start goes on only while it is still the latest
    private var turn = 0

    func fromPage(_ m: [String: Any]) {
        switch m["op"] as? String {
        case "mic.start": start()
        case "mic.stop": stop()
        default: break
        }
    }

    private func start() {
        stop()
        let mine = turn
        AVAudioApplication.requestRecordPermission { ok in
            Task { @MainActor in
                // (stopped, or started again, while iOS answered: this start is over)
                guard mine == self.turn else { return }
                guard ok else {
                    self.toPage?(["kind": "mic.error", "code": 1, "message": "microphone not allowed"])
                    return
                }
                do { try self.record() } catch {
                    self.stop()
                    self.toPage?(["kind": "mic.error", "code": 2, "message": "\(error)"])
                }
            }
        }
    }

    private func record() throws {
        if engine != nil { stop() }
        let session = AVAudioSession.sharedInstance()
        // (others' music pauses while the person speaks and comes back after)
        try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker, .allowBluetoothHFP])
        try session.setActive(true)
        let engine = AVAudioEngine()
        let input = engine.inputNode
        let from = input.outputFormat(forBus: 0)
        // (no input at all, as for a moment while another app holds the microphone: a tap would stop the app)
        guard from.sampleRate > 0, from.channelCount > 0 else { throw CocoaError(.featureUnsupported) }
        guard let to = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: Self.rate, channels: 1, interleaved: false),
              let converter = AVAudioConverter(from: from, to: to) else { throw CocoaError(.featureUnsupported) }
        let send: @Sendable (Data) -> Void = { [weak self] data in
            Task { @MainActor in self?.toPage?(["kind": "mic.data", "pcm": data.base64EncodedString()]) }
        }
        input.installTap(onBus: 0, bufferSize: AVAudioFrameCount(from.sampleRate * 0.064), format: from) { buffer, _ in
            nonisolated(unsafe) let raw = buffer
            Task { @MainActor in MicController.shared.onBuffer?(raw) }
            let frames = AVAudioFrameCount(Double(buffer.frameLength) * Self.rate / from.sampleRate) + 16
            guard let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: frames) else { return }
            nonisolated(unsafe) var given = false
            var error: NSError?
            converter.convert(to: out, error: &error) { _, status in
                if given { status.pointee = .noDataNow; return nil }
                given = true
                status.pointee = .haveData
                return buffer
            }
            guard error == nil, out.frameLength > 0, let samples = out.floatChannelData?[0] else { return }
            send(Data(bytes: samples, count: Int(out.frameLength) * MemoryLayout<Float>.size))
        }
        engine.prepare()
        try engine.start()
        self.engine = engine
        toPage?(["kind": "mic.started"])
    }

    func stop() {
        turn += 1
        guard let engine else { return }
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        self.engine = nil
        AudioSetup.afterVoice()
    }
}
#endif
