import { useApp } from "../lib/state";
import { PALETTES } from "../lib/themes";
import type { Settings } from "../lib/types";
import { Icon } from "./Icon";

const MODES: { id: Settings["theme"]; label: string }[] = [
  { id: "system", label: "Auto" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

/** Split swatch: light base + accent on the left, dark base + accent on the right. */
function Swatch({ id, size = 30 }: { id: string; size?: number }) {
  const p = PALETTES.find((x) => x.id === id)!;
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true" className="swatch">
      <path d="M15 1a14 14 0 0 0 0 28z" fill={p.light.bg} />
      <path d="M15 1a14 14 0 0 1 0 28z" fill={p.dark.bg} />
      <circle cx="10" cy="15" r="4.5" fill={p.light.accent} />
      <circle cx="20" cy="15" r="4.5" fill={p.dark.accent} />
      <circle cx="15" cy="15" r="14" fill="none" stroke="currentColor" strokeOpacity="0.18" />
    </svg>
  );
}

export function ModeSwitch() {
  const { settings, update } = useApp();
  return (
    <div className="seg text" role="radiogroup" aria-label="Appearance mode">
      {MODES.map((m) => (
        <button
          key={m.id}
          role="radio"
          aria-checked={settings.theme === m.id}
          className={settings.theme === m.id ? "on" : ""}
          onClick={() => update("settings", (s) => ({ ...s, theme: m.id }))}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

/** Full grid of themes (Settings → Appearance). */
export function ThemeGrid() {
  const { settings, update } = useApp();
  return (
    <div className="theme-grid" role="radiogroup" aria-label="Color theme">
      {PALETTES.map((p) => (
        <button
          key={p.id}
          role="radio"
          aria-checked={settings.palette === p.id}
          className={`theme-opt${settings.palette === p.id ? " on" : ""}`}
          onClick={() => update("settings", (s) => ({ ...s, palette: p.id }))}
        >
          <Swatch id={p.id} />
          <span className="grow">
            <strong>{p.name}</strong>
            <span className="small muted">{p.mood}</span>
          </span>
          {settings.palette === p.id && <Icon name="check" size={14} />}
        </button>
      ))}
    </div>
  );
}
