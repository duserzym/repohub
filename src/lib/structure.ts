// A project as parts and steps: the outline and the mind map both draw this.
//
// It comes from one of two places. Until the user changes something, it is read
// from the README's checklists (or its headings when it has none). The first
// change saves a plan as Markdown in the private ideas repository, and from then
// on that plan is used; the project's own repository is never written to.
// Pure functions, no imports, tested in test/structure.test.ts.

export type StepState = "done" | "now" | "next" | "stuck";
/** `state` is null for plain entries that are neither open nor done. */
export interface Step { text: string; state: StepState | null; depth: number }
export interface Part { title: string; steps: Step[] }
export type Source = "plan" | "checklist" | "headings" | "none";
export interface Structure { parts: Part[]; source: Source }

const MARK: Record<string, StepState> = { x: "done", X: "done", " ": "next", "/": "now", "!": "stuck" };
const CHAR: Record<StepState, string> = { done: "x", now: "/", next: " ", stuck: "!" };
export const STATE_LABEL: Record<StepState, string> = { done: "Done", now: "Doing now", next: "Next", stuck: "Stuck" };

/** Text as it reads, without Markdown marks. */
export const plain = (s: string) =>
  s.replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/(^|\s)[*_](\S(?:.*?\S)?)[*_](?=\s|[.,;:!?)]|$)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();

/** Every heading with the list entries directly under it. Text before the first heading goes in an untitled part. */
function read(md: string, bullets: boolean): (Part & { level: number })[] {
  const parts: (Part & { level: number })[] = [{ title: "", steps: [], level: 0 }];
  let fence: string | null = null;
  for (const line of md.replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?-->/g, "").split("\n")) {
    const f = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (f && (!fence || (f[0] === fence[0] && f.length >= fence.length))) {
      fence = fence ? null : f;
      continue;
    }
    if (fence) continue;
    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) {
      parts.push({ title: h[2], steps: [], level: h[1].length });
      continue;
    }
    const task = /^(\s*)(?:[-*+]|\d+[.)])\s+\[([ xX/!])\]\s+(.*\S)/.exec(line);
    const item = !task && bullets ? /^(\s*)[-*+]\s+(.*\S)/.exec(line) : null;
    const indent = (task ?? item)?.[1].replace(/\t/g, "  ").length ?? 0;
    const depth = Math.min(3, Math.floor(indent / 2));
    if (task) parts[parts.length - 1].steps.push({ text: task[3], state: MARK[task[2]], depth });
    else if (item) parts[parts.length - 1].steps.push({ text: item[2], state: null, depth });
  }
  return parts;
}

const bare = ({ title, steps }: Part): Part => ({ title, steps });

/** Parts and steps of a README: its checklists, or its headings when it has no checklist. */
export function fromReadme(md: string): Structure {
  const all = read(md, false);
  const listed = all.filter((p) => p.steps.length);
  if (listed.length) return { source: "checklist", parts: listed.map((p) => bare({ ...p, title: p.title || "Steps" })) };
  const heads = all.filter((p) => p.level && plain(p.title));
  // The first title is the project's own name.
  const body = heads[0]?.level === 1 && heads.filter((h) => h.level === 1).length === 1 ? heads.slice(1) : heads;
  if (!body.length) return { source: "none", parts: [] };
  const top = Math.min(...body.map((h) => h.level));
  const parts: Part[] = [];
  for (const h of body) {
    if (h.level === top || !parts.length) parts.push({ title: h.title, steps: [] });
    else if (h.level === top + 1) parts[parts.length - 1].steps.push({ text: h.title, state: null, depth: 0 });
  }
  return { source: "headings", parts };
}

/** Parts of a saved plan. */
export const fromPlan = (md: string): Part[] =>
  read(md.replace(/^---\n[\s\S]*?\n---\n?/, ""), true)
    .filter((p) => p.title || p.steps.length)
    .map((p) => bare({ ...p, title: p.title || "Steps" }));

export const toMarkdown = (parts: Part[]) =>
  parts
    .map((p) => [`## ${p.title}`, "", ...p.steps.map((s) => `${"  ".repeat(s.depth)}- ${s.state ? `[${CHAR[s.state]}] ` : ""}${s.text}`)].join("\n").trimEnd())
    .join("\n\n") + (parts.length ? "\n" : "");

/** A plan file: the Markdown with the repository it belongs to. */
export const planFile = (repo: string, md: string) => `---\nrepo: ${JSON.stringify(repo)}\n---\n\n${md.trim()}\n`;
export const planBody = (raw: string) => raw.replace(/^---\n[\s\S]*?\n---\n*/, "");
/** File name of a repository's plan. GitHub names are case-insensitive. */
export const planKey = (repo: string) => repo.toLowerCase().replace("/", "--");

export function partState(p: Part): StepState | null {
  const s = p.steps.filter((x) => x.state);
  if (!s.length) return null;
  if (s.some((x) => x.state === "stuck")) return "stuck";
  if (s.every((x) => x.state === "done")) return "done";
  return s.some((x) => x.state !== "next") ? "now" : "next";
}

export function count(steps: Step[]): { done: number; total: number } {
  const s = steps.filter((x) => x.state);
  return { done: s.filter((x) => x.state === "done").length, total: s.length };
}

/** The part to show open: where something is stuck, else in progress, else still to do. */
export function currentPart(parts: Part[]): number {
  for (const want of ["stuck", "now", "next"] as const) {
    const i = parts.findIndex((p) => partState(p) === want);
    if (i >= 0) return i;
  }
  return parts.length ? 0 : -1;
}

export const setStep = (parts: Part[], i: number, j: number, state: StepState): Part[] =>
  parts.map((p, a) => (a !== i ? p : { ...p, steps: p.steps.map((s, b) => (b !== j ? s : { ...s, state })) }));

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
export const addStep = (parts: Part[], i: number, text: string): Part[] =>
  parts.map((p, a) => (a !== i ? p : { ...p, steps: [...p.steps, { text: oneLine(text), state: "next" as const, depth: 0 }] }));
export const addPart = (parts: Part[], title: string): Part[] => [...parts, { title: oneLine(title).replace(/^#+\s*/, ""), steps: [] }];
