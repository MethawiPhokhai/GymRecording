import { describe, expect, it } from 'vitest';
import {
  applyLatestDefaults,
  collectMuscleVolume,
  collectProgress,
  computeCrossRoutineHomes,
  computeSummary,
  formatWeightInUnit,
  fromCanonicalLbs,
  isoWeekKey,
  kgToLbs,
  lbsToKg,
  mergeLoggedSessions,
  muscleGroupFor,
  parseRepsInput,
  resolveSession,
  toCanonicalLbs,
  trendVsPrev,
} from './domain';
import type { WorkoutSession, WorkoutTemplate } from '../types';

const SAMPLE_TEMPLATES: WorkoutTemplate[] = [
  {
    type: 'Push A',
    exercises: [
      { name: 'Incline bench press', group: 'Chest', default_weight_lbs: 20, default_sets: 4, default_reps: 10 },
      { name: 'Shoulder press', group: 'Shoulder', default_weight_lbs: 40, default_sets: 3, default_reps: 15 },
    ],
  },
  {
    type: 'Class',
    classes: [{ name: 'Yoga', default_duration_minutes: 60 }],
  },
  { type: 'Running', default_distance_km: null, default_duration_minutes: null },
  { type: 'Cycling', default_duration_minutes: null },
];

describe('domain logic', () => {
  it('converts lbs <-> kg rounded to nearest 0.5', () => {
    expect(lbsToKg(20)).toBe(9);
    expect(kgToLbs(10)).toBe(22);
  });

  it('parses single reps and per-set reps_by_set', () => {
    expect(parseRepsInput('15')).toEqual({ reps: 15 });
    expect(parseRepsInput('12 10 10 8')).toEqual({
      reps_by_set: [12, 10, 10, 8],
      setsOverride: 4,
    });
    expect(parseRepsInput('10,10,8')).toEqual({
      reps_by_set: [10, 10, 8],
      setsOverride: 3,
    });
  });

  it('applyLatestDefaults follows the most recent weight, not all-time max (deload-safe)', () => {
    const workouts: WorkoutSession[] = [
      {
        id: '2026-09-01-pusha',
        date: '2026-09-01',
        day: 'Tuesday',
        type: 'Push A',
        exercises: [{ name: 'Shoulder press', completed: true, weight_lbs: 65, sets: 3, reps: 12 }],
      },
      {
        id: '2026-09-10-pusha',
        date: '2026-09-10',
        day: 'Thursday',
        type: 'Push A',
        exercises: [{ name: 'Shoulder press', completed: true, weight_lbs: 55, sets: 3, reps: 15 }],
      },
    ];

    const updated = applyLatestDefaults(SAMPLE_TEMPLATES, workouts);
    const sp = updated[0].exercises?.find((e) => e.name === 'Shoulder press');
    expect(sp?.default_weight_lbs).toBe(55);
  });

  it('collectProgress skips Class, Running, and Cycling and calculates progressive overload', () => {
    const workouts: WorkoutSession[] = [
      {
        id: '2026-09-01-pusha',
        date: '2026-09-01',
        day: 'Tuesday',
        type: 'Push A',
        exercises: [{ name: 'Incline bench press', completed: true, weight_lbs: 20, sets: 4, reps: 10 }],
      },
      {
        id: '2026-09-05-cycling',
        date: '2026-09-05',
        day: 'Saturday',
        type: 'Cycling',
        duration_minutes: 30,
        avg_heart_rate_bpm: 130,
      },
      {
        id: '2026-09-08-pusha',
        date: '2026-09-08',
        day: 'Tuesday',
        type: 'Push A',
        exercises: [
          { name: 'Incline bench press', completed: true, weight_lbs: 25, sets: 4, reps_by_set: [10, 10, 8, 8] },
        ],
      },
    ];

    const progress = collectProgress(workouts, SAMPLE_TEMPLATES);
    expect(progress).toHaveLength(1);
    expect(progress[0].name).toBe('Incline bench press');
    expect(progress[0].points).toHaveLength(2);

    const trend = trendVsPrev(progress[0].points[0], progress[0].points[1]);
    expect(trend).toEqual({ cls: 'up', label: '▲ +5 lbs' });
  });

  it('merges Strength by date+type, replaces Class, and keeps Running & Cycling separate', () => {
    const existing: WorkoutSession[] = [
      {
        id: '2026-10-05-pusha-web',
        date: '2026-10-05',
        day: 'Monday',
        type: 'Push A',
        exercises: [{ name: 'Incline bench press', completed: true, weight_lbs: 20, sets: 4, reps: 10 }],
      },
    ];

    const merged = mergeLoggedSessions(existing, [
      {
        date: '2026-10-05',
        day: 'Monday',
        type: 'Push A',
        exercises: [{ name: 'Shoulder press', completed: true, weight_lbs: 50, sets: 3, reps: 15 }],
      },
      {
        date: '2026-10-05',
        day: 'Monday',
        type: 'Cycling',
        duration_minutes: 25,
        avg_heart_rate_bpm: 128,
        note: 'Recovery ride',
      },
      {
        date: '2026-10-05',
        day: 'Monday',
        type: 'Running',
        duration_minutes: 35,
        distance_km: 5,
        pace: '7:00 min/km',
      },
      {
        date: '2026-10-05',
        day: 'Monday',
        type: 'Class',
        name: 'Yoga',
        duration_minutes: 60,
      },
    ]);

    expect(merged).toHaveLength(4);
    const pushA = merged.find((w) => w.type === 'Push A');
    expect(pushA?.exercises?.map((e) => e.name)).toEqual(['Incline bench press', 'Shoulder press']);
    expect(merged.find((w) => w.type === 'Cycling')?.duration_minutes).toBe(25);
    expect(merged.find((w) => w.type === 'Running')?.distance_km).toBe(5);
    expect(merged.find((w) => w.type === 'Class')?.name).toBe('Yoga');
  });

  it('resolveSession merges muscle group from template without polluting exercise name', () => {
    const session: WorkoutSession = {
      id: '2026-10-05-pusha-web',
      date: '2026-10-05',
      day: 'Monday',
      type: 'Push A',
      exercises: [{ name: 'Incline bench press', completed: true, weight_lbs: 25, sets: 4, reps: 10 }],
    };
    const resolved = resolveSession(session, SAMPLE_TEMPLATES);
    expect(resolved.exercises?.[0].name).toBe('Incline bench press');
    expect(resolved.exercises?.[0].group).toBe('Chest');
  });

  it('computeSummary computes 30-day counts and weekly run distance', () => {
    const workouts: WorkoutSession[] = [
      { id: '1', date: '2026-10-01', day: 'Thursday', type: 'Push A', exercises: [] },
      { id: '2', date: '2026-10-02', day: 'Friday', type: 'Running', distance_km: 5.2 },
      { id: '3', date: '2026-10-04', day: 'Sunday', type: 'Cycling', duration_minutes: 30 },
      { id: '4', date: '2026-10-04', day: 'Sunday', type: 'Swimming', duration_minutes: 25, distance_km: 0.8 },
    ];
    const stats = computeSummary(workouts, '2026-10-04');
    expect(stats.last30).toBe(4);
    expect(stats.weight).toBe(1);
    expect(stats.cardio).toBe(3);
    expect(stats.distance).toBe(5.2);
    expect(stats.runWeek).toBe(5.2);
    expect(stats.total).toBe(3);
  });

  it('converts canonical lbs to/from kg without drift and formats unit', () => {
    expect(fromCanonicalLbs(44, 'lbs')).toBe(44);
    expect(fromCanonicalLbs(44, 'kg')).toBe(20);
    expect(toCanonicalLbs(20, 'kg')).toBe(44);
    expect(formatWeightInUnit(44, 'kg')).toBe('20 kg');
    expect(formatWeightInUnit(null, 'lbs', 'BW')).toBe('BW');
  });

  it('maps muscle groups (stripping leading "* ") and builds 12-week volume heat map', () => {
    expect(muscleGroupFor('* Bulgarian split squat')).toBe('Quads');
    expect(muscleGroupFor('Incline bench press')).toBe('Chest');
    expect(muscleGroupFor('Unknown move')).toBe('Other');

    const wk = isoWeekKey('2026-12-02');
    expect(wk?.mondayIso).toBe('2026-11-30');
    expect(wk?.label).toBe('Nov 30');

    const workouts: WorkoutSession[] = [
      {
        id: 'w1',
        date: '2026-11-26',
        day: 'Thursday',
        type: 'Push A',
        exercises: [{ name: 'Incline bench press', completed: true, weight_lbs: 20, sets: 4, reps: 10 }],
      },
      {
        id: 'w2',
        date: '2026-12-02',
        day: 'Wednesday',
        type: 'Push A',
        exercises: [{ name: 'Incline bench press', completed: true, weight_lbs: 25, sets: 4, reps: 10 }],
      },
    ];
    const matrix = collectMuscleVolume(workouts, 12);
    expect(matrix.weeks).toHaveLength(2);
    expect(matrix.rows).toHaveLength(1);
    expect(matrix.rows[0].group).toBe('Chest');
    expect(matrix.rows[0].values).toEqual([800, 1000]);
    expect(matrix.rows[0].rowMax).toBe(1000);
  });

  it('computeCrossRoutineHomes tracks exercises shared across multiple routines', () => {
    const templates: WorkoutTemplate[] = [
      ...SAMPLE_TEMPLATES,
      {
        type: 'Busy',
        exercises: [{ name: 'Incline bench press', group: 'Push', default_sets: 3, default_reps: 6 }],
      },
    ];
    const homes = computeCrossRoutineHomes(templates);
    expect(homes.get('Incline bench press')).toEqual(['Push A', 'Busy']);
    expect(homes.get('Shoulder press')).toEqual(['Push A']);
  });
});
