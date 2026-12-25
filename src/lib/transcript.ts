// Assembles recognizer output into one transcript. No imports: unit-tested on its own.

export interface SpeechEvent {
  t: string;
  text?: string;
  sealed?: boolean;
}

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}'’]+/gu) ?? [];
const join = (a: string, b: string) => (a && b ? `${a.trimEnd()} ${b.trimStart()}` : a || b);

export class Transcript {
  /** Text that won't change any more. */
  final = "";
  /** The recognizer's current guess for what comes after `final`. */
  partial = "";
  private sealed = false;

  get text() {
    return join(this.final, this.partial).trim();
  }

  add(e: SpeechEvent) {
    const text = (e.text ?? "").trim();
    if (e.t === "final") {
      this.final = join(this.final, text);
      this.partial = "";
    } else if (e.t === "partial") {
      this.partial = text;
    } else if (e.t === "whole") {
      // Older macOS versions report everything heard so far, but some of them
      // start over from nothing after a pause. Keep the earlier text when they do.
      if (this.partial && this.startedOver(text)) {
        this.final = join(this.final, this.partial);
        this.partial = "";
      }
      if (text) this.partial = text;
      this.sealed = !!e.sealed;
    }
  }

  private startedOver(next: string) {
    const a = words(this.partial);
    const b = words(next);
    if (!b.length) return false; // an empty result is never news
    const n = Math.min(a.length, b.length, 4);
    let same = 0;
    for (let i = 0; i < n; i++) if (a[i] === b[i]) same++;
    if (same * 2 >= n) return false; // still the same sentence, extended or revised
    return this.sealed || b.length * 2 <= a.length;
  }
}
