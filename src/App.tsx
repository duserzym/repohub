import { lazy, Suspense, useEffect, useState } from "react";
import { Spinner } from "./components/bits";
import { Login } from "./components/Login";
import { Finder } from "./components/Finder";
import { TopBar } from "./components/TopBar";
import { UpdateBanner } from "./components/UpdateBanner";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { isTauri, listen } from "./lib/platform";
import { applyMode, applyPalette } from "./lib/themes";
import { useTraySync } from "./lib/queries";
import { useUpdateScheduler } from "./lib/updater";
import { navigate, useRoute } from "./lib/router";
import { useApp } from "./lib/state";
import { Dashboard } from "./views/Dashboard";
import type { DrillKind } from "./components/Drilldown";
import { Discover } from "./views/Discover";
import { Graphs } from "./views/Graphs";
import { Settings } from "./views/Settings";
import { Teams } from "./views/Teams";
import { Workspace } from "./views/Workspace";
// The Idea Pad (with its Markdown renderer) loads on demand to keep startup fast.
const Ideas = lazy(() => import("./views/Ideas").then((m) => ({ default: m.Ideas })));
import { TrayPopover } from "./views/TrayPopover";

function useTheme() {
  const { settings, ready } = useApp();
  useEffect(() => {
    if (!ready) return;
    applyPalette(settings.palette);
    applyMode(settings.theme);
    // Keep the menu-bar popover window in sync.
    if (isTauri) void import("@tauri-apps/api/event").then(({ emit }) => emit("appearance-changed", { palette: settings.palette, theme: settings.theme }));
  }, [settings.palette, settings.theme, ready]);
}

function Shell() {
  const route = useRoute();
  const [finding, setFinding] = useState(false);
  useTraySync();
  useUpdateScheduler();

  // The tray popover asks the main window to show a route.
  useEffect(() => {
    let off = () => {};
    listen<string>("navigate", (h) => navigate(h)).then((f) => (off = f));
    return () => off();
  }, []);

  // "/" or ⌘K opens the finder anywhere; the overview keeps "/" for its own filter.
  const overview = route.view === "dashboard";
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]");
      const k = (e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "k";
      if ((k && !typing) || (e.key === "/" && !typing && !overview && !e.metaKey && !e.ctrlKey && !e.altKey)) {
        e.preventDefault();
        if (!document.querySelector(".modal-back")) setFinding(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overview]);

  return (
    <div className="app">
      <TopBar route={route} onFind={() => setFinding(true)} />
      <main className="main">
        <ErrorBoundary where={`view:${route.view}`} resetKey={location.hash}>
          {(route.view === "home" || route.view === "repo") && <Workspace name={route.view === "repo" ? route.nameWithOwner : null} tab={route.view === "repo" ? route.tab : "structure"} />}
          {route.view === "graphs" && <Graphs graph={route.graph} />}
          {route.view === "dashboard" && <Dashboard category={route.category} drill={(route.drill as DrillKind | null | undefined) ?? null} />}
          {route.view === "discover" && <Discover />}
          {route.view === "teams" && <Teams />}
          {route.view === "ideas" && (
            <Suspense fallback={<div className="center-fill"><Spinner /></div>}>
              <Ideas slug={route.slug} />
            </Suspense>
          )}
          {route.view === "settings" && <Settings />}
        </ErrorBoundary>
      </main>
      <div className="update-float"><UpdateBanner /></div>
      {finding && <Finder onClose={() => setFinding(false)} />}
    </div>
  );
}

export function App() {
  const { ready, token, demo } = useApp();
  const route = useRoute();
  useTheme();

  if (route.view === "tray") return <TrayPopover />;
  if (!ready) return <div className="center-fill"><Spinner /></div>;
  if (!token && !demo) return <Login />;
  return <Shell />;
}
