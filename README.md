# Gym Recording (v2)

Personal workout log — **Vite + React + TypeScript Static SPA** hosted on GitHub Pages, synced directly with **Google Drive** via a personal **Google Apps Script Web App**, with 100% free cardio sync (**Running, Cycling, Swimming, Hiking**) via **Intervals.icu** and **GPX / TCX / Garmin CSV**.

> Live app → [**GymRecording on GitHub Pages**](https://methawiphokhai.github.io/GymRecording/)
> Interactive Architecture Diagram → [**Archify Architecture Diagram**](diagrams/gymrecording-v2.architecture.html)

---

## Architecture Overview

GymRecording v2 decouples **workout logging** from **CI/CD**:
- Logging a workout, importing cardio files, or editing a template updates the UI and `localStorage` **immediately (Instant Load / Optimistic Save)** and syncs in the background to `templates.json` and `workouts.json` in your Google Drive (`My Drive / GymRecording`).
- GitHub Actions (`deploy-pages.yml`) runs **only when web app source code changes** — never when you log workouts.

```mermaid
flowchart LR
    USER["User (Mobile / Desktop)"] --> SPA["Vite + React Static SPA<br/>(GitHub Pages HTTPS)"]
    SPA <-->|"Instant Load &<br/>Optimistic Write"| CACHE["localStorage Cache<br/>(templates + workouts + dirty flags)"]
    GPX["GPX / TCX / Garmin CSV<br/>(Browser-side Import)"] --> SPA
    SPA -->|"POST text/plain;charset=utf-8<br/>{action, key, payload}"| GAS["Google Apps Script<br/>Web App (gas/Code.gs)"]
    GAS <-->|"DriveApp + LockService"| DRIVE["Google Drive / GymRecording/<br/>• templates.json<br/>• workouts.json"]

    WATCH["Garmin / Apple Watch"] -->|"Official Free Sync"| ICU["Intervals.icu<br/>(Free Personal API)"]
    ICU -->|"GET activities (Basic Auth)<br/>Time Trigger / Sync Button"| GAS

    DEV["Code Push (src/**)"] --> GHA["GitHub Actions<br/>(deploy-pages.yml)"]
    GHA -->|"npm ci → test → build"| GHP["gh-pages branch<br/>(GitHub Pages)"]
```

### Why `POST text/plain;charset=utf-8`?
Google Apps Script Web Apps do not answer CORS `OPTIONS` preflight requests. Sending `POST` with `Content-Type: text/plain;charset=utf-8` qualifies as a CORS simple request (zero preflight) while keeping the `API_KEY` inside the JSON body instead of URL query strings.

---

## Key Features & Flows

### 1. Instant Load + Background Sync (`src/App.tsx`, `src/lib/storage.ts`)
1. On open, the app immediately renders from `localStorage` (`gymrec_v2_cache`) — zero waiting spinner.
2. In the background, `AppsScriptAdapter.load()` pulls the latest `templates.json` and `workouts.json` from Google Drive.
3. If there are unsynced offline edits (`dirtyWorkouts` / `dirtyTemplates`), local changes are pushed first via `saveAll` so offline logs are never overwritten.
4. Export or import a full JSON backup anytime from **⚙ Settings**.

### 2. Weight Training Analytics (`src/components/WeightView.tsx`, `src/components/VolumeHeatmap.tsx`)
- **Volume Heat Map (last 12 weeks)** at the top of Weight Training across 11 canonical muscle groups, scaled per row so smaller muscle groups stay visible.
- **Global `lbs / kg` Switch** (`localStorage['wunit']`) in the Topbar, Plan header, and Bottom Sheet — converts displayed weights and progressive-overload deltas (`▲` / `▼`) without drift while keeping canonical `weight_lbs` in JSON.
- Exercise Progress cards with SVG Sparkline (last 10 sessions) and 30-day session summary.

### 3. Compact Plan + Bottom Sheet (`src/components/PlanView.tsx`, `src/components/ExerciseEditSheet.tsx`)
- **Strength / Cardio sub-tabs** + horizontal **Routine Jump Chips** (`Push A`, `Pull B`, `Lower`, `Busy`, `Busy A`, `Busy B`, ...) with per-routine `hint`, `Tick all` / `Clear`, and **Cross-routine shared ticking (`also in ...`)**.
- Compact 1-line rows (`[Checkbox] [Exercise + group] [Value Chip]`). Tapping the Value Chip opens the **Bottom Sheet (`#psheet`)** with `−` / `+` steppers, quick-add chips (`+2.5`, `+5`, `+10`, `BW`), direct weight & per-set reps (`12 10 10 8`) inputs, inline `lbs/kg` toggle, and `touch-action: manipulation` to prevent iOS double-tap zoom.
- **Template Editor (`TemplateEditorModal.tsx`)**: Add, rename, or remove exercises in any strength template and sync straight to `templates.json`.

### 4. Free Cardio Sync & File Import (`src/components/CardioView.tsx`, `src/lib/cardioImport.ts`, `gas/IntervalsSync.gs`)
- **Data Ownership (Source of Truth)**:
  - **Weight Training**: Logged exclusively in **GymRecording** (Intervals.icu strength activities are intentionally skipped so gym logs are never duplicated or overwritten).
  - **Cardio (`Running`, `Cycling`, `Swimming`, `Hiking`)**: Synced automatically from **Garmin Connect → Intervals.icu** or imported via **GPX / TCX / Garmin CSV** (while `Class` is logged on the web app).
- **Option B — Intervals.icu Free Personal API (Auto-sync / On-demand)**:
  - Connects **Garmin Connect** directly to [Intervals.icu](https://intervals.icu) (free personal tier; avoid routing through Strava due to Strava API forwarding restrictions).
  - Syncs `Running`, `Cycling`, `Swimming` (pace in `/100m`), and `Hiking` (pace in `min/km`) automatically via Apps Script Time-driven Trigger (`scheduledIntervalsSync`) or on demand via the **Sync Intervals.icu** button on the **Cardio** tab.
  - Automatically deduplicates against existing logs (same date + distance/duration tolerance).
  - Setup guide: [`gas/INTERVALS_SETUP.md`](gas/INTERVALS_SETUP.md).
- **Option C — Browser-side GPX / TCX / Garmin CSV Import**:
  - Click **Import GPX / TCX / CSV** on the **Cardio** tab to upload one or multiple `.gpx`, `.tcx`, or Garmin Connect `Activities.csv` files (`Running`, `Cycling`, `Swimming`, `Hiking`).
  - Parses duration, distance, pace, avg HR, calories, and title directly in the browser, deduplicates automatically, and syncs to Google Drive.

---

## Repository Structure

```text
GymRecording/
├── src/
│   ├── App.tsx                       # App shell, Instant Load cache, unit state & Drive sync
│   ├── types.ts                      # TypeScript models & StorageAdapter interface
│   ├── lib/
│   │   ├── domain.ts                 # Pure workout logic (defaults, heatmap, progress, trends, summary)
│   │   ├── domain.test.ts            # Vitest unit tests for domain logic
│   │   ├── cardioImport.ts           # Browser-side GPX / TCX / Garmin CSV parser + deduplicator
│   │   ├── cardioImport.test.ts      # Vitest unit tests for cardio import
│   │   ├── appsScriptAdapter.ts      # CORS-safe Google Apps Script client
│   │   └── storage.ts                # localStorage cache + Export/Import JSON backup
│   ├── components/
│   │   ├── WeightView.tsx            # Heat map, stats, progress cards & strength history
│   │   ├── VolumeHeatmap.tsx         # 12-week muscle-group volume heat map
│   │   ├── CardioView.tsx            # Cardio stats, GPX/TCX/CSV import, Intervals.icu sync & history
│   │   ├── PlanView.tsx              # Compact Plan UI (Strength/Cardio tabs, Jump Chips, shared tick)
│   │   ├── ExerciseEditSheet.tsx     # Mobile Bottom Sheet (#psheet) editor
│   │   ├── TemplateEditorModal.tsx   # Edit exercises inside templates.json
│   │   ├── SettingsModal.tsx         # Apps Script URL/Key, Sync Now, Export/Import JSON
│   │   ├── UnitSwitch.tsx            # Global lbs / kg toggle
│   │   ├── WorkoutCard.tsx           # Collapsible session card
│   │   └── Sparkline.tsx             # Inline SVG volume sparkline
│   └── styles/app.css                # Linear-style dark theme + mobile touch-action polish
├── gas/
│   ├── Code.gs                       # Google Apps Script Web App API
│   ├── IntervalsSync.gs              # Intervals.icu free API sync + scheduled trigger
│   ├── SETUP.md                      # Step-by-step Apps Script deployment guide (Thai)
│   └── INTERVALS_SETUP.md            # Step-by-step Intervals.icu setup guide (Thai)
├── docs/                             # Design notes (busy-week, plan redesign, unit switch)
├── scripts/
│   └── migrate-legacy.mjs            # One-time migration from legacy/*.json -> Drive JSONs
├── diagrams/
│   └── gymrecording-v2.architecture.html  # Interactive Archify architecture diagram
├── .github/workflows/
│   └── deploy-pages.yml              # Builds & deploys Vite dist/ to gh-pages on code push
└── legacy/                           # Archived v1 Python generator + 110 historical JSON files
                                      # (also tagged at git tag `v1-legacy-python`)
```

---

## Development & Setup

```sh
npm install
npm test          # Run Vitest unit tests (domain + cardioImport)
npm run dev       # Start local dev server
npm run build     # Type-check + build static site into dist/
```

- Connect Google Drive backend: [`gas/SETUP.md`](gas/SETUP.md)
- Connect Intervals.icu auto-sync (free): [`gas/INTERVALS_SETUP.md`](gas/INTERVALS_SETUP.md)
