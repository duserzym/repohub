import { useEffect, useRef, useState } from "react";
import { categoryOf, UNCATEGORIZED_COLOR } from "../lib/categories";
import { usePad } from "../lib/pad";
import { useRepos } from "../lib/queries";
import { href, navigate } from "../lib/router";
import { useApp } from "../lib/state";
import { Icon } from "./Icon";

/** Type a few letters to open any project or idea. */
export function Finder({ onClose }: { onClose(): void }) {
  const { categories, assignments, pinned } = useApp();
  const repos = useRepos().data?.repos ?? [];
  const ideas = usePad().data?.ideas ?? [];
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);

  const f = q.trim().toLowerCase();
  // Names that start with the text come before names that only contain it.
  const rank = (name: string) => (name.startsWith(f) ? 0 : name.split(/[\s_.-]+/).some((w) => w.startsWith(f)) ? 1 : 2);
  const found = [
    ...repos
      .filter((r) => r.nameWithOwner.toLowerCase().includes(f))
      .map((r) => ({
        key: r.nameWithOwner, label: r.name, to: href.repo(r.nameWithOwner), rank: f ? rank(r.name.toLowerCase()) : pinned.includes(r.nameWithOwner) ? 0 : 1,
        color: categories.find((c) => c.id === categoryOf(r, categories, assignments).id)?.color ?? UNCATEGORIZED_COLOR as string | null,
      })),
    ...(f ? ideas.filter((i) => i.title.toLowerCase().includes(f)).map((i) => ({ key: `idea:${i.slug}`, label: i.title, to: href.ideas(i.slug), rank: rank(i.title.toLowerCase()), color: null })) : []),
  ].sort((a, b) => a.rank - b.rank).slice(0, 8);
  const sel = Math.min(at, found.length - 1);
  const go = (i: number) => { if (found[i]) { navigate(found[i].to); onClose(); } };

  // Give the keyboard back to where it was.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => before?.focus?.({ preventScroll: true });
  }, []);

  return (
    <div className="modal-back finder-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="finder" role="dialog" aria-modal="true" aria-label="Go to a project or idea">
        <input
          className="input" autoFocus value={q} placeholder="Name of a project or idea" aria-label="Name of a project or idea"
          role="combobox" aria-expanded="true" aria-controls="finder-list" aria-activedescendant={sel >= 0 ? `finder-${sel}` : undefined}
          onChange={(e) => { setQ(e.target.value); setAt(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((sel + (e.key === "ArrowDown" ? 1 : found.length - 1)) % (found.length || 1)); }
            else if (e.key === "Enter" && !e.nativeEvent.isComposing) go(sel);
            else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); onClose(); }
          }}
        />
        <ul id="finder-list" role="listbox" aria-label="Results" ref={list}>
          {found.map((x, i) => (
            <li key={x.key} id={`finder-${i}`} role="option" aria-selected={i === sel} className={i === sel ? "on" : ""} onMouseMove={() => setAt(i)} onClick={() => go(i)}>
              {x.color ? <span className="dot" style={{ background: x.color }} /> : <Icon name="bulb" size={14} />}
              <span className="truncate">{x.label}</span>
              {!x.color && <span className="small muted">Idea</span>}
            </li>
          ))}
          {!found.length && <li className="muted none">Nothing has that name.</li>}
        </ul>
      </div>
    </div>
  );
}
