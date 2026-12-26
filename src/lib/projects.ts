import { useMemo } from "react";
import { categoryOf, UNCATEGORIZED, UNCATEGORIZED_COLOR } from "./categories";
import { isOverdue } from "./format";
import { usePad } from "./pad";
import { useRepos } from "./queries";
import { useApp } from "./state";
import { fromPlan, plain, planBody, planKey } from "./structure";
import type { Repo } from "./types";

/** Why a project needs you, in a few words, or null. The "!" next to a project always means one of these. */
export function needOf(r: Repo, plans?: Record<string, { raw: string }>): string | null {
  if (r.ci === "FAILURE" || r.ci === "ERROR") return "The build is failing";
  const late = r.milestones.find((m) => isOverdue(m.dueOn) && m.open > 0);
  if (late) {
    const days = Math.floor((Date.now() - +new Date(late.dueOn!)) / 864e5);
    return days ? `${late.title} is ${days} day${days > 1 ? "s" : ""} late` : `${late.title} was due today`;
  }
  const plan = plans?.[planKey(r.nameWithOwner)];
  const stuck = plan && fromPlan(planBody(plan.raw)).flatMap((p) => p.steps).find((s) => s.state === "stuck");
  return stuck ? `Stuck: ${plain(stuck.text)}` : null;
}

export interface Group { id: string; name: string; color: string; repos: Repo[] }

/** Projects by category, pinned ones first, then by latest push. */
export function useProjects() {
  const { categories, assignments, pinned } = useApp();
  const query = useRepos();
  const plans = usePad().data?.projects;
  const repos = query.data?.repos;
  const groups = useMemo<Group[]>(() => {
    const at = (r: Repo) => (pinned.includes(r.nameWithOwner) ? Infinity : +new Date(r.pushedAt ?? 0));
    const sorted = [...(repos ?? [])].sort((a, b) => (at(b) === at(a) ? a.name.localeCompare(b.name) : at(b) - at(a)));
    return [...categories, { id: UNCATEGORIZED, name: categories.length ? "Uncategorized" : "Projects", color: UNCATEGORIZED_COLOR }]
      .map((c) => ({ id: c.id, name: c.name, color: c.color, repos: sorted.filter((r) => categoryOf(r, categories, assignments).id === c.id) }))
      .filter((g) => g.repos.length);
  }, [repos, categories, assignments, pinned]);
  const needs = useMemo(() => new Map((repos ?? []).map((r) => [r.nameWithOwner, needOf(r, plans)])), [repos, plans]);
  return { groups, needs, repos: repos ?? [], query };
}
