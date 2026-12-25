import { useState } from "react";
import type { Idea, IdeaPad, IdeaStatus } from "../lib/ideas";
import type { IdeaLink } from "../lib/links";
import { href } from "../lib/router";
import type { Repo } from "../lib/types";
import { RepoIcon } from "./bits";
import { Icon } from "./Icon";

type Props = {
  pad: IdeaPad; ideas: Idea[]; links: Map<string, IdeaLink>; repos: Repo[]; filter: string;
  slug: string | null; repo: string | null; statusLabel(s: IdeaStatus): string;
};

/** Idea Pad navigation: repositories with their ideas underneath, then ideas without one. */
export function IdeaList({ pad, ideas, links, repos, filter, slug, repo, statusLabel }: Props) {
  const [all, setAll] = useState(false);
  const f = filter.trim().toLowerCase();
  const same = (a: string, b: string | null) => a.toLowerCase() === b?.toLowerCase();

  const linked = new Map<string, Idea[]>();
  const loose: Idea[] = [];
  for (const i of ideas) {
    const r = links.get(i.slug)?.repo;
    if (!r) loose.push(i);
    else linked.set(r, [...(linked.get(r) ?? []), i]);
  }
  // Counted over every idea, so a search doesn't list a repository twice.
  const withIdeas = new Set([...links.values()].map((l) => l.repo?.toLowerCase()));
  const others = repos.filter((r) => (f ? r.nameWithOwner.toLowerCase().includes(f) && ![...linked.keys()].some((k) => same(k, r.nameWithOwner)) : !withIdeas.has(r.nameWithOwner.toLowerCase())));
  const showOthers = !!f || all;

  const ideaRow = (i: Idea) => {
    const link = links.get(i.slug);
    return (
      <li key={i.slug}>
        <a className={`idea-item${i.slug === slug ? " on" : ""}`} href={href.ideas(i.slug)}>
          <strong className="truncate">{i.title}</strong>
          <span className="row gap small muted">
            <span className={`status-dot s-${i.status}`} />
            {statusLabel(i.status)}
            {pad.plans[i.slug] && <span className="plan-chip">plan</span>}
            {link?.how === "auto" && <span className="plan-chip" title={`Linked automatically by: ${link.words.join(", ")}`}>auto</span>}
            {!!link?.suggestions.length && <span className="truncate" title="Possible repository">· {link.suggestions[0].repo.split("/")[1]}?</span>}
          </span>
        </a>
      </li>
    );
  };
  const repoRow = (name: string) => {
    const r = repos.find((x) => same(x.nameWithOwner, name));
    return (
      <a className={`repo-item${same(name, repo) ? " on" : ""}`} href={href.project(name)} title={name}>
        {r ? <RepoIcon repo={r} size={20} /> : <Icon name="folder" size={16} />}
        <strong className="truncate">{name.split("/")[1]}</strong>
      </a>
    );
  };

  return (
    <div className="idea-nav">
      {linked.size > 0 && <h4>Repositories with ideas</h4>}
      {[...linked].map(([name, list]) => (
        <section key={name}>
          {repoRow(name)}
          <ul className="nested">{list.map(ideaRow)}</ul>
        </section>
      ))}
      {loose.length > 0 && <h4>Ideas without a repository</h4>}
      <ul>{loose.map(ideaRow)}</ul>
      {others.length > 0 && (
        <>
          {f ? <h4>Other repositories</h4> : (
            <button className="nav-more" onClick={() => setAll((v) => !v)} aria-expanded={all}>
              <Icon name="chevron" size={12} className={all ? "rot90" : ""} /> Other repositories <span className="count">{others.length}</span>
            </button>
          )}
          {showOthers && others.map((r) => <div key={r.id}>{repoRow(r.nameWithOwner)}</div>)}
        </>
      )}
      {!ideas.length && !(f && others.length) && <p className="small muted pad-empty">{f ? "No matches." : "No ideas yet. Type one above, or drop .md files here."}</p>}
    </div>
  );
}
