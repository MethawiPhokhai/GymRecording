import { useMemo } from 'react';
import { collectMuscleVolume } from '../lib/domain';
import type { WorkoutSession } from '../types';

interface VolumeHeatmapProps {
  workouts: WorkoutSession[];
  weeks?: number;
}

export function VolumeHeatmap({ workouts, weeks = 12 }: VolumeHeatmapProps) {
  const matrix = useMemo(() => collectMuscleVolume(workouts, weeks), [workouts, weeks]);

  if (matrix.weeks.length === 0 || matrix.rows.length === 0) {
    return null;
  }

  return (
    <section className="focus-section" style={{ marginTop: 0, marginBottom: 20 }}>
      <div className="section-title" style={{ marginTop: 0 }}>
        Volume Heat Map (last {weeks} weeks)
      </div>
      <div className="card heatmap-card">
        <div className="tbl-wrap heatmap-wrap">
          <table className="heatmap">
            <thead>
              <tr>
                <th className="hm-row-label">Muscle group</th>
                {matrix.weeks.map((w) => (
                  <th key={w.weekKey} title={`week of ${w.mondayIso}`}>
                    {w.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((row) => (
                <tr key={row.group}>
                  <td className="hm-row-label">{row.group}</td>
                  {row.values.map((v, idx) => {
                    const intensity = row.rowMax > 0 ? v / row.rowMax : 0;
                    const alpha = v > 0 ? 0.08 + 0.72 * intensity : 0;
                    return (
                      <td
                        key={`${row.group}-${matrix.weeks[idx].weekKey}`}
                        style={{ background: `rgba(94, 106, 210, ${alpha.toFixed(2)})` }}
                        title={`${row.group}: ${Math.round(v).toLocaleString()} (volume = weight_lbs×sets×reps; bodyweight = sets×reps)`}
                      >
                        {v > 0 ? Math.round(v).toLocaleString() : '–'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hm-note">
          Volume = weight (lbs) × sets × reps per completed set; bodyweight exercises (no logged
          load) count as sets × reps. Each row&apos;s shading is scaled to that muscle group&apos;s
          own busiest week, not a global max.
        </p>
      </div>
    </section>
  );
}
