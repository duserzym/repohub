// Dictation. On the Mac it runs through RepoHub's native helper (Apple's
// on-device speech models: nothing to download with the app, audio never leaves
// the Mac). In a browser it falls back to the Web Speech API where there is one.

import { invoke, isMobile, isTauri, listen } from "./platform";
import { Transcript, type SpeechEvent } from "./transcript";

export type VoicePhase = "preparing" | "downloading" | "listening" | "finishing";

export interface VoiceHandlers {
  onText(t: Transcript): void;
  onPhase(p: VoicePhase): void;
  onLevel(v: number): void;
  /** Called exactly once. `text` is everything heard, also after an error. */
  onEnd(text: string, error: VoiceError | null, cancelled: boolean): void;
}

export interface VoiceError {
  message: string;
  /** System Settings page that fixes it. */
  settings?: string;
}

export interface VoiceSession {
  stop(): void;
  cancel(): void;
  /** Ends at once with what has been heard, without waiting for the last words. */
  finishNow(): void;
}

export interface VoiceOptions {
  locale: string;
  words: string[];
  engine: "auto" | "dictation";
}

const PRIVACY = "x-apple.systempreferences:com.apple.preference.security?";
const HELP: Record<string, VoiceError> = {
  "mic-denied": { message: "RepoHub isn't allowed to use the microphone. Turn it on in System Settings → Privacy & Security → Microphone.", settings: `${PRIVACY}Privacy_Microphone` },
  "speech-denied": { message: "RepoHub isn't allowed to use speech recognition. Turn it on in System Settings → Privacy & Security → Speech Recognition.", settings: `${PRIVACY}Privacy_SpeechRecognition` },
};

/* eslint-disable @typescript-eslint/no-explicit-any */
const WebSpeech = (): any => (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
const isMac = typeof navigator !== "undefined" && /Mac/.test(navigator.userAgent) && !isMobile;

/** iOS and the Windows app have good system dictation, but none RepoHub can drive. */
export const voiceSupported = isTauri ? isMac : typeof window !== "undefined" && !!WebSpeech();

let nextId = 1;

export function startVoice(o: VoiceOptions, h: VoiceHandlers): VoiceSession {
  const t = new Transcript();
  let over = false;
  let cancelled = false;
  let started = false;
  let error: VoiceError | null = null;
  let guard: ReturnType<typeof setTimeout> | undefined;
  let release = () => {};
  const end = () => {
    if (over) return;
    over = true;
    clearTimeout(guard);
    release();
    h.onEnd(cancelled ? "" : t.text, error, cancelled);
  };
  const phase = (p: VoicePhase) => { if (!over && !guard) h.onPhase(p); };
  h.onPhase("preparing");
  const engine = isTauri ? native() : web();

  function native() {
    const id = nextId++;
    const on = (e: SpeechEvent & { id: number; state?: VoicePhase; v?: number; code?: string; message?: string }) => {
      if (e.id !== id || over) return;
      if (e.t === "state") phase(e.state!);
      else if (e.t === "level") h.onLevel(e.v ?? 0);
      else if (e.t === "error") error = HELP[e.code ?? ""] ?? { message: e.message ?? "Dictation failed." };
      else if (e.t === "done") end();
      else { t.add(e); h.onText(t); }
    };
    void listen<any>("voice", on).then(async (off) => {
      if (over) return off();
      release = off;
      try {
        await invoke("voice_start", { config: { id, ...o } });
        started = true;
        if (over) await invoke("voice_end", { id, cancel: true });
        else if (guard) await invoke("voice_end", { id, cancel: false });
      } catch (e) {
        error = { message: String((e as Error).message ?? e) };
        end();
      }
    });
    // Before the helper has started, the check after voice_start ends it.
    return (cancel: boolean) => void (started && invoke("voice_end", { id, cancel }).catch(end));
  }

  function web() {
    const r = new (WebSpeech())();
    r.lang = o.locale;
    r.continuous = true;
    r.interimResults = true;
    let stopping = false;
    r.onstart = () => phase("listening");
    r.onresult = (e: any) => {
      let partial = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const text = e.results[i][0].transcript as string;
        if (e.results[i].isFinal) t.add({ t: "final", text });
        else partial += text;
      }
      t.add({ t: "partial", text: partial });
      h.onText(t);
    };
    r.onerror = (e: any) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      stopping = true;
      error = { message: e.error === "not-allowed" ? "The browser isn't allowed to use the microphone." : `Dictation failed (${e.error}).` };
    };
    // Browsers stop after a silence: keep going until the user stops.
    r.onend = () => {
      if (stopping) return end();
      t.add({ t: "final", text: t.partial });
      try { r.start(); } catch { end(); }
    };
    r.start();
    release = () => { stopping = true; r.onresult = null; r.abort(); };
    return (cancel: boolean) => { stopping = true; if (cancel) r.abort(); else r.stop(); };
  }

  return {
    stop() {
      if (over || guard) return;
      h.onPhase("finishing");
      // Never leave the UI waiting on a recognizer that doesn't answer.
      guard = setTimeout(end, 8000);
      engine(false);
    },
    cancel() {
      if (over) return;
      cancelled = true;
      engine(true);
      end();
    },
    finishNow() {
      if (over) return;
      engine(true);
      end();
    },
  };
}
