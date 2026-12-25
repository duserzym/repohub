// "Format" for the Idea Pad: rewrites a rough or dictated note as structured
// Markdown, optionally with suggestions. Uses Claude (your API key), Apple's
// on-device model, or rules when neither is available.

import { fixTerms, lostNumbers, structureNote } from "./md/tidy";
import { httpFetch, invoke } from "./platform";
import { getSecret } from "./storage";
import type { Settings } from "./types";

export const CLAUDE_KEY = "anthropic-api-key";
export const CLAUDE_MODELS = [
  { id: "claude-opus-5-6", label: "Claude Opus 5.6 (best)" },
  { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (fastest, cheapest)" },
];

export type FormatMode = "structure" | "fill";
export type Engine = "claude" | "apple" | "rules";

export interface Note {
  title: string;
  tags: string[];
  body: string;
}

export interface Formatted {
  body: string;
  engine: Engine;
  /** Something the user should look at before keeping the result. */
  warning?: string;
}

export const ENGINE_LABEL: Record<Engine, string> = { claude: "Claude", apple: "Apple's on-device model", rules: "built-in rules" };

let probe: Promise<{ speech: string; model: string } | null> | null = null;
/** What the Mac helper supports; `model` is empty when Apple's model is ready. */
export function voiceProbe() {
  probe ??= invoke<{ speech: string; model: string } | null>("voice_probe").then((v) => v ?? null, () => null);
  // Ask again later if the model wasn't ready (it may be downloading).
  void probe.then((p) => { if (p?.model !== "") probe = null; });
  return probe;
}

export async function pickEngine(s: Settings): Promise<Engine> {
  if (s.formatEngine === "rules") return "rules";
  if (s.formatEngine !== "apple" && (await getSecret(CLAUDE_KEY))) return "claude";
  if (s.formatEngine !== "claude" && (await voiceProbe())?.model === "") return "apple";
  return "rules";
}

const BASE = `You format a scientist's private idea notes. The note was often dictated, so it can ramble, repeat itself and contain speech-recognition mistakes.

Rewrite the note as clean, well-structured GitHub-flavored Markdown:
- Keep every fact, number, unit, name, question and hedge. Never state something the note doesn't say.
- Keep the author's voice and wording. Remove only fillers, false starts and repetition.
- Fix a word that was clearly misheard when the title, tags or known terms make the intended word certain. Otherwise leave it.
- Use ## and ### headings that fit the content (never #, the title is shown separately). A note of one or two sentences needs no heading.
- Use bullet lists for parallel points, numbered lists for ordered steps, and "- [ ] " for things the author says they need to do.
- Copy existing code blocks, tables, equations, links and task checkmarks exactly.
Reply with the Markdown of the note only: no title, no introduction, no code fence around it.`;

const FILL = `

After the note, add one last section, exactly "## Suggestions", that helps develop the idea. These are your ideas, not the author's, so nothing of yours goes anywhere else. Use up to three of these ### subsections, whichever help most, with 2 to 4 short, specific bullets each: "### Questions to answer", "### Possible approach", "### Next steps" (as "- [ ] " tasks), "### Risks". Do not invent references, results or numbers. If the note already has a Suggestions section, replace it.`;

function prompt(n: Note, vocab: string[]) {
  return [
    `Title: ${n.title}`,
    n.tags.length ? `Tags: ${n.tags.join(", ")}` : "",
    vocab.length ? `Known terms: ${vocab.join(", ")}` : "",
    `\nNote:\n<note>\n${n.body.trim()}\n</note>`,
  ].filter(Boolean).join("\n");
}

async function claude(model: string, system: string, user: string, signal: AbortSignal): Promise<string> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  // The key is the user's own and stays in the keychain of this computer.
  const client = new Anthropic({ apiKey: await getSecret(CLAUDE_KEY), dangerouslyAllowBrowser: true, fetch: httpFetch as typeof fetch, maxRetries: 1, timeout: 120_000 });
  try {
    const r = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      output_config: { effort: "low" },
      // Lets another model answer if the first declines a harmless note. Haiku has no fallback.
      ...(model.includes("haiku") ? {} : { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const }),
      system,
      messages: [{ role: "user", content: user }],
    }, { signal });
    if (r.stop_reason === "refusal") throw new Error("Claude declined to format this note.");
    if (r.stop_reason === "max_tokens") throw new Error("The note is too long to format in one go.");
    return r.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  } catch (e) {
    if (e instanceof Anthropic.APIUserAbortError) throw new DOMException("Aborted", "AbortError");
    if (e instanceof Anthropic.AuthenticationError) throw new Error("Claude didn't accept the API key. Check it in Settings → Voice and formatting.");
    if (e instanceof Anthropic.RateLimitError) throw new Error("Claude is rate-limited right now. Try again in a minute.");
    if (e instanceof Anthropic.APIConnectionError) throw new Error("Couldn't reach Claude. Check your connection.");
    throw e;
  }
}

// Apple's model has a small context window (4,096 tokens for note and answer together).
const APPLE_MAX = 5000;

const abortable = <T,>(p: Promise<T>, signal: AbortSignal) =>
  new Promise<T>((ok, no) => {
    signal.addEventListener("abort", () => no(new DOMException("Aborted", "AbortError")));
    p.then(ok, (e) => no(e instanceof Error ? e : new Error(String(e))));
  });

function unwrap(s: string) {
  return s.trim()
    .replace(/^```(?:markdown|md)?\n([\s\S]*)\n```$/, "$1")
    .replace(/^<note>\s*|\s*<\/note>$/g, "")
    .trim();
}

export async function formatNote(n: Note, mode: FormatMode, s: Settings, vocab: string[], signal: AbortSignal): Promise<Formatted> {
  const engine = await pickEngine(s);
  if (engine === "rules") return { body: structureNote(fixTerms(n.body, vocab)), engine };
  const system = mode === "fill" ? BASE + FILL : BASE;
  let out: string;
  if (engine === "claude") out = await claude(s.claudeModel, system, prompt(n, vocab), signal);
  else {
    if (n.body.length > APPLE_MAX) throw new Error("This note is too long for Apple's on-device model. Add a Claude API key in Settings → Voice and formatting to format long notes.");
    out = (await abortable(invoke<string>("voice_compose", { instructions: system, prompt: prompt(n, vocab.slice(0, 40)) }), signal)) ?? "";
  }
  const body = unwrap(out);
  if (!body) throw new Error("The model returned an empty note. Nothing was changed.");
  const lost = lostNumbers(n.body, body);
  return { body, engine, warning: lost.length ? `Check the numbers: ${lost.slice(0, 5).join(", ")} ${lost.length > 1 ? "are" : "is"} in your original but not in this version.` : undefined };
}
