import { useEffect, useState } from "react";
import type { Idea } from "../lib/ideas";
import { isOverdue, shortDate } from "../lib/format";
import type { Outline } from "../lib/outline";
import { href } from "../lib/router";
import { count, partState, plain, STATE_LABEL, type StepState } from "../lib/structure";
import type { Milestone, Repo } from "../lib/types";
import { Icon } from "./Icon";

const SIGN: Record<StepState, string> = { done: "✓", now: "●", next: "○", stuck: "!" };

/** ✓ done, ● doing now, ○ next, ! stuck. Always a sign, never color alone. */
export function Mark({ state, label }: { state: StepState | null; label?: boolean }) {
  if (!state) return <span className="mark plain" aria-hidden="true">·</span>;
  return (
    <span className={`mark ${state}`} title={STATE_LABEL[state]}>
      <span aria-hidden="true">{SIGN[state]}</span>
      {label ? <> {STATE_LABEL[state]}</> : <span className="sr">{STATE_LABEL[state]}</span>}
    </span>
  );
}

export const Legend = () => <p className="legend">{(["done", "now", "next", "stuck"] as const).map((s) => <Mark key={s} state={s} label />)}</p>;

export function milestoneState(m: Milestone): StepState {
  if (!m.open && m.closed) return "done";
  if (m.open && isOverdue(m.dueOn)) return "stuck";
  return m.closed ? "now" : "next";
}
export const milestoneNote = (m: Milestone) =>
  `${m.closed} of ${m.open + m.closed} issues${m.dueOn ? (isOverdue(m.dueOn) && m.open ? `, was due ${shortDate(m.dueOn)}` : `, due ${shortDate(m.dueOn)}`) : ""}`;

/** One line of input that adds something and stays ready for the next one. */
export function AddLine({ what, onAdd }: { what: string; onAdd(text: string): void }) {
  const [v, setV] = useState("");
  return (
    <form className="add-line" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onAdd(v); setV(""); } }}>
      <input className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder={what} aria-label={what} />
    </form>
  );
}

/** A project's structure as an outline, with one part open at a time. */
export function OutlineView({ o, repo, name, ideas }: { o: Outline; repo?: Repo; name: string; ideas: Idea[] }) {
  return (
    <div className="outline">
      {o.parts.map((p, i) => {
        const c = count(p.steps);
        const open = o.open === i;
        return (
          <section className="part" key={i}>
            <button className="part-head" onClick={() => o.toggle(i)} aria-expanded={open}>
              <Mark state={partState(p)} /><span>{plain(p.title)}</span>
              {c.total > 0 && <small>{c.done} of {c.total}</small>}
            </button>
            {open && (
              <ul className="steps">
                {p.steps.map((s, j) => (
                  <li key={j} style={{ "--depth": s.depth } as React.CSSProperties}>
                    <button className={`${s.state === "done" ? "is-done" : ""}${o.sel?.part === i && o.sel.step === j ? " on" : ""}`} aria-pressed={o.sel?.part === i && o.sel.step === j} onClick={() => o.select(i, j)}>
                      <Mark state={s.state} /><span>{plain(s.text)}</span>
                    </button>
                  </li>
                ))}
                {o.canSave && <li><AddLine what="Add a step" onAdd={(t) => o.addStep(i, t)} /></li>}
              </ul>
            )}
          </section>
        );
      })}
      {repo?.milestones.map((m) => (
        <section className="part" key={`m${m.title}`}>
          <a className="part-head" href={href.repo(name, "milestones")}><Mark state={milestoneState(m)} /><span>{m.title}</span><small>{milestoneNote(m)}</small></a>
        </section>
      ))}
      {ideas.map((i) => (
        <section className="part" key={i.slug}>
          <a className="part-head" href={href.ideas(i.slug)}><span className="mark plain"><Icon name="bulb" size={16} /></span><span>{i.title}</span><small>Idea</small></a>
        </section>
      ))}
      {o.canSave && <div className="part add-part"><AddLine what="Add a part" onAdd={o.addPart} /></div>}
    </div>
  );
}

/** What you can do with the selected step. */
export function StepBar({ o }: { o: Outline }) {
  const { selected: s, unselect } = o;
  useEffect(() => {
    if (!s) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") unselect(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });
  if (!s || !o.sel) return null;
  const to = (state: StepState, label: string, primary = false) => <button className={`btn${primary ? " primary" : ""}`} onClick={() => o.mark(state)}>{label}</button>;
  return (
    <div className="step-bar" role="region" aria-label="Selected step">
      <div className="grow min0">
        <strong>{plain(s.text)}</strong>
        <div className="small muted">{s.state ? `${STATE_LABEL[s.state]}, in ` : "In "}{plain(o.parts[o.sel.part].title)}</div>
      </div>
      {o.canSave ? (
        <>
          {s.state !== "done" && to("done", "Mark done", true)}
          {s.state !== "now" && to("now", s.state === "done" ? "Reopen" : s.state === "stuck" ? "Resume" : "Start")}
          {s.state === "now" && to("stuck", "Stuck")}
        </>
      ) : <a className="btn" href={href.ideas()}>Set up the Idea Pad to change steps</a>}
      <button className="icon-btn" onClick={o.unselect} aria-label="Close"><Icon name="x" /></button>
    </div>
  );
}

/** Says where the structure comes from, and opens it as text. */
export function SourceLine({ o, onEdit }: { o: Outline; onEdit(): void }) {
  const text = {
    plan: `Saved in your private ${o.padRepo?.split("/")[1] ?? "ideas"} repository.`,
    checklist: "From the README's checklists. Your changes are saved privately and leave the README as it is.",
    headings: "The README has no checklists, so these are its headings. Add steps to start a plan.",
    none: "",
  }[o.source];
  return (
    <div className="source-line small muted">
      {!o.saveError && <span>{text}</span>}
      {o.canSave && <button className="link small" onClick={onEdit}>Edit as text</button>}
      {o.saveError && <span className="error" role="alert">Not saved to GitHub yet: {o.saveError}. RepoHub keeps your change and tries again.</span>}
    </div>
  );
}

export function PlanEditor({ o, name, onClose }: { o: Outline; name: string; onClose(): void }) {
  const [md, setMd] = useState(o.markdown);
  const [sure, setSure] = useState(false);
  return (
    <div className="modal-back" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="modal plan-editor" role="dialog" aria-modal="true" aria-label={`Structure of ${name}`}>
        <header><h2>Structure of {name}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button></header>
        <p className="small muted">A heading starts a part, and each line below it is a step: <code>[x]</code> done, <code>[/]</code> doing now, <code>[ ]</code> next, <code>[!]</code> stuck.</p>
        <textarea className="md-input" autoFocus value={md} onChange={(e) => setMd(e.target.value)} spellCheck={false} aria-label="Structure as Markdown" placeholder={"## First part\n\n- [ ] First step"} />
        <footer>
          {o.source === "plan" && (sure
            ? <><span className="small">This deletes the saved plan.</span><button className="btn danger-btn" onClick={() => { o.write(null); onClose(); }}>Delete it and use the README</button></>
            : <button className="btn ghost" onClick={() => setSure(true)}>Go back to the README</button>)}
          <span className="grow" />
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" onClick={() => { if (md !== o.markdown) o.write(md); onClose(); }}>Save</button>
        </footer>
      </div>
    </div>
  );
}
