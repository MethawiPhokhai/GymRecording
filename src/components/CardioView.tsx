import { useMemo, useState } from 'react';
import { isStrengthType } from '../lib/domain';
import type { SummaryStats, WeightUnit, WorkoutSession } from '../types';
import { WorkoutCard } from './WorkoutCard';

interface CardioViewProps {
  resolvedWorkouts: WorkoutSession[];
  summary: SummaryStats;
  unit: WeightUnit;
}

const PAGE_SIZE = 10;

export function CardioView({ resolvedWorkouts, summary, unit }: CardioViewProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const cardioSessions = useMemo(
    () => resolvedWorkouts.filter((w) => !isStrengthType(w.type)),
    [resolvedWorkouts]
  );

  return (
    <div>
      <div className="page-intro">
        <h2>Cardio</h2>
        <p>Running, cycling, and classes — with distance and weekly momentum at a glance.</p>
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
