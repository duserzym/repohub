import type { Idea, IdeaPad, IdeaStatus } from "../lib/ideas";
import type { IdeaLink } from "../lib/links";
import { href } from "../lib/router";
import type { Repo } from "../lib/types";
import { RepoIcon } from "./bits";
import { Icon } from "./Icon";

type Props = {
  pad: IdeaPad; ideas: Idea[]; links: Map<string, IdeaLink>; repos: Repo[]; filter: string;
  slug: string | null; statusLabel(s: IdeaStatus): string;
};

/** Idea Pad navigation: repositories with their ideas underneath, then ideas without one. */
export function IdeaList({ pad, ideas, links, repos, filter, slug, statusLabel }: Props) {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

  const linked = new Map<string, Idea[]>();
  const loose: Idea[] = [];
  for (const i of ideas) {
    const r = links.get(i.slug)?.repo;
    if (!r) loose.push(i);
    else linked.set(r, [...(linked.get(r) ?? []), i]);
  }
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
      <a className="repo-item" href={href.repo(name)} title={`Open ${name}`}>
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
      {!ideas.length && <p className="small muted pad-empty">{filter.trim() ? "No matches." : "No ideas yet. Type one above, or drop .md files here."}</p>}
    </div>
  );
}
