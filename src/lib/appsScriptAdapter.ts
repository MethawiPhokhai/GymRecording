import type {
  AppsScriptConfig,
  GymDataBundle,
  StorageAdapter,
  SyncIntervalsResult,
  WorkoutSession,
  WorkoutTemplate,
} from '../types';

interface GasResponse {
  ok: boolean;
  error?: string;
  folder?: string;
  updatedAt?: string;
  templates?: WorkoutTemplate[];
  workouts?: WorkoutSession[];
  added?: number;
  skipped?: number;
}

/**
 * Storage adapter for Google Apps Script Web App.
 * Sends POST with `text/plain;charset=utf-8` (CORS simple request — no OPTIONS preflight)
 * and keeps the API key inside the JSON body rather than URL query parameters.
 */
export class AppsScriptAdapter implements StorageAdapter {
  private readonly endpointUrl: string;
  private readonly apiKey: string;

  constructor(config: AppsScriptConfig) {
    this.endpointUrl = config.endpointUrl.trim();
    this.apiKey = config.apiKey.trim();
  }

  private async post(payload: Record<string, unknown>): Promise<GasResponse> {
    if (!this.endpointUrl || !this.apiKey) {
      throw new Error('Apps Script URL and API Key are required.');
    }
    const res = await fetch(this.endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({ ...payload, key: this.apiKey }),
    });

    if (!res.ok) {
      throw new Error(`Apps Script HTTP ${res.status}`);
    }

    const data = (await res.json()) as GasResponse;
    if (!data.ok) {
      throw new Error(data.error || 'Apps Script returned an error.');
    }
    return data;
  }

  async ping() {
    const res = await this.post({ action: 'ping' });
    return { ok: true, folder: res.folder, updatedAt: res.updatedAt };
  }

  async load(): Promise<GymDataBundle> {
    const res = await this.post({ action: 'load' });
    return {
      templates: Array.isArray(res.templates) ? res.templates : [],
      workouts: Array.isArray(res.workouts) ? res.workouts : [],
      updatedAt: res.updatedAt,
    };
  }

  async saveWorkouts(workouts: WorkoutSession[]): Promise<{ updatedAt: string }> {
    const res = await this.post({ action: 'saveWorkouts', workouts });
    return { updatedAt: res.updatedAt ?? new Date().toISOString() };
  }

  async saveTemplates(templates: WorkoutTemplate[]): Promise<{ updatedAt: string }> {
    const res = await this.post({ action: 'saveTemplates', templates });
    return { updatedAt: res.updatedAt ?? new Date().toISOString() };
  }

  async saveAll(bundle: GymDataBundle): Promise<{ updatedAt: string }> {
    const res = await this.post({
      action: 'saveAll',
      templates: bundle.templates,
      workouts: bundle.workouts,
    });
    return { updatedAt: res.updatedAt ?? new Date().toISOString() };
  }

  async syncIntervals(daysBack = 30): Promise<SyncIntervalsResult> {
    const res = await this.post({ action: 'syncIntervals', daysBack });
    return {
      added: res.added ?? 0,
      skipped: res.skipped ?? 0,
      workouts: Array.isArray(res.workouts) ? res.workouts : [],
      updatedAt: res.updatedAt ?? new Date().toISOString(),
    };
  }
}
