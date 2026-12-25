// repohub-voice: RepoHub's speech and on-device writing helper for macOS.
//
// A separate, tiny process (started only while you dictate or format), so a
// problem in the audio stack can never take the app down with it. Nothing is
// recorded to disk, and nothing leaves the Mac: speech is transcribed by Apple's
// on-device models, and `compose` uses Apple's on-device language model.
//
//   repohub-voice probe           what this Mac supports
//   repohub-voice listen          microphone → text (config on the first stdin line, then "stop" / "cancel")
//   repohub-voice file <audio>    audio file → text (used by the tests; same config line)
//   repohub-voice compose         {"instructions","prompt"} on stdin → text
//
// Output is one JSON object per line, see `emit`.
//   {"t":"state","state":"preparing" | "downloading" | "listening"}
//   {"t":"final","text"}        finished phrase, append it
//   {"t":"partial","text"}      current guess for what follows the finished phrases
//   {"t":"whole","text","sealed"}  older macOS: everything since the last seal (see src/lib/transcript.ts)
//   {"t":"level","v"}           microphone level, 0–1
//   {"t":"error","code","message"} · {"t":"done"}

import AVFoundation
import Foundation
@preconcurrency import Speech
#if canImport(FoundationModels)
import FoundationModels
#endif

// ------------------------------------------------------------------ output

let outLock = NSLock()
func emit(_ o: [String: Any]) {
    guard var d = try? JSONSerialization.data(withJSONObject: o) else { return }
    d.append(0x0A)
    outLock.lock()
    defer { outLock.unlock() }
    // If the app is gone the write fails with EPIPE (SIGPIPE is ignored): leave.
    let ok = d.withUnsafeBytes { write(STDOUT_FILENO, $0.baseAddress, d.count) }
    if ok < 0 { exit(0) }
}

struct Fail: Error {
    let code: String
    let message: String
}

func finish(_ error: Error? = nil) -> Never {
    if let f = error as? Fail {
        emit(["t": "error", "code": f.code, "message": f.message])
    } else if let e = error {
        emit(["t": "error", "code": "failed", "message": e.localizedDescription])
    }
    emit(["t": "done"])
    exit(0)
}

// ------------------------------------------------------------------- input

struct Config: Decodable {
    var locale: String?
    /// Names and technical terms to listen for.
    var words: [String]?
    /// "auto" (Apple's newest model, else dictation) | "transcriber" | "dictation" (uses `words`) | "classic"
    var engine: String?
}

func readConfig() -> Config {
    guard let line = readLine(), let d = line.data(using: .utf8) else { return Config() }
    return (try? JSONDecoder().decode(Config.self, from: d)) ?? Config()
}

/// "stop" / "cancel" from the app, listened for from the very start so that they
/// also work while a model downloads. The pipe closing means the app quit.
enum Control {
    private static let lock = NSLock()
    nonisolated(unsafe) private static var stopped = false
    nonisolated(unsafe) private static var handler: (() -> Void)?

    static func begin() {
        Thread.detachNewThread {
            while let l = readLine() {
                if l == "cancel" { finish() }
                if l == "stop" {
                    lock.lock()
                    stopped = true
                    let h = handler
                    handler = nil
                    lock.unlock()
                    h?()
                }
            }
            exit(0)
        }
    }

    /// Calls `h` once, on "stop" (right away if it already came).
    static func onStop(_ h: @escaping () -> Void) {
        lock.lock()
        let now = stopped
        if !now { handler = h }
        lock.unlock()
        if now { h() }
    }
}

// -------------------------------------------------------------- microphone

/// Microphone buffers, surviving a change of input device (AirPods connecting,
/// a USB mic being unplugged) by restarting on the new one.
final class Mic {
    private let engine = AVAudioEngine()
    private let sink: (AVAudioPCMBuffer) -> Void
    private var observer: NSObjectProtocol?
    private var lastLevel = 0.0
    private var stopped = false

    init(_ sink: @escaping (AVAudioPCMBuffer) -> Void) { self.sink = sink }

    static func authorize() async throws {
        if await AVCaptureDevice.requestAccess(for: .audio) { return }
        throw Fail(code: "mic-denied", message: "RepoHub isn't allowed to use the microphone.")
    }

    func start() throws {
        try run()
        observer = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
            guard let self, !self.stopped else { return }
            self.engine.inputNode.removeTap(onBus: 0)
            self.engine.stop()
            do { try self.run() } catch { finish(error) }
        }
    }

    private func run() throws {
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        // installTap raises an uncatchable exception for a 0 Hz format (no input device).
        guard format.sampleRate > 0, format.channelCount > 0 else {
            throw Fail(code: "no-mic", message: "No microphone was found.")
        }
        input.installTap(onBus: 0, bufferSize: 4096, format: format) { [weak self] b, _ in
            self?.level(b)
            self?.sink(b)
        }
        engine.prepare()
        try engine.start()
    }

    func stop() {
        stopped = true
        if let o = observer { NotificationCenter.default.removeObserver(o) }
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
    }

    private func level(_ b: AVAudioPCMBuffer) {
        let now = ProcessInfo.processInfo.systemUptime
        guard now - lastLevel > 0.08, let ch = b.floatChannelData, b.frameLength > 0 else { return }
        lastLevel = now
        var sum: Float = 0
        for i in 0..<Int(b.frameLength) { sum += ch[0][i] * ch[0][i] }
        let db = 20 * log10(max(sqrt(sum / Float(b.frameLength)), 1e-6))
        emit(["t": "level", "v": Double(max(0, min(1, (db + 55) / 45)))])
    }
}

/// Converts buffers to one format, rebuilding the converter when the source changes.
final class Converter {
    private let to: AVAudioFormat
    private var conv: AVAudioConverter?
    init(to: AVAudioFormat) { self.to = to }

    func convert(_ b: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        if b.format == to { return b }
        if conv?.inputFormat != b.format {
            conv = AVAudioConverter(from: b.format, to: to)
            conv?.downmix = true
            conv?.primeMethod = .none // no timestamp drift between buffers
        }
        guard let conv else { return nil }
        let cap = AVAudioFrameCount((Double(b.frameLength) * to.sampleRate / b.format.sampleRate).rounded(.up)) + 16
        guard let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: cap) else { return nil }
        var fed = false
        var err: NSError?
        let st = conv.convert(to: out, error: &err) { _, status in
            if fed { status.pointee = .noDataNow; return nil }
            fed = true
            status.pointee = .haveData
            return b
        }
        return st == .error || out.frameLength == 0 ? nil : out
    }
}

/// Reads an audio file in microphone-sized buffers.
func readFile(_ path: String, _ sink: (AVAudioPCMBuffer) -> Void) throws {
    let f = try AVAudioFile(forReading: URL(fileURLWithPath: path))
    while f.framePosition < f.length {
        guard let b = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: 4096) else { break }
        try f.read(into: b)
        if b.frameLength == 0 { break }
        sink(b)
    }
}

// ------------------------------------------------- macOS 26+: SpeechAnalyzer

#if compiler(>=6.2)
@available(macOS 26.0, *)
func analyze(_ cfg: Config, file: String?) async throws {
    let want = Locale(identifier: cfg.locale ?? Locale.current.identifier)
    let module: any SpeechModule
    let results: AsyncThrowingStream<(String, Bool), Error>

    func stream<S: AsyncSequence>(_ s: S, _ map: @escaping (S.Element) -> (String, Bool)) -> AsyncThrowingStream<(String, Bool), Error> {
        AsyncThrowingStream { c in
            Task {
                do {
                    for try await r in s { c.yield(map(r)) }
                    c.finish()
                } catch { c.finish(throwing: error) }
            }
        }
    }

    if cfg.engine != "dictation", SpeechTranscriber.isAvailable, let l = await SpeechTranscriber.supportedLocale(equivalentTo: want) {
        let t = SpeechTranscriber(locale: l, transcriptionOptions: [], reportingOptions: [.volatileResults, .fastResults], attributeOptions: [])
        module = t
        results = stream(t.results) { (String($0.text.characters), $0.isFinal) }
    } else if cfg.engine != "transcriber", let l = await DictationTranscriber.supportedLocale(equivalentTo: want) {
        let t = DictationTranscriber(locale: l, contentHints: [], transcriptionOptions: [.punctuation], reportingOptions: [.volatileResults, .frequentFinalization], attributeOptions: [])
        module = t
        results = stream(t.results) { (String($0.text.characters), $0.isFinal) }
    } else {
        throw Fail(code: "language", message: "This Mac can't transcribe \(want.identifier) on device.")
    }

    if let req = try await AssetInventory.assetInstallationRequest(supporting: [module]) {
        emit(["t": "state", "state": "downloading"])
        do { try await req.downloadAndInstall() } catch {
            throw Fail(code: "download", message: "The speech model couldn't be downloaded: \(error.localizedDescription)")
        }
    }
    guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [module]) else {
        throw Fail(code: "failed", message: "No compatible audio format.")
    }

    let analyzer = SpeechAnalyzer(modules: [module])
    if let words = cfg.words, !words.isEmpty {
        let ctx = AnalysisContext()
        ctx.contextualStrings = [.general: words]
        try await analyzer.setContext(ctx)
    }
    try await analyzer.prepareToAnalyze(in: format)

    let (input, feed) = AsyncStream.makeStream(of: AnalyzerInput.self)
    let conv = Converter(to: format)
    let sink: (AVAudioPCMBuffer) -> Void = { b in
        if let c = conv.convert(b) { feed.yield(AnalyzerInput(buffer: c)) }
    }
    let reader = Task {
        for try await (text, final) in results { emit(["t": final ? "final" : "partial", "text": text]) }
    }

    try await analyzer.start(inputSequence: input)
    if let file {
        try readFile(file, sink)
    } else {
        let mic = Mic(sink)
        try mic.start()
        emit(["t": "state", "state": "listening"])
        await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in Control.onStop { c.resume() } }
        mic.stop()
    }
    feed.finish()
    try await analyzer.finalizeAndFinishThroughEndOfInput()
    try await reader.value
}
#endif

// ----------------------------------------------- macOS 13–15: SFSpeechRecognizer

func classic(_ cfg: Config, file: String?) async throws {
    let status = await withCheckedContinuation { c in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0) } }
    guard status == .authorized else {
        throw Fail(code: "speech-denied", message: "RepoHub isn't allowed to use speech recognition.")
    }
    guard let rec = SFSpeechRecognizer(locale: Locale(identifier: cfg.locale ?? Locale.current.identifier)), rec.isAvailable else {
        throw Fail(code: "language", message: "Speech recognition isn't available for this language.")
    }
    // On device only: private, and without the server's one-minute limit.
    guard rec.supportsOnDeviceRecognition else {
        throw Fail(code: "language", message: "Turn on Dictation for this language in System Settings → Keyboard first, so it works on this Mac.")
    }
    let req = SFSpeechAudioBufferRecognitionRequest()
    req.requiresOnDeviceRecognition = true
    req.shouldReportPartialResults = true
    req.addsPunctuation = true
    req.taskHint = .dictation
    req.contextualStrings = cfg.words ?? []

    var stopping = false
    var ended = false
    let lock = NSLock()
    await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
        func end(_ e: Error?) {
            lock.lock()
            defer { lock.unlock() }
            if ended { return }
            ended = true
            // An error after "stop" only means there was nothing left to recognize.
            if let e, !stopping { emit(["t": "error", "code": "failed", "message": e.localizedDescription]) }
            c.resume()
        }
        let task = rec.recognitionTask(with: req) { r, e in
            if let r {
                emit(["t": "whole", "text": r.bestTranscription.formattedString, "sealed": r.isFinal || r.speechRecognitionMetadata != nil])
                if r.isFinal { return end(nil) }
            }
            if let e { end(e) }
        }
        func stopSoon() {
            stopping = true
            req.endAudio()
            // Some releases never send the final result: don't wait forever.
            DispatchQueue.global().asyncAfter(deadline: .now() + 4) { task.cancel(); end(nil) }
        }
        do {
            if let file {
                try readFile(file) { req.append($0) }
                req.endAudio()
            } else {
                let mic = Mic { req.append($0) }
                try mic.start()
                emit(["t": "state", "state": "listening"])
                Control.onStop { mic.stop(); stopSoon() }
            }
        } catch {
            if let f = error as? Fail { emit(["t": "error", "code": f.code, "message": f.message]); stopping = true }
            end(error)
        }
    }
}

func transcribe(_ cfg: Config, file: String?) async throws {
    emit(["t": "state", "state": "preparing"])
    if file == nil { try await Mic.authorize() }
    #if compiler(>=6.2)
    if #available(macOS 26.0, *), cfg.engine != "classic" { return try await analyze(cfg, file: file) }
    #endif
    try await classic(cfg, file: file)
}

// ------------------------------------------------- Apple's on-device model

struct ComposeRequest: Decodable {
    var instructions: String
    var prompt: String
}

/// nil = ready to use, otherwise the reason it isn't.
func modelProblem() -> String? {
    #if canImport(FoundationModels)
    if #available(macOS 26.0, *) {
        switch SystemLanguageModel.default.availability {
        case .available: return nil
        case .unavailable(.deviceNotEligible): return "This Mac doesn't support Apple Intelligence."
        case .unavailable(.appleIntelligenceNotEnabled): return "Apple Intelligence is turned off in System Settings."
        case .unavailable(.modelNotReady): return "Apple's model is still downloading."
        case .unavailable: return "Apple's on-device model isn't available."
        }
    }
    #endif
    return "Apple's on-device model needs macOS 26 or later."
}

func compose() async throws {
    let data = FileHandle.standardInput.readDataToEndOfFile()
    let r = try JSONDecoder().decode(ComposeRequest.self, from: data)
    if let p = modelProblem() { throw Fail(code: "unavailable", message: p) }
    #if canImport(FoundationModels)
    if #available(macOS 26.0, *) {
        let model = SystemLanguageModel(useCase: .general, guardrails: .permissiveContentTransformations)
        let s = LanguageModelSession(model: model, instructions: r.instructions)
        let out = try await s.respond(to: r.prompt, options: GenerationOptions(temperature: 0.2))
        emit(["t": "text", "text": out.content])
    }
    #endif
}

// -------------------------------------------------------------------- main

@main
struct Main {
    static func main() async {
        signal(SIGPIPE, SIG_IGN)
        let args = CommandLine.arguments
        do {
            switch args.count > 1 ? args[1] : "" {
            case "probe":
                var modern = false
                #if compiler(>=6.2)
                if #available(macOS 26.0, *) { modern = true }
                #endif
                emit(["t": "probe", "speech": modern ? "analyzer" : "classic", "model": modelProblem() ?? ""])
            case "listen":
                let cfg = readConfig()
                Control.begin()
                try await transcribe(cfg, file: nil)
            case "file" where args.count > 2: try await transcribe(readConfig(), file: args[2])
            case "compose": try await compose()
            default: throw Fail(code: "usage", message: "usage: repohub-voice probe | listen | file <audio> | compose")
            }
            finish()
        } catch {
            finish(error)
        }
    }
}
