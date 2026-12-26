import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Empty, ExtLink, Spinner } from "../components/bits";
import { Icon } from "../components/Icon";
import { MindMap, type Branch } from "../components/MindMap";
import { ProjectNav } from "../components/ProjectNav";
import { AddLine, Legend, Mark, milestoneNote, milestoneState, OutlineView, PlanEditor, SourceLine, StepBar } from "../components/Structure";
import { sameRepo, useOutline, useProjectIdeas } from "../lib/outline";
import { useIdeaLinks, usePad } from "../lib/pad";
import { useProjects } from "../lib/projects";
import { useLoadProgress } from "../lib/queries";
import { href } from "../lib/router";
import { useApp } from "../lib/state";
import { count, partState, plain } from "../lib/structure";
import type { Repo } from "../lib/types";
import { RepoActivity } from "./RepoDetail";

// The README (with its Markdown renderer) loads on demand to keep startup fast.
const ProjectReadme = lazy(() => import("./Project").then((m) => ({ default: m.ProjectReadme })));

const LAST = "last-project";
function lastProject() {
  try { return localStorage.getItem(LAST); } catch { return null; }
}

/** All projects, and one project at a time: as a list with an outline, or as a mind map. */
export function Workspace({ name, tab }: { name: string | null; tab: string }) {
  const { settings } = useApp();
  const { groups, needs, repos, query } = useProjects();
  const loading = useLoadProgress();
  const qc = useQueryClient();
  const map = settings.layout === "map";
  // The outline always shows a project on wide windows: the last one, or the first that needs you.
  const start = repos.find((r) => sameRepo(r.nameWithOwner, lastProject() ?? "")) ?? repos.find((r) => needs.get(r.nameWithOwner)) ?? groups[0]?.repos[0];
  const current = name ?? (map ? null : start?.nameWithOwner ?? null);
  const repo = repos.find((r) => sameRepo(r.nameWithOwner, current ?? ""));

  useEffect(() => {
    if (name) try { localStorage.setItem(LAST, name); } catch { /* ignore */ }
  }, [name]);

  if (!query.data)
    return query.error ? (
      <Empty icon="alert" title="Couldn't load your projects">
        <p className="muted">{(query.error as Error).message}</p>
        <button className="btn" onClick={() => qc.invalidateQueries({ queryKey: ["repos"] })}>Try again</button>
      </Empty>
    ) : <div className="center-fill"><Spinner /> <span className="muted">Connecting to GitHub…</span></div>;
  if (!repos.length && !name)
    return loading ? <div className="center-fill"><Spinner /> <span className="muted">Loading your projects…</span></div> : (
      <Empty icon="folder" title="No projects yet">
        <p className="muted">Repositories you own or work on appear here. You can also track public ones.</p>
        <a className="btn" href={href.discover()}>Find projects to track</a>
      </Empty>
    );

  const page = current && <Project key={current.toLowerCase()} name={current} repo={repo} need={needs.get(repo?.nameWithOwner ?? "") ?? null} tab={tab} map={map} />;
  if (map) return page || <AllProjects />;
  return (
    <div className={`work ${name ? "in-project" : "at-home"}`}>
      <ProjectNav groups={groups} needs={needs} current={repo?.nameWithOwner ?? null} />
      <div className="work-pane">{page}</div>
    </div>
  );
}

const FEW = 8;

function AllProjects() {
  const { groups, needs, repos } = useProjects();
  const ideas = usePad().data?.ideas ?? [];
  const links = useIdeaLinks();
  const [folded, setFolded] = useState<string[]>([]);
  const [all, setAll] = useState<string[]>([]);
  const loose = ideas.filter((i) => i.status !== "archived" && !links.get(i.slug)?.repo);
  const waiting = repos.filter((r) => needs.get(r.nameWithOwner)).length;

  const branches: Branch[] = groups.map((g) => {
    const open = !folded.includes(g.id);
    const cut = g.repos.length > FEW + 1 && !all.includes(g.id);
    const shown = !open ? [] : cut ? g.repos.filter((r, i) => i < FEW || needs.get(r.nameWithOwner)) : g.repos;
    return {
      key: g.id, label: g.name, color: g.color, open, note: open ? undefined : `${g.repos.length} project${g.repos.length > 1 ? "s" : ""}`,
      onClick: () => setFolded(open ? [...folded, g.id] : folded.filter((x) => x !== g.id)),
      leaves: [
        ...shown.map((r) => {
          const need = needs.get(r.nameWithOwner);
          return { key: r.id, href: href.repo(r.nameWithOwner), label: <><span>{r.name}</span>{need && <span className="mark stuck" title={need} role="img" aria-label={need}>!</span>}</> };
        }),
        ...(open && shown.length < g.repos.length ? [{ key: "all", label: <span className="muted">Show all {g.repos.length}</span>, onClick: () => setAll([...all, g.id]) }] : []),
      ],
    };
  });
  if (loose.length)
    branches.push({
      key: "new-ideas", label: "New ideas", dashed: true, href: href.ideas(),
      leaves: [
        ...loose.slice(0, 4).map((i) => ({ key: i.slug, href: href.ideas(i.slug), label: i.title })),
        ...(loose.length > 4 ? [{ key: "all", href: href.ideas(), label: <span className="muted">All {loose.length} ideas</span> }] : []),
      ],
    });
  return (
    <div className="map-page">
      <h1 className="sr">All projects</h1>
      <MindMap label="All projects" branches={branches} root={<>My projects<small>{waiting ? `${waiting} marked ! need${waiting > 1 ? "" : "s"} you` : "Nothing needs you now"}</small></>} />
    </div>
  );
}

function Project({ name, repo, need, tab, map }: { name: string; repo?: Repo; need: string | null; tab: string; map: boolean }) {
  const short = name.split("/")[1];
  const at = tab === "structure" || tab === "readme" ? tab : "activity";
  const { groups } = useProjects();
  const color = groups.find((g) => repo && g.repos.includes(repo))?.color ?? "var(--accent)";

  const tabs = (
    <nav className="page-tabs" aria-label={`Pages of ${short}`}>
      {([["structure", map ? "Map" : "Structure"], ["readme", "README"], ["activity", "Activity"]] as const).map(([id, label]) => (
        <a key={id} className={at === id ? "on" : ""} aria-current={at === id ? "page" : undefined} href={href.repo(name, id)}>{label}</a>
      ))}
    </nav>
  );
  const body: ReactNode =
    at === "structure" ? <StructurePage name={name} repo={repo} map={map} color={color} />
      : at === "readme" ? <Suspense fallback={<div className="center-fill"><Spinner /></div>}><ProjectReadme name={name} repo={repo} /></Suspense>
        : <RepoActivity nameWithOwner={repo?.nameWithOwner ?? name} tab={tab} />;

  return (
    <div className={`project-page${map ? " as-map" : ""}${at === "structure" ? "" : " wide"}`}>
      <header className="project-head">
        <div className="grow min0">
          <h1>{short}{repo?.isPrivate && <span className="lock" title="Private"><Icon name="lock" size={15} /><span className="sr">Private</span></span>}</h1>
          {repo?.description && <p>{repo.description}</p>}
          {need && <p className="need"><Icon name="alert" size={16} /> {need}</p>}
        </div>
        <ExtLink className="btn ghost" url={repo?.url ?? `https://github.com/${name}`} title="Open on GitHub"><Icon name="github" /> GitHub</ExtLink>
      </header>
      {tabs}
      {body}
    </div>
  );
}

function StructurePage({ name, repo, map, color }: { name: string; repo?: Repo; map: boolean; color: string }) {
  const o = useOutline(name, repo);
  const ideas = useProjectIdeas(name);
  const [editing, setEditing] = useState(false);
  const short = name.split("/")[1];

  if (o.loading) return <div className="center-fill"><Spinner /></div>;
  if (o.error) return <Empty icon="alert" title="Couldn't load this project"><p className="muted small">{o.error.message}</p></Empty>;

  const steps = o.parts.flatMap((p) => p.steps);
  const total = count(steps);
  const nothing = !o.parts.length && !repo?.milestones.length && !ideas.length;
  const intro = !o.parts.length && (
    <p className="muted no-parts">This project has no structure yet. {o.canSave ? "Name its first part below, or add a checklist to its README." : <>Add a checklist to its README, or <a className="link" href={href.ideas()}>set up the Idea Pad</a> to plan it here.</>}</p>
  );

  return (
    <>
      {intro}
      {map && !nothing ? (
        <MindMap
          label={`Structure of ${short}`}
          root={<>{short}{total.total > 0 && <small>{total.done} of {total.total} steps done</small>}</>}
          branches={[
            ...o.parts.map((p, i): Branch => {
              const c = count(p.steps), open = o.open === i;
              return {
                key: `p${i}`, open, color: open ? color : undefined, onClick: () => o.toggle(i),
                label: <><Mark state={partState(p)} /> {plain(p.title)}</>, note: c.total ? `${c.done} of ${c.total} done` : undefined,
                leaves: open ? p.steps.map((s, j) => ({ key: String(j), on: o.sel?.part === i && o.sel.step === j, onClick: () => o.select(i, j), label: <><Mark state={s.state} /><span>{plain(s.text)}</span></> })) : [],
                extra: open && o.canSave ? <AddLine what="Add a step" onAdd={(t) => o.addStep(i, t)} /> : undefined,
              };
            }),
            ...(repo?.milestones ?? []).map((m): Branch => ({ key: `m${m.title}`, href: href.repo(name, "milestones"), label: <><Mark state={milestoneState(m)} /> {m.title}</>, note: milestoneNote(m), leaves: [] })),
            ...ideas.map((i): Branch => ({ key: `i${i.slug}`, dashed: true, href: href.ideas(i.slug), label: <><Icon name="bulb" size={15} /> {i.title}</>, note: "Idea", leaves: [] })),
          ]}
        />
      ) : <OutlineView o={o} repo={repo} name={name} ideas={ideas} />}
      {total.total > 0 && <Legend />}
      <SourceLine o={o} onEdit={() => setEditing(true)} />
      <StepBar o={o} />
      {editing && <PlanEditor o={o} name={short} onClose={() => setEditing(false)} />}
    </>
  );
}
