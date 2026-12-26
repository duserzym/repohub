import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { Idea } from "./ideas";
import { useIdeaLinks, usePad, useProjectPlan } from "./pad";
import { demoProject, fetchProject } from "./project";
import { useApp } from "./state";
import { addPart, addStep, currentPart, fromPlan, fromReadme, setStep, toMarkdown, type Part, type StepState, type Structure } from "./structure";
import type { Repo } from "./types";

/** A repository's README and files. */
export function useProjectDoc(name: string, repo: Repo | undefined, enabled = true) {
  const { token, demo } = useApp();
  return useQuery({
    queryKey: ["project", name, demo],
    enabled: enabled && (demo ? !!repo : !!token),
    queryFn: () => (demo ? demoProject(repo!) : fetchProject(token!, name)),
    staleTime: 60_000,
  });
}

export const sameRepo = (a: string | null | undefined, b: string) => a?.toLowerCase() === b.toLowerCase();

export function useProjectIdeas(name: string): Idea[] {
  const ideas = usePad().data?.ideas;
  const links = useIdeaLinks();
  return useMemo(() => (ideas ?? []).filter((i) => i.status !== "archived" && sameRepo(links.get(i.slug)?.repo, name)), [ideas, links, name]);
}

export type Selection = { part: number; step: number } | null;

/** Parts and steps of one project, what is open or selected, and every change that can be made. */
export function useOutline(name: string, repo: Repo | undefined) {
  const plan = useProjectPlan(name);
  const doc = useProjectDoc(name, repo, !plan.loading && plan.md === null);
  const readme = doc.data?.readme?.text;
  const { parts, source } = useMemo<Structure>(
    () => (plan.md !== null ? { parts: fromPlan(plan.md), source: "plan" } : fromReadme(readme ?? "")),
    [plan.md, readme],
  );
  // Undefined until the user opens or closes something: then the part that matters now is open.
  const [picked, setPicked] = useState<number | null | undefined>(undefined);
  const [sel, setSel] = useState<Selection>(null);
  const open = picked === undefined ? currentPart(parts) : picked ?? -1;
  const selected = sel ? parts[sel.part]?.steps[sel.step] ?? null : null;

  const change = (fn: (parts: Part[]) => Part[]) => {
    const now = plan.latest();
    plan.save(toMarkdown(fn(now === null ? parts : fromPlan(now))));
  };
  return {
    parts, source, open, sel, selected,
    loading: plan.md === null && (plan.loading || doc.isLoading),
    error: plan.md === null ? (doc.error as Error | null) : null,
    canSave: plan.canSave,
    saveError: plan.error,
    padRepo: plan.padRepo,
    markdown: toMarkdown(parts),
    toggle: (i: number) => { setPicked(open === i ? null : i); setSel(null); },
    select: (part: number, step: number) => { setPicked(part); setSel(sel?.part === part && sel.step === step ? null : { part, step }); },
    unselect: () => setSel(null),
    mark: (state: StepState) => { if (sel) change((p) => setStep(p, sel.part, sel.step, state)); },
    addStep: (i: number, text: string) => { setPicked(i); change((p) => addStep(p, i, text)); },
    addPart: (title: string) => { setPicked(parts.length); setSel(null); change((p) => addPart(p, title)); },
    write: (md: string | null) => { setPicked(undefined); setSel(null); plan.save(md); },
  };
}
export type Outline = ReturnType<typeof useOutline>;
