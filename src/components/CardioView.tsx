import { useMemo, useRef, useState } from 'react';
import { isStrengthType } from '../lib/domain';
import type { SummaryStats, WeightUnit, WorkoutSession } from '../types';
import { WorkoutCard } from './WorkoutCard';

interface CardioViewProps {
  resolvedWorkouts: WorkoutSession[];
  summary: SummaryStats;
  unit: WeightUnit;
  driveConfigured: boolean;
  onImportFiles: (files: FileList) => Promise<void>;
  onSyncIntervals: () => Promise<void>;
}

const PAGE_SIZE = 10;

export function CardioView({
  resolvedWorkouts,
  summary,
  unit,
  driveConfigured,
  onImportFiles,
  onSyncIntervals,
}: CardioViewProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [busyImport, setBusyImport] = useState(false);
  const [busySync, setBusySync] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const cardioSessions = useMemo(
    () => resolvedWorkouts.filter((w) => !isStrengthType(w.type)),
    [resolvedWorkouts]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBusyImport(true);
    try {
      await onImportFiles(files);
    } finally {
      setBusyImport(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSync = async () => {
    setBusySync(true);
    try {
      await onSyncIntervals();
    } finally {
      setBusySync(false);
    }
  };

  return (
    <div>
      <div className="page-intro">
        <h2>Cardio</h2>
        <p>Running, cycling, and classes — with distance and weekly momentum at a glance.</p>
      </div>

      <div className="cardio-actions">
        <button
          type="button"
          className="btn"
          disabled={busyImport}
          onClick={() => fileRef.current?.click()}
        >
          {busyImport ? 'Importing…' : 'Import GPX / TCX / CSV'}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".gpx,.tcx,.csv,application/gpx+xml,text/csv,application/xml,text/xml"
          multiple
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />
        <button
          type="button"
          className="btn primary"
          disabled={busySync || !driveConfigured}
          title={
            driveConfigured
              ? 'Pull recent Running & Cycling sessions from Intervals.icu (see gas/INTERVALS_SETUP.md)'
              : 'Connect Google Drive in ⚙ first'
          }
          onClick={handleSync}
        >
          {busySync ? 'Syncing Intervals.icu…' : 'Sync Intervals.icu'}
        </button>
      </div>

      <div className="statgrid">
        <div className="stat">
          <div className="k">Cardio sessions</div>
          <div className="v">{summary.cardio}</div>
          <div className="d">last 30 days</div>
        </div>
        <div className="stat">
          <div className="k">Distance</div>
          <div className="v">{summary.distance.toFixed(1)} km</div>
          <div className="d">last 30 days</div>
        </div>
        <div className="stat">
          <div className="k">This week</div>
          <div className="v">{summary.runWeek.toFixed(1)} km</div>
          <div className="d">Mon → today</div>
        </div>
        <div className="stat">
          <div className="k">All-time sessions</div>
          <div className="v">{summary.total}</div>
          <div className="d">in your log</div>
        </div>
      </div>

      <section className="focus-section">
        <div className="section-title">Recent sessions</div>
        {cardioSessions.length === 0 ? (
          <p style={{ color: 'var(--mut)', fontSize: 13 }}>No cardio sessions yet.</p>
        ) : (
          <>
            {cardioSessions.slice(0, visibleCount).map((entry) => (
              <WorkoutCard key={entry.id} entry={entry} unit={unit} />
            ))}
            {visibleCount < cardioSessions.length && (
              <button
                type="button"
                className="btn view-more"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              >
                View more ({cardioSessions.length - visibleCount} remaining)
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
