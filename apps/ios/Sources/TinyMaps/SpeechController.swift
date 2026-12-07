#if os(iOS)
import AVFoundation
import Observation
import Speech

/// Apple's own speech recognition on the iPhone for the page's voice search (SpeechAnalyzer and SpeechTranscriber,
/// iOS 26 and newer; on the device only, nothing goes to a server). The page decides per turn (site/voice-search.mjs,
/// bridge.js window.__tinymaps.speech): check(lang) once, prepare() before the first turn (the language's model is
/// fetched by iOS when it is missing, after a short question: Sheets.swift), begin() as listening starts, finish()
/// for the readings, cancel(). The audio is the voice search's own recording (MicController), so the page's meter
/// and its end of speech stay as they are. Where Apple has no model for the language the page keeps its own.
@available(iOS 26, *)
@MainActor @Observable
final class SpeechController {
    static let shared = SpeechController()
    @ObservationIgnored var toPage: (([String: Any]) -> Void)?
    /// opens the app's question before iOS fetches a language (PageState.sheet)
    @ObservationIgnored var showSheet: ((AppSheet?) -> Void)?

    /// for the sheet: the language's name, and how far the download is (nil before it starts)
    private(set) var languageName = ""
    private(set) var progress: Double?
    private(set) var failed = false
    @ObservationIgnored private var answer: CheckedContinuation<Bool, Never>?

    @ObservationIgnored private var locale: Locale?
    @ObservationIgnored private var lang = ""
    @ObservationIgnored private var transcriber: SpeechTranscriber?
    @ObservationIgnored private var analyzer: SpeechAnalyzer?
    @ObservationIgnored private var input: AsyncStream<AnalyzerInput>.Continuation?
    @ObservationIgnored private var collector: Task<(texts: [String], conf: [Double]), Never>?
    @ObservationIgnored private var format: AVAudioFormat?
    @ObservationIgnored private var converter: AVAudioConverter?
    @ObservationIgnored private var early: [AVAudioPCMBuffer] = []

    /// the page's languages that have a speech model of their own, as Apple's locales
    static func candidates(_ lang: String) -> [String] {
        switch lang {
        case "de": ["de-AT", "de-DE"]
        case "en": [Locale.current.language.languageCode?.identifier == "en" ? Locale.current.identifier : "en-GB", "en-US"]
        case "es-MX": ["es-MX", "es-ES"]
        case "ja": ["ja-JP"]
        case "zh-CN": ["zh-CN"]
        case "zh-TW": ["zh-TW"]
        case "vi": ["vi-VN"]
        case "ar": ["ar-SA"]
        case "fil": ["fil-PH"]
        default: []
        }
    }

    func fromPage(_ m: [String: Any]) {
        switch m["op"] as? String {
        case "speech.check": Task { await check(m["lang"] as? String ?? "") }
        case "speech.prepare": Task { await prepare() }
        case "speech.begin": let names = (m["context"] as? [String] ?? []).prefix(100); Task { await begin(context: Array(names)) }
        case "speech.finish": Task { await finish() }
        case "speech.cancel": Task { await cancel() }
        default: break
        }
    }

    private func check(_ lang: String) async {
        self.lang = lang
        locale = nil
        if SpeechTranscriber.isAvailable {
            for id in Self.candidates(lang) {
                if let l = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: id)) { locale = l; break }
            }
        }
        toPage?(["kind": "speech.status", "ok": locale != nil])
    }

    private func makeTranscriber(_ l: Locale) -> SpeechTranscriber {
        SpeechTranscriber(locale: l, transcriptionOptions: [], reportingOptions: [.alternativeTranscriptions], attributeOptions: [.transcriptionConfidence])
    }

    /// the language's model on the device, fetched by iOS after the app's question when it is not there yet
    private func prepare() async {
        guard let locale else { toPage?(["kind": "speech.ready", "ok": false]); return }
        // (iOS asks the person once, with the text in Info.plist)
        if SFSpeechRecognizer.authorizationStatus() == .notDetermined {
            _ = await withCheckedContinuation { c in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) } }
        }
        let t = makeTranscriber(locale)
        transcriber = t
        var status = await AssetInventory.status(forModules: [t])
        if status == .supported || status == .downloading {
            languageName = Locale.current.localizedString(forIdentifier: locale.identifier) ?? locale.identifier
            progress = nil
            failed = false
            let yes = await withCheckedContinuation { c in
                answer = c
                showSheet?(.speechModel)
            }
            if yes, let request = try? await AssetInventory.assetInstallationRequest(supporting: [t]) {
                let watch = Task { @MainActor in
                    while !Task.isCancelled { self.progress = request.progress.fractionCompleted; try? await Task.sleep(for: .milliseconds(200)) }
                }
                do { try await request.downloadAndInstall() } catch { failed = true }
                watch.cancel()
            }
            status = await AssetInventory.status(forModules: [t])
            showSheet?(nil)
        }
        toPage?(["kind": "speech.ready", "ok": status == .installed])
    }

    /// the sheet's buttons
    func decide(_ yes: Bool) {
        answer?.resume(returning: yes)
        answer = nil
        if !yes { showSheet?(nil) }
    }

    /// a turn starts: the analyzer is set up, the recording's samples go to it (those before it was ready wait).
    /// context: the streets and stops near the map (site/match.mjs nearNames), as contextual strings. Apple says
    /// SpeechTranscriber does not use them yet (DictationTranscriber does); set anyway, so they count once it does
    private func begin(context: [String] = []) async {
        await cancel()
        guard let locale else { return }
        let t = transcriber ?? makeTranscriber(locale)
        transcriber = t
        let (stream, cont) = AsyncStream<AnalyzerInput>.makeStream()
        input = cont
        early = []
        MicController.shared.onBuffer = { [weak self] buffer in self?.feed(buffer) }
        let analyzer = SpeechAnalyzer(modules: [t])
        self.analyzer = analyzer
        if !context.isEmpty {
            let c = AnalysisContext()
            c.contextualStrings = [AnalysisContext.ContextualStringsTag("names"): context]
            try? await analyzer.setContext(c)
        }
        format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [t])
        converter = nil
        collector = Task {
            var texts: [String] = [], alts: [[String]] = [], conf: [Double] = []
            do {
                for try await r in t.results {
                    let text = String(r.text.characters).trimmingCharacters(in: .whitespaces)
                    if text.isEmpty { continue }
                    texts.append(text)
                    alts.append(r.alternatives.map { String($0.characters).trimmingCharacters(in: .whitespaces) })
                    let c = r.text.runs.compactMap { $0.transcriptionConfidence }
                    if !c.isEmpty { conf.append(c.reduce(0, +) / Double(c.count)) }
                }
            } catch {}
            // the readings as the page's own model gives them: the whole text first, then the other readings of a
            // single stretch of speech
            var nbest = [texts.joined(separator: " ")]
            if texts.count == 1 { nbest += alts[0] }
            var seen = Set<String>()
            nbest = nbest.filter { !$0.isEmpty && seen.insert($0).inserted }
            let mean = conf.isEmpty ? nil : conf.reduce(0, +) / Double(conf.count)
            return (nbest, mean.map { [log(max($0, 0.001))] } ?? [])
        }
        try? await analyzer.start(inputSequence: stream)
        for b in early { feed(b) }
        early = []
    }

    /// a block of the recording, in the microphone's own format
    private func feed(_ buffer: AVAudioPCMBuffer) {
        guard let input else { return }
        guard let format else { early.append(buffer); return }
        if buffer.format == format { input.yield(AnalyzerInput(buffer: buffer)); return }
        if converter == nil || converter?.inputFormat != buffer.format { converter = AVAudioConverter(from: buffer.format, to: format) }
        guard let converter else { return }
        let frames = AVAudioFrameCount(Double(buffer.frameLength) * format.sampleRate / buffer.format.sampleRate) + 16
        guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return }
        var given = false
        var error: NSError?
        converter.convert(to: out, error: &error) { _, status in
            if given { status.pointee = .noDataNow; return nil }
            given = true
            status.pointee = .haveData
            return buffer
        }
        if error == nil, out.frameLength > 0 { input.yield(AnalyzerInput(buffer: out)) }
    }

    /// listening is over: the readings
    private func finish() async {
        MicController.shared.onBuffer = nil
        input?.finish()
        input = nil
        try? await analyzer?.finalizeAndFinishThroughEndOfInput()
        let r = await collector?.value ?? (texts: [], conf: [])
        analyzer = nil
        collector = nil
        toPage?(["kind": "speech.result", "nbest": r.texts, "conf": r.conf])
    }

    private func cancel() async {
        MicController.shared.onBuffer = nil
        input?.finish()
        input = nil
        await analyzer?.cancelAndFinishNow()
        analyzer = nil
        collector?.cancel()
        collector = nil
    }
}
#endif
