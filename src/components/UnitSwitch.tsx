import type { WeightUnit } from '../types';

interface UnitSwitchProps {
  unit: WeightUnit;
  onChange: (unit: WeightUnit) => void;
}

export function UnitSwitch({ unit, onChange }: UnitSwitchProps) {
  return (
    <div className="unit-switch" role="group" aria-label="Weight unit">
      <button
        type="button"
        className={`w-tgl ${unit === 'lbs' ? 'on' : ''}`}
        onClick={() => onChange('lbs')}
      >
        lbs
      </button>
      <button
        type="button"
        className={`w-tgl ${unit === 'kg' ? 'on' : ''}`}
        onClick={() => onChange('kg')}
      >
        kg
      </button>
    </div>
  );
}
