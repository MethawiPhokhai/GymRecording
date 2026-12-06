import { formatSetsReps, formatWeightInUnit, typeColor } from '../lib/domain';
import type { WeightUnit, WorkoutSession } from '../types';

function Badge({ label }: { label: string }) {
  const color = typeColor(label);
  return (
    <span
      className="badge"
      style={{
        background: `${color}22`,
        color,
        borderColor: `${color}44`,
      }}
    >
      {label}
    </span>
  );
}

export function WorkoutCard({ entry, unit }: { entry: WorkoutSession; unit: WeightUnit }) {
  if (
    entry.type === 'Running' ||
    entry.type === 'Cycling' ||
    entry.type === 'Swimming' ||
    entry.type === 'Hiking'
  ) {
    const parts: string[] = [];
    if (entry.duration_minutes) {
      const totalMin = Math.round(entry.duration_minutes);
      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      parts.push(h ? `${h}h ${m}min` : `${m} min`);
    }
    if (entry.distance_km) {
      parts.push(
        entry.type === 'Swimming' && entry.distance_km < 1
          ? `${Math.round(entry.distance_km * 1000)} m`
          : `${entry.distance_km} km`
      );
    }
    if (entry.pace) parts.push(`pace ${entry.pace}`);
    const summaryStr = parts.join(' · ');
    const detailParts = [...parts];
    if (entry.note) detailParts.push(entry.note);

    const extra: string[] = [];
    if (entry.avg_heart_rate_bpm) extra.push(`❤ ${entry.avg_heart_rate_bpm} bpm`);
    if (entry.calories) extra.push(`🔥 ${entry.calories} kcal`);

    return (
      <details className="card">
        <summary>
          <span className="date">{entry.date}</span>
          <span className="day">{entry.day}</span>
          <Badge label={entry.type} />
          <span className="count">{summaryStr}</span>
        </summary>
        <div className="class-detail">
          <span className="class-name">{detailParts.join(' · ') || entry.type}</span>
          {extra.length > 0 && <span className="class-extra">{extra.join(' · ')}</span>}
        </div>
      </details>
    );
  }

  if (entry.type === 'Class') {
    const className = entry.name || 'Class';
    return (
      <details className="card">
        <summary>
          <span className="date">{entry.date}</span>
          <span className="day">{entry.day}</span>
          <Badge label="Class" />
          <span className="count">{className}</span>
        </summary>
        <div className="class-detail">
          <span className="class-name">
            {className}
            {entry.duration_minutes ? ` · ${entry.duration_minutes} minutes` : ''}
          </span>
        </div>
      </details>
    );
  }

  const exercises = entry.exercises ?? [];
  return (
    <details className="card">
      <summary>
        <span className="date">{entry.date}</span>
        <span className="day">{entry.day}</span>
        <Badge label={entry.type} />
        <span className="count">{exercises.length} exercises</span>
      </summary>
      <div className="tbl-wrap">
        <table>
          <thead>
            <tr>
              <th>Exercise</th>
              <th>Weight</th>
              <th>Sets×Reps</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {exercises.map((e, i) => (
              <tr key={`${e.name}-${i}`}>
                <td>
                  {e.name}
                  {e.group ? <span className="grp">({e.group})</span> : null}
                </td>
                <td>{formatWeightInUnit(e.weight_lbs, unit, '-')}</td>
                <td>
                  {e.reps_by_set && e.reps_by_set.length > 0 ? (
                    <>
                      {e.reps_by_set.length}× <span className="rbs">{e.reps_by_set.join('/')}</span>
                    </>
                  ) : (
                    formatSetsReps(e.sets, e.reps)
                  )}
                </td>
                <td className="note">{e.note ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
