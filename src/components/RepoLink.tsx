import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Idea, Plan } from "../lib/ideas";
import { NO_REPO, type IdeaLink, type Index } from "../lib/links";
import { createRepo, ReadmeError, readmeFrom, repoNameFor } from "../lib/project";
import { useRepos } from "../lib/queries";
import { href } from "../lib/router";
import { useApp } from "../lib/state";
import { Spinner } from "./bits";
import { Icon } from "./Icon";
import { Markdown } from "./Markdown";

const short = (r: string) => r.split("/")[1] ?? r;

/** The line under an idea's title that shows and changes the repository it belongs to. */
export function RepoLink({ idea, plan, link, index, onChange }: {
  idea: Idea; plan?: Plan; link: IdeaLink; index: Index; onChange(repo: string | undefined): void;
}) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const pick = (repo: string | undefined) => { onChange(repo); setOpen(false); setQ(""); };
  const f = q.trim().toLowerCase();
  const names = index.map((r) => r.repo.nameWithOwner).filter((n) => !f || n.toLowerCase().includes(f));
  const typed = /^[\w.-]+\/[\w.-]+$/.test(q.trim()) && !names.some((n) => n.toLowerCase() === f) ? q.trim() : null;

  return (
    <div className="repo-link small">
      <Icon name="folder" size={14} />
      {link.repo ? (
        <>
          <a href={href.project(link.repo)} title={link.repo}><b>{short(link.repo)}</b></a>
          {link.how === "auto" && (
            <>
              <span className="muted">linked automatically ({link.words.join(", ")})</span>
              <button className="btn small" onClick={() => pick(link.repo!)}>Keep</button>
              <button className="btn small ghost" onClick={() => pick(NO_REPO)}>Not this one</button>
            </>
          )}
        </>
      ) : link.suggestions.length ? (
        <>
          <span className="muted">Belongs to</span>
          {link.suggestions.map((s) => <button key={s.repo} className="chip button" title={`${s.repo}, matched on: ${s.words.join(", ")}`} onClick={() => pick(s.repo)}>{short(s.repo)}?</button>)}
        </>
      ) : (
        <span className="muted">{link.how === "none" ? "Kept separate from your repositories" : "No repository yet"}</span>
      )}
      <div className="repo-pick" ref={box} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
        <button className="btn small ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}>{link.repo ? "Change" : "Choose repository"}</button>
        {open && (
          <div className="repo-menu">
            <input className="input small" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find, or type owner/name" aria-label="Find a repository" />
            <div className="repo-menu-list">
              {typed && <button onClick={() => pick(typed)}>Link to {typed}</button>}
              {names.map((n) => <button key={n} onClick={() => pick(n)} title={n}>{link.repo === n && <Icon name="check" size={12} />} {short(n)} <span className="muted">{n.split("/")[0]}</span></button>)}
              {!names.length && !typed && <p className="muted">No matches.</p>}
            </div>
            <div className="repo-menu-foot">
              {link.how !== "none" && <button onClick={() => pick(NO_REPO)}>Keep separate</button>}
              {(link.how === "none" || link.how === "set") && <button onClick={() => pick(undefined)}>Match automatically</button>}
            </div>
          </div>
        )}
      </div>
      {!link.repo && <button className="btn small" onClick={() => setCreating(true)}><Icon name="plus" size={12} /> Create repository</button>}
      {creating && <CreateRepo idea={idea} plan={plan} onClose={() => setCreating(false)} onLink={onChange} />}
    </div>
  );
}

function CreateRepo({ idea, plan, onClose, onLink }: { idea: Idea; plan?: Plan; onClose(): void; onLink(repo: string): void }) {
  const { token, demo } = useApp();
  const login = useRepos().data?.viewer?.login;
  const qc = useQueryClient();
  const [name, setName] = useState(() => repoNameFor(idea.title));
  const [description, setDescription] = useState(idea.title);
  const [isPrivate, setPrivate] = useState(true);
  const [readme, setReadme] = useState(() => readmeFrom(idea, plan));
  const [preview, setPreview] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [made, setMade] = useState(false);
  const valid = /^[\w.-]{1,100}$/.test(name) && !/^\.+$/.test(name);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy || made) return;
    setBusy(true);
    setErr(null);
    try {
      const repo = demo ? `${login ?? "demo-user"}/${name}` : await createRepo(token!, { name, description, isPrivate, readme });
      onLink(repo);
      void qc.invalidateQueries({ queryKey: ["repos"] });
      onClose();
    } catch (x) {
      if (x instanceof ReadmeError) {
        setMade(true);
        onLink(x.repo);
        void qc.invalidateQueries({ queryKey: ["repos"] });
      }
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-back" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <form className="modal create-repo" onSubmit={go} role="dialog" aria-label="Create repository">
        <h2>Create a repository from this idea</h2>
        <label>Name <span className="row gap-s"><span className="muted">{login}/</span><input className="input grow" autoFocus value={name} onChange={(e) => setName(e.target.value.replace(/\s+/g, "-"))} /></span></label>
        <label>Description <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <label className="row gap-s check"><input type="checkbox" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} /> Private</label>
        {!isPrivate && <p className="error">Anyone will be able to read this README, including your idea and its plan.</p>}
        <div className="row between"><b>README.md</b><button type="button" className="link small" onClick={() => setPreview((v) => !v)}>{preview ? "Edit" : "Preview"}</button></div>
        {preview
          ? <div className="md-preview"><Markdown source={readme} /></div>
          : <textarea className="md-input" value={readme} onChange={(e) => setReadme(e.target.value)} aria-label="README" />}
        {err && <p className="error">{err}</p>}
        <div className="row gap end">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>{made ? "Close" : "Cancel"}</button>
          {!made && <button className="btn primary" disabled={!valid || busy}>{busy ? <><Spinner /> Creating…</> : "Create on GitHub"}</button>}
        </div>
      </form>
    </div>
  );
}
