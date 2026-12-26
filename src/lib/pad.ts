// The Idea Pad shared by every view: ideas, their links to repositories, and
// the plans of existing repositories, with saving in the background.

import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { loadPad, saveIdea, saveProjectPlan, serialize, slugify, type Idea, type IdeaPad } from "./ideas";
import { linkAll } from "./links";
import { useRepos } from "./queries";
import { navigate } from "./router";
import { useApp } from "./state";
import { kvGet, kvSet } from "./storage";
import { planBody, planFile, planKey } from "./structure";

const PAD_CACHE = "cache.json";
const padKey = (demo: boolean, login?: string) => ["pad", demo ? "demo" : login];

export function usePad() {
  const { token, demo } = useApp();
  const login = useRepos().data?.viewer?.login;
  const qc = useQueryClient();
  const key = padKey(demo, login);
  const q = useQuery({
    queryKey: key,
    enabled: demo || (!!token && !!login),
    queryFn: async () => {
      if (demo) return (await import("./demo-pad")).demoPad();
      const started = Date.now();
      const pad = await loadPad(token!, login!);
      if (pad) keepUnsaved(pad, started, token!, qc, key);
      void kvSet(`pad:${login}`, pad, PAD_CACHE); // opens instantly next time
      return pad;
    },
    refetchInterval: (q) => (demo ? false : q.state.data?.lastRun && q.state.data.lastRun.status !== "completed" ? 15_000 : 60_000),
    staleTime: demo ? Infinity : 20_000,
  });
  // Show the last saved Idea Pad immediately while GitHub is asked for changes.
  useEffect(() => {
    if (demo || !login || qc.getQueryData(key)) return;
    void kvGet<IdeaPad>(`pad:${login}`, PAD_CACHE).then((c) => {
      if (c?.ideas && !qc.getQueryData(key)) qc.setQueryData(key, c, { updatedAt: 0 });
    });
  }, [login, demo]); // eslint-disable-line react-hooks/exhaustive-deps
  const setPad = useCallback(
    (fn: (p: IdeaPad) => IdeaPad) => void qc.setQueryData<IdeaPad | null>(padKey(demo, login), (p) => (p ? fn(p) : p)),
    [qc, demo, login],
  );
  return { ...q, setPad };
}

/** Which repository each idea belongs to. */
export function useIdeaLinks() {
  const ideas = usePad().data?.ideas;
  const repos = useRepos().data?.repos;
  return useMemo(() => linkAll(ideas ?? [], repos ?? []), [ideas, repos]);
}

// ---------------------------------------------------------------- ideas

// Unsaved edits are mirrored to local storage so nothing is lost offline or on quit.
const draftKey = (repo: string, slug: string) => `idea-draft:${repo}/${slug}`;
export function readDraft(repo: string, slug: string): Idea | null {
  try { return JSON.parse(localStorage.getItem(draftKey(repo, slug)) ?? "null"); } catch { return null; }
}
export function writeDraft(repo: string, d: Idea | null) {
  try {
    if (d) localStorage.setItem(draftKey(repo, d.slug), JSON.stringify(d));
  } catch { /* ignore */ }
}
export function clearDraft(repo: string, slug: string) {
  try { localStorage.removeItem(draftKey(repo, slug)); } catch { /* ignore */ }
}

/** The idea whose editor should take focus when it opens, and whether to structure it right away (spoken ideas). */
export const justCreated: { slug: string | null; format: boolean } = { slug: null, format: false };

export function useIdeaEdits(onError: (message: string) => void) {
  const { token, demo } = useApp();
  const { data: pad, setPad } = usePad();

  async function create(title: string, body = "", tags: string[] = [], repo?: string) {
    if (!pad || !title.trim()) return;
    let slug = slugify(title) || "note";
    while (pad.ideas.some((i) => i.slug === slug) || slug === "_new") slug += "-2";
    const idea: Idea = { slug, sha: null, title: title.trim(), tags, status: "idea", created: new Date().toISOString(), body, repo, raw: "" };
    setPad((p) => ({ ...p, ideas: [{ ...idea, raw: serialize(idea) }, ...p.ideas] }));
    justCreated.slug = slug;
    navigate(`#/ideas/${slug}`);
    if (demo) return;
    try {
      const saved = await saveIdea(token!, pad.repo, idea);
      setPad((p) => ({ ...p, ideas: p.ideas.map((i) => (i.slug === slug ? saved : i)) }));
    } catch (e) {
      onError((e as Error).message);
    }
  }

  /** Links (or unlinks) an idea that isn't open in the editor. */
  async function link(idea: Idea, repo: string) {
    if (!pad) return;
    const next: Idea = { ...idea, ...readDraft(pad.repo, idea.slug), sha: idea.sha, repo }; // include edits not synced yet
    try {
      const saved = demo ? { ...next, raw: serialize(next) } : await saveIdea(token!, pad.repo, next);
      clearDraft(pad.repo, idea.slug);
      setPad((p) => ({ ...p, ideas: p.ideas.map((i) => (i.slug === idea.slug ? saved : i)) }));
    } catch (e) {
      onError((e as Error).message);
    }
  }
  return { create, link };
}

// ------------------------------------------------- plans of repositories

// A change shows at once and is saved behind the scenes, one request per file at
// a time. Until GitHub has it, it is also kept in local storage and tried again
// with every refresh.
type Change = { raw: string | null };
const DRAFT = "plan-draft:";
const waiting = new Map<string, Change>(); // "<pad repo>/<plan key>"
const running = new Set<string>();
const savedLately = new Map<string, { raw: string | null; sha: string | null; at: number }>();
let problem: { id: string; message: string } | null = null;
const listeners = new Set<() => void>();
const setProblem = (p: typeof problem) => { problem = p; listeners.forEach((f) => f()); };

const put = (projects: IdeaPad["projects"], key: string, file: { sha: string | null; raw: string } | null) => {
  const { [key]: _, ...rest } = projects ?? {};
  return file ? { ...rest, [key]: file } : rest;
};

function drafts(padRepo: string): [string, Change][] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(`${DRAFT}${padRepo}/`))
      .map((k) => [k.slice(DRAFT.length), JSON.parse(localStorage.getItem(k)!) as Change]);
  } catch {
    return [];
  }
}

async function flush(id: string, padRepo: string, token: string, qc: QueryClient, qkey: unknown[]) {
  if (running.has(id)) return;
  running.add(id);
  const key = id.slice(padRepo.length + 1);
  try {
    for (let c = waiting.get(id); c; c = waiting.get(id)) {
      const known = qc.getQueryData<IdeaPad | null>(qkey)?.projects?.[key]?.sha ?? savedLately.get(id)?.sha ?? null;
      const sha = await saveProjectPlan(token, padRepo, key, c.raw, known);
      savedLately.set(id, { raw: c.raw, sha, at: Date.now() });
      if (waiting.get(id) === c) {
        waiting.delete(id);
        try { localStorage.removeItem(DRAFT + id); } catch { /* ignore */ }
      }
      qc.setQueryData<IdeaPad | null>(qkey, (p) => {
        const cur = p?.projects?.[key];
        return p && cur ? { ...p, projects: put(p.projects, key, { ...cur, sha }) } : p;
      });
      if (problem?.id === id) setProblem(null);
    }
  } catch (e) {
    setProblem({ id, message: (e as Error).message });
  } finally {
    running.delete(id);
  }
}

/** A freshly loaded pad may be older than what was just changed here: keep the changes. */
function keepUnsaved(pad: IdeaPad, started: number, token: string, qc: QueryClient, qkey: unknown[]) {
  for (const [id, c] of drafts(pad.repo)) if (!waiting.has(id)) waiting.set(id, c);
  for (const [id, s] of savedLately) {
    if (!id.startsWith(`${pad.repo}/`) || s.at < started - 5000) continue; // GitHub can lag a moment behind
    pad.projects = put(pad.projects, id.slice(pad.repo.length + 1), s.raw === null ? null : { raw: s.raw, sha: s.sha });
  }
  for (const [id, c] of waiting) {
    if (!id.startsWith(`${pad.repo}/`)) continue;
    const key = id.slice(pad.repo.length + 1);
    pad.projects = put(pad.projects, key, c.raw === null ? null : { raw: c.raw, sha: pad.projects?.[key]?.sha ?? null });
    setTimeout(() => void flush(id, pad.repo, token, qc, qkey));
  }
}

/** The saved plan of a repository, as Markdown, and how to change it. */
export function useProjectPlan(repo: string) {
  const { token, demo } = useApp();
  const { data: pad, setPad, isLoading } = usePad();
  const login = useRepos().data?.viewer?.login;
  const qc = useQueryClient();
  const key = planKey(repo);
  const failed = useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => problem);
  const id = `${pad?.repo}/${key}`;
  const raw = pad?.projects?.[key]?.raw;

  /** `null` removes the plan, so the README is used again. */
  function save(md: string | null) {
    if (!pad) return;
    const next = md === null ? null : planFile(repo, md);
    setPad((p) => ({ ...p, projects: put(p.projects, key, next === null ? null : { raw: next, sha: p.projects?.[key]?.sha ?? null }) }));
    if (demo) return;
    const change = { raw: next };
    waiting.set(id, change);
    try { localStorage.setItem(DRAFT + id, JSON.stringify(change)); } catch { /* ignore */ }
    void flush(id, pad.repo, token!, qc, padKey(demo, login));
  }
  /** The plan as it is this moment, which can be newer than what is on screen. */
  function latest(): string | null {
    const now = qc.getQueryData<IdeaPad | null>(padKey(demo, login))?.projects?.[key]?.raw;
    return now === undefined ? null : planBody(now);
  }
  return { md: raw === undefined ? null : planBody(raw), save, latest, loading: isLoading, canSave: !!pad, padRepo: pad?.repo, error: failed?.id === id ? failed.message : null };
}
