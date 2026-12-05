# Gym Recording (v2)

Personal workout log — **Vite + React + TypeScript Static SPA** hosted on GitHub Pages, synced directly with **Google Drive** via a personal **Google Apps Script Web App**.

> Live app → [**GymRecording on GitHub Pages**](https://methawiphokhai.github.io/GymRecording/)
> Interactive Architecture Diagram → [**Archify Architecture Diagram**](diagrams/gymrecording-v2.architecture.html)

---

## Architecture Overview

GymRecording v2 decouples **workout logging** from **CI/CD**:
- Logging a workout or editing a template updates the UI and `localStorage` **immediately (Instant Load / Optimistic Save)** and syncs in the background to `templates.json` and `workouts.json` in your Google Drive (`My Drive / GymRecording`).
- GitHub Actions (`deploy-pages.yml`) runs **only when web app source code changes** — never when you log workouts.

```mermaid
flowchart LR
    USER["User (Mobile / Desktop)"] --> SPA["Vite + React Static SPA<br/>(GitHub Pages HTTPS)"]
    SPA <-->|"Instant Load &<br/>Optimistic Write"| CACHE["localStorage Cache<br/>(templates + workouts + dirty flags)"]
    SPA -->|"POST text/plain;charset=utf-8<br/>{action, key, payload}"| GAS["Google Apps Script<br/>Web App (gas/Code.gs)"]
    GAS <-->|"DriveApp + LockService"| DRIVE["Google Drive / GymRecording/<br/>• templates.json<br/>• workouts.json"]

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
4. You can export or import a full JSON backup anytime from **⚙ Settings**.

### 2. Recording Flows (`src/components/PlanView.tsx`, `src/lib/domain.ts`)
- **Strength (`Push A`, `Pull B`, `Lower`, `Calf & Ankle`, `Full body`, `Core`, `Mobility`, `Hip Flexor`, `Long Sitting`)**:
  - Dual `lbs` ↔ `kg` mirrored inputs (rounded to nearest `0.5`, persisted in `weight_lbs`).
  - Per-set reps support (`12 10 10 8` → `reps_by_set: [12, 10, 10, 8]`).
  - Exercise `name` is stored cleanly without `(Group)` suffix; muscle group is resolved from `templates.json`.
  - Multiple saves of the same `(date, type)` merge by exercise `name`.
  - Default weights automatically follow the **most recent** logged weight (deload-safe, never resurrecting an old peak).
- **Class**: Chip selector with editable duration; replaces same `(date, className)`.
- **Running & Cycling**: Separate independent state and forms; each save generates a unique ID so multiple runs or rides on the same day never overwrite each other.
- **Template Editing (`TemplateEditorModal.tsx`)**: Add, rename, or remove exercises in any strength template directly from the UI and sync straight to `templates.json`.

### 3. Analytics (`src/components/WeightView.tsx`, `src/components/CardioView.tsx`)
- 30-day session summary and Monday → today weekly run distance (Asia/Bangkok UTC+7).
- Exercise Progress cards with SVG Sparkline (last 10 sessions) and progressive overload delta (`▲` / `▼` / `—` / `● new`).

---

## Repository Structure

```text
GymRecording/
├── src/
│   ├── App.tsx                       # App shell, Instant Load cache & Drive sync orchestration
│   ├── types.ts                      # TypeScript models & StorageAdapter interface
│   ├── lib/
│   │   ├── domain.ts                 # Pure workout logic (defaults, progress, trends, summary, merge)
│   │   ├── domain.test.ts            # Vitest unit tests
│   │   ├── appsScriptAdapter.ts      # CORS-safe Google Apps Script client
│   │   └── storage.ts                # localStorage cache + Export/Import JSON backup
│   ├── components/
│   │   ├── WeightView.tsx            # Weight training stats, progress cards & history
│   │   ├── CardioView.tsx            # Running, cycling & class stats and history
│   │   ├── PlanView.tsx              # Logging forms (Strength, Class, Running, Cycling)
│   │   ├── TemplateEditorModal.tsx   # Edit exercises inside templates.json
│   │   ├── SettingsModal.tsx         # Apps Script URL/Key, Sync Now, Export/Import JSON
│   │   ├── WorkoutCard.tsx           # Collapsible session card
│   │   └── Sparkline.tsx             # Inline SVG volume sparkline
│   └── styles/app.css                # Linear-style dark theme
├── gas/
│   ├── Code.gs                       # Google Apps Script Web App API
│   └── SETUP.md                      # Step-by-step Apps Script deployment guide (Thai)
├── scripts/
│   └── migrate-legacy.mjs            # One-time migration from legacy/*.json -> Drive JSONs
├── diagrams/
│   └── gymrecording-v2.architecture.html  # Interactive Archify architecture diagram
├── .github/workflows/
│   └── deploy-pages.yml              # Builds & deploys Vite dist/ to gh-pages on code push
└── legacy/                           # Archived v1 Python generator + 78 historical JSON files
                                      # (also tagged at git tag `v1-legacy-python`)
```

---

## Development & Setup

```sh
npm install
npm test          # Run Vitest domain unit tests
npm run dev       # Start local dev server
npm run build     # Type-check + build static site into dist/
```

To connect your Google Drive backend, follow [`gas/SETUP.md`](gas/SETUP.md).
