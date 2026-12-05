import { useState } from 'react';
import type { TemplateExercise, WorkoutTemplate } from '../types';

interface TemplateEditorModalProps {
  template: WorkoutTemplate;
  onSave: (updated: WorkoutTemplate) => void;
  onClose: () => void;
}

export function TemplateEditorModal({ template, onSave, onClose }: TemplateEditorModalProps) {
  const [exercises, setExercises] = useState<TemplateExercise[]>(() =>
    (template.exercises ?? []).map((e) => ({ ...e }))
  );

  const updateRow = (index: number, patch: Partial<TemplateExercise>) => {
    setExercises((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const removeRow = (index: number) => {
    setExercises((prev) => prev.filter((_, i) => i !== index));
  };

  const addRow = () => {
    setExercises((prev) => [
      ...prev,
      { name: '', group: '', default_weight_lbs: null, default_sets: 3, default_reps: 12 },
    ]);
  };

  const handleSave = () => {
    const cleaned = exercises
      .map((e) => ({
        name: e.name.trim(),
        ...(e.group?.trim() ? { group: e.group.trim() } : {}),
        default_weight_lbs:
          e.default_weight_lbs != null && Number.isFinite(e.default_weight_lbs) && e.default_weight_lbs > 0
            ? e.default_weight_lbs
            : null,
        default_sets: e.default_sets || null,
        default_reps: e.default_reps || null,
      }))
      .filter((e) => e.name.length > 0);

    onSave({ ...template, exercises: cleaned });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Edit Template: {template.type}</h3>
        <p className="sub">
          Add, rename, or remove exercises. Changes sync directly to <code>templates.json</code> on Google Drive.
        </p>

        {exercises.map((ex, i) => (
          <div key={i} className="tpl-edit-card">
            <div className="tpl-edit-top">
              <input
                type="text"
                placeholder="Exercise name"
                value={ex.name}
                onChange={(e) => updateRow(i, { name: e.target.value })}
              />
              <button type="button" className="btn danger" onClick={() => removeRow(i)}>
                ✕
              </button>
            </div>
            <div className="tpl-edit-bottom">
              <input
                type="text"
                placeholder="Group"
                value={ex.group ?? ''}
                onChange={(e) => updateRow(i, { group: e.target.value })}
              />
              <input
                type="number"
                step="0.5"
                placeholder="lbs"
                value={ex.default_weight_lbs ?? ''}
                onChange={(e) =>
                  updateRow(i, {
                    default_weight_lbs: e.target.value === '' ? null : parseFloat(e.target.value),
                  })
                }
              />
              <input
                type="number"
                placeholder="Sets"
                value={ex.default_sets ?? ''}
                onChange={(e) =>
                  updateRow(i, {
                    default_sets: e.target.value === '' ? null : parseInt(e.target.value, 10),
                  })
                }
              />
              <input
                type="number"
                placeholder="Reps"
                value={ex.default_reps ?? ''}
                onChange={(e) =>
                  updateRow(i, {
                    default_reps: e.target.value === '' ? null : parseInt(e.target.value, 10),
                  })
                }
              />
            </div>
          </div>
        ))}

        <button type="button" className="addrow" onClick={addRow}>
          + Add exercise to template
        </button>

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={handleSave}>
            Save Template
          </button>
        </div>
      </div>
    </div>
  );
}
