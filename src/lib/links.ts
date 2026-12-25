// Matching ideas to repositories.
//
// An idea's `repo` field is either "owner/name" (linked by hand or confirmed),
// "none" (kept separate on purpose) or missing. When it is missing, the link is
// worked out from the text: a near-certain match links on its own, weaker ones
// are offered as suggestions. Pure functions, no imports, tested in
// scripts/links.test.mjs.

export const NO_REPO = "none";

export interface LinkableIdea { slug: string; title: string; tags: string[]; body: string; repo?: string }
export interface LinkableRepo { nameWithOwner: string; name: string; description: string; topics: string[] }

export interface Match { repo: string; score: number; words: string[]; certain: boolean }
export interface IdeaLink {
  /** Linked repository, or null. */
  repo: string | null;
  /** set = saved in the idea, auto = worked out from the text, none = kept separate, open = no link yet */
  how: "set" | "auto" | "none" | "open";
  /** Words that made the automatic match. */
  words: string[];
  suggestions: Match[];
}

// Words that say nothing about the subject.
const STOP = new Set(
  ("a an and are as at be but by can do does for from has have how in into is it its like of on or our so that the their then there this to us use using want was we what when with would " +
    "app awesome code data example idea ideas lab make making my new project projects repo repository small test tool tools version")
    .split(" "),
);

const singular = (w: string) => (w.length > 4 && w.endsWith("s") && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);

/** Lower-case words; splits camelCase and snake_case, and joins split abbreviations ("U-Pb", "Baja BC"). */
export function words(text: string): string[] {
  const raw = text
    .replace(/https?:\/\/\S+/g, " ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/([a-z]{2})([A-Z][a-z]{2})/g, "$1 $2")
    .toLowerCase()
    .match(/[a-z0-9]+/g) ?? [];
  const out = new Set<string>();
  raw.forEach((w, i) => {
    if (w.length > 1 && !STOP.has(w) && !/^\d$/.test(w)) out.add(singular(w));
    const next = raw[i + 1];
    if (next && w.length <= 2 && next.length <= 2 && !STOP.has(w) && !STOP.has(next)) out.add(w + next);
  });
  return [...out];
}

/** At most one typo: a changed, missing, extra or swapped letter. */
function oneTypo(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return (
    x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
}

/** Same word, a shortened form ("demag" / "demagnetizer") or a typo ("colunm" / "column"). */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  if (n < 5) return false;
  return a.startsWith(b) || b.startsWith(a) || (n >= 6 && oneTypo(a, b));
}

const has = (list: string[], w: string) => list.some((x) => sameWord(x, w));

export type Index = { repo: LinkableRepo; name: string[]; about: string[] }[];

export const buildIndex = (repos: LinkableRepo[]): Index =>
  repos.map((repo) => {
    const name = words(repo.name);
    return { repo, name, about: words(`${repo.topics.join(" ")} ${repo.description}`).filter((w) => !name.includes(w)) };
  });

/** Repositories that could belong to an idea, best first. */
export function matchRepos(idea: Pick<LinkableIdea, "title" | "tags" | "body">, index: Index): Match[] {
  const title = words(idea.title);
  if (!title.length) return [];
  const body = words(`${idea.tags.join(" ")} ${idea.body}`).filter((w) => !title.includes(w));
  // A word shared by many repositories ("zircon", "upb") says little about which one is meant.
  const rarity = new Map<string, number>();
  const weight = (w: string) => {
    let v = rarity.get(w);
    if (v === undefined) {
      const n = index.filter((r) => has(r.name, w) || has(r.about, w)).length;
      rarity.set(w, (v = Math.log(1 + index.length / (1 + n)) + 0.2));
    }
    return v;
  };
  const sum = (ws: string[]) => ws.reduce((a, w) => a + weight(w), 0);
  const text = idea.body.toLowerCase();

  const out: Match[] = [];
  for (const { repo, name, about } of index) {
    const full = repo.nameWithOwner.toLowerCase();
    const at = text.indexOf(full);
    const mentioned = at >= 0 && !/[\w.-]/.test((text[at + full.length] ?? " ").replace(".", " ")) && !/[\w-]/.test(text[at - 1] ?? " ");
    const inTitle = name.filter((w) => has(title, w));
    const inBody = name.filter((w) => !inTitle.includes(w) && has(body, w));
    const inAbout = title.filter((w) => !has(name, w) && has(about, w));
    if (!mentioned && !inTitle.length && inAbout.length < 2) continue;
    const nameTotal = sum(name) || 1;
    const nameShare = sum(inTitle) / nameTotal;
    const titleShare = (sum(title.filter((w) => has(name, w))) + 0.7 * sum(inAbout)) / sum(title);
    const score = mentioned ? 1 : 0.55 * (nameShare + (0.6 * sum(inBody)) / nameTotal) + 0.45 * titleShare;
    // Near-certain: written out in the note, the whole title is the name, or the
    // title contains (almost) the whole name and that name has several words.
    const certain = mentioned || (nameShare > 0.99 && titleShare > 0.99) || (inTitle.length >= 2 && nameShare >= 0.8);
    out.push({ repo: repo.nameWithOwner, score, words: [...inTitle, ...inBody, ...inAbout], certain });
  }
  return out.sort((a, b) => Number(b.certain) - Number(a.certain) || b.score - a.score);
}

const MIN_SCORE = 0.3;

export function linkFor(idea: LinkableIdea, index: Index): IdeaLink {
  if (idea.repo === NO_REPO) return { repo: null, how: "none", words: [], suggestions: [] };
  if (idea.repo) return { repo: idea.repo, how: "set", words: [], suggestions: [] };
  const found = matchRepos(idea, index).filter((m) => m.certain || m.score >= MIN_SCORE);
  const [best, second] = found;
  // Two equally good candidates: ask instead of guessing.
  if (best?.certain && !(second?.certain && best.score - second.score < 0.1))
    return { repo: best.repo, how: "auto", words: best.words, suggestions: [] };
  return { repo: null, how: "open", words: [], suggestions: found.slice(0, 3) };
}

export function linkAll(ideas: LinkableIdea[], repos: LinkableRepo[]): Map<string, IdeaLink> {
  const index = buildIndex(repos);
  return new Map(ideas.map((i) => [i.slug, linkFor(i, index)]));
}
