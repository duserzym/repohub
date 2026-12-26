import { useEffect, useRef, type ReactNode } from "react";

export interface Leaf { key: string; label: ReactNode; on?: boolean; href?: string; onClick?(): void }
export interface Branch {
  key: string; label: ReactNode; note?: string; color?: string; dashed?: boolean; open?: boolean;
  href?: string; onClick?(): void; leaves: Leaf[]; extra?: ReactNode;
}

/** Shares the branches between both sides so that the map stays balanced, clockwise from the top right. */
function sides(all: Branch[]): [Branch[], Branch[]] {
  const size = (b: Branch) => 1.6 + b.leaves.length;
  const total = all.reduce((a, b) => a + size(b), 0);
  let sum = 0, k = 0;
  while (k < all.length && (k === 0 || sum + size(all[k]) / 2 <= total / 2)) sum += size(all[k++]);
  return [all.slice(0, k), all.slice(k)];
}

/** A tree around its root. The boxes are ordinary buttons and links; the lines are drawn from where they ended up. */
export function MindMap({ root, branches, label }: { root: ReactNode; branches: Branch[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = box.current!;
    const draw = () => {
      const o = el.getBoundingClientRect();
      const at = (e: Element) => {
        const b = e.getBoundingClientRect();
        return { l: b.left - o.left, r: b.right - o.left, y: b.top - o.top + b.height / 2 };
      };
      svg.current!.replaceChildren(...[...el.querySelectorAll<HTMLElement>("[data-from]")].flatMap((c) => {
        const p = [...el.querySelectorAll<HTMLElement>("[data-id]")].find((x) => x.dataset.id === c.dataset.from);
        if (!p) return [];
        const a = at(p), b = at(c);
        const right = b.l >= a.r - 2;
        const x1 = right ? a.r : a.l, x2 = right ? b.l : b.r, k = (x2 - x1) / 2;
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", `M${x1} ${a.y}C${x1 + k} ${a.y} ${x2 - k} ${b.y} ${x2} ${b.y}`);
        if (c.dataset.color) path.style.stroke = c.dataset.color;
        if (c.dataset.dashed) path.setAttribute("stroke-dasharray", "5 5");
        return [path];
      }));
    };
    draw();
    const seen = new ResizeObserver(draw);
    seen.observe(el);
    el.querySelectorAll("[data-id], [data-from]").forEach((e) => seen.observe(e));
    return () => seen.disconnect();
  });

  const branch = (b: Branch) => {
    const props = {
      className: `node${b.dashed ? " dashed" : ""}${b.open ? " open" : ""}`,
      "data-id": b.key, "data-from": "root", "data-color": b.color, "data-dashed": b.dashed ? "1" : undefined,
      style: b.color ? { borderColor: b.color } : undefined,
    };
    const body = <>{b.label}{b.note && <small>{b.note}</small>}</>;
    return (
      <div className="branch" key={b.key}>
        {b.href ? <a {...props} href={b.href}>{body}</a> : <button {...props} onClick={b.onClick} aria-expanded={b.open}>{body}</button>}
        {(b.leaves.length > 0 || b.extra) && (
          <div className="leaves">
            {b.leaves.map((l) => {
              const p = { className: `leaf${l.on ? " on" : ""}`, "data-from": b.key, "data-color": b.color, "data-dashed": b.dashed ? "1" : undefined };
              return l.href ? <a key={l.key} {...p} href={l.href}>{l.label}</a> : <button key={l.key} {...p} onClick={l.onClick} aria-pressed={l.on}>{l.label}</button>;
            })}
            {b.extra}
          </div>
        )}
      </div>
    );
  };
  const [right, left] = sides(branches);
  return (
    <div className="mindmap" ref={box} role="group" aria-label={label}>
      <svg ref={svg} aria-hidden="true" />
      <div className="node root" data-id="root">{root}</div>
      <div className="side right">{right.map(branch)}</div>
      <div className="side left">{left.map(branch)}</div>
    </div>
  );
}
