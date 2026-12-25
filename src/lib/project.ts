// A repository seen as a document: its README, file structure and ideas.
// Also turns an idea into a new repository with a README made from the note.

import type { MarkdownExtension } from "../components/Markdown";
import { gql, SlowError } from "./github";
import { api, putFile, slugify, type Idea, type Plan } from "./ideas";
import { httpFetch } from "./platform";
import type { Repo } from "./types";

export interface TreeNode { name: string; dir: boolean; children?: TreeNode[] }

export interface Project {
  nameWithOwner: string;
  url: string;
  description: string;
  isPrivate: boolean;
  branch: string;
  readme: { path: string; text: string } | null;
  tree: TreeNode[];
}

const FILES = "... on Tree { entries { name type } }";
const DEEP = `... on Tree { entries { name type object { ... on Tree { entries { name type object { ${FILES} } } } } } }`;
const projectQuery = (tree: string) => `
query Project($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    nameWithOwner url description isPrivate defaultBranchRef { name }
    root: object(expression: "HEAD:") { ${tree} }
  }
}`;
export const PROJECT_QUERIES = { project: projectQuery(DEEP), projectTop: projectQuery(FILES) };

/* eslint-disable @typescript-eslint/no-explicit-any */
function toTree(entries: any[] | undefined): TreeNode[] {
  return (entries ?? [])
    .map((e) => ({ name: e.name, dir: e.type === "tree", children: e.type === "tree" ? toTree(e.object?.entries) : undefined }))
    .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
}

const fromB64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

export async function fetchProject(token: string, nameWithOwner: string): Promise<Project> {
  const [owner, name] = nameWithOwner.split("/");
  const [data, readme] = await Promise.all([
    // Repositories with very many files can time out: show just the top level then.
    gql<any>(token, PROJECT_QUERIES.project, { owner, name }).catch((e) => {
      if (e instanceof SlowError) return gql<any>(token, PROJECT_QUERIES.projectTop, { owner, name });
      throw e;
    }),
    api<any>(token, `/repos/${owner}/${name}/readme`),
  ]);
  const r = data?.repository;
  if (!r) throw new Error(`${nameWithOwner} was not found. It may have been renamed or deleted, or you no longer have access.`);
  if (readme.status !== 200 && readme.status !== 404) throw new Error(readme.data?.message ?? `GitHub ${readme.status}`);
  return {
    nameWithOwner: r.nameWithOwner,
    url: r.url,
    description: r.description ?? "",
    isPrivate: r.isPrivate,
    branch: r.defaultBranchRef?.name ?? "main",
    readme: readme.status === 200 ? { path: readme.data.path, text: fromB64(readme.data.content ?? "") } : null,
    tree: toTree(r.root?.entries),
  };
}

/** Second-level headings of a README (first-level ones when there are no others). */
export function sections(md: string): string[] {
  const found: { depth: number; text: string }[] = [];
  let fence = false;
  for (const line of md.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && /^(#{1,2})\s+(.+?)\s*#*$/.exec(line);
    if (m) found.push({ depth: m[1].length, text: m[2].replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<[^>]+>|[*_`]/g, "").trim() });
  }
  const h2 = found.filter((f) => f.depth === 2);
  return (h2.length ? h2 : found.slice(1)).map((f) => f.text).filter(Boolean);
}

// ------------------------------------------------- links and images in READMEs

const images = new Map<string, Promise<string | null>>();
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };

/** Loads an image through the API, so it also works in private repositories. */
function repoImage(token: string, repo: string, path: string): Promise<string | null> {
  const key = `${repo}/${path}`;
  let p = images.get(key);
  if (!p) {
    p = (async () => {
      const type = MIME[path.split(".").pop()!.toLowerCase()];
      if (!type) return null;
      const res = await httpFetch(`https://api.github.com/repos/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}`, {
        headers: { Accept: "application/vnd.github.raw+json", Authorization: `Bearer ${token}` },
      });
      return res.ok ? URL.createObjectURL(new Blob([await res.arrayBuffer()], { type })) : null;
    })().catch(() => null);
    images.set(key, p);
  }
  return p;
}

/** Makes a README's relative links open on GitHub and its relative images load. */
export function readmeExtension(token: string | null, p: Project): MarkdownExtension {
  const dir = p.readme?.path.includes("/") ? p.readme.path.replace(/[^/]+$/, "") : "";
  // Absolute links to this repository's own files, which a private repository would refuse to load.
  const own = [`https://github.com/${p.nameWithOwner}/blob/`, `https://github.com/${p.nameWithOwner}/raw/`, `https://raw.githubusercontent.com/${p.nameWithOwner}/`].map((u) => `${u}${p.branch}/`.toLowerCase());
  const ownPath = (u: string) => {
    const base = own.find((o) => u.toLowerCase().startsWith(o));
    return base ? `/${u.slice(base.length)}` : null;
  };
  const resolve = (rel: string) => {
    try {
      return decodeURIComponent(new URL(rel, `https://x/${dir}`).pathname.slice(1));
    } catch {
      return null;
    }
  };
  const relative = (u: string) => !/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u);
  return {
    html(h) {
      const doc = new DOMParser().parseFromString(h, "text/html");
      doc.querySelectorAll("a[href]").forEach((a) => {
        const u = a.getAttribute("href")!;
        const path = relative(u) ? resolve(u) : null;
        if (path !== null) a.setAttribute("href", `${p.url}/blob/${p.branch}/${encodeURI(path)}${/#.*/.exec(u)?.[0] ?? ""}`);
      });
      doc.querySelectorAll("img[src]").forEach((img) => {
        const u = img.getAttribute("src")!;
        const path = resolve(ownPath(u) ?? (relative(u) ? u : "/"));
        if (!path) return;
        img.removeAttribute("src");
        img.setAttribute("data-repo-src", path);
      });
      return doc.body.innerHTML;
    },
    mount(el) {
      if (!token) return;
      el.querySelectorAll<HTMLImageElement>("img[data-repo-src]:not([src])").forEach((img) => {
        void repoImage(token, p.nameWithOwner, img.dataset.repoSrc!).then((u) => { if (u) img.src = u; });
      });
    },
  };
}

// ------------------------------------------------------ idea → new repository

export const repoNameFor = (title: string) => slugify(title).slice(0, 50).replace(/-+$/, "");

/** Moves headings down so that the shallowest one is at `top`. */
function nest(md: string, top: number): string {
  let fence = false;
  const lines = md.trim().split("\n").map((text) => {
    if (/^\s*(```|~~~)/.test(text)) fence = !fence;
    return { text, depth: fence ? 0 : /^(#{1,6})\s/.exec(text)?.[1].length ?? 0 };
  });
  const min = Math.min(...lines.filter((l) => l.depth).map((l) => l.depth));
  const shift = Math.max(0, top - min);
  return lines.map((l) => (l.depth ? "#".repeat(Math.min(6, l.depth + shift)) + l.text.slice(l.depth) : l.text)).join("\n");
}

const hasHeading = (md: string, re: RegExp) => md.split("\n").some((l) => /^#{1,6}\s/.test(l) && re.test(l));

/** README for a new repository: the note, its plan when there is one, and headings still to fill in. */
export function readmeFrom(idea: Pick<Idea, "title" | "body">, plan?: Plan): string {
  const body = nest(idea.body, 2);
  const parts = [`# ${idea.title.trim()}`];
  if (body) parts.push(/^##\s/.test(body) ? body : `## Idea\n\n${body}`);
  if (plan?.body) parts.push(`## Plan\n\n${nest(plan.body.replace(/^## Changes since last plan[\s\S]*?(?=^## |(?![\s\S]))/m, ""), 3)}`);
  const text = parts.join("\n");
  if (!hasHeading(text, /goal/i)) parts.push("## Goals\n\n- [ ] ");
  if (!hasHeading(text, /structure|layout/i)) parts.push(`## Structure\n\n\`\`\`tree\n${repoNameFor(idea.title)}/\n└── README.md\n\`\`\``);
  if (!hasHeading(text, /milestone|next step|roadmap/i)) parts.push("## Milestones\n\n- [ ] ");
  return parts.join("\n\n") + "\n";
}

/** The repository exists, but its README could not be saved. */
export class ReadmeError extends Error {
  constructor(readonly repo: string, why: string) {
    super(`${repo} was created and linked, but its README could not be saved: ${why}`);
  }
}

export async function createRepo(token: string, o: { name: string; description: string; isPrivate: boolean; readme: string }): Promise<string> {
  const res = await api<any>(token, "/user/repos", {
    method: "POST",
    body: JSON.stringify({ name: o.name, description: o.description.slice(0, 350), private: o.isPrivate, auto_init: false }),
  });
  if (res.status === 422 && /already exists/i.test(JSON.stringify(res.data?.errors ?? "")))
    throw new Error(`You already have a repository named ${o.name}. Pick another name, or close this and link the idea to it.`);
  if (res.status >= 300) throw new Error(res.data?.message ?? `GitHub ${res.status}`);
  const repo = res.data.full_name as string;
  try {
    await putFile(token, repo, "README.md", o.readme, "Start from an idea in RepoHub");
  } catch (e) {
    throw new ReadmeError(repo, (e as Error).message);
  }
  return repo;
}

// ------------------------------------------------------------------ demo data

export function demoProject(repo: Repo): Project {
  const pkg = repo.name.replace(/-/g, "_");
  return {
    nameWithOwner: repo.nameWithOwner, url: repo.url, description: repo.description, isPrivate: repo.isPrivate, branch: "main",
    readme: {
      path: "README.md",
      text: `# ${repo.name}\n\n${repo.description}.\n\n## Overview\n\n\`\`\`mermaid\nflowchart LR\n  raw[Raw files] --> load[Loader] --> fit[Reduction] --> out[Tables and figures]\n\`\`\`\n\n## Install\n\n\`\`\`bash\npip install ${repo.name}\n\`\`\`\n\n## Usage\n\n| Step | Command |\n| --- | --- |\n| Load a run | \`${pkg}.load("run.csv")\` |\n| Reduce it | \`${pkg}.reduce(run)\` |\n\n## Roadmap\n\n- [x] Loader for the lab's file format\n- [ ] Uncertainty propagation\n- [ ] Batch mode\n\nSee the [method notes](docs/method.md).\n`,
    },
    tree: [
      { name: "docs", dir: true, children: [{ name: "method.md", dir: false }] },
      { name: "src", dir: true, children: [{ name: pkg, dir: true, children: [{ name: "loader.py", dir: false }, { name: "reduce.py", dir: false }] }] },
      { name: "tests", dir: true, children: [{ name: "test_reduce.py", dir: false }] },
      { name: "pyproject.toml", dir: false }, { name: "README.md", dir: false },
    ],
  };
}
