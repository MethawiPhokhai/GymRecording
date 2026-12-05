import { useRef, useState } from 'react';
import { AppsScriptAdapter } from '../lib/appsScriptAdapter';
import { downloadBackupJson, parseBackupJson } from '../lib/storage';
import type { AppsScriptConfig, GymDataBundle } from '../types';

interface SettingsModalProps {
  config: AppsScriptConfig;
  bundle: GymDataBundle;
  lastSyncedAt: string | null;
  onSaveConfig: (config: AppsScriptConfig) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onImportBundle: (bundle: GymDataBundle) => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  config,
  bundle,
  lastSyncedAt,
  onSaveConfig,
  onSyncNow,
  onImportBundle,
  onClose,
}: SettingsModalProps) {
  const [endpointUrl, setEndpointUrl] = useState(config.endpointUrl);
  const [apiKey, setApiKey] = useState(config.apiKey);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleTestAndSave = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const nextConfig = { endpointUrl: endpointUrl.trim(), apiKey: apiKey.trim() };
      const adapter = new AppsScriptAdapter(nextConfig);
      const ping = await adapter.ping();
      await onSaveConfig(nextConfig);
      setStatus({
        kind: 'ok',
        text: `Connected to Google Drive folder "${ping.folder ?? 'GymRecording'}" and synced!`,
      });
    } catch (err) {
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleManualSync = async () => {
    setBusy(true);
    setStatus(null);
    try {
      await onSyncNow();
      setStatus({ kind: 'ok', text: 'Synced with Google Drive.' });
    } catch (err) {
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setStatus(null);
    try {
      const text = await file.text();
      const imported = parseBackupJson(text);
      await onImportBundle(imported);
      setStatus({
        kind: 'ok',
        text: `Imported ${imported.templates.length} templates and ${imported.workouts.length} workouts.`,
      });
    } catch (err) {
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Google Drive Sync Settings</h3>
        <p className="sub">
          Connect your personal Google Apps Script Web App (see <code>gas/SETUP.md</code>). Stored
          only in this browser&apos;s localStorage.
        </p>

        <label className="field">
          Apps Script Web App URL
          <input
            type="url"
            placeholder="https://script.google.com/macros/s/.../exec"
            value={endpointUrl}
            onChange={(e) => setEndpointUrl(e.target.value)}
          />
        </label>

        <label className="field">
          API Key (Script Property: API_KEY)
          <input
            type="password"
            placeholder="Paste your API_KEY"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </label>

        <div className="modal-actions" style={{ justifyContent: 'flex-start', marginTop: 8 }}>
          <button
            type="button"
            className="btn primary"
            disabled={busy || !endpointUrl.trim() || !apiKey.trim()}
            onClick={handleTestAndSave}
          >
            {busy ? 'Working…' : 'Test & Save'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || !config.endpointUrl || !config.apiKey}
            onClick={handleManualSync}
          >
            Sync Now
          </button>
        </div>

        {status && <div className={`status-msg ${status.kind}`}>{status.text}</div>}

        <hr className="modal-divider" />

        <h3>Backup &amp; Restore (JSON)</h3>
        <p className="sub">
          Currently cached: {bundle.templates.length} templates · {bundle.workouts.length} workouts
          {lastSyncedAt ? ` · Last synced ${new Date(lastSyncedAt).toLocaleString()}` : ''}
        </p>

        <div className="modal-actions" style={{ justifyContent: 'flex-start' }}>
          <button type="button" className="btn" onClick={() => downloadBackupJson(bundle)}>
            Export Backup JSON
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
          >
            Import Backup JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
