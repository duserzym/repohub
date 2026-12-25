import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { CIBadge, Empty, ExtLink, Progress, RepoIcon, Spinner } from "../components/bits";
import { Icon } from "../components/Icon";
import { Markdown } from "../components/Markdown";
import { ProjectMap } from "../components/ProjectMap";
import { ago, repoProgress } from "../lib/format";
import type { Idea, IdeaPad } from "../lib/ideas";
import type { IdeaLink } from "../lib/links";
import { openUrl } from "../lib/platform";
import { demoProject, fetchProject, readmeExtension, sections, type TreeNode } from "../lib/project";
import { href, navigate } from "../lib/router";
import { useApp } from "../lib/state";
import type { Repo } from "../lib/types";

/** A repository as one structured page: map, README, file structure and the ideas that belong to it. */
export function ProjectPage({ name, pad, repos, links, onCreate, onLink }: {
  name: string; pad: IdeaPad; repos: Repo[]; links: Map<string, IdeaLink>;
  onCreate(title: string): void; onLink(idea: Idea, repo: string): void;
}) {
  const { token, demo } = useApp();
  const same = (r: string | null | undefined) => r?.toLowerCase() === name.toLowerCase();
  const repo = repos.find((r) => same(r.nameWithOwner));
  const q = useQuery({
    queryKey: ["project", name, demo],
    enabled: demo ? !!repo : !!token,
    queryFn: () => (demo ? demoProject(repo!) : fetchProject(token!, name)),
    staleTime: 60_000,
  });
  const p = q.data;
  const [title, setTitle] = useState("");
  const readme = useRef<HTMLElement>(null);
  const extend = useMemo(() => (p ? readmeExtension(demo ? null : token, p) : undefined), [p, token, demo]);
  const heads = useMemo(() => (p?.readme ? sections(p.readme.text) : []), [p]);

  const ideas = pad.ideas.filter((i) => same(links.get(i.slug)?.repo));
  const maybe = pad.ideas.filter((i) => links.get(i.slug)?.suggestions.some((s) => same(s.repo)));
  const prog = repo && repoProgress(repo);
  const url = p?.url ?? repo?.url ?? `https://github.com/${name}`;
  const file = (path: string, dir: boolean) => void openUrl(`${url}/${dir ? "tree" : "blob"}/${p?.branch ?? "main"}/${encodeURI(path)}`);
  const plain = (s: string) => s.replace(/\s+/g, " ").trim();
  const toSection = (text: string) =>
    [...(readme.current?.querySelectorAll("h1, h2") ?? [])].find((h) => plain(h.textContent ?? "") === plain(text))?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="project">
      <header className="detail-head">
        {repo && <RepoIcon repo={repo} size={48} />}
        <div className="grow min0">
          <h1 className="row gap wrap">
            {name.split("/")[1]}
            {(p ?? repo)?.isPrivate && <span className="chip"><Icon name="lock" size={12} /> private</span>}
            {repo && <CIBadge state={repo.ci} label failing={repo.ciFailing} />}
          </h1>
          <p className="muted">{p?.description || repo?.description || name}</p>
          {repo && <div className="small muted">{name.split("/")[0]} · pushed {ago(repo.pushedAt)}{prog ? ` · ${prog.label} ${prog.pct}%` : ""}</div>}
          {prog && <Progress pct={prog.pct} thin />}
        </div>
        <div className="row gap wrap">
          {repo && <a className="btn" href={href.repo(repo.nameWithOwner)}><Icon name="activity" /> Issues & activity</a>}
          <ExtLink className="btn ghost" url={url}><Icon name="github" /> GitHub</ExtLink>
        </div>
      </header>

      {p && <ProjectMap name={name.split("/")[1]} ideas={ideas} sections={heads} tree={p.tree} onIdea={(i) => navigate(href.ideas(i.slug))} onSection={toSection} onFolder={(d) => file(d, true)} />}

      <div className="project-cols">
        <article className="card panel" ref={readme}>
          {q.isLoading ? <div className="center-fill"><Spinner /></div>
            : q.error ? <Empty icon="alert" title="Couldn't load this repository"><p className="muted small">{(q.error as Error).message}</p></Empty>
            : !p?.readme ? <Empty icon="folder" title="No README yet"><p className="muted small">Add a README.md on GitHub and it appears here.</p></Empty>
            : /\.(md|markdown|mdown)$/i.test(p.readme.path) || !p.readme.path.includes(".") ? <Markdown source={p.readme.text} className="doc-md" extend={extend} />
            : <pre className="plain-readme">{p.readme.text}</pre>}
        </article>
        <aside>
          <section className="card panel">
            <h3>Ideas</h3>
            <ul className="project-ideas">
              {ideas.map((i) => (
                <li key={i.slug}><a href={href.ideas(i.slug)}><span className={`status-dot s-${i.status}`} /> {i.title}</a>{links.get(i.slug)?.how === "auto" && <span className="plan-chip" title={`Linked automatically by: ${links.get(i.slug)!.words.join(", ")}`}>auto</span>}</li>
              ))}
              {!ideas.length && <li className="muted small">None yet.</li>}
            </ul>
            <form onSubmit={(e) => { e.preventDefault(); if (title.trim()) { onCreate(title); setTitle(""); } }}>
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New idea for this repository…" aria-label="New idea for this repository" />
            </form>
            {maybe.length > 0 && (
              <>
                <h4>Might belong here</h4>
                <ul className="project-ideas">
                  {maybe.map((i) => <li key={i.slug}><a href={href.ideas(i.slug)}>{i.title}</a><button className="btn small" onClick={() => onLink(i, name)}>Link</button></li>)}
                </ul>
              </>
            )}
          </section>
          {!!p?.tree.length && (
            <section className="card panel">
              <h3>Structure</h3>
              <Tree nodes={p.tree} path="" onOpen={file} />
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

type Open = (path: string, dir: boolean) => void;
const MAX_FILES = 200;

function Tree({ nodes, path, onOpen }: { nodes: TreeNode[]; path: string; onOpen: Open }) {
  return (
    <ul className="file-tree">
      {nodes.slice(0, MAX_FILES).map((n) => (
        <li key={n.name}>
          {n.dir && n.children?.length ? <Folder node={n} path={path + n.name} onOpen={onOpen} /> : (
            <button onClick={() => onOpen(path + n.name, n.dir)} title="Open on GitHub">{n.dir && <Icon name="folder" size={13} />} {n.name}</button>
          )}
        </li>
      ))}
      {nodes.length > MAX_FILES && <li className="muted">+{nodes.length - MAX_FILES} more on GitHub</li>}
    </ul>
  );
}

/** Lists its files only once opened, so large repositories stay quick. */
function Folder({ node, path, onOpen }: { node: TreeNode; path: string; onOpen: Open }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open}><Icon name="chevron" size={11} className={open ? "rot90" : ""} /><Icon name="folder" size={13} /> {node.name}</button>
      {open && <Tree nodes={node.children!} path={`${path}/`} onOpen={onOpen} />}
    </>
  );
}
