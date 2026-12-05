import { useMemo, useState } from 'react';
import {
  TEMPLATE_ORDER,
  collectProgress,
  formatSetsReps,
  formatWeightInUnit,
  isStrengthType,
  trendVsPrev,
  typeColor,
} from '../lib/domain';
import type { SummaryStats, WeightUnit, WorkoutSession, WorkoutTemplate } from '../types';
import { Sparkline } from './Sparkline';
import { VolumeHeatmap } from './VolumeHeatmap';
import { WorkoutCard } from './WorkoutCard';

interface WeightViewProps {
  resolvedWorkouts: WorkoutSession[];
  rawWorkouts: WorkoutSession[];
  templates: WorkoutTemplate[];
  summary: SummaryStats;
  unit: WeightUnit;
}

const PAGE_SIZE = 10;

export function WeightView({
  resolvedWorkouts,
  rawWorkouts,
  templates,
  summary,
  unit,
}: WeightViewProps) {
  const [filter, setFilter] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  const progressList = useMemo(
    () => collectProgress(rawWorkouts, templates),
    [rawWorkouts, templates]
  );

  const typesPresent = useMemo(() => {
    const set = new Set(progressList.map((p) => p.type));
    return [...set].sort((a, b) => {
      const ia = TEMPLATE_ORDER.indexOf(a);
      const ib = TEMPLATE_ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }, [progressList]);

  const filteredProgress = useMemo(
    () => (filter === 'all' ? progressList : progressList.filter((p) => p.type === filter)),
    [progressList, filter]
  );

  const weightSessions = useMemo(
    () => resolvedWorkouts.filter((w) => isStrengthType(w.type)),
    [resolvedWorkouts]
  );

  return (
    <div>
      <div className="page-intro">
        <h2>Weight Training</h2>
        <p>Strength sessions, exercise progress, and recent training logs.</p>
      </div>

      <VolumeHeatmap workouts={rawWorkouts} weeks={12} />

      <div className="statgrid">
        <div className="stat">
          <div className="k">Last 30 days</div>
          <div className="v">{summary.last30}</div>
          <div className="d">total sessions</div>
        </div>
        <div className="stat">
          <div className="k">Weight training</div>
          <div className="v">{summary.weight}</div>
          <div className="d">sessions · 30d</div>
        </div>
        <div className="stat">
          <div className="k">Exercises tracked</div>
          <div className="v">{progressList.length}</div>
          <div className="d">with progress data</div>
        </div>
        <div className="stat">
          <div className="k">All-time sessions</div>
          <div className="v">{summary.total}</div>
          <div className="d">in your log</div>
        </div>
      </div>

      <section className="focus-section">
        <div className="section-title">Progress</div>
        {progressList.length === 0 ? (
          <p style={{ color: 'var(--mut)', fontSize: 13 }}>No strength data yet.</p>
        ) : (
          <>
            <div className="chip-row">
              <button
                type="button"
                className={`chip ${filter === 'all' ? 'selected' : ''}`}
                onClick={() => setFilter('all')}
              >
                All
              </button>
              {typesPresent.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`chip ${filter === t ? 'selected' : ''}`}
                  onClick={() => setFilter(t)}
                >
                  {t}
                </button>
              ))}
            </div>

            {filteredProgress.map((item) => {
              const latest = item.points[item.points.length - 1];
              const prev = item.points.length > 1 ? item.points[item.points.length - 2] : null;
              const trend = trendVsPrev(prev, latest, unit);
              const color = typeColor(item.type);
              const srLatest = latest.work
                ? formatSetsReps(latest.sets, latest.reps, latest.reps_by_set)
                : '';
              const latestWeightStr = formatWeightInUnit(latest.w, unit, 'BW');
              const latestStr = [latestWeightStr, srLatest, latest.date].filter(Boolean).join(' · ');

              return (
                <details key={item.name} className="card">
                  <summary>
                    <div className="prog-main">
                      <div className="prog-head">
                        <span className="prog-name">{item.name}</span>
                        <span
                          className="badge"
                          style={{
                            background: `${color}22`,
                            color,
                            borderColor: `${color}44`,
                          }}
                        >
                          {item.type}
                        </span>
                      </div>
                      <div className="prog-latest">{latestStr}</div>
                    </div>
                    <Sparkline points={item.points} />
                    <span className={`trend ${trend.cls}`}>{trend.label}</span>
                  </summary>
                  <div className="tbl-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Weight</th>
                          <th>Sets×Reps</th>
                          <th>Volume</th>
                          <th>Δ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...item.points].reverse().map((p, idx, arr) => {
                          const pPrev = idx < arr.length - 1 ? arr[idx + 1] : null;
                          const pt = trendVsPrev(pPrev, p, unit);
                          return (
                            <tr key={`${p.date}-${idx}`}>
                              <td>{p.date}</td>
                              <td>{formatWeightInUnit(p.w, unit, 'BW')}</td>
                              <td>
                                {p.work ? formatSetsReps(p.sets, p.reps, p.reps_by_set) : '-'}
                              </td>
                              <td>
                                {p.volume == null
                                  ? '-'
                                  : p.w == null
                                  ? `${p.volume} reps`
                                  : `${p.volume} lbs`}
                              </td>
                              <td>
                                <span className={`trend ${pt.cls}`}>{pt.label}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </details>
              );
            })}
          </>
        )}
      </section>

      <section className="focus-section">
        <div className="section-title">Recent sessions</div>
        {weightSessions.slice(0, visibleCount).map((entry) => (
          <WorkoutCard key={entry.id} entry={entry} unit={unit} />
        ))}
        {visibleCount < weightSessions.length && (
          <button
            type="button"
            className="btn view-more"
            onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
          >
            View more ({weightSessions.length - visibleCount} remaining)
          </button>
        )}
      </section>
    </div>
  );
}
