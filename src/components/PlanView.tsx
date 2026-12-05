import { useEffect, useMemo, useState } from 'react';
import {
  dayNameFromIsoDate,
  getBangkokDateInfo,
  kgToLbs,
  lbsToKg,
  parseRepsInput,
  typeColor,
} from '../lib/domain';
import type { LoggedExercise, WorkoutSession, WorkoutTemplate } from '../types';
import { TemplateEditorModal } from './TemplateEditorModal';

interface RowDraft {
  key: string;
  name: string;
  group?: string;
  isCustom?: boolean;
  selected: boolean;
  lbs: string;
  kg: string;
  sets: string;
  reps: string;
}

interface RunningDraft {
  selected: boolean;
  duration: string;
  distance: string;
  pace: string;
  hr: string;
  calories: string;
  note: string;
}

interface CyclingDraft {
  selected: boolean;
  duration: string;
  hr: string;
  calories: string;
  note: string;
}

interface PlanViewProps {
  templates: WorkoutTemplate[];
  onSaveWorkouts: (incoming: Omit<WorkoutSession, 'id'>[]) => Promise<void>;
  onUpdateTemplate: (updated: WorkoutTemplate) => Promise<void>;
}

const EMPTY_RUN: RunningDraft = {
  selected: false,
  duration: '',
  distance: '',
  pace: '',
  hr: '',
  calories: '',
  note: '',
};

const EMPTY_CYCLE: CyclingDraft = {
  selected: false,
  duration: '',
  hr: '',
  calories: '',
  note: '',
};

function buildInitialRows(templates: WorkoutTemplate[]): Record<string, RowDraft[]> {
  const map: Record<string, RowDraft[]> = {};
  for (const tpl of templates) {
    if (!tpl.exercises) continue;
    map[tpl.type] = tpl.exercises.map((e, idx) => {
      const num = e.default_weight_lbs;
      return {
        key: `${tpl.type}-${idx}-${e.name}`,
        name: e.name,
        group: e.group,
        selected: false,
        lbs: num != null && num > 0 ? String(num) : '',
        kg: num != null && num > 0 ? String(lbsToKg(num)) : '',
        sets: e.default_sets != null ? String(e.default_sets) : '',
        reps: e.default_reps != null ? String(e.default_reps) : '',
      };
    });
  }
  return map;
}

function buildInitialClasses(templates: WorkoutTemplate[]): Record<string, { selected: boolean; duration: string }> {
  const map: Record<string, { selected: boolean; duration: string }> = {};
  const classTpl = templates.find((t) => t.type === 'Class');
  for (const c of classTpl?.classes ?? []) {
    map[c.name] = { selected: false, duration: String(c.default_duration_minutes) };
  }
  return map;
}

export function PlanView({ templates, onSaveWorkouts, onUpdateTemplate }: PlanViewProps) {
  const [logDate, setLogDate] = useState(() => getBangkokDateInfo().date);
  const [rowsByType, setRowsByType] = useState<Record<string, RowDraft[]>>(() =>
    buildInitialRows(templates)
  );
  const [classState, setClassState] = useState(() => buildInitialClasses(templates));
  const [runDraft, setRunDraft] = useState<RunningDraft>(EMPTY_RUN);
  const [cycleDraft, setCycleDraft] = useState<CyclingDraft>(EMPTY_CYCLE);
  const [saving, setSaving] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<WorkoutTemplate | null>(null);

  // Refresh default weights/rows when templates update from sync or template editor
  useEffect(() => {
    setRowsByType(buildInitialRows(templates));
    setClassState(buildInitialClasses(templates));
  }, [templates]);

  const selectedCount = useMemo(() => {
    let n = 0;
    for (const rows of Object.values(rowsByType)) {
      for (const r of rows) {
        if (r.selected && r.name.trim()) n += 1;
      }
    }
    for (const c of Object.values(classState)) {
      if (c.selected) n += 1;
    }
    if (runDraft.selected) n += 1;
    if (cycleDraft.selected) n += 1;
    return n;
  }, [rowsByType, classState, runDraft.selected, cycleDraft.selected]);

  const updateRow = (type: string, key: string, patch: Partial<RowDraft>) => {
    setRowsByType((prev) => ({
      ...prev,
      [type]: (prev[type] ?? []).map((r) => (r.key === key ? { ...r, ...patch } : r)),
    }));
  };

  const handleLbsChange = (type: string, key: string, raw: string) => {
    const v = parseFloat(raw);
    updateRow(type, key, {
      lbs: raw,
      kg: Number.isFinite(v) ? String(lbsToKg(v)) : '',
    });
  };

  const handleKgChange = (type: string, key: string, raw: string) => {
    const v = parseFloat(raw);
    updateRow(type, key, {
      kg: raw,
      lbs: Number.isFinite(v) ? String(kgToLbs(v)) : '',
    });
  };

  const addCustomRow = (type: string) => {
    const key = `${type}-custom-${Date.now()}`;
    setRowsByType((prev) => ({
      ...prev,
      [type]: [
        ...(prev[type] ?? []),
        {
          key,
          name: '',
          isCustom: true,
          selected: true,
          lbs: '',
          kg: '',
          sets: '3',
          reps: '15',
        },
      ],
    }));
  };

  const handleSave = async () => {
    if (selectedCount === 0 || saving) return;
    setSaving(true);
    try {
      const day = dayNameFromIsoDate(logDate);
      const incoming: Omit<WorkoutSession, 'id'>[] = [];

      // 1. Strength sessions grouped by type — exercise name NEVER includes (Group)
      for (const [type, rows] of Object.entries(rowsByType)) {
        const picked = rows.filter((r) => r.selected && r.name.trim());
        if (picked.length === 0) continue;

        const exercises: LoggedExercise[] = picked.map((r) => {
          const ex: LoggedExercise = {
            name: r.name.trim(),
            completed: true,
          };
          const w = parseFloat(r.lbs);
          if (Number.isFinite(w) && w > 0) ex.weight_lbs = w;
          const setsNum = parseInt(r.sets, 10);
          if (Number.isFinite(setsNum) && setsNum > 0) ex.sets = setsNum;

          const parsedReps = parseRepsInput(r.reps);
          if (parsedReps.reps_by_set) {
            ex.reps_by_set = parsedReps.reps_by_set;
            ex.sets = parsedReps.setsOverride;
          } else if (parsedReps.reps) {
            ex.reps = parsedReps.reps;
          }
          return ex;
        });

        incoming.push({ date: logDate, day, type, exercises });
      }

      // 2. Classes
      for (const [name, c] of Object.entries(classState)) {
        if (!c.selected) continue;
        const dur = parseInt(c.duration, 10);
        incoming.push({
          date: logDate,
          day,
          type: 'Class',
          name,
          duration_minutes: Number.isFinite(dur) && dur > 0 ? dur : null,
        });
      }

      // 3. Running (independent state)
      if (runDraft.selected) {
        const runSession: Omit<WorkoutSession, 'id'> = {
          date: logDate,
          day,
          type: 'Running',
        };
        const dur = parseFloat(runDraft.duration);
        if (Number.isFinite(dur) && dur > 0) runSession.duration_minutes = dur;
        const dist = parseFloat(runDraft.distance);
        if (Number.isFinite(dist) && dist > 0) runSession.distance_km = dist;
        if (runDraft.pace.trim()) {
          const p = runDraft.pace.trim();
          runSession.pace = p.includes('min/km') ? p : `${p} min/km`;
        }
        const hr = parseInt(runDraft.hr, 10);
        if (Number.isFinite(hr) && hr > 0) runSession.avg_heart_rate_bpm = hr;
        const cal = parseInt(runDraft.calories, 10);
        if (Number.isFinite(cal) && cal > 0) runSession.calories = cal;
        if (runDraft.note.trim()) runSession.note = runDraft.note.trim();
        incoming.push(runSession);
      }

      // 4. Cycling (independent state — fixes legacy .sel-run bug!)
      if (cycleDraft.selected) {
        const cycleSession: Omit<WorkoutSession, 'id'> = {
          date: logDate,
          day,
          type: 'Cycling',
        };
        const dur = parseFloat(cycleDraft.duration);
        if (Number.isFinite(dur) && dur > 0) cycleSession.duration_minutes = dur;
        const hr = parseInt(cycleDraft.hr, 10);
        if (Number.isFinite(hr) && hr > 0) cycleSession.avg_heart_rate_bpm = hr;
        const cal = parseInt(cycleDraft.calories, 10);
        if (Number.isFinite(cal) && cal > 0) cycleSession.calories = cal;
        if (cycleDraft.note.trim()) cycleSession.note = cycleDraft.note.trim();
        incoming.push(cycleSession);
      }

      await onSaveWorkouts(incoming);

      // Reset selections
      setRowsByType((prev) => {
        const next: Record<string, RowDraft[]> = {};
        for (const [k, rows] of Object.entries(prev)) {
          next[k] = rows
            .filter((r) => !r.isCustom)
            .map((r) => ({ ...r, selected: false }));
        }
        return next;
      });
      setClassState((prev) => {
        const next: Record<string, { selected: boolean; duration: string }> = {};
        for (const [k, v] of Object.entries(prev)) {
          next[k] = { ...v, selected: false };
        }
        return next;
      });
      setRunDraft(EMPTY_RUN);
      setCycleDraft(EMPTY_CYCLE);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="section-title">Select exercises to log</div>
      <div className="plan-toolbar">
        <span style={{ color: 'var(--mut)', fontSize: 12.5 }}>
          Tick the exercises you did — saves instantly &amp; syncs to Google Drive.
        </span>
        <label>
          Session date:
          <input
            type="date"
            value={logDate}
            onChange={(e) => setLogDate(e.target.value)}
          />
        </label>
      </div>

      {templates.map((tpl) => {
        const color = typeColor(tpl.type);
        const badge = (
          <span
            className="badge"
            style={{
              background: `${color}22`,
              color,
              borderColor: `${color}44`,
            }}
          >
            {tpl.type}
          </span>
        );

        if (tpl.type === 'Class') {
          return (
            <div key={tpl.type} className="tpl-section">
              <div className="tpl-head">{badge}</div>
              <div className="chip-row">
                {(tpl.classes ?? []).map((c) => {
                  const st = classState[c.name] ?? {
                    selected: false,
                    duration: String(c.default_duration_minutes),
                  };
                  return (
                    <div
                      key={c.name}
                      className={`chip ${st.selected ? 'selected' : ''}`}
                      onClick={() =>
                        setClassState((prev) => ({
                          ...prev,
                          [c.name]: { ...st, selected: !st.selected },
                        }))
                      }
                    >
                      <span>{c.name}</span>
                      <small onClick={(e) => e.stopPropagation()}>
                        ·{' '}
                        <input
                          type="number"
                          className="dur"
                          value={st.duration}
                          onChange={(e) =>
                            setClassState((prev) => ({
                              ...prev,
                              [c.name]: { ...st, duration: e.target.value },
                            }))
                          }
                        />{' '}
                        min
                      </small>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        }

        if (tpl.type === 'Running') {
          return (
            <div key={tpl.type} className="tpl-section">
              <div className="tpl-head">{badge}</div>
              <label className="run-toggle">
                <input
                  type="checkbox"
                  className="sel-run"
                  checked={runDraft.selected}
                  onChange={(e) => setRunDraft((d) => ({ ...d, selected: e.target.checked }))}
                />
                Log a run
              </label>
              <div className="run-grid">
                <label className="run-cell">
                  Duration (min)
                  <input
                    type="number"
                    step="0.1"
                    placeholder="-"
                    value={runDraft.duration}
                    onChange={(e) => setRunDraft((d) => ({ ...d, duration: e.target.value }))}
                  />
                </label>
                <label className="run-cell">
                  Distance (km)
                  <input
                    type="number"
                    step="0.01"
                    placeholder="-"
                    value={runDraft.distance}
                    onChange={(e) => setRunDraft((d) => ({ ...d, distance: e.target.value }))}
                  />
                </label>
                <label className="run-cell">
                  Pace (min/km)
                  <input
                    type="text"
                    placeholder="7:04"
                    value={runDraft.pace}
                    onChange={(e) => setRunDraft((d) => ({ ...d, pace: e.target.value }))}
                  />
                </label>
                <label className="run-cell">
                  Avg HR (bpm)
                  <input
                    type="number"
                    placeholder="-"
                    value={runDraft.hr}
                    onChange={(e) => setRunDraft((d) => ({ ...d, hr: e.target.value }))}
                  />
                </label>
                <label className="run-cell">
                  Calories (kcal)
                  <input
                    type="number"
                    placeholder="-"
                    value={runDraft.calories}
                    onChange={(e) => setRunDraft((d) => ({ ...d, calories: e.target.value }))}
                  />
                </label>
                <label className="run-cell run-note">
                  Note
                  <input
                    type="text"
                    placeholder="Zone 2 / location"
                    value={runDraft.note}
                    onChange={(e) => setRunDraft((d) => ({ ...d, note: e.target.value }))}
                  />
                </label>
              </div>
            </div>
          );
        }

        if (tpl.type === 'Cycling') {
          return (
            <div key={tpl.type} className="tpl-section">
              <div className="tpl-head">{badge}</div>
              <label className="run-toggle">
                <input
                  type="checkbox"
                  className="sel-run"
                  checked={cycleDraft.selected}
                  onChange={(e) => setCycleDraft((d) => ({ ...d, selected: e.target.checked }))}
                />
                Log cycling
              </label>
              <div className="run-grid">
                <label className="run-cell">
                  Duration (min)
                  <input
                    type="number"
                    step="0.1"
                    placeholder="-"
                    value={cycleDraft.duration}
                    onChange={(e) => setCycleDraft((d) => ({ ...d, duration: e.target.value }))}
                  />
                </label>
                <label className="run-cell">
                  Avg HR (bpm)
                  <input
                    type="number"
                    placeholder="-"
                    value={cycleDraft.hr}
                    onChange={(e) => setCycleDraft((d) => ({ ...d, hr: e.target.value }))}
                  />
                </label>
                <label className="run-cell">
                  Calories (kcal)
                  <input
                    type="number"
                    placeholder="-"
                    value={cycleDraft.calories}
                    onChange={(e) => setCycleDraft((d) => ({ ...d, calories: e.target.value }))}
                  />
                </label>
                <label className="run-cell run-note">
                  Note
                  <input
                    type="text"
                    placeholder="Zone 2 / recovery"
                    value={cycleDraft.note}
                    onChange={(e) => setCycleDraft((d) => ({ ...d, note: e.target.value }))}
                  />
                </label>
              </div>
            </div>
          );
        }

        const rows = rowsByType[tpl.type] ?? [];
        if (rows.length === 0 && !tpl.exercises) return null;

        return (
          <div key={tpl.type} className="tpl-section">
            <div className="tpl-head">
              {badge}
              <span className="count">{rows.length} exercises</span>
              <button
                type="button"
                className="edit-tpl-btn"
                onClick={() => setEditingTemplate(tpl)}
              >
                Edit template
              </button>
            </div>
            <div className="card" style={{ marginTop: 6 }}>
              <div className="tbl-wrap">
                <table className="plan-table">
                  <thead>
                    <tr>
                      <th />
                      <th>Exercise</th>
                      <th>Weight</th>
                      <th>Sets×Reps</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr
                        key={r.key}
                        className={`sel-row ${r.selected ? 'is-selected' : ''}`}
                        onClick={() => updateRow(tpl.type, r.key, { selected: !r.selected })}
                      >
                        <td className="selcell" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            className="sel"
                            checked={r.selected}
                            onChange={(e) =>
                              updateRow(tpl.type, r.key, { selected: e.target.checked })
                            }
                          />
                        </td>
                        <td className="exname" onClick={(e) => r.isCustom && e.stopPropagation()}>
                          {r.isCustom ? (
                            <input
                              type="text"
                              placeholder="Exercise name"
                              value={r.name}
                              onChange={(e) => updateRow(tpl.type, r.key, { name: e.target.value })}
                            />
                          ) : (
                            <>
                              {r.name}
                              {r.group ? <span className="grp">({r.group})</span> : null}
                            </>
                          )}
                        </td>
                        <td className="wcell" onClick={(e) => e.stopPropagation()}>
                          <div className="w-group">
                            <span className="w-pair">
                              <input
                                type="number"
                                className="w-num"
                                step="0.5"
                                inputMode="decimal"
                                placeholder="-"
                                value={r.lbs}
                                onChange={(e) => handleLbsChange(tpl.type, r.key, e.target.value)}
                              />
                              <span className="w-unit">lbs</span>
                            </span>
                            <span className="w-pair">
                              <input
                                type="number"
                                className="w-kg"
                                step="0.5"
                                inputMode="decimal"
                                placeholder="-"
                                value={r.kg}
                                onChange={(e) => handleKgChange(tpl.type, r.key, e.target.value)}
                              />
                              <span className="w-unit w-unit2">kg</span>
                            </span>
                          </div>
                        </td>
                        <td className="srcell" onClick={(e) => e.stopPropagation()}>
                          <div className="sr-group">
                            <input
                              type="number"
                              className="sr-sets"
                              inputMode="numeric"
                              value={r.sets}
                              onChange={(e) => updateRow(tpl.type, r.key, { sets: e.target.value })}
                            />
                            <span className="sr-x">×</span>
                            <input
                              type="text"
                              className="sr-reps"
                              placeholder="12 10 10 8"
                              value={r.reps}
                              onChange={(e) => updateRow(tpl.type, r.key, { reps: e.target.value })}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <button type="button" className="addrow" onClick={() => addCustomRow(tpl.type)}>
              + Add exercise
            </button>
          </div>
        );
      })}

      <div style={{ height: '7rem' }} />

      {selectedCount > 0 && (
        <div id="savebar">
          <span id="savecount">{selectedCount} selected</span>
          <button
            type="button"
            className="btn primary"
            disabled={saving}
            onClick={handleSave}
          >
            {saving ? 'Saving…' : 'Save to Log'}
          </button>
        </div>
      )}

      {editingTemplate && (
        <TemplateEditorModal
          template={editingTemplate}
          onClose={() => setEditingTemplate(null)}
          onSave={async (updated) => {
            await onUpdateTemplate(updated);
            setEditingTemplate(null);
          }}
        />
      )}
    </div>
  );
}
