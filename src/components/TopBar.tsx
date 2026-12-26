import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ago } from "../lib/format";
import { usePad } from "../lib/pad";
import { useRepos } from "../lib/queries";
import { href, type Route } from "../lib/router";
import { useApp } from "../lib/state";
import type { Settings } from "../lib/types";
import { CategoryManager } from "./CategoryManager";
import { Icon } from "./Icon";
import { ModeSwitch } from "./ThemePicker";
import { UpdateCheckLink } from "./UpdateBanner";

const NAMES: Partial<Record<Route["view"], string>> = { graphs: "Graphs", ideas: "Ideas", dashboard: "Overview", discover: "Discover", teams: "Teams", settings: "Settings" };

/** Where you are on the left; where you can go on the right. The same on every page. */
export function TopBar({ route, onFind }: { route: Route; onFind(): void }) {
  const { settings, update, categories } = useApp();
  const idea = usePad().data?.ideas.find((i) => route.view === "ideas" && i.slug === route.slug);
  const projects = route.view === "home" || route.view === "repo";
  const here =
    route.view === "repo" ? route.nameWithOwner.split("/")[1]
      : route.view === "dashboard" && route.category ? categories.find((c) => c.id === route.category)?.name ?? "Uncategorized"
        : NAMES[route.view];
  const setLayout = (layout: Settings["layout"]) => update("settings", (s) => ({ ...s, layout }));

  return (
    <header className="topbar">
      <nav className={`crumbs${route.view === "repo" ? " in-project" : ""}`} aria-label="Where you are">
        <a href={href.home()} title="All projects"><img src="/icon.svg" alt="" width={24} height={24} /><span className="crumb-back"><Icon name="back" size={17} /> Projects</span><span className="crumb-home">{settings.layout === "map" ? "All projects" : "RepoHub"}</span></a>
        {here && <span className="muted" aria-hidden="true">/</span>}
        {here && (idea ? <a className="crumb-mid" href={href.ideas()}>{here}</a> : <strong aria-current="page">{here}</strong>)}
        {idea && <><span className="muted crumb-mid" aria-hidden="true">/</span><strong aria-current="page">{idea.title}</strong></>}
      </nav>
      {projects && (
        <div className="seg text" role="group" aria-label="Show projects as">
          <button className={settings.layout === "outline" ? "on" : ""} aria-pressed={settings.layout === "outline"} onClick={() => setLayout("outline")}>Outline</button>
          <button className={settings.layout === "map" ? "on" : ""} aria-pressed={settings.layout === "map"} onClick={() => setLayout("map")}>Map</button>
        </div>
      )}
      <button className="top-btn" onClick={onFind} title="Go to a project or idea ( / )"><Icon name="search" size={17} /><span>Go to</span></button>
      <a className={`top-btn${route.view === "ideas" ? " on" : ""}`} href={href.ideas()} title="Ideas"><Icon name="bulb" size={17} /><span>Ideas</span></a>
      <a className={`top-btn${route.view === "graphs" ? " on" : ""}`} href={href.graphs()} title="Graphs"><Icon name="activity" size={17} /><span>Graphs</span></a>
      <More route={route} />
    </header>
  );
}

function More({ route }: { route: Route }) {
  const { demo } = useApp();
  const { data, isFetching } = useRepos();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const link = (view: Route["view"], to: string, label: string) => (
    <a className={route.view === view ? "on" : ""} href={to} onClick={() => setOpen(false)}>{label}</a>
  );
  return (
    <div className="more" ref={box}>
      <button className="top-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="More" title="More"><Icon name="menu" size={17} /></button>
      {open && (
        <div className="more-menu">
          {link("dashboard", href.overview(), "Overview")}
          {link("discover", href.discover(), "Discover")}
          {link("teams", href.teams(), "Teams")}
          <button onClick={() => { setOpen(false); setEditing(true); }}>Edit categories</button>
          {link("settings", href.settings(), "Settings")}
          <hr />
          <button onClick={() => void qc.invalidateQueries({ queryKey: ["repos"] })} disabled={isFetching}>
            Refresh <span className="muted small">{isFetching ? "Syncing…" : data ? `synced ${ago(data.fetchedAt)}` : ""}</span>
          </button>
          <ModeSwitch />
          {data?.viewer && <div className="small muted more-foot">{demo ? "Demo data" : `Signed in as ${data.viewer.login}`}</div>}
          <UpdateCheckLink />
        </div>
      )}
      {editing && <CategoryManager onClose={() => setEditing(false)} />}
    </div>
  );
}
