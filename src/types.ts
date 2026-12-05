export interface TemplateExercise {
  name: string;
  group?: string;
  default_weight_lbs?: number | null;
  default_sets?: number | null;
  default_reps?: number | null;
}

export interface TemplateClassItem {
  name: string;
  default_duration_minutes: number;
}

export interface WorkoutTemplate {
  type: string;
  hint?: string;
  exercises?: TemplateExercise[];
  classes?: TemplateClassItem[];
  default_distance_km?: number | null;
  default_duration_minutes?: number | null;
}

export interface LoggedExercise {
  name: string;
  group?: string;
  completed?: boolean;
  weight_lbs?: number | null;
  weight_kg?: number | null;
  sets?: number | null;
  reps?: number | null;
  reps_by_set?: number[] | null;
  note?: string;
}

export interface WorkoutSession {
  id: string;
  date: string; // YYYY-MM-DD (Bangkok TZ)
  day: string;  // Monday..Sunday
  type: string;
  // Strength
  exercises?: LoggedExercise[];
  // Class
  name?: string;
  // Running / Cycling / Class
  duration_minutes?: number | null;
  distance_km?: number | null;
  pace?: string;
  avg_heart_rate_bpm?: number | null;
  calories?: number | null;
  note?: string;
}

export interface ProgressPoint {
  date: string;
  weight: string;
  w: number | null;
  sets: number | null;
  reps: number | null;
  reps_by_set: number[] | null;
  work: number | null;
  volume: number | null;
}

export interface ExerciseProgress {
  name: string;
  type: string;
  points: ProgressPoint[];
}

export type TrendClass = 'up' | 'down' | 'flat' | 'new';

export interface SummaryStats {
  last30: number;
  weight: number;
  cardio: number;
  distance: number;
  runWeek: number;
  total: number;
}

export interface AppsScriptConfig {
  endpointUrl: string;
  apiKey: string;
}

export interface GymDataBundle {
  templates: WorkoutTemplate[];
  workouts: WorkoutSession[];
  updatedAt?: string;
}

export interface SyncIntervalsResult {
  added: number;
  skipped: number;
  workouts: WorkoutSession[];
  updatedAt: string;
}

export interface StorageAdapter {
  ping(): Promise<{ ok: boolean; folder?: string; updatedAt?: string; error?: string }>;
  load(): Promise<GymDataBundle>;
  saveWorkouts(workouts: WorkoutSession[]): Promise<{ updatedAt: string }>;
  saveTemplates(templates: WorkoutTemplate[]): Promise<{ updatedAt: string }>;
  saveAll(bundle: GymDataBundle): Promise<{ updatedAt: string }>;
  syncIntervals?(daysBack?: number): Promise<SyncIntervalsResult>;
}

export type SyncStatus = 'unconfigured' | 'synced' | 'syncing' | 'pending' | 'error';
export type ViewKey = 'weight' | 'cardio' | 'plan';
export type WeightUnit = 'lbs' | 'kg';

export interface MuscleVolumeWeek {
  weekKey: string;
  mondayIso: string;
  label: string;
}

export interface MuscleVolumeRow {
  group: string;
  values: number[];
  rowMax: number;
}

export interface MuscleVolumeMatrix {
  weeks: MuscleVolumeWeek[];
  rows: MuscleVolumeRow[];
}
