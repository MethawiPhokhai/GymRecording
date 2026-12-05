import type { AppsScriptConfig, GymDataBundle, WorkoutSession, WorkoutTemplate } from '../types';

const CONFIG_KEY = 'gymrec_v2_config';
const CACHE_KEY = 'gymrec_v2_cache';

export interface CachedState {
  templates: WorkoutTemplate[];
  workouts: WorkoutSession[];
  lastSyncedAt: string | null;
  dirtyWorkouts: boolean;
  dirtyTemplates: boolean;
}

export function loadConfig(): AppsScriptConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return { endpointUrl: '', apiKey: '' };
    const parsed = JSON.parse(raw) as Partial<AppsScriptConfig>;
    return {
      endpointUrl: parsed.endpointUrl ?? '',
      apiKey: parsed.apiKey ?? '',
    };
  } catch {
    return { endpointUrl: '', apiKey: '' };
  }
}

export function saveConfig(config: AppsScriptConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}

export function isConfigured(config: AppsScriptConfig): boolean {
  return Boolean(config.endpointUrl.trim() && config.apiKey.trim());
}

export function loadCache(): CachedState | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedState>;
    if (!Array.isArray(parsed.templates) || !Array.isArray(parsed.workouts)) {
      return null;
    }
    return {
      templates: parsed.templates,
      workouts: parsed.workouts,
      lastSyncedAt: parsed.lastSyncedAt ?? null,
      dirtyWorkouts: Boolean(parsed.dirtyWorkouts),
      dirtyTemplates: Boolean(parsed.dirtyTemplates),
    };
  } catch {
    return null;
  }
}

export function saveCache(state: CachedState): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors on private browsing
  }
}

export function downloadBackupJson(bundle: GymDataBundle): void {
  const dateStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const payload = {
    exportedAt: new Date().toISOString(),
    version: 2,
    templates: bundle.templates,
    workouts: bundle.workouts,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gymrecording-backup-${dateStr}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseBackupJson(rawText: string): GymDataBundle {
  const parsed = JSON.parse(rawText) as Partial<GymDataBundle>;
  if (!Array.isArray(parsed.templates) || !Array.isArray(parsed.workouts)) {
    throw new Error('Invalid backup JSON: expected { templates: [...], workouts: [...] }.');
  }
  return {
    templates: parsed.templates,
    workouts: parsed.workouts,
    updatedAt: new Date().toISOString(),
  };
}
