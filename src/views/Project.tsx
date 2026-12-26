import { useMemo, useState } from "react";
import { Empty, Spinner } from "../components/bits";
import { Icon } from "../components/Icon";
import { Markdown } from "../components/Markdown";
import { sameRepo, useProjectDoc, useProjectIdeas } from "../lib/outline";
import { useIdeaEdits, useIdeaLinks, usePad } from "../lib/pad";
import { openUrl } from "../lib/platform";
import { readmeExtension, type TreeNode } from "../lib/project";
import { href } from "../lib/router";
import { useApp } from "../lib/state";
import type { Repo } from "../lib/types";

/** A repository's README, with its ideas and files beside it. */
export function ProjectReadme({ name, repo }: { name: string; repo?: Repo }) {
  const { token, demo } = useApp();
  const q = useProjectDoc(name, repo);
  const p = q.data;
  const pad = usePad().data;
  const links = useIdeaLinks();
  const [err, setErr] = useState<string | null>(null);
  const edits = useIdeaEdits(setErr);
  const [title, setTitle] = useState("");
  const extend = useMemo(() => (p ? readmeExtension(demo ? null : token, p) : undefined), [p, token, demo]);

  const ideas = useProjectIdeas(name);
  const maybe = (pad?.ideas ?? []).filter((i) => links.get(i.slug)?.suggestions.some((s) => sameRepo(s.repo, name)));
  const url = p?.url ?? repo?.url ?? `https://github.com/${name}`;
  const file = (path: string, dir: boolean) => void openUrl(`${url}/${dir ? "tree" : "blob"}/${p?.branch ?? "main"}/${encodeURI(path)}`);

  return (
    <div className="project-cols">
        <article className="card panel">
          {q.isLoading ? <div className="center-fill"><Spinner /></div>
            : q.error ? <Empty icon="alert" title="Couldn't load this repository"><p className="muted small">{(q.error as Error).message}</p></Empty>
            : !p?.readme ? <Empty icon="folder" title="No README yet"><p className="muted small">Add a README.md on GitHub and it appears here.</p></Empty>
            : /\.(md|markdown|mdown)$/i.test(p.readme.path) || !p.readme.path.includes(".") ? <Markdown source={p.readme.text} className="doc-md" extend={extend} />
            : <pre className="plain-readme">{p.readme.text}</pre>}
        </article>
        <aside>
          {pad && <section className="card panel">
            <h3>Ideas</h3>
            <ul className="project-ideas">
              {ideas.map((i) => (
                <li key={i.slug}><a href={href.ideas(i.slug)}><span className={`status-dot s-${i.status}`} /> {i.title}</a>{links.get(i.slug)?.how === "auto" && <span className="plan-chip" title={`Linked automatically by: ${links.get(i.slug)!.words.join(", ")}`}>auto</span>}</li>
              ))}
              {!ideas.length && <li className="muted small">None yet.</li>}
            </ul>
            <form onSubmit={(e) => { e.preventDefault(); if (title.trim()) { void edits.create(title, "", [], name); setTitle(""); } }}>
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New idea for this repository…" aria-label="New idea for this repository" />
            </form>
            {maybe.length > 0 && (
              <>
                <h4>Might belong here</h4>
                <ul className="project-ideas">
                  {maybe.map((i) => <li key={i.slug}><a href={href.ideas(i.slug)}>{i.title}</a><button className="btn small" onClick={() => void edits.link(i, name)}>Link</button></li>)}
                </ul>
              </>
            )}
            {err && <p className="error small">{err}</p>}
          </section>}
          {!!p?.tree.length && (
            <section className="card panel">
              <h3>Files</h3>
              <Tree nodes={p.tree} path="" onOpen={file} />
            </section>
          )}
        </aside>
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
