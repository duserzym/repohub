import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Icon } from "./Icon";

// A plain <textarea> with Markdown conveniences — instant to load and type in.
//   Enter continues lists / checklists (Enter on an empty item ends the list)
//   Tab / Shift+Tab indent · every other shortcut is in SHORTCUTS below
//   Pasting a URL over selected text makes a link.

export const SNIPPETS: { id: string; label: string; text: string }[] = [
  {
    id: "tree",
    label: "Project structure",
    text: "```tree\nmy-project/\n├── README.md\n├── pyproject.toml\n├── src/\n│   └── my_project/\n│       ├── __init__.py\n│       └── core.py\n├── tests/\n│   └── test_core.py\n└── docs/\n```\n",
  },
  { id: "tasks", label: "Checklist", text: "- [ ] First step\n- [ ] Second step\n- [ ] Third step\n" },
  { id: "table", label: "Table", text: "| Item | Notes | Status |\n| --- | --- | --- |\n|  |  |  |\n" },
  { id: "mermaid", label: "Diagram (Mermaid)", text: "```mermaid\nflowchart LR\n  data[Raw data] --> clean[Clean] --> model[Model] --> plot[Figures]\n```\n" },
  { id: "code", label: "Code block", text: "```python\n\n```\n" },
  { id: "math", label: "Equation", text: "$$\n\\frac{^{206}Pb}{^{238}U} = e^{\\lambda t} - 1\n$$\n" },
];

export type MdCommand =
  | "bold" | "italic" | "strike" | "code" | "link" | "codeblock"
  | "h0" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "heading"
  | "bullet" | "number" | "quote" | "task" | "check"
  | "indent" | "outdent" | "up" | "down" | "duplicate" | "delete";

const mac = typeof navigator === "undefined" || /Mac|iPhone|iPad/.test(navigator.userAgent);
/** "⌘⇧X" on a Mac, "Ctrl+Shift+X" elsewhere. */
export const keyLabel = (k: string) => (mac ? k : k.replace("⌘", "Ctrl+").replace("⇧", "Shift+").replace("⌥", "Alt+"));

/** `code` is the physical key, so digits work with Shift; letters follow the layout. */
type Shortcut = { cmd: MdCommand; keys: string; label: string; code: string; shift?: boolean; alt?: boolean };
export const SHORTCUTS: { group: string; items: Shortcut[] }[] = [
  {
    group: "Titles and sections",
    items: [
      { cmd: "h1", keys: "⌘1", label: "Title", code: "Digit1" },
      { cmd: "h2", keys: "⌘2", label: "Section", code: "Digit2" },
      { cmd: "h3", keys: "⌘3", label: "Subsection", code: "Digit3" },
      { cmd: "h4", keys: "⌘4", label: "Heading 4", code: "Digit4" },
      { cmd: "h5", keys: "⌘5", label: "Heading 5", code: "Digit5" },
      { cmd: "h6", keys: "⌘6", label: "Heading 6", code: "Digit6" },
      { cmd: "h0", keys: "⌘0", label: "Plain text", code: "Digit0" },
      { cmd: "heading", keys: "⌘⇧H", label: "Next heading level", code: "KeyH", shift: true },
    ],
  },
  {
    group: "Text",
    items: [
      { cmd: "bold", keys: "⌘B", label: "Bold", code: "KeyB" },
      { cmd: "italic", keys: "⌘I", label: "Italic", code: "KeyI" },
      { cmd: "strike", keys: "⌘⇧S", label: "Strikethrough", code: "KeyS", shift: true },
      { cmd: "code", keys: "⌘E", label: "Inline code", code: "KeyE" },
      { cmd: "codeblock", keys: "⌘⇧E", label: "Code block", code: "KeyE", shift: true },
      { cmd: "link", keys: "⌘K", label: "Link", code: "KeyK" },
    ],
  },
  {
    group: "Lists",
    items: [
      { cmd: "number", keys: "⌘⇧7", label: "Numbered list", code: "Digit7", shift: true },
      { cmd: "bullet", keys: "⌘⇧8", label: "Bullet list", code: "Digit8", shift: true },
      { cmd: "quote", keys: "⌘⇧9", label: "Quote", code: "Digit9", shift: true },
      { cmd: "task", keys: "⌘⇧X", label: "Checkbox on or off", code: "KeyX", shift: true },
      { cmd: "check", keys: "⌘L", label: "Tick or untick", code: "KeyL" },
    ],
  },
  {
    group: "Lines",
    items: [
      { cmd: "indent", keys: "⌘]", label: "Indent", code: "BracketRight" },
      { cmd: "outdent", keys: "⌘[", label: "Outdent", code: "BracketLeft" },
      { cmd: "up", keys: "⌥↑", label: "Move line up", code: "ArrowUp", alt: true },
      { cmd: "down", keys: "⌥↓", label: "Move line down", code: "ArrowDown", alt: true },
      { cmd: "duplicate", keys: "⌥⇧↓", label: "Duplicate line", code: "ArrowDown", shift: true, alt: true },
      { cmd: "delete", keys: "⌘D", label: "Delete line", code: "KeyD" },
    ],
  },
];
const ALL = SHORTCUTS.flatMap((g) => g.items);
const MARK = /^(\s*)(?:#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?)?/;
/** Line without its heading, list or quote marker. */
const bare = (l: string) => l.replace(MARK, "$1");
export interface MdEditorHandle {
  focus(): void;
  /** Focuses and puts the caret at `pos` (scrolling it into view); -1 = keep the current caret. */
  focusAt(pos: number): void;
  insert(text: string): void;
  /** Adds dictated text at the caret: inside a sentence if it fits, else as its own block. */
  dictate(text: string): void;
  /** Replaces the whole note as one undoable step. */
  setAll(text: string): void;
  run(cmd: MdCommand): void;
}

type Props = {
  value: string;
  onChange(v: string): void;
  placeholder?: string;
  onSave?(): void;
  /** Scroll position as a 0–1 fraction (for syncing a preview). */
  onScrollRatio?(r: number): void;
  className?: string;
  readOnly?: boolean;
};

export const MdEditor = forwardRef<MdEditorHandle, Props>(function MdEditor({ value, onChange, placeholder, onSave, onScrollRatio, className = "", readOnly }, ref) {
  const ta = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({
    focus: () => ta.current?.focus(),
    focusAt: (pos) => {
      const el = ta.current;
      if (!el) return;
      el.focus();
      if (pos < 0) return;
      el.setSelectionRange(pos, pos);
      // Scroll the caret line into view (textarea has no API for this).
      const line = el.value.slice(0, pos).split("\n").length;
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 22;
      el.scrollTop = Math.max(0, (line - 4) * lh);
    },
    insert: (t) => insertBlock(t),
    dictate: (t) => {
      const el = ta.current!;
      const before = el.value.slice(0, el.selectionStart);
      const after = el.value.slice(el.selectionEnd);
      // At the start of a heading or list item, inline text would break its marker.
      const atMark = /(?:^|\n)$/.test(before) && /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||```)/.test(after);
      // After a finished heading or list item, speech starts a new paragraph (a trailing space continues it).
      const line = before.slice(before.lastIndexOf("\n") + 1);
      const done = /^(?:#{1,6}\s+\S|\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+\S|(?!\[[ xX]\])\S))/.test(line) && /\S$/.test(line) && /^(?:\n|$)/.test(after);
      const block = atMark || done || /\n|^(?:#{1,6} |- |\d+\. )/.test(t);
      const pre = !before.trim() || /\n\n$/.test(before) ? "" : !block ? (/\s$/.test(before) ? "" : " ") : /\n$/.test(before) ? "\n" : "\n\n";
      const post = !after.trim() ? "" : block ? (/^\n\n/.test(after) ? "" : /^\n/.test(after) ? "\n" : "\n\n") : /^[\s.,;:?!)]/.test(after) ? "" : " ";
      replace(pre + t + post);
    },
    setAll: (t) => {
      const el = ta.current!;
      el.readOnly = false; // it is locked while the note is being formatted
      el.focus();
      el.setSelectionRange(0, el.value.length);
      replace(t); // caret at the end, ready to go on
      el.scrollTop = 0;
    },
    run,
  }));

  /** Replaces the selection, keeping the browser's undo history where possible. */
  const replace = (text: string, selStart?: number, selEnd?: number) => {
    const el = ta.current!;
    el.focus();
    const ok = document.queryCommandSupported?.("insertText") && (text ? document.execCommand("insertText", false, text) : document.execCommand("delete"));
    if (!ok) {
      el.setRangeText(text, el.selectionStart, el.selectionEnd, "end");
      onChange(el.value);
    }
    if (selStart != null) el.setSelectionRange(selStart, selEnd ?? selStart);
  };

  const wrap = (before: string, after = before, placeholderText = "text") => {
    const el = ta.current!;
    const { selectionStart: s, selectionEnd: e, value: v } = el;
    // Already wrapped: unwrap ("*" only counts when it isn't part of "**").
    const n = before.length;
    const single = before === "*" && v[s - 2] === "*" && v[s - 3] !== "*";
    if (e > s && v.slice(s - n, s) === before && v.slice(e, e + n) === after && !single) {
      const text = v.slice(s, e);
      el.setSelectionRange(s - n, e + n);
      replace(text, s - n, e - n);
      return;
    }
    const sel = el.value.slice(s, e) || placeholderText;
    replace(before + sel + after, s + before.length, s + before.length + sel.length);
  };

  const lineRange = () => {
    const el = ta.current!;
    const v = el.value;
    const start = v.lastIndexOf("\n", el.selectionStart - 1) + 1;
    let end = v.indexOf("\n", el.selectionEnd - (el.selectionEnd > el.selectionStart && v[el.selectionEnd - 1] === "\n" ? 1 : 0));
    if (end < 0) end = v.length;
    return { start, end, text: v.slice(start, end) };
  };

  const editLines = (fn: (line: string, i: number) => string) => {
    const el = ta.current!;
    const { start, end, text } = lineRange();
    const out = text.split("\n").map(fn).join("\n");
    if (out === text) return;
    // With just a caret, keep it at the same place in the text.
    const caret = el.selectionStart === el.selectionEnd ? Math.max(0, out.length - (end - el.selectionStart)) : null;
    el.setSelectionRange(start, end);
    if (caret == null) replace(out, start, start + out.length);
    else replace(out, start + caret);
  };

  /** Gives every selected line a marker, or removes it when all of them have it. */
  const toggleMark = (has: RegExp, mark: (i: number) => string) => {
    const lines = lineRange().text.split("\n");
    const all = lines.every((l) => has.test(l) || (!l.trim() && lines.length > 1));
    let n = 0;
    editLines((l) => {
      if (!l.trim() && lines.length > 1) return l;
      return all ? bare(l) : bare(l).replace(/^(\s*)/, `$1${mark(n++)}`);
    });
  };

  const moveLines = (by: -1 | 1) => {
    const el = ta.current!;
    const { start, end, text } = lineRange();
    const v = el.value;
    if (by < 0 ? start === 0 : end === v.length) return;
    const { selectionStart: s, selectionEnd: e } = el;
    if (by < 0) {
      const prev = v.lastIndexOf("\n", start - 2) + 1;
      const other = v.slice(prev, start - 1);
      el.setSelectionRange(prev, end);
      replace(`${text}\n${other}`, s - other.length - 1, e - other.length - 1);
    } else {
      const nl = v.indexOf("\n", end + 1);
      const next = nl < 0 ? v.length : nl;
      const other = v.slice(end + 1, next);
      el.setSelectionRange(start, next);
      replace(`${other}\n${text}`, s + other.length + 1, e + other.length + 1);
    }
  };

  const insertBlock = (text: string) => {
    const el = ta.current!;
    const v = el.value;
    const at = el.selectionStart;
    const needNl = at > 0 && v[at - 1] !== "\n" ? "\n" : "";
    const pre = needNl + (at > 0 && v.slice(0, at).trim() && !v.slice(0, at).endsWith("\n\n") ? "\n" : "");
    replace(pre + text);
  };

  function run(cmd: MdCommand) {
    const el = ta.current!;
    if (el.readOnly) return;
    el.focus();
    const level = /^h(\d)$/.exec(cmd);
    if (level) {
      const h = level[1] === "0" ? "" : "#".repeat(+level[1]) + " ";
      const same = h && lineRange().text.split("\n").every((l) => l.startsWith(h));
      editLines((l) => (h && !same ? h + bare(l).trimStart() : l.replace(/^#{1,6}\s+/, "")));
      return;
    }
    switch (cmd) {
      case "bold": return wrap("**");
      case "italic": return wrap("*");
      case "strike": return wrap("~~");
      case "code": return wrap("`", "`", "code");
      case "link": {
        const s = el.selectionStart, sel = el.value.slice(s, el.selectionEnd) || "link";
        return replace(`[${sel}](https://)`, s + sel.length + 3, s + sel.length + 11);
      }
      case "codeblock": {
        const { selectionStart: s, selectionEnd: e, value: v } = el;
        const pre = s > 0 && v[s - 1] !== "\n" ? "\n" : "";
        const post = v[e] && v[e] !== "\n" ? "\n" : "";
        const at = s + pre.length + 3;
        return replace(`${pre}\`\`\`\n${v.slice(s, e)}\n\`\`\`${post}`, at); // caret where the language goes
      }
      case "heading":
        return editLines((l) => {
          const m = /^(#{1,6})\s/.exec(l);
          return !m ? `## ${l}` : m[1].length >= 4 ? l.replace(/^#{1,6}\s/, "") : `#${l}`;
        });
      case "bullet": return toggleMark(/^\s*[-*+]\s+(?!\[[ xX]\]\s)/, () => "- ");
      case "number": return toggleMark(/^\s*\d+[.)]\s/, (i) => `${i + 1}. `);
      case "quote": return toggleMark(/^\s*>/, () => "> ");
      case "task": return toggleMark(/^\s*[-*+]\s+\[[ xX]\]\s/, () => "- [ ] ");
      case "check":
        return editLines((l) => {
          const m = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\].*)$/.exec(l);
          return m ? m[1] + (m[2] === " " ? "x" : " ") + m[3] : l.trim() ? bare(l).replace(/^(\s*)/, "$1- [ ] ") : l;
        });
      case "indent": return editLines((l) => (l.trim() ? "  " + l : l));
      case "outdent": return editLines((l) => l.replace(/^( {1,2}|\t)/, ""));
      case "up": return moveLines(-1);
      case "down": return moveLines(1);
      case "duplicate": {
        const { end, text } = lineRange();
        const { selectionStart: s, selectionEnd: e } = el;
        el.setSelectionRange(end, end);
        return replace(`\n${text}`, s + text.length + 1, e + text.length + 1);
      }
      case "delete": {
        const { start, end } = lineRange();
        const last = end === el.value.length;
        el.setSelectionRange(last ? Math.max(0, start - 1) : start, last ? end : end + 1);
        return replace("");
      }
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && !e.shiftKey && k === "s") { e.preventDefault(); onSave?.(); return; }
    const hit = ALL.find((x) => (x.code.startsWith("Key") ? x.code[3].toLowerCase() === k : x.code === e.code) && !!x.shift === e.shiftKey && !!x.alt === e.altKey && !x.alt === mod);
    if (hit) { e.preventDefault(); run(hit.cmd); return; }
    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) run("outdent");
      else if (el.selectionStart === el.selectionEnd && !/^\s*([-*+]|\d+[.)])\s/.test(lineRange().text)) replace("  ");
      else run("indent");
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !mod && !e.nativeEvent.isComposing && el.selectionStart === el.selectionEnd) {
      const { start, text } = lineRange();
      const caret = el.selectionStart;
      const before = text.slice(0, caret - start);
      const m = /^(\s*)([-*+]|(\d+)([.)]))(\s+)(\[[ xX]\]\s+)?/.exec(before);
      if (!m) return;
      e.preventDefault();
      if (before.trim() === m[0].trim() && text.slice(caret - start).trim() === "") {
        // Empty item: end the list.
        el.setSelectionRange(start, start + text.length);
        replace("");
        return;
      }
      const marker = m[3] ? `${Number(m[3]) + 1}${m[4]}` : m[2];
      replace(`\n${m[1]}${marker}${m[5]}${m[6] ? "[ ] " : ""}`);
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const text = e.clipboardData.getData("text/plain");
    const el = e.currentTarget;
    if (/^https?:\/\/\S+$/.test(text.trim()) && el.selectionStart !== el.selectionEnd) {
      e.preventDefault();
      const sel = el.value.slice(el.selectionStart, el.selectionEnd);
      replace(`[${sel}](${text.trim()})`);
    }
  };

  return (
    <textarea
      ref={ta}
      className={`md-input ${className}`}
      value={value}
      readOnly={readOnly}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onScroll={onScrollRatio ? (e) => { const t = e.currentTarget; onScrollRatio(t.scrollTop / Math.max(1, t.scrollHeight - t.clientHeight)); } : undefined}
      placeholder={placeholder}
      spellCheck
      aria-label="Note (Markdown)"
    />
  );
});

/** Formatting buttons + snippet menu for an MdEditor. */
export function MdToolbar({ editor }: { editor: React.RefObject<MdEditorHandle> }) {
  const [open, setOpen] = useState<"insert" | "heading" | "keys" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const toggle = (m: typeof open) => setOpen((v) => (v === m ? null : m));
  const run = (c: MdCommand) => { setOpen(null); editor.current?.run(c); };
  const tip = (c: MdCommand) => { const x = ALL.find((a) => a.cmd === c)!; return `${x.label} (${keyLabel(x.keys)})`; };
  // onMouseDown preventDefault keeps the editor's selection while clicking buttons.
  const keep = (e: React.MouseEvent) => e.preventDefault();
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(null); } };
    window.addEventListener("mousedown", away);
    window.addEventListener("keydown", esc, true);
    return () => { window.removeEventListener("mousedown", away); window.removeEventListener("keydown", esc, true); };
  }, [open]);
  return (
    <div className="md-toolbar" role="toolbar" aria-label="Formatting" onMouseDown={keep} ref={root}>
      <div className="md-insert">
        <button type="button" onClick={() => toggle("heading")} aria-expanded={open === "heading"} title={`Titles and sections (${keyLabel("⌘1")} to ${keyLabel("⌘6")})`}>H</button>
        {open === "heading" && (
          <div className="md-menu">
            {SHORTCUTS[0].items.filter((x) => x.cmd !== "heading").map((x) => (
              <button key={x.cmd} type="button" onClick={() => run(x.cmd)}><span>{x.label}</span><kbd>{keyLabel(x.keys)}</kbd></button>
            ))}
          </div>
        )}
      </div>
      <button type="button" onClick={() => run("bold")} title={tip("bold")}><b>B</b></button>
      <button type="button" onClick={() => run("italic")} title={tip("italic")}><i>I</i></button>
      <button type="button" onClick={() => run("code")} title={tip("code")}><code>{"<>"}</code></button>
      <button type="button" onClick={() => run("link")} title={tip("link")}><Icon name="external" size={13} /></button>
      <button type="button" onClick={() => run("task")} title={tip("task")}><Icon name="check" size={13} /></button>
      <span className="md-toolbar-sep" />
      <div className="md-insert">
        <button type="button" onClick={() => toggle("insert")} aria-expanded={open === "insert"} aria-label="Insert a template" title="Insert a template"><Icon name="plus" size={13} /></button>
        {open === "insert" && (
          <div className="md-menu">
            {SNIPPETS.map((s) => (
              <button key={s.id} type="button" onClick={() => { setOpen(null); editor.current?.insert(s.text); }}>{s.label}</button>
            ))}
          </div>
        )}
      </div>
      <div className="md-insert">
        <button type="button" onClick={() => toggle("keys")} aria-expanded={open === "keys"} aria-label="Keyboard shortcuts" title="Keyboard shortcuts"><Icon name="keyboard" size={14} /></button>
        {open === "keys" && (
          <div className="md-menu md-keys">
            {[...SHORTCUTS.map((g) => ({ group: g.group, items: g.items.map((x) => [x.label, x.keys]) })), { group: "Idea", items: IDEA_KEYS }].map((g) => (
              <section key={g.group}>
                <h4>{g.group}</h4>
                {g.items.map(([label, keys]) => <div key={label}><span>{label}</span><kbd>{keyLabel(keys)}</kbd></div>)}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const IDEA_KEYS = [["Dictate", "⌘⇧D"], ["Format", "⌘⇧F"], ["Read or edit", "⌘/"], ["Save now", "⌘S"], ["New idea", "⌘N"]];
