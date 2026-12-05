import { useEffect, useMemo, useState } from 'react';
import {
  computeCrossRoutineHomes,
  dayNameFromIsoDate,
  formatNumberCompact,
  fromCanonicalLbs,
  getBangkokDateInfo,
  parseRepsInput,
  typeColor,
} from '../lib/domain';
import type { LoggedExercise, WeightUnit, WorkoutSession, WorkoutTemplate } from '../types';
import { ExerciseEditSheet, type SheetRowTarget } from './ExerciseEditSheet';
import { TemplateEditorModal } from './TemplateEditorModal';
import { UnitSwitch } from './UnitSwitch';

interface RowDraft {
  key: string;
  name: string;
  group?: string;
  isCustom?: boolean;
  selected: boolean;
  lbs: number | null;
  sets: number | null;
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
  unit: WeightUnit;
  onUnitChange: (unit: WeightUnit) => void;
  latestDate: string;
  totalWorkouts: number;
  onSaveWorkouts: (incoming: Omit<WorkoutSession, 'id'>[]) => Promise<void>;
  onUpdateTemplate: (updated: WorkoutTemplate) => Promise<void>;
}

const CARDIO_TYPES = new Set(['Class', 'Running', 'Cycling']);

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

function secId(workoutType: string): string {
  return `sec-${workoutType.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

function buildInitialRows(templates: WorkoutTemplate[]): Record<string, RowDraft[]> {
  const map: Record<string, RowDraft[]> = {};
  for (const tpl of templates) {
    if (!tpl.exercises) continue;
    map[tpl.type] = tpl.exercises.map((e, idx) => ({
      key: `${tpl.type}-${idx}-${e.name}`,
      name: e.name,
      group: e.group,
      selected: false,
      lbs: e.default_weight_lbs != null && e.default_weight_lbs > 0 ? e.default_weight_lbs : null,
      sets: e.default_sets ?? null,
      reps: e.default_reps != null ? String(e.default_reps) : '',
    }));
  }
  return map;
}

function buildInitialClasses(
  templates: WorkoutTemplate[]
): Record<string, { selected: boolean; duration: string }> {
  const map: Record<string, { selected: boolean; duration: string }> = {};
  const classTpl = templates.find((t) => t.type === 'Class');
  for (const c of classTpl?.classes ?? []) {
    map[c.name] = { selected: false, duration: String(c.default_duration_minutes) };
  }
  return map;
}

export function PlanView({
  templates,
  unit,
  onUnitChange,
  latestDate,
  totalWorkouts,
  onSaveWorkouts,
  onUpdateTemplate,
}: PlanViewProps) {
  const [planTab, setPlanTab] = useState<'strength' | 'cardio'>('strength');
  const [logDate, setLogDate] = useState(() => getBangkokDateInfo().date);
  const [rowsByType, setRowsByType] = useState<Record<string, RowDraft[]>>(() =>
    buildInitialRows(templates)
  );
  const [classState, setClassState] = useState(() => buildInitialClasses(templates));
  const [runDraft, setRunDraft] = useState<RunningDraft>(EMPTY_RUN);
  const [cycleDraft, setCycleDraft] = useState<CyclingDraft>(EMPTY_CYCLE);
  const [saving, setSaving] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<WorkoutTemplate | null>(null);
  const [sheetRef, setSheetRef] = useState<{ type: string; key: string } | null>(null);

  useEffect(() => {
    setRowsByType(buildInitialRows(templates));
    setClassState(buildInitialClasses(templates));
  }, [templates]);

  const strengthTemplates = useMemo(
    () => templates.filter((t) => Array.isArray(t.exercises) && t.exercises.length > 0),
    [templates]
  );

  const cardioTemplates = useMemo(
    () => templates.filter((t) => CARDIO_TYPES.has(t.type)),
    [templates]
  );

  const crossHomes = useMemo(() => computeCrossRoutineHomes(templates), [templates]);

  // Deduplicated strength selection (shared across routines, same as origin build.py)
  const { strengthSelectedCount, cardioSelectedCount, selectedMix } = useMemo(() => {
    const seenNames = new Set<string>();
    const mixTypes: { label: string; color: string }[] = [];
    const seenTypes = new Set<string>();

    for (const tpl of strengthTemplates) {
      const rows = rowsByType[tpl.type] ?? [];
      for (const r of rows) {
        const nm = r.name.trim();
        if (!r.selected || !nm || seenNames.has(nm)) continue;
        seenNames.add(nm);
        if (!seenTypes.has(tpl.type)) {
          seenTypes.add(tpl.type);
          mixTypes.push({ label: tpl.type, color: typeColor(tpl.type) });
        }
      }
    }

    let cCount = 0;
    for (const c of Object.values(classState)) {
      if (c.selected) cCount += 1;
    }
    if (runDraft.selected) cCount += 1;
    if (cycleDraft.selected) cCount += 1;
    if (cCount > 0) {
      mixTypes.push({ label: 'Cardio', color: '#22d3ee' });
    }

    return {
      strengthSelectedCount: seenNames.size,
      cardioSelectedCount: cCount,
      selectedMix: mixTypes,
    };
  }, [strengthTemplates, rowsByType, classState, runDraft.selected, cycleDraft.selected]);

  const totalSelected = strengthSelectedCount + cardioSelectedCount;

  // Ticking or editing a named exercise syncs across every routine containing it
  const toggleRow = (type: string, key: string, forceChecked?: boolean) => {
    setRowsByType((prev) => {
      const targetRow = (prev[type] ?? []).find((r) => r.key === key);
      if (!targetRow) return prev;
      const nextChecked = forceChecked ?? !targetRow.selected;
      const sharedName = targetRow.name.trim();

      const next: Record<string, RowDraft[]> = {};
      for (const [t, rows] of Object.entries(prev)) {
        next[t] = rows.map((r) => {
          const isMatch =
            (t === type && r.key === key) || (sharedName && r.name.trim() === sharedName);
          return isMatch ? { ...r, selected: nextChecked } : r;
        });
      }
      return next;
    });
  };

  const toggleAllInSection = (type: string) => {
    const rows = rowsByType[type] ?? [];
    const allTicked = rows.length > 0 && rows.every((r) => r.selected);
    const want = !allTicked;
    const namesInSection = new Set(rows.map((r) => r.name.trim()).filter(Boolean));

    setRowsByType((prev) => {
      const next: Record<string, RowDraft[]> = {};
      for (const [t, list] of Object.entries(prev)) {
        next[t] = list.map((r) => {
          if (t === type || (r.name.trim() && namesInSection.has(r.name.trim()))) {
            return { ...r, selected: want };
          }
          return r;
        });
      }
      return next;
    });
  };

  const updateRowValues = (
    type: string,
    key: string,
    patch: Partial<Pick<RowDraft, 'name' | 'lbs' | 'sets' | 'reps'>>
  ) => {
    setRowsByType((prev) => {
      const targetRow = (prev[type] ?? []).find((r) => r.key === key);
      if (!targetRow) return prev;
      const sharedName = patch.name === undefined ? targetRow.name.trim() : '';

      const next: Record<string, RowDraft[]> = {};
      for (const [t, rows] of Object.entries(prev)) {
        next[t] = rows.map((r) => {
          const isExact = t === type && r.key === key;
          const isShared = sharedName && r.name.trim() === sharedName;
          return isExact || isShared ? { ...r, ...patch } : r;
        });
      }
      return next;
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
          lbs: null,
          sets: 3,
          reps: '15',
        },
      ],
    }));
  };

  const sheetTarget: SheetRowTarget | null = useMemo(() => {
    if (!sheetRef) return null;
    const row = (rowsByType[sheetRef.type] ?? []).find((r) => r.key === sheetRef.key);
    if (!row) return null;
    const homes = crossHomes.get(row.name.trim()) ?? [sheetRef.type];
    return {
      type: sheetRef.type,
      key: sheetRef.key,
      name: row.name,
      group: row.group,
      homes,
      lbs: row.lbs,
      sets: row.sets,
      reps: row.reps,
    };
  }, [sheetRef, rowsByType, crossHomes]);

  const handleSave = async () => {
    if (totalSelected === 0 || saving) return;
    setSaving(true);
    try {
      const day = dayNameFromIsoDate(logDate);
      const incoming: Omit<WorkoutSession, 'id'>[] = [];
      const seenNames = new Set<string>();

      // 1. Strength sessions grouped by type, deduplicated across shared routines
      for (const tpl of strengthTemplates) {
        const rows = rowsByType[tpl.type] ?? [];
        const picked: LoggedExercise[] = [];
        for (const r of rows) {
          const nm = r.name.trim();
          if (!r.selected || !nm || seenNames.has(nm)) continue;
          seenNames.add(nm);

          const ex: LoggedExercise = { name: nm, completed: true };
          if (r.lbs != null && r.lbs > 0) ex.weight_lbs = r.lbs;
          if (r.sets != null && r.sets > 0) ex.sets = r.sets;

          const parsedReps = parseRepsInput(r.reps);
          if (parsedReps.reps_by_set) {
            ex.reps_by_set = parsedReps.reps_by_set;
            ex.sets = parsedReps.setsOverride;
          } else if (parsedReps.reps) {
            ex.reps = parsedReps.reps;
          }
          picked.push(ex);
        }
        if (picked.length > 0) {
          incoming.push({ date: logDate, day, type: tpl.type, exercises: picked });
        }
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

      // 4. Cycling (independent state)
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

      // Clear selections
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

  const renderValChip = (row: RowDraft) => {
    const wText =
      row.lbs != null && row.lbs > 0
        ? `${formatNumberCompact(fromCanonicalLbs(row.lbs, unit))} ${unit}`
        : 'BW';
    const setsText = row.sets ?? '-';
    const repsText =
      row.reps
        .trim()
        .split(/[\s,/]+/)
        .filter(Boolean)
        .join('/') || '-';
    return (
      <>
        {wText} <small>·</small> {setsText}×{repsText}
      </>
    );
  };

  const jumpToSection = (workoutType: string) => {
    setPlanTab('strength');
    window.setTimeout(() => {
      const el = document.getElementById(secId(workoutType));
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 0);
  };

  return (
    <div className="plan">
      <div className="plan-head">
        <div className="plan-hd">
          <div>
            <h2>Plan</h2>
            <small>
              last session {latestDate} · {totalWorkouts} workouts
            </small>
          </div>
          <div className="plan-hd-controls">
            <input
              type="date"
              className="plan-date"
              aria-label="Session date"
              value={logDate}
              onChange={(e) => setLogDate(e.target.value)}
            />
            <UnitSwitch unit={unit} onChange={onUnitChange} />
          </div>
        </div>

        <div className="pmode" role="tablist">
          <button
            type="button"
            className={planTab === 'strength' ? 'on' : ''}
            onClick={() => setPlanTab('strength')}
          >
            Strength
            {strengthSelectedCount > 0 && <i>{strengthSelectedCount}</i>}
          </button>
          <button
            type="button"
            className={planTab === 'cardio' ? 'on' : ''}
            onClick={() => setPlanTab('cardio')}
          >
            Cardio
            {cardioSelectedCount > 0 && <i>{cardioSelectedCount}</i>}
          </button>
        </div>

        {planTab === 'strength' && (
          <div className="pchips">
            {strengthTemplates.map((tpl) => {
              const rows = rowsByType[tpl.type] ?? [];
              const ticked = rows.filter((r) => r.selected).length;
              return (
                <button
                  key={tpl.type}
                  type="button"
                  className="pchip"
                  style={{ '--c': typeColor(tpl.type) } as React.CSSProperties}
                  onClick={() => jumpToSection(tpl.type)}
                >
                  <span className="dot" />
                  {tpl.type}
                  <i className={ticked > 0 ? 'n' : ''}>{ticked > 0 ? ticked : rows.length}</i>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {planTab === 'strength' && (
        <div className="ptab on">
          {strengthTemplates.map((tpl) => {
            const rows = rowsByType[tpl.type] ?? [];
            const ticked = rows.filter((r) => r.selected).length;
            const allTicked = rows.length > 0 && ticked === rows.length;
            const color = typeColor(tpl.type);

            return (
              <section
                key={tpl.type}
                id={secId(tpl.type)}
                className="psec"
                style={{ '--c': color } as React.CSSProperties}
              >
                <div className="psh">
                  <span className="dot" />
                  <b>{tpl.type}</b>
                  {tpl.hint && <span className="tpl-hint">({tpl.hint})</span>}
                  <span className="pcnt">
                    {ticked}/{rows.length}
                  </span>
                  <button
                    type="button"
                    className="ptick"
                    onClick={() => toggleAllInSection(tpl.type)}
                  >
                    {allTicked ? 'Clear' : 'Tick all'}
                  </button>
                  <button
                    type="button"
                    className="edit-tpl-btn"
                    onClick={() => setEditingTemplate(tpl)}
                  >
                    Edit
                  </button>
                </div>

                <div className="plist">
                  {rows.map((r) => {
                    const also = (crossHomes.get(r.name.trim()) ?? []).filter(
                      (t) => t !== tpl.type
                    );
                    return (
                      <div
                        key={r.key}
                        className={`sel-row prow ${r.selected ? 'on' : ''}`}
                        onClick={() => toggleRow(tpl.type, r.key)}
                      >
                        <label className="ck" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            className="sel"
                            checked={r.selected}
                            aria-label={`Tick ${r.name || 'exercise'}`}
                            onChange={(e) => toggleRow(tpl.type, r.key, e.target.checked)}
                          />
                          <span>
                            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                              <path
                                d="M3.5 8.5l3 3 6-7"
                                fill="none"
                                stroke="#06240f"
                                strokeWidth="2.6"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </span>
                        </label>

                        <div
                          className="nm exname"
                          onClick={(e) => r.isCustom && e.stopPropagation()}
                        >
                          {r.isCustom ? (
                            <input
                              type="text"
                              placeholder="Exercise name"
                              value={r.name}
                              onChange={(e) =>
                                updateRowValues(tpl.type, r.key, { name: e.target.value })
                              }
                            />
                          ) : (
                            <>
                              <b>{r.name}</b>
                              {(r.group || also.length > 0) && (
                                <span className="nsub">
                                  {r.group ?? ''}
                                  {also.length > 0 && (
                                    <>
                                      {r.group ? ' · ' : ''}
                                      <span className="also-off">also in {also.join(', ')}</span>
                                      <em className="also-on">also ticks in {also.join(', ')}</em>
                                    </>
                                  )}
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        <button
                          type="button"
                          className="val"
                          aria-label="Edit weight, sets and reps"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSheetRef({ type: tpl.type, key: r.key });
                          }}
                        >
                          {renderValChip(r)}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="padd"
                  onClick={() => addCustomRow(tpl.type)}
                >
                  + Add exercise
                </button>
              </section>
            );
          })}
        </div>
      )}

      {planTab === 'cardio' && (
        <div className="ptab on">
          {cardioTemplates.map((tpl) => {
            const color = typeColor(tpl.type);

            if (tpl.type === 'Class') {
              return (
                <section
                  key={tpl.type}
                  className="psec"
                  style={{ '--c': color } as React.CSSProperties}
                >
                  <div className="psh">
                    <span className="dot" />
                    <b>Class</b>
                  </div>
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
                </section>
              );
            }

            if (tpl.type === 'Running') {
              return (
                <section
                  key={tpl.type}
                  className="psec"
                  style={{ '--c': color } as React.CSSProperties}
                >
                  <div className="psh">
                    <span className="dot" />
                    <b>Running</b>
                  </div>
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
                </section>
              );
            }

            if (tpl.type === 'Cycling') {
              return (
                <section
                  key={tpl.type}
                  className="psec"
                  style={{ '--c': color } as React.CSSProperties}
                >
                  <div className="psh">
                    <span className="dot" />
                    <b>Cycling</b>
                  </div>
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
                </section>
              );
            }

            return null;
          })}
        </div>
      )}

      <div style={{ height: '7.5rem' }} />

      {totalSelected > 0 && (
        <div id="savebar">
          <div id="savecount">
            <b>{totalSelected} selected</b>
            <div className="mix">
              {selectedMix.map((m) => (
                <span key={m.label}>
                  <span className="dot" style={{ '--c': m.color } as React.CSSProperties} />
                  {m.label}
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="btn primary"
            disabled={saving}
            onClick={handleSave}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}

      <ExerciseEditSheet
        target={sheetTarget}
        unit={unit}
        onUnitChange={onUnitChange}
        onChange={(patch) => {
          if (!sheetRef) return;
          updateRowValues(sheetRef.type, sheetRef.key, patch);
        }}
        onClose={(tickRow) => {
          if (tickRow && sheetRef) {
            toggleRow(sheetRef.type, sheetRef.key, true);
          }
          setSheetRef(null);
        }}
      />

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
