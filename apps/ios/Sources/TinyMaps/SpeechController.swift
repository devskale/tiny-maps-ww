#if os(iOS)
import AppCore
import AVFoundation
import Observation
import Speech

/// Apple's own speech recognition on the iPhone for the page's voice search (SpeechAnalyzer and SpeechTranscriber,
/// iOS 26 and newer; on the device only, nothing goes to a server). The page decides per turn (site/voice-search.mjs,
/// bridge.js window.__tinymaps.speech): check(lang) once, prepare() before the first turn (the language's model is
/// fetched by iOS when it is missing, after a short question: Sheets.swift), begin() as listening starts, finish()
/// for the readings, cancel(). The audio is the voice search's own recording (MicController), so the page's meter
/// and its end of speech stay as they are. Where Apple has no model for the language the page keeps its own.
///
/// Each turn has its own analyzer AND its own recognisers: a SpeechTranscriber or DictationTranscriber that served one
/// analyzer is never handed to the next (iOS stops the app with a trap in SpeechAnalyzer.setWorkers when a second
/// analyzer takes over a module the first one had, which is what the second tap on the microphone did). The page's
/// messages run one after another (SerialOps): rapid taps send begin, cancel, begin while the analyzer of the first
/// is still starting or ending, and none of them may run beside another.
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
    /// Dictation as well (the keyboard's own recogniser): the only one of Apple's two that listens to the names near
    /// the map (contextual strings). Both hear every turn: Dictation's readings first, SpeechTranscriber's after
    @ObservationIgnored private var dictationLocale: Locale?
    @ObservationIgnored private var analyzer: SpeechAnalyzer?
    /// the page's messages, one at a time
    @ObservationIgnored private let ops = SerialOps()
    /// the turn in the log
    @ObservationIgnored private var turn = 0
    @ObservationIgnored private var input: AsyncStream<AnalyzerInput>.Continuation?
    @ObservationIgnored private var collectors: [(name: String, task: Task<Reading, Never>)] = []
    /// what each recogniser of this turn heard, once its results have ended
    @ObservationIgnored private var heardNow: [String: Reading] = [:]
    @ObservationIgnored private var contextCount = 0

    /// what one recogniser heard in a turn: the text of each stretch of speech, the other readings of each, and the
    /// confidence of each
    struct Reading: Sendable {
        var texts: [String] = [], alts: [[String]] = [], conf: [Double] = []
        /// the readings as the page's own model gives them: the whole text first, then the other readings of a
        /// single stretch of speech
        var nbest: [String] {
            var list = [texts.joined(separator: " ")]
            if texts.count == 1 { list += alts[0] }
            return list
        }
        var mean: Double? { conf.isEmpty ? nil : conf.reduce(0, +) / Double(conf.count) }
    }

    nonisolated private static func plain(_ a: AttributedString) -> String { String(a.characters).trimmingCharacters(in: .whitespaces) }
    nonisolated private static func confidence(_ a: AttributedString) -> Double? {
        let c = a.runs.compactMap { $0.transcriptionConfidence }
        return c.isEmpty ? nil : c.reduce(0, +) / Double(c.count)
    }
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
        case "speech.check": let lang = m["lang"] as? String ?? ""; ops.add { await self.check(lang) }
        case "speech.prepare": ops.add { await self.prepare() }
        case "speech.begin": let names = Array((m["context"] as? [String] ?? []).prefix(100)); ops.add { await self.begin(context: names) }
        case "speech.finish": ops.add { await self.finish() }
        case "speech.cancel": ops.add { await self.cancel() }
        default: break
        }
    }

    private func check(_ lang: String) async {
        self.lang = lang
        locale = nil
        dictationLocale = nil
        if SpeechTranscriber.isAvailable {
            for id in Self.candidates(lang) {
                if let l = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: id)) { locale = l; break }
            }
        }
        for id in Self.candidates(lang) {
            if let l = await DictationTranscriber.supportedLocale(equivalentTo: Locale(identifier: id)) { dictationLocale = l; break }
        }
        tmLog("tiny maps speech: %@ transcriber %@, dictation %@", lang, locale?.identifier ?? "none", dictationLocale?.identifier ?? "none")
        toPage?(["kind": "speech.status", "ok": locale != nil || dictationLocale != nil])
    }

    /// The recognisers of this language, new ones on every call (never one an analyzer had before): Dictation (short
    /// speech, no punctuation) and SpeechTranscriber
    private struct Modules {
        var dictation: DictationTranscriber?
        var transcriber: SpeechTranscriber?
        var all: [any SpeechModule] {
            var list: [any SpeechModule] = []
            if let dictation { list.append(dictation) }
            if let transcriber { list.append(transcriber) }
            return list
        }
    }

    private func modules() -> Modules {
        var m = Modules()
        if let l = dictationLocale {
            m.dictation = DictationTranscriber(locale: l, contentHints: [.shortForm], transcriptionOptions: [],
                                               reportingOptions: [.alternativeTranscriptions], attributeOptions: [.transcriptionConfidence])
        }
        if let l = locale {
            m.transcriber = SpeechTranscriber(locale: l, transcriptionOptions: [], reportingOptions: [.alternativeTranscriptions],
                                              attributeOptions: [.transcriptionConfidence])
        }
        return m
    }

    /// the language's model on the device, fetched by iOS after the app's question when it is not there yet
    private func prepare() async {
        guard let locale = locale ?? dictationLocale else { toPage?(["kind": "speech.ready", "ok": false]); return }
        // (iOS asks the person once, with the text in Info.plist)
        if SFSpeechRecognizer.authorizationStatus() == .notDetermined {
            _ = await withCheckedContinuation { c in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) } }
        }
        var mods = modules().all
        var status = await AssetInventory.status(forModules: mods)
        // (Dictation without a model for this language on this phone: SpeechTranscriber alone, as before)
        if status == .unsupported, dictationLocale != nil, self.locale != nil {
            tmLog("tiny maps speech: dictation unsupported here, transcriber alone")
            dictationLocale = nil
            mods = modules().all
            status = await AssetInventory.status(forModules: mods)
        }
        if status == .supported || status == .downloading {
            languageName = Locale.current.localizedString(forIdentifier: locale.identifier) ?? locale.identifier
            progress = nil
            failed = false
            let yes = await withCheckedContinuation { c in
                answer = c
                showSheet?(.speechModel)
            }
            if yes, let request = try? await AssetInventory.assetInstallationRequest(supporting: mods) {
                let watch = Task { @MainActor in
                    while !Task.isCancelled { self.progress = request.progress.fractionCompleted; try? await Task.sleep(for: .milliseconds(200)) }
                }
                do { try await request.downloadAndInstall() } catch { failed = true }
                watch.cancel()
            }
            status = await AssetInventory.status(forModules: mods)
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
    /// context: the streets and stops near the map (site/match.mjs nearNames), as contextual strings. Only
    /// DictationTranscriber listens to them (Apple's forum, thread 811083); SpeechTranscriber hears the same audio
    /// without them, and its readings follow Dictation's
    private func begin(context: [String] = []) async {
        if analyzer != nil { await cancel() }
        let fresh = modules()
        let mods = fresh.all
        guard !mods.isEmpty else { return }
        turn += 1
        tmLog("tiny maps speech: turn %d begins (%d recognisers, %d names)", turn, mods.count, context.count)
        let (stream, cont) = AsyncStream<AnalyzerInput>.makeStream()
        input = cont
        early = []
        format = nil
        heardNow = [:]
        let mine = turn
        MicController.shared.onBuffer = { [weak self] buffer in self?.feed(buffer) }
        let analyzer = SpeechAnalyzer(modules: mods)
        self.analyzer = analyzer
        contextCount = context.count
        if !context.isEmpty {
            let c = AnalysisContext()
            c.contextualStrings = [AnalysisContext.ContextualStringsTag("names"): context]
            do { try await analyzer.setContext(c) } catch { tmLog("tiny maps speech: context refused: %@", "\(error)") }
        }
        format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: mods)
        converter = nil
        collectors = []
        if let d = fresh.dictation {
            collectors.append(("dictation", Task {
                var r = Reading()
                do {
                    for try await x in d.results {
                        let text = Self.plain(x.text)
                        if text.isEmpty { continue }
                        r.texts.append(text); r.alts.append(x.alternatives.map(Self.plain))
                        if let c = Self.confidence(x.text) { r.conf.append(c) }
                    }
                } catch {}
                self.heard(r, by: "dictation", turn: mine)
                return r
            }))
        }
        if let t = fresh.transcriber {
            collectors.append(("transcriber", Task {
                var r = Reading()
                do {
                    for try await x in t.results {
                        let text = Self.plain(x.text)
                        if text.isEmpty { continue }
                        r.texts.append(text); r.alts.append(x.alternatives.map(Self.plain))
                        if let c = Self.confidence(x.text) { r.conf.append(c) }
                    }
                } catch {}
                self.heard(r, by: "transcriber", turn: mine)
                return r
            }))
        }
        do { try await analyzer.start(inputSequence: stream) } catch { tmLog("tiny maps speech: turn %d did not start: %@", turn, "\(error)") }
        for b in early { feed(b) }
        early = []
    }

    /// a recogniser's results ended (those of an earlier turn are not this turn's)
    private func heard(_ r: Reading, by name: String, turn t: Int) {
        guard t == turn else { return }
        heardNow[name] = r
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
        if let analyzer {
            do { try await analyzer.finalizeAndFinishThroughEndOfInput() } catch {
                tmLog("tiny maps speech: turn %d did not finish: %@", turn, "\(error)")
                await analyzer.cancelAndFinishNow()
            }
        }
        // (the readings, waited for 5 s at most: the next turn must never hang behind this one)
        let deadline = ContinuousClock.now.advanced(by: .seconds(5))
        while heardNow.count < collectors.count, ContinuousClock.now < deadline { try? await Task.sleep(for: .milliseconds(30)) }
        let heard = collectors.compactMap { c in heardNow[c.name].map { (name: c.name, reading: $0) } }
        analyzer = nil
        for c in collectors { c.task.cancel() }
        collectors = []
        tmLog("tiny maps speech: turn %d finished", turn)
        // (both in the log, to compare them: what each heard, Dictation with the names near the map)
        for h in heard {
            tmLog("tiny maps speech: %@ (%d names): %@ | conf %@", h.name, h.name == "dictation" ? contextCount : 0,
                  h.reading.nbest.joined(separator: " / "), h.reading.mean.map { String(format: "%.2f", $0) } ?? "-")
        }
        // Dictation's readings first, then SpeechTranscriber's, each once; the confidence of the first that heard
        var seen = Set<String>()
        let nbest = heard.flatMap { $0.reading.nbest }.filter { !$0.isEmpty && seen.insert($0).inserted }
        let mean = heard.first { !$0.reading.texts.isEmpty }?.reading.mean
        toPage?(["kind": "speech.result", "nbest": nbest, "conf": mean.map { [log(max($0, 0.001))] } ?? []])
    }

    private func cancel() async {
        MicController.shared.onBuffer = nil
        input?.finish()
        input = nil
        if let analyzer {
            await analyzer.cancelAndFinishNow()
            tmLog("tiny maps speech: turn %d cancelled", turn)
        }
        analyzer = nil
        for c in collectors { c.task.cancel() }
        collectors = []
    }
}
#endif
