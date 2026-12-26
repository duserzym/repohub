import { useState } from "react";
import type { Group } from "../lib/projects";
import { href } from "../lib/router";
import { Icon } from "./Icon";

const FEW = 10;
const KEY = "folded-categories";
function folded(): string[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; }
}

/** Every project, by category. "!" marks the ones that need you. */
export function ProjectNav({ groups, needs, current }: { groups: Group[]; needs: Map<string, string | null>; current: string | null }) {
  const [closed, setClosed] = useState(folded);
  const [all, setAll] = useState<string[]>([]);
  const fold = (id: string) => {
    const next = closed.includes(id) ? closed.filter((x) => x !== id) : [...closed, id];
    setClosed(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  return (
    <nav className="project-nav" aria-label="Projects">
      {groups.map((g) => {
        const open = !closed.includes(g.id);
        const long = g.repos.length > FEW + 2 && !all.includes(g.id);
        const shown = !open ? [] : long ? g.repos.filter((r, i) => i < FEW || needs.get(r.nameWithOwner) || r.nameWithOwner === current) : g.repos;
        return (
          <section key={g.id}>
            <h2>
              <button onClick={() => fold(g.id)} aria-expanded={open}>
                <span className="dot" style={{ background: g.color }} /> {g.name}
                {!open && <span className="count">{g.repos.length}</span>}
              </button>
            </h2>
            <ul>
              {shown.map((r) => {
                const need = needs.get(r.nameWithOwner);
                const on = r.nameWithOwner === current;
                return (
                  <li key={r.id}>
                    <a className={on ? "on" : ""} aria-current={on ? "page" : undefined} href={href.repo(r.nameWithOwner)} title={r.nameWithOwner}>
                      <span className="truncate">{r.name}</span>
                      {need && <span className="mark stuck" title={need} role="img" aria-label={need}>!</span>}
                    </a>
                  </li>
                );
              })}
              {shown.length < g.repos.length && open && <li><button className="nav-all" onClick={() => setAll([...all, g.id])}>Show all {g.repos.length}</button></li>}
            </ul>
          </section>
        );
      })}
      {!groups.length && <p className="muted small"><Icon name="folder" size={14} /> No projects yet.</p>}
    </nav>
  );
}
