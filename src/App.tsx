import { useCallback, useEffect, useMemo, useState } from 'react';
import { CardioView } from './components/CardioView';
import { PlanView } from './components/PlanView';
import { SettingsModal } from './components/SettingsModal';
import { UnitSwitch } from './components/UnitSwitch';
import { WeightView } from './components/WeightView';
import { AppsScriptAdapter } from './lib/appsScriptAdapter';
import { mergeImportedCardio, parseCardioFile } from './lib/cardioImport';
import {
  applyLatestDefaults,
  computeSummary,
  mergeLoggedSessions,
  orderTemplates,
  resolveSession,
  sortWorkoutsDesc,
} from './lib/domain';
import {
  isConfigured,
  loadCache,
  loadConfig,
  saveCache,
  saveConfig,
} from './lib/storage';
import type {
  AppsScriptConfig,
  GymDataBundle,
  SyncStatus,
  ViewKey,
  WeightUnit,
  WorkoutSession,
  WorkoutTemplate,
} from './types';

function readInitialUnit(): WeightUnit {
  try {
    return localStorage.getItem('wunit') === 'kg' ? 'kg' : 'lbs';
  } catch {
    return 'lbs';
  }
}

function readInitialView(): ViewKey {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash === 'cardio' || hash === 'plan' || hash === 'weight') return hash;
  if (hash === 'templates') return 'plan';
  return 'weight';
}

const VIEW_TITLES: Record<ViewKey, string> = {
  weight: 'Weight Training',
  cardio: 'Cardio',
  plan: 'Plan',
};

export function App() {
  const [view, setView] = useState<ViewKey>(readInitialView);
  const [unit, setUnit] = useState<WeightUnit>(readInitialUnit);
  const [config, setConfig] = useState<AppsScriptConfig>(loadConfig);

  const handleUnitChange = useCallback((next: WeightUnit) => {
    setUnit(next);
    try {
      localStorage.setItem('wunit', next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Instant Load from localStorage cache
  const initialCache = useMemo(() => loadCache(), []);
  const [templates, setTemplates] = useState<WorkoutTemplate[]>(initialCache?.templates ?? []);
  const [workouts, setWorkouts] = useState<WorkoutSession[]>(initialCache?.workouts ?? []);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    initialCache?.lastSyncedAt ?? null
  );
  const [dirtyWorkouts, setDirtyWorkouts] = useState<boolean>(
    initialCache?.dirtyWorkouts ?? false
  );
  const [dirtyTemplates, setDirtyTemplates] = useState<boolean>(
    initialCache?.dirtyTemplates ?? false
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    isConfigured(loadConfig())
      ? initialCache?.dirtyWorkouts || initialCache?.dirtyTemplates
        ? 'pending'
        : 'synced'
      : 'unconfigured'
  );
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  const persistLocal = useCallback(
    (
      nextTemplates: WorkoutTemplate[],
      nextWorkouts: WorkoutSession[],
      syncedAt: string | null,
      dWorkouts: boolean,
      dTemplates: boolean
    ) => {
      saveCache({
        templates: nextTemplates,
        workouts: nextWorkouts,
        lastSyncedAt: syncedAt,
        dirtyWorkouts: dWorkouts,
        dirtyTemplates: dTemplates,
      });
    },
    []
  );

  const syncWithDrive = useCallback(
    async (overrideConfig?: AppsScriptConfig) => {
      const activeCfg = overrideConfig ?? config;
      if (!isConfigured(activeCfg)) {
        setSyncStatus('unconfigured');
        return;
      }

      setSyncStatus('syncing');
      const adapter = new AppsScriptAdapter(activeCfg);

      // Push pending local edits first so offline saves are never overwritten
      if (dirtyWorkouts || dirtyTemplates) {
        const res = await adapter.saveAll({ templates, workouts });
        setLastSyncedAt(res.updatedAt);
        setDirtyWorkouts(false);
        setDirtyTemplates(false);
        setSyncStatus('synced');
        persistLocal(templates, workouts, res.updatedAt, false, false);
        return;
      }

      const remote = await adapter.load();
      const sortedW = sortWorkoutsDesc(remote.workouts);
      const orderedT = orderTemplates(remote.templates);
      const ts = remote.updatedAt ?? new Date().toISOString();
      setTemplates(orderedT);
      setWorkouts(sortedW);
      setLastSyncedAt(ts);
      setDirtyWorkouts(false);
      setDirtyTemplates(false);
      setSyncStatus('synced');
      persistLocal(orderedT, sortedW, ts, false, false);
    },
    [config, dirtyTemplates, dirtyWorkouts, persistLocal, templates, workouts]
  );

  // Background sync on initial mount
  useEffect(() => {
    if (!isConfigured(config)) return;
    syncWithDrive().catch(() => {
      setSyncStatus('error');
    });
    // Run once on mount with initial config
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeView = (next: ViewKey) => {
    setView(next);
    window.history.replaceState(null, '', `#${next}`);
  };

  const handleSaveWorkouts = async (incoming: Omit<WorkoutSession, 'id'>[]) => {
    const nextWorkouts = mergeLoggedSessions(workouts, incoming);
    setWorkouts(nextWorkouts);

    // Optimistic local save (instant UI update)
    persistLocal(templates, nextWorkouts, lastSyncedAt, true, dirtyTemplates);
    setDirtyWorkouts(true);

    if (!isConfigured(config)) {
      setSyncStatus('unconfigured');
      showToast('Saved locally. Connect Google Drive in ⚙ to sync.');
      return;
    }

    setSyncStatus('syncing');
    try {
      const adapter = new AppsScriptAdapter(config);
      const res = await adapter.saveWorkouts(nextWorkouts);
      setLastSyncedAt(res.updatedAt);
      setDirtyWorkouts(false);
      setSyncStatus(dirtyTemplates ? 'pending' : 'synced');
      persistLocal(templates, nextWorkouts, res.updatedAt, false, dirtyTemplates);
      showToast('Saved & synced to Google Drive!');
    } catch {
      setSyncStatus('pending');
      showToast('Saved locally — Drive sync pending (tap Sync to retry).');
    }
  };

  const handleUpdateTemplate = async (updated: WorkoutTemplate) => {
    const nextTemplates = orderTemplates(
      templates.map((t) => (t.type === updated.type ? updated : t))
    );
    setTemplates(nextTemplates);
    persistLocal(nextTemplates, workouts, lastSyncedAt, dirtyWorkouts, true);
    setDirtyTemplates(true);

    if (!isConfigured(config)) {
      setSyncStatus('unconfigured');
      showToast('Template saved locally.');
      return;
    }

    setSyncStatus('syncing');
    try {
      const adapter = new AppsScriptAdapter(config);
      const res = await adapter.saveTemplates(nextTemplates);
      setLastSyncedAt(res.updatedAt);
      setDirtyTemplates(false);
      setSyncStatus(dirtyWorkouts ? 'pending' : 'synced');
      persistLocal(nextTemplates, workouts, res.updatedAt, dirtyWorkouts, false);
      showToast('Template synced to Google Drive!');
    } catch {
      setSyncStatus('pending');
      showToast('Template saved locally — Drive sync pending.');
    }
  };

  const handleImportCardioFiles = async (files: FileList) => {
    try {
      const parsed = [];
      for (const file of Array.from(files)) {
        const text = await file.text();
        parsed.push(...parseCardioFile(file.name, text));
      }
      const { workouts: nextWorkouts, added, skipped } = mergeImportedCardio(workouts, parsed);
      if (added === 0) {
        showToast(
          skipped > 0
            ? `No new sessions (${skipped} duplicate${skipped > 1 ? 's' : ''} skipped).`
            : 'No Running or Cycling sessions found.'
        );
        return;
      }

      setWorkouts(nextWorkouts);
      persistLocal(templates, nextWorkouts, lastSyncedAt, true, dirtyTemplates);
      setDirtyWorkouts(true);

      if (!isConfigured(config)) {
        setSyncStatus('unconfigured');
        showToast(`Imported ${added} session${added > 1 ? 's' : ''} locally.`);
        return;
      }

      setSyncStatus('syncing');
      try {
        const adapter = new AppsScriptAdapter(config);
        const res = await adapter.saveWorkouts(nextWorkouts);
        setLastSyncedAt(res.updatedAt);
        setDirtyWorkouts(false);
        setSyncStatus(dirtyTemplates ? 'pending' : 'synced');
        persistLocal(templates, nextWorkouts, res.updatedAt, false, dirtyTemplates);
        const skipMsg = skipped > 0 ? ` (${skipped} skipped)` : '';
        showToast(`Imported & synced +${added} cardio session${added > 1 ? 's' : ''}${skipMsg}!`);
      } catch {
        setSyncStatus('pending');
        showToast(`Imported +${added} locally — Drive sync pending.`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to import cardio file.');
    }
  };

  const handleSyncIntervals = async () => {
    if (!isConfigured(config)) {
      setShowSettings(true);
      return;
    }
    setSyncStatus('syncing');
    try {
      const adapter = new AppsScriptAdapter(config);
      const res = await adapter.syncIntervals(30);
      const sortedW = sortWorkoutsDesc(res.workouts);
      setWorkouts(sortedW);
      setLastSyncedAt(res.updatedAt);
      setDirtyWorkouts(false);
      setSyncStatus(dirtyTemplates ? 'pending' : 'synced');
      persistLocal(templates, sortedW, res.updatedAt, false, dirtyTemplates);
      showToast(
        res.added > 0
          ? `Intervals.icu synced: +${res.added} added (${res.skipped} skipped)`
          : `Intervals.icu up to date (${res.skipped} checked)`
      );
    } catch (err) {
      setSyncStatus('error');
      showToast(err instanceof Error ? err.message : 'Intervals.icu sync failed.');
    }
  };

  const handleSaveConfig = async (nextConfig: AppsScriptConfig) => {
    saveConfig(nextConfig);
    setConfig(nextConfig);
    await syncWithDrive(nextConfig);
  };

  const handleImportBundle = async (bundle: GymDataBundle) => {
    const orderedT = orderTemplates(bundle.templates);
    const sortedW = sortWorkoutsDesc(bundle.workouts);
    setTemplates(orderedT);
    setWorkouts(sortedW);

    if (isConfigured(config)) {
      const adapter = new AppsScriptAdapter(config);
      const res = await adapter.saveAll({ templates: orderedT, workouts: sortedW });
      setLastSyncedAt(res.updatedAt);
      setDirtyWorkouts(false);
      setDirtyTemplates(false);
      setSyncStatus('synced');
      persistLocal(orderedT, sortedW, res.updatedAt, false, false);
    } else {
      persistLocal(orderedT, sortedW, lastSyncedAt, true, true);
      setDirtyWorkouts(true);
      setDirtyTemplates(true);
      setSyncStatus('unconfigured');
    }
  };

  // Derived data (same semantics as legacy build.py)
  const effectiveTemplates = useMemo(
    () => orderTemplates(applyLatestDefaults(templates, workouts)),
    [templates, workouts]
  );

  const resolvedWorkouts = useMemo(
    () => workouts.map((w) => resolveSession(w, effectiveTemplates)),
    [workouts, effectiveTemplates]
  );

  const summary = useMemo(() => computeSummary(workouts), [workouts]);
  const latestDate = workouts[0]?.date ?? '—';

  const syncLabel =
    syncStatus === 'synced'
      ? 'Drive synced'
      : syncStatus === 'syncing'
      ? 'Syncing…'
      : syncStatus === 'pending'
      ? 'Pending sync'
      : syncStatus === 'error'
      ? 'Sync error'
      : 'Local only';

  return (
    <div className="layout">
      <div className="main">
        <div className="topbar">
          <div>
            <h1>{VIEW_TITLES[view]}</h1>
            <div className="meta">
              latest session {latestDate} · {workouts.length} workouts
            </div>
          </div>

          <div className="actions">
            {view !== 'plan' && <UnitSwitch unit={unit} onChange={handleUnitChange} />}
            <nav className="top-nav" aria-label="Primary navigation">
              <button
                type="button"
                className={view === 'weight' ? 'on' : ''}
                onClick={() => changeView('weight')}
              >
                Weight Training
              </button>
              <button
                type="button"
                className={view === 'cardio' ? 'on' : ''}
                onClick={() => changeView('cardio')}
              >
                Cardio
              </button>
              <button
                type="button"
                className={view === 'plan' ? 'on' : ''}
                onClick={() => changeView('plan')}
              >
                Plan
              </button>
            </nav>

            <button
              type="button"
              className={`sync-pill ${syncStatus}`}
              title="Click to sync with Google Drive"
              onClick={() => {
                if (!isConfigured(config)) {
                  setShowSettings(true);
                } else {
                  syncWithDrive().catch(() => setSyncStatus('error'));
                }
              }}
            >
              <span className="dot" />
              {syncLabel}
            </button>

            <button
              type="button"
              className="icon-btn"
              title="Google Drive Settings & Backup"
              onClick={() => setShowSettings(true)}
            >
              ⚙
            </button>
          </div>
        </div>

        {syncStatus === 'unconfigured' && (
          <div className="setup-banner">
            <span>
              Connect your Google Apps Script Web App to load &amp; sync{' '}
              <code>templates.json</code> + <code>workouts.json</code> from Google Drive.
            </span>
            <button type="button" className="btn primary" onClick={() => setShowSettings(true)}>
              Connect Google Drive
            </button>
          </div>
        )}

        {view === 'weight' && (
          <WeightView
            resolvedWorkouts={resolvedWorkouts}
            rawWorkouts={workouts}
            templates={effectiveTemplates}
            summary={summary}
            unit={unit}
          />
        )}

        {view === 'cardio' && (
          <CardioView
            resolvedWorkouts={resolvedWorkouts}
            summary={summary}
            unit={unit}
            driveConfigured={isConfigured(config)}
            onImportFiles={handleImportCardioFiles}
            onSyncIntervals={handleSyncIntervals}
          />
        )}

        {view === 'plan' && (
          <PlanView
            templates={effectiveTemplates}
            unit={unit}
            onUnitChange={handleUnitChange}
            latestDate={latestDate}
            totalWorkouts={workouts.length}
            onSaveWorkouts={handleSaveWorkouts}
            onUpdateTemplate={handleUpdateTemplate}
          />
        )}

        <footer>
          GymRecording v2 · Static SPA + Google Drive
          {lastSyncedAt ? ` · Synced ${new Date(lastSyncedAt).toLocaleString()}` : ''}
        </footer>
      </div>

      {showSettings && (
        <SettingsModal
          config={config}
          bundle={{ templates, workouts }}
          lastSyncedAt={lastSyncedAt}
          onSaveConfig={handleSaveConfig}
          onSyncNow={() => syncWithDrive()}
          onImportBundle={handleImportBundle}
          onClose={() => setShowSettings(false)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
