import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { ModeSwitch, ThemeGrid } from "../components/ThemePicker";
import { clearIconMemory } from "../lib/icons";
import { checkForUpdates, downloadUpdate, installUpdate, updatesSupported, useUpdateStatus } from "../lib/updater";
import { CLAUDE_KEY, CLAUDE_MODELS, voiceProbe } from "../lib/compose";
import { isTauri, openUrl } from "../lib/platform";
import { deleteSecret, getSecret, setSecret } from "../lib/storage";
import { clearCrashes, crashText, readCrashes } from "../lib/crash";
import { clearRepoCache, useRepos } from "../lib/queries";
import { DEFAULT_SETTINGS, useApp } from "../lib/state";
import { menuBarTitle } from "../lib/summary";
import type { MenuBarStat, Settings as S } from "../lib/types";

const STATS: { id: MenuBarStat; label: string }[] = [
  { id: "issues", label: "Open issues (⊙)" },
  { id: "prs", label: "Open PRs (⑂)" },
  { id: "ci", label: "CI status (✓ / ✕)" },
  { id: "commits", label: "Commits, 30 days (↑)" },
  { id: "progress", label: "Average progress (%)" },
];

export function Settings() {
  const { settings, update, setToken, demo, setDemo, token } = useApp();
  const { summary, data } = useRepos();
  const qc = useQueryClient();
  const set = (p: Partial<S>) => update("settings", (s) => ({ ...s, ...p }));
  const toggleAff = (a: S["affiliations"][number]) =>
    set({ affiliations: settings.affiliations.includes(a) ? settings.affiliations.filter((x) => x !== a) : [...settings.affiliations, a] });

  return (
    <div className="page narrow">
      <header className="page-head"><h1>Settings</h1></header>

      <section className="card panel form">
        <h3>Sync</h3>
        <label className="field row between">
          <span>Auto-refresh every</span>
          <select className="input" value={settings.pollMinutes} onChange={(e) => set({ pollMinutes: +e.target.value })}>
            {[1, 2, 5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
        <label className="field row between">
          <span>Max repositories</span>
          <select className="input" value={settings.maxRepos} onChange={(e) => set({ maxRepos: +e.target.value })}>
            {[25, 50, 100, 200, 300].map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <div className="field">
          <span>Include repositories I…</span>
          <div className="row gap wrap">
            <label className="check"><input type="checkbox" checked={settings.affiliations.includes("OWNER")} onChange={() => toggleAff("OWNER")} /> own</label>
            <label className="check"><input type="checkbox" checked={settings.affiliations.includes("COLLABORATOR")} onChange={() => toggleAff("COLLABORATOR")} /> collaborate on</label>
            <label className="check"><input type="checkbox" checked={settings.affiliations.includes("ORGANIZATION_MEMBER")} onChange={() => toggleAff("ORGANIZATION_MEMBER")} /> access via orgs</label>
          </div>
        </div>
        <div className="row gap wrap">
          <label className="check"><input type="checkbox" checked={settings.includeForks} onChange={(e) => set({ includeForks: e.target.checked })} /> Include forks</label>
          <label className="check"><input type="checkbox" checked={settings.includeArchived} onChange={(e) => set({ includeArchived: e.target.checked })} /> Include archived</label>
        </div>
        {data && <p className="small muted">API budget: {data.rateLimit.remaining}/{data.rateLimit.limit} points, resets {new Date(data.rateLimit.resetAt).toLocaleTimeString()}.</p>}
        {data?.stats && (
          <p className="small muted">
            Last sync: {data.repos.length} repos in {(data.stats.ms / 1000).toFixed(1)} s · {data.stats.requests} requests
            {data.stats.reused ? ` · ${data.stats.reused} unchanged repos reused` : ""}
            {data.stats.slowRetries > 0 && ` · GitHub was slow ${data.stats.slowRetries}× (requests were split smaller)`}
          </p>
        )}
      </section>

      <section className="card panel form">
        <h3>Menu bar / system tray</h3>
        <p className="small muted">Pick the live stats shown next to the RepoHub icon in the macOS menu bar (Windows shows them in the tray tooltip and menu).</p>
        <div className="row gap wrap">
          {STATS.map((s) => (
            <label key={s.id} className="check">
              <input
                type="checkbox"
                checked={settings.menuBarStats.includes(s.id)}
                onChange={(e) => set({ menuBarStats: e.target.checked ? STATS.map((x) => x.id).filter((id) => id === s.id || settings.menuBarStats.includes(id)) : settings.menuBarStats.filter((x) => x !== s.id) })}
              />
              {s.label}
            </label>
          ))}
        </div>
        {summary && (
          <div className="menubar-preview">
            <img src="/icon.svg" alt="" width={14} height={14} />
            <span>{menuBarTitle(summary, settings.menuBarStats) || "(icon only)"}</span>
          </div>
        )}
        {!isTauri && <p className="small muted">The tray item appears when running the desktop app.</p>}
      </section>

      <VoiceSection settings={settings} set={set} />

      <UpdatesSection settings={settings} set={set} />

      <section className="card panel form">
        <h3>Appearance</h3>
        <div className="field row between">
          <span>Mode</span>
          <ModeSwitch />
        </div>
        <div className="field">
          <span>Color theme</span>
          <ThemeGrid />
        </div>
        <p className="small muted">Changes apply instantly. Status colors and chart category colors stay the same in every theme.</p>
      </section>

      <section className="card panel form">
        <h3>Account</h3>
        <div className="row gap wrap">
          {token && <button className="btn" onClick={() => { void clearRepoCache(); void setToken(null); qc.clear(); }}><Icon name="logout" /> Sign out</button>}
          {demo && <button className="btn" onClick={() => { setDemo(false); qc.clear(); }}>Exit demo mode</button>}
          <button className="btn ghost" onClick={() => { clearIconMemory(); qc.invalidateQueries(); }}>Reload icons & data</button>
          <button className="btn ghost" onClick={() => update("settings", { ...DEFAULT_SETTINGS, clientId: settings.clientId })}>Reset settings</button>
        </div>
      </section>

      <Diagnostics />
    </div>
  );
}

function Diagnostics() {
  const [crashes, setCrashes] = useState(readCrashes);
  if (!crashes.length) return null;
  const last = crashes[0];
  return (
    <section className="card panel form">
      <h3>Diagnostics</h3>
      <p className="small muted">
        {crashes.length} recent error{crashes.length > 1 ? "s" : ""} recovered automatically. Last: {new Date(last.at).toLocaleString()} in {last.where}.
      </p>
      <pre className="crash-msg">{last.message}</pre>
      <div className="row gap wrap">
        <button className="btn small" onClick={() => void navigator.clipboard?.writeText(crashes.map(crashText).join("\n\n"))}>Copy error details</button>
        <button className="btn ghost small" onClick={() => { clearCrashes(); setCrashes([]); }}>Clear</button>
      </div>
    </section>
  );
}

const LOCALES = ["en-US", "en-GB", "en-AU", "en-CA", "en-IN", "zh-CN", "zh-TW", "yue-CN", "ja-JP", "ko-KR", "es-ES", "es-MX", "fr-FR", "de-DE", "it-IT", "pt-BR"];

function VoiceSection({ settings, set }: { settings: S; set(p: Partial<S>): void }) {
  const [words, setWords] = useState(settings.voiceWords.join(", "));
  const [hasKey, setHasKey] = useState(false);
  const [key, setKey] = useState("");
  const [keyErr, setKeyErr] = useState<string | null>(null);
  const [apple, setApple] = useState<string | null>(null);
  useEffect(() => {
    void getSecret(CLAUDE_KEY).then((k) => setHasKey(!!k));
    void voiceProbe().then((p) => setApple(p ? p.model : "It only runs in the Mac app."));
  }, []);
  async function saveKey(v: string | null) {
    setKeyErr(null);
    try {
      if (v) await setSecret(CLAUDE_KEY, v);
      else await deleteSecret(CLAUDE_KEY);
      setHasKey(!!v);
      setKey("");
    } catch (e) {
      setKeyErr(`The key couldn't be saved: ${String(e)}`);
    }
  }
  const f = settings.formatEngine;
  const now = f !== "rules" && f !== "apple" && hasKey ? "Claude" : f !== "rules" && f !== "claude" && apple === "" ? "Apple's on-device model" : "built-in rules (structure only, no suggestions)";
  const name = new Intl.DisplayNames(undefined, { type: "language" });
  return (
    <section className="card panel form">
      <h3>Voice and formatting</h3>
      <p className="small muted">{isTauri ? "Dictate ideas in the Idea Pad. Speech is turned into text on this Mac and never uploaded." : "In a browser, dictation uses the browser's own speech service, which may be online."}</p>
      <label className="field row between">
        <span>Dictation language</span>
        <select className="input" value={settings.voiceLocale} onChange={(e) => set({ voiceLocale: e.target.value })}>
          <option value="">Same as this Mac</option>
          {LOCALES.map((l) => <option key={l} value={l}>{name.of(l)}</option>)}
        </select>
      </label>
      <label className="field row between">
        <span>Speech model</span>
        <select className="input" value={settings.voiceEngine} onChange={(e) => set({ voiceEngine: e.target.value as S["voiceEngine"] })}>
          <option value="auto">Apple's newest model</option>
          <option value="dictation">Guided by my words</option>
        </select>
      </label>
      <label className="field">
        <span>Names and terms to recognize, comma separated</span>
        <input className="input" value={words} onChange={(e) => setWords(e.target.value)} onBlur={() => set({ voiceWords: words.split(",").map((w) => w.trim()).filter(Boolean) })} placeholder="plagioclase, Mount Rainier, XRD" />
        <span className="small muted">Terms already in your ideas are picked up by themselves.</span>
      </label>
      <label className="field row between">
        <span>After dictating</span>
        <select className="input" value={settings.afterVoice} onChange={(e) => set({ afterVoice: e.target.value as S["afterVoice"] })}>
          <option value="tidy">Format as Markdown</option>
          <option value="structure">Format, then restructure the note</option>
          <option value="raw">Keep my exact words</option>
        </select>
      </label>
      <label className="field row between">
        <span>Format button uses</span>
        <select className="input" value={f} onChange={(e) => set({ formatEngine: e.target.value as S["formatEngine"] })}>
          <option value="auto">Best available</option>
          <option value="claude">Claude</option>
          <option value="apple">Apple's on-device model</option>
          <option value="rules">Built-in rules only</option>
        </select>
      </label>
      <p className="small muted">
        Now: {now}.{apple ? ` Apple's model: ${apple}` : ""}
        {now === "Claude" && " Pressing Format sends that note's title, tags, text and known terms to Anthropic."}
      </p>
      <form className="field" onSubmit={(e) => { e.preventDefault(); if (key.trim()) void saveKey(key.trim()); }}>
        <span>Claude API key (optional, from <a href="https://platform.claude.com/settings/keys" onClick={(e) => { e.preventDefault(); void openUrl("https://platform.claude.com/settings/keys"); }}>platform.claude.com</a>, billed to your account)</span>
        {hasKey ? (
          <div className="row gap wrap">
            <span className="small">Saved in your keychain.</span>
            <select className="input" value={settings.claudeModel} onChange={(e) => set({ claudeModel: e.target.value })} aria-label="Claude model">
              {CLAUDE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
            <button type="button" className="btn small" onClick={() => void saveKey(null)}>Remove key</button>
          </div>
        ) : (
          <div className="row gap">
            <input className="input grow" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" aria-label="Claude API key" />
            <button className="btn" disabled={!key.trim()}>Save</button>
          </div>
        )}
        {keyErr && <span className="small bad-c">{keyErr}</span>}
      </form>
    </section>
  );
}

function UpdatesSection({ settings, set }: { settings: S; set(p: Partial<S>): void }) {
  const u = useUpdateStatus();
  const [version, setVersion] = useState(__APP_VERSION__);
  useEffect(() => {
    if (isTauri) import("@tauri-apps/api/app").then(({ getVersion }) => getVersion().then(setVersion)).catch(() => {});
  }, []);
  const line =
    u.kind === "checking" ? "Checking for updates…"
    : u.kind === "none" ? `You're up to date · checked ${new Date(u.checkedAt).toLocaleTimeString()}`
    : u.kind === "available" ? `Version ${u.info.version} is available`
    : u.kind === "downloading" ? `Downloading ${u.info.version}${u.pct != null ? ` · ${u.pct}%` : "…"}`
    : u.kind === "ready" ? `Version ${u.info.version} is ready to install`
    : u.kind === "installing" ? "Installing and restarting…"
    : u.kind === "error" ? `Update check failed: ${u.message}`
    : "Checks run automatically in the background.";
  const info = "info" in u ? u.info : null;
  return (
    <section className="card panel form">
      <h3>Updates</h3>
      <div className="row between wrap gap">
        <div>
          <div><strong>RepoHub {version}</strong></div>
          <div className={`small ${u.kind === "error" ? "bad-c" : "muted"}`}>{updatesSupported ? line : "Updates install from the App Store on iOS, and from the desktop app on Mac and Windows."}</div>
        </div>
        {updatesSupported && (
          <div className="row gap">
            {u.kind === "available" && <button className="btn" onClick={() => downloadUpdate()}>Download</button>}
            {(u.kind === "ready" || u.kind === "installing") && <button className="btn primary" disabled={u.kind === "installing"} onClick={() => installUpdate()}>Restart to update</button>}
            <button className="btn" disabled={u.kind === "checking" || u.kind === "downloading"} onClick={() => checkForUpdates(settings.updateChannel, settings.autoUpdate, true)}>Check for updates</button>
          </div>
        )}
      </div>
      {u.kind === "downloading" && <div className="progress thin"><div style={{ width: `${u.pct ?? 30}%` }} /></div>}
      {info?.notes && <div className="release-notes small"><strong>What's new in {info.version}</strong><p>{info.notes}</p></div>}
      <label className="check"><input type="checkbox" checked={settings.autoUpdate} onChange={(e) => set({ autoUpdate: e.target.checked })} /> Download updates automatically</label>
      <label className="field row between">
        <span>Update channel</span>
        <select className="input" value={settings.updateChannel} onChange={(e) => set({ updateChannel: e.target.value as S["updateChannel"] })}>
          <option value="stable">Stable</option>
          <option value="beta">Beta (pre-releases)</option>
        </select>
      </label>
    </section>
  );
}
