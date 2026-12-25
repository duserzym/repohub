// Turns dictated text into Markdown instantly and offline. Rules only, so it
// never adds or drops a fact. No imports: unit-tested on its own.

/** Before a command word, these mean it is ordinary speech ("a new line of evidence"). */
const ORDINARY = /(?:^|\s)(?:an?|the|each|every|this|that|these|those|any|another|one|two|some|no|our|my|their|its|his|her|your|of|per|first|second|last|with|in|on|to)$/i;
/** After "new section", these mean the same ("new section of the crust"). */
const NOT_A_TITLE = /^\s*(?:of|on|in|from|at|that|is|was|are|were|between|across|through|for|to|and|or)\b/i;

const COMMANDS: { re: RegExp; out: string; title?: boolean }[] = [
  { re: /\bnew paragraph\b/gi, out: "\n\n" },
  { re: /\bnew line\b/gi, out: "\n" },
  { re: /\bnew (?:sub ?section|sub ?heading)\b/gi, out: "\n\n### ", title: true },
  { re: /\bnew (?:section|heading)\b/gi, out: "\n\n## ", title: true },
  { re: /\b(?:new|next) (?:task|to-?do|check ?box)\b/gi, out: "\n- [ ] " },
  { re: /\b(?:(?:new|next) bullet(?: point)?|bullet point)\b/gi, out: "\n- " },
  { re: /\b(?:new|next) numbered item\b/gi, out: "\n1. " },
];

function commands(text: string): string {
  for (const c of COMMANDS) {
    text = text.replace(c.re, (m: string, at: number, all: string) => {
      const before = all.slice(0, at).trimEnd();
      if (ORDINARY.test(before)) return m;
      if (c.title && NOT_A_TITLE.test(all.slice(at + m.length))) return m;
      return c.out;
    });
  }
  return text
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").replace(/^( ?(?:#{2,3}|- \[ \]|-|1\.)) ?[\s.,:;–—-]*/, "$1 ").trim())
    .flatMap((l) => {
      // A spoken heading ends with its sentence; what follows is body text.
      const h = /^(#{2,3}) (.+?)(?:[.:!]\s+(.*)|[.:!]?)$/.exec(l);
      return h ? ["", `${h[1]} ${upper(h[2])}`, "", ...(h[3] ? [h[3]] : [])] : [l];
    })
    .filter((l) => !/^(?:#{2,3}|- \[ \]|-|1\.)$/.test(l)) // command with nothing after it
    .join("\n");
}

function upper(s: string) {
  // Leave names like "pH" or "δ18O" alone.
  return /^[a-z]+(?:['’][a-z]+)?(?![\p{L}\p{N}-])/u.test(s) ? s[0].toUpperCase() + s.slice(1) : s;
}

function clean(s: string): string {
  s = s
    .replace(/(^|[\s,])(?:u+m+|u+h+m*|e+r+m+|h+m+)(?=[\s,.?!]|$)[,.]?/gi, "$1")
    .replace(/,\s*(?:you know|I mean)\s*,/gi, ",")
    // "the the" is a stumble, "that that" and "had had" can be English.
    .replace(/\b(the|an?|and|to|of|in|is|it|we|I|so|for|with|on|this)(?:\s+\1\b)+/gi, "$1")
    .replace(/\s+([,.;:?!])(?=\s|$)/g, "$1")
    .replace(/,(?:\s*,)+/g, ",")
    .replace(/([.?!])\s*,/g, "$1")
    .replace(/^[\s,;.]+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return s.replace(/([.?!]\s+)(\p{L}[^\s]*)/gu, (_, p: string, w: string) => p + upper(w)).replace(/\bi\b(?=['’\s])(?!\.)/g, "I");
}

const ABBR = /(?:\b(?:e\.g|i\.e|et al|cf|vs|approx|ca|fig|dr|prof|mr|mrs|ms|no|st)|\b\p{Lu})\.$/iu;

/** Splits into sentences without breaking on "e.g.", initials or "3.5". */
export function sentences(p: string): string[] {
  const out: string[] = [];
  let cur = "";
  for (const part of p.split(/(?<=[.?!]["”’)]?)\s+/)) {
    cur = cur ? `${cur} ${part}` : part;
    if (/\p{Lu}\.$/u.test(cur) && /(?:^|\s)\p{Lu}\.$/u.test(cur)) continue;
    if (ABBR.test(cur) && !/[\p{L}\p{N}]{2,}\p{Lu}\.$/u.test(cur) && /(?:e\.g|i\.e|et al|cf|vs|approx|ca|fig|dr|prof|mr|mrs|ms|no|st)\.$/i.test(cur)) continue;
    out.push(cur);
    cur = "";
  }
  if (cur) out.push(cur);
  return out;
}

const ORDINALS = [/^(?:first(?:ly)?|first of all|number one)\b[,:]?\s+/i, /^(?:second(?:ly)?|number two)\b[,:]?\s+/i, /^(?:third(?:ly)?|number three)\b[,:]?\s+/i, /^(?:fourth(?:ly)?|number four)\b[,:]?\s+/i, /^(?:fifth(?:ly)?|number five)\b[,:]?\s+/i, /^(?:sixth(?:ly)?|number six)\b[,:]?\s+/i];
const TURN = /^(?:also|next|then|another|however|but|so|now|finally|in addition|on the other hand|separately|the other)\b/i;

/** One run of sentences → paragraphs of a readable length, and a list for "first… second…". */
function paragraphs(text: string): string {
  const s = sentences(text);
  // "First, … Second, …" with one sentence each becomes a numbered list.
  const at = s.findIndex((x, i) => ORDINALS[0].test(x) && i + 1 < s.length && ORDINALS[1].test(s[i + 1]));
  if (at >= 0) {
    let n = 0;
    while (n < ORDINALS.length && at + n < s.length && ORDINALS[n].test(s[at + n])) n++;
    const items = s.slice(at, at + n).map((x, i) => `${i + 1}. ${upper(x.replace(ORDINALS[i], ""))}`);
    return [paragraphs(s.slice(0, at).join(" ")), items.join("\n"), paragraphs(s.slice(at + n).join(" "))].filter(Boolean).join("\n\n");
  }
  if (s.length <= 4) return s.join(" ");
  const out: string[][] = [[]];
  s.forEach((x, i) => {
    const cur = out[out.length - 1];
    const left = s.length - i;
    if ((cur.length >= 2 && left >= 2 && TURN.test(x)) || (cur.length >= 4 && left >= 2)) out.push([x]);
    else cur.push(x);
  });
  return out.map((p) => p.join(" ")).join("\n\n");
}

/** Dictated text → Markdown. */
export function tidySpeech(raw: string): string {
  const lines = commands(raw.replace(/\r/g, "")).split("\n");
  const out: string[] = [];
  let num = 0;
  for (const l of lines) {
    const m = /^(#{2,3} |- \[ \] |- |1\. )(.*)$/.exec(l);
    if (m) {
      const text = m[1][0] === "#" ? m[2] : upper(clean(m[2])).replace(/[.,;]$/, "");
      if (!text) continue;
      const isItem = m[1][0] !== "#";
      if (isItem && out.length && out[out.length - 1] && !/^(?:- |\d+\. )/.test(out[out.length - 1])) out.push("");
      num = m[1] === "1. " ? num + 1 : 0;
      out.push((num ? `${num}. ` : m[1]) + text);
      continue;
    }
    num = 0;
    let t = upper(clean(l));
    // Recognizers without punctuation: at least end the sentence.
    if (t.split(" ").length > 3 && /[\p{L}\p{N})]$/u.test(t)) t += ".";
    out.push(t ? paragraphs(t) : "");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const TASK = /^(?:(?:and |so |then |also )?(?:I|we) (?:need|have|want|ought) to|(?:I|we) (?:should|must)|remember to|don['’]t forget to|to-?do:?|next step is to|the next step is to)\s+/i;

/**
 * Offline structure for a plain note: the sentences are kept as they are, and
 * questions and to-dos move under their own headings. Notes that already have
 * structure (headings, lists, tables, code) are left alone.
 */
export function structureNote(body: string): string {
  if (/^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|\||>|```|~~~|\$\$)/m.test(body)) return body.replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  const paras = body.split(/\n\s*\n/).map((p) => tidySpeech(p.replace(/\s*\n\s*/g, " "))).filter(Boolean);
  const questions: string[] = [];
  const tasks: string[] = [];
  const rest = paras.flatMap((p) => {
    if (/^(?:#|- |\d+\. )/m.test(p)) return [p];
    const keep = sentences(p).filter((s) => {
      if (/\?["”’)]?$/.test(s)) return void questions.push(s);
      if (TASK.test(s)) return void tasks.push(upper(s.replace(TASK, "")).replace(/\.$/, ""));
      return true;
    });
    return keep.length ? [keep.join(" ")] : [];
  });
  if (!questions.length && !tasks.length) return paras.join("\n\n");
  const out = [...rest];
  if (questions.length) out.push(`## Open questions\n\n${questions.map((q) => `- ${q}`).join("\n")}`);
  if (tasks.length) out.push(`## Next steps\n\n${tasks.map((t) => `- [ ] ${t}`).join("\n")}`);
  return out.join("\n\n");
}

/** Splits a dictated idea into a short title and the note itself. */
export function titleFrom(raw: string): { title: string; body: string } {
  const text = clean(raw);
  const first = sentences(text)[0] ?? "";
  const plain = first.replace(/[.?!]+$/, "");
  const w = plain.split(/\s+/);
  // A short first sentence is the title, as when typing one. Otherwise its first words are.
  if (w.length <= 9) return { title: upper(plain), body: tidySpeech(raw.slice(raw.indexOf(first) >= 0 ? raw.indexOf(first) + first.length : raw.length)) || (raw.includes(first) ? "" : tidySpeech(raw)) };
  const clause = plain.split(/[,;:–—]/)[0].split(/\s+/);
  const t = clause.length >= 3 && clause.length <= 9 ? clause : w.slice(0, 8);
  while (t.length > 3 && /^(?:the|an?|of|and|or|to|in|on|for|with|by|from|as|at|is|are|that|which|but)$/i.test(t[t.length - 1])) t.pop();
  return { title: upper(t.join(" ").replace(/[,;:]$/, "")), body: tidySpeech(raw) };
}

/** Numbers of the original that the rewritten text no longer contains. */
export function lostNumbers(before: string, after: string): string[] {
  const nums = (s: string) => s.replace(/^\s*\d+[.)]\s/gm, "").replace(/(\d),(?=\d{3}\b)/g, "$1").match(/\d+(?:\.\d+)?/g) ?? [];
  const have = new Set(nums(after));
  return [...new Set(nums(before))].filter((n) => !have.has(n));
}

/** Names and technical terms from the user's notes, to help the recognizer. */
export function vocabulary(texts: string[], custom: string[] = [], max = 100): string[] {
  const seen = new Map<string, { word: string; n: number }>();
  for (const t of texts) {
    const text = t.replace(/```[\s\S]*?```/g, " ").replace(/https?:\/\/\S+/g, " ");
    for (const m of text.matchAll(/[\p{L}\p{N}]+(?:[-–][\p{L}\p{N}]+)*/gu)) {
      const w = m[0];
      const start = /(?:^|[.?!:#\n>*|\]-])\s*$/.test(text.slice(Math.max(0, m.index - 4), m.index));
      const technical = /\p{Lu}.*\p{Lu}|\p{L}\d|\d\p{L}/u.test(w) || (/^\p{Lu}/u.test(w) && !start);
      if (w.length < 2 || !/\p{L}/u.test(w) || (!technical && w.length < 8)) continue;
      const k = w.toLowerCase();
      const e = seen.get(k) ?? { word: w, n: 0 };
      e.n += technical ? 3 : 1;
      seen.set(k, e);
    }
  }
  const own = custom.map((c) => c.trim()).filter(Boolean);
  const have = new Set(own.map((c) => c.toLowerCase()));
  const rest = [...seen.values()].sort((a, b) => b.n - a.n).map((e) => e.word).filter((w) => !have.has(w.toLowerCase()));
  return [...own, ...rest].slice(0, max);
}

const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function nearly(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}

/**
 * Repairs known terms the recognizer split or lower-cased: "plagio clase" →
 * "plagioclase", "xrd" → "XRD". Never swaps one ordinary word for another.
 */
export function fixTerms(text: string, vocab: string[]): string {
  const terms = vocab.filter((v) => !/\s/.test(v)).map((v) => ({ v, f: flat(v) }));
  const acronyms = new Map(terms.filter((t) => t.f.length >= 3 && /^[\p{Lu}\p{N}-]+$/u.test(t.v)).map((t) => [t.f, t.v]));
  const long = terms.filter((t) => t.f.length >= 7);
  text = text.replace(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu, (w) => acronyms.get(flat(w)) ?? w);
  if (!long.length) return text;
  // Words at even positions, what separates them at odd ones.
  const w = text.split(/([^\p{L}\p{N}]+)/u);
  for (let i = 0; i + 2 < w.length; i += 2) {
    const [a, gap, b] = [w[i], w[i + 1], w[i + 2]];
    if (gap !== " " || a.length < 3 || b.length < 3) continue;
    const f = flat(a + b);
    const t = long.find((t) => f === t.f || (f.length >= 8 && f[0] === t.f[0] && nearly(f, t.f)));
    if (t) w.splice(i, 3, /^\p{Lu}/u.test(a) ? upper(t.v) : t.v);
  }
  return w.join("");
}
