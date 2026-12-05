import type {
  ExerciseProgress,
  LoggedExercise,
  ProgressPoint,
  SummaryStats,
  TrendClass,
  WorkoutSession,
  WorkoutTemplate,
} from '../types';

export const TEMPLATE_ORDER = [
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

export const STRENGTH_TYPES = new Set([
  'Upper',
  'Push A',
  'Pull B',
  'Lower',
  'Lower A',
  'Lower B',
  'Busy',
  'Busy A',
  'Busy B',
  'Calf & Ankle',
  'Full body',
  'Core',
  'Mobility',
  'Hip Flexor',
  'Long Sitting',
]);

export const TYPE_COLORS: Record<string, string> = {
  Upper: '#4f8ef7',
  'Push A': '#4f8ef7',
  'Pull B': '#7bb0ff',
  Lower: '#f7934f',
  'Lower A': '#f7934f',
  'Lower B': '#ffab5c',
  Busy: '#1f8a8a',
  'Busy A': '#2fa3a3',
  'Busy B': '#6fc9c9',
  'Calf & Ankle': '#ffc46b',
  'Full body': '#e3c04f',
  Core: '#f75f8f',
  Mobility: '#4fd8f7',
  Class: '#a04ff7',
  Running: '#4ff7a0',
  Cycling: '#33c3f0',
  'Hip Flexor': '#e39d4f',
  'Long Sitting': '#8f7dff',
};

export const TYPE_DEFAULT_COLOR = '#888888';

export const LBS_TO_KG = 0.45359237;
export const KG_TO_LBS = 2.20462262;

export function roundHalf(v: number): number {
  return Math.round(v * 2) / 2;
}

export function lbsToKg(lbs: number): number {
  return roundHalf(lbs * LBS_TO_KG);
}

export function kgToLbs(kg: number): number {
  return roundHalf(kg * KG_TO_LBS);
}

export function typeColor(workoutType: string): string {
  return TYPE_COLORS[workoutType] ?? TYPE_DEFAULT_COLOR;
}

export function isStrengthType(workoutType: string): boolean {
  return STRENGTH_TYPES.has(workoutType);
}

export function normWeightLbs(ex: Pick<LoggedExercise, 'weight_lbs' | 'weight_kg'>): number | null {
  if (ex.weight_lbs != null && ex.weight_lbs > 0) {
    return Number(ex.weight_lbs);
  }
  if (ex.weight_kg != null && ex.weight_kg > 0) {
    return kgToLbs(Number(ex.weight_kg));
  }
  return null;
}

export function displayWeight(ex: Pick<LoggedExercise, 'weight_lbs' | 'weight_kg'>): string {
  const v = normWeightLbs(ex);
  return v == null ? 'BW' : `${v} lbs`;
}

export function parseRepsInput(raw: string): {
  reps?: number;
  reps_by_set?: number[];
  setsOverride?: number;
} {
  const trimmed = raw.trim();
  if (!trimmed) return {};
  const vals = trimmed
    .split(/[\s,/]+/)
    .map((s) => Number.parseInt(s, 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (vals.length > 1) {
    return { reps_by_set: vals, setsOverride: vals.length };
  }
  if (vals.length === 1) {
    return { reps: vals[0] };
  }
  return {};
}

export function formatSetsReps(
  sets?: number | null,
  reps?: number | null,
  repsBySet?: number[] | null
): string {
  if (repsBySet && repsBySet.length > 0) {
    return `${repsBySet.length}× ${repsBySet.join('/')}`;
  }
  if (sets && reps) {
    return `${sets}×${reps}`;
  }
  return '-';
}

export function getBangkokDateInfo(dateObj: Date = new Date()): { date: string; day: string } {
  const date = dateObj.toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const day = dateObj.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'Asia/Bangkok' });
  return { date, day };
}

export function dayNameFromIsoDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return '-';
  const utc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return utc.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
}

/**
 * Returns a copy of templates with `default_weight_lbs` updated to the MOST RECENT
 * logged weight per exercise name (deliberately not all-time max, so deloads stick).
 */
export function applyLatestDefaults(
  templates: WorkoutTemplate[],
  workouts: WorkoutSession[]
): WorkoutTemplate[] {
  const latest = new Map<string, number>();
  const chronological = [...workouts].sort((a, b) => a.date.localeCompare(b.date));
  for (const entry of chronological) {
    for (const ex of entry.exercises ?? []) {
      if (ex.completed === false) continue;
      const w = normWeightLbs(ex);
      if (w != null) {
        latest.set(ex.name, w);
      }
    }
  }

  return templates.map((tpl) => {
    if (!tpl.exercises) return tpl;
    return {
      ...tpl,
      exercises: tpl.exercises.map((ex) => {
        const w = latest.get(ex.name);
        return w != null ? { ...ex, default_weight_lbs: roundHalf(w) } : ex;
      }),
    };
  });
}

export function orderTemplates(templates: WorkoutTemplate[]): WorkoutTemplate[] {
  const rank = new Map(TEMPLATE_ORDER.map((t, i) => [t, i]));
  return [...templates].sort((a, b) => {
    const ra = rank.has(a.type) ? rank.get(a.type)! : 999;
    const rb = rank.has(b.type) ? rank.get(b.type)! : 999;
    if (ra !== rb) return ra - rb;
    return a.type.localeCompare(b.type);
  });
}

export function resolveSession(
  entry: WorkoutSession,
  templates: WorkoutTemplate[]
): WorkoutSession {
  const tpl = templates.find((t) => t.type === entry.type);

  if (entry.type === 'Class') {
    let duration = entry.duration_minutes ?? null;
    if (!duration && tpl?.classes) {
      const found = tpl.classes.find((c) => c.name === entry.name);
      duration = found?.default_duration_minutes ?? null;
    }
    return { ...entry, duration_minutes: duration };
  }

  if (entry.type === 'Running' || entry.type === 'Cycling') {
    return entry;
  }

  const pool = new Map((tpl?.exercises ?? []).map((e) => [e.name, e]));
  const completed = (entry.exercises ?? []).filter((e) => e.completed);
  const merged: LoggedExercise[] = completed.map((ex) => {
    const base = pool.get(ex.name);
    const weight_lbs = normWeightLbs(ex) ?? base?.default_weight_lbs ?? null;
    return {
      name: ex.name,
      group: ex.group ?? base?.group ?? '',
      weight_lbs,
      sets: ex.sets ?? base?.default_sets ?? null,
      reps: ex.reps ?? base?.default_reps ?? null,
      reps_by_set: ex.reps_by_set ?? null,
      completed: true,
      note: ex.note ?? '',
    };
  });

  return { ...entry, exercises: merged };
}

function repsFromNote(note?: string): number[] | null {
  if (!note) return null;
  const vals = note
    .trim()
    .split(/[\s,/]+/)
    .map((s) => Number.parseInt(s, 10))
    .filter((n) => Number.isFinite(n));
  return vals.length >= 2 ? vals : null;
}

export function pointFromExercise(date: string, ex: LoggedExercise): ProgressPoint | null {
  const w = normWeightLbs(ex);
  let sets = ex.sets ?? null;
  let reps = ex.reps ?? null;
  const repsBySet = ex.reps_by_set ?? repsFromNote(ex.note);
  let work: number | null = null;

  if (repsBySet && repsBySet.length > 0) {
    sets = repsBySet.length;
    reps = repsBySet.reduce((acc, n) => acc + n, 0);
    work = reps;
  } else if (sets && reps) {
    work = sets * reps;
  }

  if (w == null && work == null) return null;

  let volume: number | null = null;
  if (w != null && work != null) {
    volume = w * work;
  } else if (work != null) {
    volume = work;
  }

  return {
    date,
    weight: displayWeight(ex),
    w,
    sets,
    reps,
    reps_by_set: repsBySet ?? null,
    work,
    volume,
  };
}

function cmp(a: number | null, b: number | null): number {
  if (a == null || b == null) return 0;
  return a > b ? 1 : a < b ? -1 : 0;
}

export function trendVsPrev(
  prev: ProgressPoint | null,
  cur: ProgressPoint
): { cls: TrendClass; label: string } {
  if (!prev) return { cls: 'new', label: '● new' };

  let d = 0;
  if (prev.w != null && cur.w != null) {
    d = cmp(cur.w, prev.w);
    if (d !== 0) {
      const diff = roundHalf(cur.w - prev.w);
      const sign = diff > 0 ? '+' : '';
      return d > 0
        ? { cls: 'up', label: `▲ ${sign}${diff} lbs` }
        : { cls: 'down', label: `▼ ${diff} lbs` };
    }
    d = cmp(cur.work, prev.work);
  } else if (prev.w == null && cur.w != null) {
    return { cls: 'up', label: '▲ +weight' };
  } else if (prev.w != null && cur.w == null) {
    return { cls: 'down', label: '▼ −weight' };
  } else {
    d = cmp(cur.work, prev.work);
  }

  let pct: number | null = null;
  if (prev.volume && cur.volume != null) {
    pct = Math.round(((cur.volume - prev.volume) / prev.volume) * 100);
  }
  if (d > 0) {
    return { cls: 'up', label: pct != null ? `▲ +${pct}%` : '▲ up' };
  }
  if (d < 0) {
    return { cls: 'down', label: pct != null ? `▼ ${pct}%` : '▼ down' };
  }
  return { cls: 'flat', label: '— same' };
}

export function collectProgress(
  workouts: WorkoutSession[],
  templates: WorkoutTemplate[]
): ExerciseProgress[] {
  const nameToType = new Map<string, string>();
  for (const tpl of orderTemplates(templates)) {
    for (const ex of tpl.exercises ?? []) {
      if (!nameToType.has(ex.name)) {
        nameToType.set(ex.name, tpl.type);
      }
    }
  }

  const byName = new Map<string, ExerciseProgress>();
  const chronological = [...workouts].sort((a, b) => a.date.localeCompare(b.date));

  for (const entry of chronological) {
    if (entry.type === 'Class' || entry.type === 'Running' || entry.type === 'Cycling') {
      continue;
    }
    for (const ex of entry.exercises ?? []) {
      if (!ex.completed) continue;
      const point = pointFromExercise(entry.date, ex);
      if (!point) continue;

      let bucket = byName.get(ex.name);
      if (!bucket) {
        bucket = {
          name: ex.name,
          type: nameToType.get(ex.name) ?? entry.type,
          points: [],
        };
        byName.set(ex.name, bucket);
      }
      bucket.points.push(point);
      bucket.type = nameToType.get(ex.name) ?? entry.type;
    }
  }

  return [...byName.values()].sort((a, b) => {
    const la = a.points[a.points.length - 1]?.date ?? '';
    const lb = b.points[b.points.length - 1]?.date ?? '';
    return lb.localeCompare(la);
  });
}

export function computeSummary(
  workouts: WorkoutSession[],
  todayIso: string = getBangkokDateInfo().date
): SummaryStats {
  const dates = [...new Set(workouts.map((w) => w.date).filter(Boolean))].sort().reverse();
  let cutoff: string | null = null;
  if (dates.length > 0) {
    const [y, m, d] = dates[0].split('-').map(Number);
    if (y && m && d) {
      const dt = new Date(Date.UTC(y, m - 1, d));
      dt.setUTCDate(dt.getUTCDate() - 29);
      cutoff = dt.toISOString().slice(0, 10);
    }
  }

  const recent = workouts.filter((e) => e.date && (!cutoff || e.date >= cutoff));
  const weight = recent.filter((e) => isStrengthType(e.type)).length;
  const cardio = recent.length - weight;
  const distance = recent
    .filter((e) => e.type === 'Running')
    .reduce((sum, e) => sum + (e.distance_km ?? 0), 0);

  // Weekly run distance: Monday of current week -> todayIso
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const todayUtc = new Date(Date.UTC(ty, tm - 1, td));
  const weekdayMon0 = (todayUtc.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  const mondayUtc = new Date(todayUtc);
  mondayUtc.setUTCDate(todayUtc.getUTCDate() - weekdayMon0);
  const mondayIso = mondayUtc.toISOString().slice(0, 10);

  const runWeek = workouts
    .filter(
      (e) => e.type === 'Running' && e.date && e.date >= mondayIso && e.date <= todayIso
    )
    .reduce((sum, e) => sum + (e.distance_km ?? 0), 0);

  return {
    last30: recent.length,
    weight,
    cardio,
    distance: Math.round(distance * 10) / 10,
    runWeek: Math.round(runWeek * 10) / 10,
    total: dates.length,
  };
}

export function sortWorkoutsDesc(workouts: WorkoutSession[]): WorkoutSession[] {
  return [...workouts].sort((a, b) => {
    const dc = b.date.localeCompare(a.date);
    if (dc !== 0) return dc;
    return b.id.localeCompare(a.id);
  });
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/**
 * Merges newly logged sessions into existing workouts:
 * - Strength (same date + type): merges exercises by name (update existing or append)
 * - Class (same date + class name): replaces existing
 * - Running / Cycling: always creates a unique id so multiple sessions per day work
 */
export function mergeLoggedSessions(
  existing: WorkoutSession[],
  incoming: Omit<WorkoutSession, 'id'>[]
): WorkoutSession[] {
  const next: WorkoutSession[] = existing.map((w) => ({
    ...w,
    ...(w.exercises ? { exercises: [...w.exercises] } : {}),
  }));

  for (const item of incoming) {
    if (item.type === 'Running' || item.type === 'Cycling') {
      const baseSlug = `${item.date}-${slugify(item.type)}-web`;
      let id = baseSlug;
      let n = 2;
      while (next.some((w) => w.id === id)) {
        id = `${baseSlug}-${n}`;
        n += 1;
      }
      next.push({ id, ...item });
      continue;
    }

    if (item.type === 'Class') {
      const id = `${item.date}-class-${slugify(item.name ?? 'class')}`;
      const idx = next.findIndex((w) => w.id === id);
      const record: WorkoutSession = { id, ...item };
      if (idx >= 0) next[idx] = record;
      else next.push(record);
      continue;
    }

    // Strength session: merge by date + type
    const id = `${item.date}-${slugify(item.type)}-web`;
    const idx = next.findIndex((w) => w.date === item.date && w.type === item.type);
    if (idx >= 0) {
      const prevExs = [...(next[idx].exercises ?? [])];
      for (const ex of item.exercises ?? []) {
        const exIdx = prevExs.findIndex((e) => e.name === ex.name);
        if (exIdx >= 0) prevExs[exIdx] = ex;
        else prevExs.push(ex);
      }
      next[idx] = { ...next[idx], exercises: prevExs };
    } else {
      next.push({ id, ...item });
    }
  }

  return sortWorkoutsDesc(next);
}
