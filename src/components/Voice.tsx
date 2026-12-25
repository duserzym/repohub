import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fixTerms, titleFrom, vocabulary } from "../lib/md/tidy";
import { isTauri, openUrl } from "../lib/platform";
import { useApp } from "../lib/state";
import { startVoice, voiceSupported, type VoiceError, type VoicePhase, type VoiceSession } from "../lib/voice";
import { Spinner } from "./bits";
import { Icon } from "./Icon";
import { keyLabel } from "./MdEditor";

/** Words dictation should know: the user's list, then terms from their notes. */
export function useVocabulary(texts: string[]) {
  const { settings } = useApp();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => vocabulary(texts, settings.voiceWords), [texts.join("\n"), settings.voiceWords]);
}

/** One dictation at a time. `onText` gets the raw transcript when it ends. */
export function useDictation(vocab: string[], onText: (raw: string) => void) {
  const { settings } = useApp();
  const [phase, setPhase] = useState<VoicePhase | null>(null);
  const [heard, setHeard] = useState({ final: "", partial: "" });
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<VoiceError | null>(null);
  const session = useRef<VoiceSession | null>(null);
  const done = useRef(onText);
  done.current = onText;

  const start = useCallback(() => {
    if (session.current || !voiceSupported) return;
    setError(null);
    setHeard({ final: "", partial: "" });
    session.current = startVoice(
      { locale: settings.voiceLocale || navigator.language || "en-US", words: vocab, engine: settings.voiceEngine },
      {
        onPhase: setPhase,
        onLevel: setLevel,
        onText: (t) => setHeard({ final: t.final, partial: t.partial }),
        onEnd: (text, err, cancelled) => {
          session.current = null;
          setPhase(null);
          setLevel(0);
          setError(err ?? (text || cancelled ? null : { message: "Nothing was heard. Check the microphone in System Settings → Sound." }));
          if (text) done.current(fixTerms(text, vocab));
        },
      },
    );
  }, [settings.voiceLocale, settings.voiceEngine, vocab]);
  const stop = useCallback(() => session.current?.stop(), []);
  const cancel = useCallback(() => session.current?.cancel(), []);
  const toggle = useCallback(() => (session.current ? stop() : start()), [start, stop]);
  // Leaving the note keeps what was said so far.
  useEffect(() => () => session.current?.finishNow(), []);
  return { phase, heard, level, error, start, stop, cancel, toggle, clearError: () => setError(null), active: phase !== null };
}
export type Dictation = ReturnType<typeof useDictation>;

const PHASE: Record<VoicePhase, string> = {
  preparing: "Starting…",
  downloading: "Getting the speech model from Apple (only once)…",
  listening: "Listening",
  finishing: "Finishing…",
};

/** Live transcript with Stop / Cancel; shows the error when there is one. */
export function VoiceBar({ d }: { d: Dictation }) {
  const box = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [d.heard]);
  if (!d.active)
    return d.error ? (
      <div className="voice-bar failed" role="alert">
        <Icon name="alert" size={14} />
        <span className="grow">{d.error.message}</span>
        {d.error.settings && isTauri && <button className="btn small" onClick={() => void openUrl(d.error!.settings!)}>Open settings</button>}
        <button className="icon-btn" onClick={d.clearError} aria-label="Dismiss"><Icon name="x" size={13} /></button>
      </div>
    ) : null;
  const listening = d.phase === "listening";
  return (
    <div className="voice-bar" role="status">
      {listening ? <span className="voice-dot" style={{ transform: `scale(${0.7 + d.level * 0.9})` }} /> : <Spinner />}
      <p ref={box} className="voice-text" aria-live="polite">
        {d.heard.final || d.heard.partial ? <>{d.heard.final} <span className="muted">{d.heard.partial}</span></> : <span className="muted">{PHASE[d.phase!]}{listening && ". You can say “new section” or “bullet point”."}</span>}
      </p>
      <button className="btn small ghost" onMouseDown={(e) => e.preventDefault()} onClick={d.cancel}>Cancel</button>
      <button className="btn small primary" onMouseDown={(e) => e.preventDefault()} onClick={d.stop} disabled={d.phase === "finishing"}><Icon name="stop" size={13} /> Stop</button>
    </div>
  );
}

/** Microphone in the "New idea" box: speak an idea, get a titled and formatted note. */
export function CaptureVoice({ texts, onIdea }: { texts: string[]; onIdea: (title: string, body: string) => void }) {
  const { settings } = useApp();
  const d = useDictation(useVocabulary(texts), (raw) => {
    const { title, body } = titleFrom(raw);
    onIdea(title, settings.afterVoice === "raw" && body ? raw : body);
  });
  if (!voiceSupported) return null;
  return (
    <>
      <button type="button" className={`icon-btn mic${d.active ? " on" : ""}`} onClick={d.toggle} aria-pressed={d.active} aria-label="Speak a new idea" title="Speak a new idea">
        <Icon name={d.active ? "stop" : "mic"} size={15} />
      </button>
      {(d.active || d.error) && <div className="capture-voice"><VoiceBar d={d} /></div>}
    </>
  );
}

export function MicButton({ d }: { d: Dictation }) {
  if (!voiceSupported) return null;
  return (
    <button className={`btn small mic${d.active ? " on" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={d.toggle} aria-pressed={d.active} title={`Dictate at the cursor (${keyLabel("⌘⇧D")})`}>
      <Icon name={d.active ? "stop" : "mic"} size={13} /> {d.active ? "Stop" : "Dictate"}
    </button>
  );
}
