import type { Idea } from "../lib/ideas";
import type { TreeNode } from "../lib/project";

type Node = { key: string; label: string; cls: string; title?: string; onClick?: () => void };
const ROW = 32, H = 24, W = 230, MAX = 7;
const cut = (s: string, n = 31) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const cap = (nodes: Node[]): Node[] => (nodes.length > MAX ? [...nodes.slice(0, MAX - 1), { key: "more", label: `+${nodes.length - MAX + 1} more`, cls: "more" }] : nodes);

/** One picture of a repository: its ideas on the left, README sections and folders on the right. */
export function ProjectMap({ name, ideas, sections, tree, onIdea, onSection, onFolder }: {
  name: string; ideas: Idea[]; sections: string[]; tree: TreeNode[];
  onIdea(i: Idea): void; onSection(text: string): void; onFolder(name: string): void;
}) {
  const left = cap(ideas.map((i) => ({ key: i.slug, label: i.title, cls: `idea s-${i.status}`, onClick: () => onIdea(i) })));
  const right = [
    ...cap(sections.map((s, n) => ({ key: `s${n}`, label: s, cls: "heading", onClick: () => onSection(s) }))),
    ...cap(tree.filter((t) => t.dir && !t.name.startsWith(".")).map((t) => ({ key: `f${t.name}`, label: `${t.name}/`, cls: "folder", onClick: () => onFolder(t.name) }))),
  ];
  if (!left.length && !right.length) return null;
  const h = Math.max(left.length, right.length, 2) * ROW + 8;
  const mid = h / 2;
  const column = (nodes: Node[], x: number, edge: number, from: number) => {
    const top = mid - (nodes.length * ROW) / 2 + ROW / 2;
    const bend = (edge + from) / 2;
    return nodes.map((n, i) => {
      const y = top + i * ROW;
      return (
        <g key={n.key}>
          <path className="edge" d={`M${from} ${mid} C${bend} ${mid} ${bend} ${y} ${edge} ${y}`} />
          <g
            className={`node ${n.cls}${n.onClick ? " go" : ""}`} transform={`translate(${x} ${y - H / 2})`}
            {...(n.onClick ? { role: "link", tabIndex: 0, onClick: n.onClick, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter") n.onClick!(); } } : {})}
          >
            <title>{n.label}</title>
            <rect width={W} height={H} rx={7} />
            <circle cx={12} cy={H / 2} r={4} />
            <text x={23} y={H / 2 + 4}>{cut(n.label)}</text>
          </g>
        </g>
      );
    });
  };
  return (
    <figure className="card panel project-map">
      <svg viewBox={`0 0 880 ${h}`} role="group" aria-label={`Map of ${name}`}>
        {column(left, 8, 8 + W, 345)}
        {column(right, 642, 642, 535)}
        <g className="node root" transform={`translate(345 ${mid - 20})`}>
          <title>{name}</title>
          <rect width={190} height={40} rx={10} />
          <text x={95} y={25} textAnchor="middle">{cut(name, 23)}</text>
        </g>
      </svg>
      <figcaption className="row gap small muted"><span className="map-key idea">Ideas</span><span className="map-key heading">README sections</span><span className="map-key folder">Folders</span></figcaption>
    </figure>
  );
}
