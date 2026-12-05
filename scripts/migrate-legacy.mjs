#!/usr/bin/env node
/**
 * One-time migration script: converts legacy/templates/*.json and
 * legacy/workouts/*.json into two consolidated files for Google Drive:
 *   - migration-output/templates.json
 *   - migration-output/workouts.json
 *
 * Also cleans accidental " (Group)" suffixes from exercise names saved by the
 * legacy web form when the stripped name matches a known template exercise.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const LEGACY_TEMPLATES = path.join(REPO_ROOT, 'legacy', 'templates');
const LEGACY_WORKOUTS = path.join(REPO_ROOT, 'legacy', 'workouts');
const OUT_DIR = path.join(REPO_ROOT, 'migration-output');

const TEMPLATE_ORDER = [
  'Push A',
  'Pull B',
  'Lower',
  'Busy',
  'Busy A',
  'Busy B',
  'Calf & Ankle',
  'Full body',
  'Core',
  'Mobility',
  'Hip Flexor',
  'Long Sitting',
  'Class',
  'Running',
  'Cycling',
];

const KG_TO_LBS = 2.20462262;
const roundHalf = (v) => Math.round(v * 2) / 2;

function loadTemplates() {
  const byType = new Map();
  for (const file of fs.readdirSync(LEGACY_TEMPLATES).filter((f) => f.endsWith('.json')).sort()) {
    const data = JSON.parse(fs.readFileSync(path.join(LEGACY_TEMPLATES, file), 'utf8'));
    byType.set(data.type, data);
  }
  const ordered = [];
  for (const t of TEMPLATE_ORDER) {
    if (byType.has(t)) {
      ordered.push(byType.get(t));
      byType.delete(t);
    }
  }
  for (const rest of byType.values()) {
    ordered.push(rest);
  }
  return ordered;
}

function migrateWorkouts(templates) {
  const knownExerciseNames = new Set();
  for (const t of templates) {
    for (const ex of t.exercises ?? []) {
      knownExerciseNames.add(ex.name);
    }
  }

  let cleanedCount = 0;
  const cleanedNames = new Set();
  const workouts = [];

  const files = fs
    .readdirSync(LEGACY_WORKOUTS)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .reverse();

  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(LEGACY_WORKOUTS, file), 'utf8'));
    const id = file.replace(/\.json$/, '');
    const entry = { id, ...raw };

    if (Array.isArray(entry.exercises)) {
      entry.exercises = entry.exercises.map((ex) => {
        const next = { ...ex };
        if (typeof next.name === 'string' && /\s*\([^)]+\)$/.test(next.name)) {
          const stripped = next.name.replace(/\s*\([^)]+\)$/, '').trim();
          if (knownExerciseNames.has(stripped)) {
            cleanedNames.add(`${next.name} -> ${stripped}`);
            next.name = stripped;
            cleanedCount += 1;
          }
        }
        if (next.weight_lbs == null && typeof next.weight_kg === 'number' && next.weight_kg > 0) {
          next.weight_lbs = roundHalf(next.weight_kg * KG_TO_LBS);
          delete next.weight_kg;
        }
        return next;
      });
    }

    workouts.push(entry);
  }

  // Sort newest date first, then id desc for deterministic order
  workouts.sort((a, b) => {
    const dateCmp = String(b.date ?? '').localeCompare(String(a.date ?? ''));
    if (dateCmp !== 0) return dateCmp;
    return String(b.id ?? '').localeCompare(String(a.id ?? ''));
  });

  return { workouts, cleanedCount, cleanedNames: [...cleanedNames].sort() };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const templates = loadTemplates();
  const { workouts, cleanedCount, cleanedNames } = migrateWorkouts(templates);

  const tplPath = path.join(OUT_DIR, 'templates.json');
  const wrkPath = path.join(OUT_DIR, 'workouts.json');
  fs.writeFileSync(tplPath, JSON.stringify(templates, null, 2) + '\n', 'utf8');
  fs.writeFileSync(wrkPath, JSON.stringify(workouts, null, 2) + '\n', 'utf8');

  console.log(`Templates migrated: ${templates.length} -> ${path.relative(REPO_ROOT, tplPath)}`);
  console.log(`Workouts migrated:  ${workouts.length} -> ${path.relative(REPO_ROOT, wrkPath)}`);
  console.log(`Exercise names cleaned (${cleanedCount} occurrences across ${cleanedNames.length} unique names):`);
  for (const item of cleanedNames) {
    console.log(`  - ${item}`);
  }
}

main();
