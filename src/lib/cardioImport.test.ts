import { describe, expect, it } from 'vitest';
import {
  mergeImportedCardio,
  parseCardioFile,
  parseGarminCsv,
  parseGpx,
  parseTcx,
} from './cardioImport';
import type { WorkoutSession } from '../types';

const SAMPLE_GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1">
  <trk>
    <name>Morning Park Run</name>
    <type>running</type>
    <trkseg>
      <trkpt lat="13.7300" lon="100.5400">
        <time>2026-12-04T00:00:00Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>130</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>
      <trkpt lat="13.7390" lon="100.5400">
        <time>2026-12-04T00:07:30Z</time>
        <extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>140</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>
      </trkpt>
    </trkseg>
  </trk>
</gpx>`;

const SAMPLE_TCX = `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase>
  <Activities>
    <Activity Sport="Running">
      <Id>2026-12-05T00:30:00Z</Id>
      <Lap StartTime="2026-12-05T00:30:00Z">
        <TotalTimeSeconds>2400</TotalTimeSeconds>
        <DistanceMeters>5000</DistanceMeters>
        <Calories>310</Calories>
        <AverageHeartRateBpm><Value>136</Value></AverageHeartRateBpm>
      </Lap>
      <Notes>Zone 2 easy</Notes>
    </Activity>
  </Activities>
</TrainingCenterDatabase>`;

const SAMPLE_CSV = `Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Avg Pace
Running,2026-12-03 07:15:00,false,"Lumphini 5K",5.02,"295",00:38:10,134,7:36
Cycling,2026-12-04 18:00:00,false,"Indoor Recovery",12.5,"210",00:30:00,126,--
Strength Training,2026-12-04 19:00:00,false,"Gym",0,"180",00:45:00,110,--
`;

describe('cardioImport', () => {
  it('parses GPX running trackpoints into duration, distance, pace, and avg HR', () => {
    const items = parseGpx(SAMPLE_GPX, 'run.gpx');
    expect(items).toHaveLength(1);
    expect(items[0].type).toBe('Running');
    expect(items[0].date).toBe('2026-12-04');
    expect(items[0].duration_minutes).toBe(7.5);
    expect(items[0].distance_km).toBeCloseTo(1.0, 1);
    expect(items[0].avg_heart_rate_bpm).toBe(135);
    expect(items[0].note).toBe('Morning Park Run');
    expect(items[0].pace).toContain('min/km');
  });

  it('parses TCX activity with lap totals, calories, and avg HR', () => {
    const items = parseTcx(SAMPLE_TCX, 'run.tcx');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      date: '2026-12-05',
      type: 'Running',
      duration_minutes: 40,
      distance_km: 5,
      pace: '8:00 min/km',
      avg_heart_rate_bpm: 136,
      calories: 310,
      note: 'Zone 2 easy',
    });
  });

  it('parses Garmin Connect CSV and skips non-cardio rows', () => {
    const items = parseGarminCsv(SAMPLE_CSV);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      date: '2026-12-03',
      type: 'Running',
      distance_km: 5.02,
      calories: 295,
      avg_heart_rate_bpm: 134,
      pace: '7:36 min/km',
      note: 'Lumphini 5K',
    });
    expect(items[1]).toMatchObject({
      date: '2026-12-04',
      type: 'Cycling',
      duration_minutes: 30,
      distance_km: 12.5,
      avg_heart_rate_bpm: 126,
      calories: 210,
      note: 'Indoor Recovery',
    });
  });

  it('deduplicates imported cardio against existing workouts on same date + distance/duration', () => {
    const existing: WorkoutSession[] = [
      {
        id: '2026-12-03-running',
        date: '2026-12-03',
        day: 'Thursday',
        type: 'Running',
        distance_km: 5.0,
        duration_minutes: 38,
      },
    ];
    const incoming = parseCardioFile('Activities.csv', SAMPLE_CSV);
    const res = mergeImportedCardio(existing, incoming);
    expect(res.added).toBe(1);
    expect(res.skipped).toBe(1);
    expect(res.workouts).toHaveLength(2);
    expect(res.workouts[0].type).toBe('Cycling');
  });
});
