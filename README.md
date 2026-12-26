# RepoHub

A lightweight, fast dashboard, with a crisp "Porcelain & Sapphire" glass theme (light and dark), for keeping track of GitHub projects. It runs on **macOS, Windows and iOS** from one codebase (Tauri 2 + React) and lives in the **menu bar / system tray** with live stats.

![A project as an outline](docs/screenshots/dash.png)

| Menu-bar popover | iPhone layout | Activity of a project |
| --- | --- | --- |
| ![Tray](docs/screenshots/tray.png) | ![Mobile](docs/screenshots/mobile.png) | ![Detail](docs/screenshots/detail.png) |

![The same projects as a mind map, in dark mode](docs/screenshots/dash-dark.png)

## Features

- **Every project as an outline.** Your projects are listed on the left, by category, with a red **!** on the ones that need you (a failing build, an overdue milestone, a stuck step). The open project is shown as parts and steps, one part open at a time: ✓ done, ● doing now, ○ next, ! stuck. Its milestones and linked ideas are listed below.
  - The structure is read from the README's checklists, or from its headings when it has none.
  - Click a step to mark it done, start it or flag it as stuck, and add steps and parts as you go. **Edit as text** opens the whole structure as Markdown.
  - Your changes are saved in your private ideas repo (`projects/<owner>--<name>.md`). RepoHub never writes to the project's own repository for this.
- **Mind map view.** Switch from **Outline** to **Map** in the top bar to see all projects around one center, or one project with its parts and steps. The choice is remembered.
- **Go anywhere with `/`.** Press `/` (or `⌘K`) and type a few letters to open any project or idea.
- **GitHub login.** Click **Sign in with GitHub**. A small prompt shows a one-time code (already copied for you), GitHub opens in your browser, and RepoHub signs in by itself once you approve. It uses the OAuth device flow, so no client secret ships in the app. The token is kept in the OS keychain (macOS/iOS Keychain, Windows Credential Manager).
- **Progress that updates itself.** Polls GitHub every 1–60 minutes (configurable), when the window regains focus, and when you pick "Refresh now" from the tray. For each repo it shows:
  - milestone progress (nearest open milestone) and the share of issues closed
  - open and merged PRs, review state and checks on each PR
  - CI status from the default branch's status checks, plus recent GitHub Actions runs
  - an 8-week commit sparkline, the latest commit and the latest release
  - stars, forks and languages
- **Graphs, one at a time.** Each one answers a different question, for all projects or one category, and clicking any mark opens the repo or category behind it:
  - commits per week, stacked by category (4, 8 or 12 weeks)
  - an activity heatmap of the most active repos
  - progress bars ranking each project
  - a donut of open work by category
  - a milestone timeline with a "today" line and overdue flags
  - CI health, overall and per category
  
  Every chart has a hover tooltip and a table view. Data colors use a colorblind-validated palette.
- **Eleven color themes, switchable in the app.** Pick a theme in Settings → Appearance. Auto, Light and Dark are also in the top bar's menu. Changes apply instantly, are remembered between launches, and carry over to the menu-bar popover. The default is **Porcelain & Sapphire** (cool white and a deep, quiet blue). The others: Lagoon, Ivory & Brass, Sage & Pewter, Sandstone & Terracotta, Graphite & Platinum, Plum & Smoke, Glacier & Slate, Basalt & Copper, Linen & Olive, and Rosé Quartz & Taupe.
- **Status you can read at a glance.** Everywhere in the app: ✓ green means passing, ◷ amber means running, ✕ red means failing, and – gray means no CI. Status is never shown by color alone.
- **One page per project.** Structure, README (with files and ideas) and Activity. Activity has tabs for Issues, Pull requests, Milestones, Commits, Actions and Releases. The menu's Overview shows every repository as a card, with totals and a "Needs attention" feed (failing CI, overdue milestones, PR backlog).
- **Categories you can edit.** Ships with Geochemistry and Geophysics. You can add, rename, recolor, reorder and delete categories. Repos are sorted automatically by keywords in their name, description and topics, and picking a category on a card always overrides that.
- **Repo icons.** Read from the repo itself: `icon`/`logo`/`favicon` files in the root, `.github`, `assets`, `docs`, `images` or `public` folders. If none is found it falls back to the repo's custom social preview, then to a colored monogram. Icons are cached for 7 days, private repos work, and you can set a custom URL per repo.
- **Discover.** Search GitHub for ready-to-use projects, with topic presets for each category and filters for "maintained in the last year", open-source license, minimum stars and language. Click **Track** to add a repo to your dashboard with live progress.
- **Menu bar / tray.** On macOS the menu bar shows live stats next to the icon, for example `⊙ 42  ⑂ 7  ✕ 1`, and you choose which stats appear. Left-click opens a popover summary, right-click opens a menu with the numbers plus Open, Refresh and Quit. Closing the window keeps RepoHub running in the tray.
- **In-app updates, CodexBar style.** RepoHub checks for new releases in the background (shortly after launch, then every 6 hours) and downloads them quietly. When an update is ready you get an inline **Update ready — restart now?** action in the window, the tray menu and the menu-bar popover. One click installs it and relaunches. You can also check by hand from Settings → Updates, turn automatic downloads off, or switch to the **Beta** channel to get pre-releases.
- **Idea Pad.** A scratch pad for project ideas, stored as Markdown in a private repo (`<you>/repohub-ideas`) that RepoHub creates and syncs as you type. Every morning a GitHub Action in that repo:
  1. finds new or changed ideas
  2. searches GitHub for related, ready-to-use projects
  3. writes or refines a development plan for each one (summary, goals, what to reuse, approach, milestones, first issues, risks, next step)
  
  Plans appear next to each idea in the app, and **Refine now** runs the planner on demand. Plans are written by Claude: add an `ANTHROPIC_API_KEY` secret to the ideas repo, and optionally a `MODEL` repository variable to pick a model.
- **Ideas linked to repositories.** The Idea Pad groups ideas under the repository they belong to.
  - An idea whose title contains a repository's name is linked automatically; looser matches are offered as one-click suggestions. You can keep, change or remove any link, and the choice is saved in the note as `repo: "owner/name"`.
  - Linked ideas appear in the project's outline and mind map, and next to its README.
  - **Create repository** turns an idea into a new GitHub repository (private unless you say otherwise) with a README made from the note and its plan, which you can edit first.
- **Dictation.** Click the microphone in "New idea" to speak an idea and get a titled note, or press `⌘⇧D` in a note to dictate at the cursor. On the Mac, speech is recognized on the device by Apple's models, so there is nothing to install and audio is never uploaded. It learns names and terms from your ideas, and you can add more in Settings. Fillers are removed and the text arrives as Markdown. Say "new section", "new paragraph", "bullet point" or "next task" to structure as you go. Needs macOS 13 or later (macOS 26 for Apple's newest model).
- **One-click formatting.** **Format** (`⌘⇧F`) restructures a rough note with headings, lists and to-dos, and adds a separate "Suggestions" section with questions, approaches and next steps. It uses Claude if you add your API key in Settings, else Apple's on-device model (Apple Intelligence), else built-in rules (structure only). Undo is one click, and RepoHub warns you if a number from your note went missing.
- **Markdown shortcuts.** `⌘1` to `⌘6` for titles and sections, `⌘0` for plain text, plus bold, lists, checkboxes, moving lines and more. The keyboard button in the toolbar lists them all.
- **Teams (groundwork).** Local teams with member roles and category scopes, plus a read-only view of your GitHub organizations and their teams. See the [roadmap](#roadmap).
- **Demo mode** lets you explore the UI without signing in (`?demo` in the browser, or "Explore with demo data").

## Install on your Mac

Double-click **`Install RepoHub.command`** in this folder. It:

1. checks for (and offers to install) the Command Line Tools, Node.js and Rust
2. builds RepoHub and copies it to `/Applications`
3. opens the app

Run it again any time to rebuild from the latest code. If macOS blocks the file, right-click it and choose **Open**.

## Quick start

Prerequisites: [Node 20+](https://nodejs.org), [Rust](https://rustup.rs), and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS (Xcode for macOS/iOS, WebView2 + MSVC build tools on Windows).

```bash
npm install
npm run app:dev        # desktop app with hot reload
npm run dev            # UI only, in the browser (http://localhost:1420/?demo)
npm run app:build      # installers in src-tauri/target/release/bundle
```

### 1. GitHub OAuth App (already set up)

RepoHub's OAuth App is registered under @duserzym (Client ID `Ov23liAaqYPNVsBbVVJb`, Device Flow on, non-expiring tokens), and that ID is built into the app, so sign-in works out of the box. Only follow the steps below if you fork RepoHub and want your own app:

1. GitHub → **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Homepage URL: `https://duserzym.github.io/repohub/`. Callback URL: the same URL (the device flow doesn't use it).
3. After creating it, tick **Enable Device Flow** and copy the **Client ID**. Do not generate a client secret.
4. Put it in `.env` as `VITE_GITHUB_CLIENT_ID=...` (see `.env.example`) for local builds, and set it as the repository variable `GITHUB_OAUTH_CLIENT_ID` for CI builds. It gets built into the app, so end users only ever see the **Sign in with GitHub** button.

Requested scopes: `repo` (so private repos are included), `workflow` (to install the Idea Pad's daily planner), `read:org`, `read:user`.

### 2. iOS

On a Mac with Xcode:

```bash
npm run ios:init       # generates src-tauri/gen/apple (commit it)
npm run ios:dev        # run in the simulator or on a connected device
npm run ios:build      # archive for TestFlight / App Store (needs a signing team)
```

The UI switches to a phone layout: the project list and the open project become separate pages, and the mind map becomes an indented tree. iOS has no tray, so the menu-bar code is compiled only for desktop (`#[cfg(desktop)]`).

### Releases & in-app updates

Double-click **`Release RepoHub.command`**, or run `npm run release` (add `-- 0.3.0` to pick a version). It:

1. creates the update-signing key on first run (`~/.tauri/repohub-updater.key`; back it up), puts the public key in `tauri.conf.json`, and stores the private key as the GitHub secret `TAURI_SIGNING_PRIVATE_KEY` using `gh`
2. bumps the version (the patch number by default) and commits
3. tags `vX.Y.Z` and pushes

GitHub Actions then builds a universal macOS `.dmg` and a Windows installer. It signs the update bundles and publishes a release with `latest.json`, which takes about 10–15 minutes. Installed copies of RepoHub then show **Update ready — restart now?** on their next check. Versions like `0.4.0-beta.1` become pre-releases, which only the Beta channel receives.

**First install on macOS:** download the `.dmg` from the latest release, drag RepoHub to Applications and open it. Because the build isn't notarized by Apple, macOS blocks the first launch. Go to System Settings → Privacy & Security and click **Open Anyway**; you only do this once. Updates after that install from inside the app.

## How it works

```
src/                    React UI (Vite, TypeScript, no UI framework)
  lib/github.ts         GraphQL + REST client, all queries in one place
  lib/queries.ts        TanStack Query hooks (polling, caching, tray sync)
  lib/summary.ts        stats, "needs attention", menu-bar title
  lib/links.ts          matching ideas to repositories
  lib/structure.ts      a project as parts and steps: README → structure ↔ saved plan
  lib/pad.ts            Idea Pad data shared by all views, and background saving of plans
  lib/project.ts        README and files of a repository, README links/images, idea → new repository
  lib/categories.ts     default categories + keyword auto-classification
  lib/icons.ts          repo icon discovery and caching
  lib/state.tsx         settings, categories, assignments, tracked repos, teams
  lib/voice.ts          dictation session (native helper, or Web Speech in a browser)
  lib/md/tidy.ts        dictated text → Markdown, by rules
  lib/compose.ts        "Format": Claude, Apple's on-device model, or rules
  lib/updater.ts        update scheduler + inline update state
  lib/themes.ts         the 10 color themes and how their tokens are derived
  components/charts.tsx SVG charts (stacked columns, heatmap, bars, donut, timeline, status meter)
  components/MindMap.tsx  the mind map (buttons and links, with drawn connectors)
  views/                Workspace (projects), Graphs, Ideas, Dashboard (overview), Discover, Teams, Settings, TrayPopover
src-tauri/
  src/lib.rs            keychain commands, tray summary state, window behavior
  src/tray.rs           menu-bar / tray item, menu and popover window
  src/voice.rs          runs the speech helper and passes its output to the UI
  voice/                the speech helper (Swift, macOS), built by scripts/build-voice.mjs
  src/updater.rs        background update check / download / install + relaunch
scripts/validate-graphql.mjs   checks every query against GitHub's public schema
```

- **Fast.** Loading happens in two phases. A cheap list request (100 repos at a time) puts every repo on screen in about a second. Milestones, CI, activity and icons then stream in from small parallel batches. Refreshes are incremental: only repos whose push time, update time or issue/PR counts changed are re-fetched, so a refresh is usually a single request. The last result is cached on disk for an instant start. A full refresh of 100 repos costs a few API points out of the 5,000/hour budget, and the remaining budget is shown in the header. The startup JS bundle is about 130 kB gzipped (the Idea Pad and READMEs load on demand) and desktop installers are typically 10–15 MB.
- **Progress %.** The nearest open milestone's completion if the repo has one, otherwise closed ÷ total issues.
- **Local data.** Settings, categories, assignments and the icon cache live in the app's data folder (`repohub.json`, `icons.json`). The token is stored in the keychain only.

## Roadmap

- [ ] Team management: sync local teams with GitHub org teams, share category layouts across a team, per-member activity
- [ ] Shared team dashboards (hosted sync)
- [ ] Notifications when CI breaks or a milestone becomes overdue
- [ ] Android build (Tauri supports it, but it's untested here)
- [ ] Optional menu-bar-only mode on macOS (no Dock icon)

## License

MIT
