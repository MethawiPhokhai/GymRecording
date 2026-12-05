# AGENTS.md

Personal workout log v2 — Vite + React + TypeScript static SPA hosted on GitHub Pages, backed by Google Drive via a Google Apps Script Web App (`gas/Code.gs`).

## Commands

Run from repo root:

```sh
npm test       # Vitest unit tests (src/lib/domain.test.ts)
npm run dev    # Local Vite dev server
npm run build  # TypeScript check + Vite static build into dist/
```

## Architecture

- **Frontend**: `src/App.tsx` loads immediately from `localStorage` (`gymrec_v2_cache`), syncs in the background via `src/lib/appsScriptAdapter.ts` (`POST` with `Content-Type: text/plain;charset=utf-8` to avoid Apps Script CORS preflight), and applies optimistic writes when logging workouts or editing templates.
- **Google Drive storage**: Two JSON files in `My Drive / GymRecording/` — `templates.json` and `workouts.json`, managed by `gas/Code.gs` using `DriveApp` + `LockService`.
- **CI/CD**: `.github/workflows/deploy-pages.yml` builds and deploys `dist/` to the `gh-pages` branch on code changes only. Workout logging does **not** trigger GitHub Actions.
- **Legacy archive**: `legacy/` holds the archived v1 Python static generator (`build.py`), original `templates/*.json`, and 78 historical `workouts/*.json` (also tagged at `v1-legacy-python`).
