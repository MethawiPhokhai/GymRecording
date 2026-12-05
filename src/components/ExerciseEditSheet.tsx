import { useEffect } from 'react';
import { formatNumberCompact, fromCanonicalLbs, toCanonicalLbs } from '../lib/domain';
import type { WeightUnit } from '../types';
import { UnitSwitch } from './UnitSwitch';

export interface SheetRowTarget {
  type: string;
  key: string;
  name: string;
  group?: string;
  homes: string[];
  lbs: number | null;
  sets: number | null;
  reps: string;
}

interface ExerciseEditSheetProps {
  target: SheetRowTarget | null;
  unit: WeightUnit;
  onUnitChange: (unit: WeightUnit) => void;
  onChange: (patch: { lbs?: number | null; sets?: number | null; reps?: string }) => void;
  onClose: (tickRow: boolean) => void;
}

export function ExerciseEditSheet({
  target,
  unit,
  onUnitChange,
  onChange,
  onClose,
}: ExerciseEditSheetProps) {
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target) return null;

  const shownWeight =
    target.lbs != null && target.lbs > 0 ? fromCanonicalLbs(target.lbs, unit) : null;
  const stepW = unit === 'kg' ? 2.5 : 5;
  const quickW = unit === 'kg' ? [1, 2.5, 5] : [2.5, 5, 10];

  const adjustWeight = (delta: number) => {
    const next = (shownWeight ?? 0) + delta;
    if (next <= 0) {
      onChange({ lbs: null });
    } else {
      const rounded = Math.round(next * 100) / 100;
      onChange({ lbs: toCanonicalLbs(rounded, unit) });
    }
  };

  const handleWeightInput = (raw: string) => {
    if (raw.trim() === '') {
      onChange({ lbs: null });
      return;
    }
    const v = parseFloat(raw);
    if (Number.isFinite(v) && v > 0) {
      onChange({ lbs: toCanonicalLbs(v, unit) });
    }
  };

  const adjustSets = (delta: number) => {
    const cur = target.sets ?? 3;
    onChange({ sets: Math.max(1, cur + delta) });
  };

  const adjustReps = (delta: number) => {
    const vals = target.reps
      .trim()
      .split(/[\s,/]+/)
      .map((s) => parseInt(s, 10))
      .filter((n) => Number.isFinite(n) && n > 0);
    const list = vals.length > 0 ? vals : [12];
    const next = list.map((x) => Math.max(1, x + delta)).join(' ');
    onChange({ reps: next });
  };

  const subText = [target.group, target.homes.length ? `in ${target.homes.join(', ')}` : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <div id="pdim" className="show" onClick={() => onClose(false)} />
      <div id="psheet" className="show" role="dialog" aria-modal="true" aria-labelledby="sh-title">
        <div className="grab" />
        <h3 id="sh-title">{target.name || 'New exercise'}</h3>
        <p id="sh-sub">{subText}</p>

        <div className="st">
          <span>Weight ({unit})</span>
          <div className="stc">
            <button
              type="button"
              className="sbtn"
              aria-label="Less weight"
              onClick={() => adjustWeight(-stepW)}
            >
              −
            </button>
            <input
              type="number"
              className="sv-input"
              step="0.5"
              inputMode="decimal"
              placeholder="BW"
              value={shownWeight != null ? formatNumberCompact(shownWeight) : ''}
              onChange={(e) => handleWeightInput(e.target.value)}
            />
            <button
              type="button"
              className="sbtn"
              aria-label="More weight"
              onClick={() => adjustWeight(stepW)}
            >
              +
            </button>
          </div>
        </div>

        <div className="quick">
          {quickW.map((q) => (
            <button key={q} type="button" onClick={() => adjustWeight(q)}>
              +{q}
            </button>
          ))}
          <button type="button" onClick={() => onChange({ lbs: null })}>
            BW
          </button>
        </div>

        <div className="st">
          <span>Sets</span>
          <div className="stc">
            <button
              type="button"
              className="sbtn"
              aria-label="Fewer sets"
              onClick={() => adjustSets(-1)}
            >
              −
            </button>
            <div className="sv">{target.sets ?? '-'}</div>
            <button
              type="button"
              className="sbtn"
              aria-label="More sets"
              onClick={() => adjustSets(1)}
            >
              +
            </button>
          </div>
        </div>

        <div className="st">
          <span>Reps</span>
          <div className="stc">
            <button
              type="button"
              className="sbtn"
              aria-label="Fewer reps"
              onClick={() => adjustReps(-1)}
            >
              −
            </button>
            <input
              type="text"
              className="sv-input sv-reps"
              placeholder="12 10 10 8"
              value={target.reps}
              onChange={(e) => onChange({ reps: e.target.value })}
            />
            <button
              type="button"
              className="sbtn"
              aria-label="More reps"
              onClick={() => adjustReps(1)}
            >
              +
            </button>
          </div>
        </div>

        <div className="st sh-unit">
          <span>Unit</span>
          <UnitSwitch unit={unit} onChange={onUnitChange} />
        </div>

        <button type="button" className="pbtn" onClick={() => onClose(true)}>
          Done
        </button>
      </div>
    </>
  );
}
