import { dayNameFromIsoDate, getBangkokDateInfo, sortWorkoutsDesc } from './domain';
import type { WorkoutSession } from '../types';

export type ImportedCardioEntry = Omit<WorkoutSession, 'id'>;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatPaceFromSecPerKm(secPerKm: number): string {
  const totalSec = Math.round(secPerKm);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs} min/km`;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function dateFromTimestamp(ts: string): { date: string; day: string } {
  const parsed = new Date(ts);
  if (!Number.isNaN(parsed.getTime())) {
    return getBangkokDateInfo(parsed);
  }
  const isoMatch = ts.match(/\d{4}-\d{2}-\d{2}/);
  if (isoMatch) {
    return { date: isoMatch[0], day: dayNameFromIsoDate(isoMatch[0]) };
  }
  return getBangkokDateInfo();
}

function detectCardioType(label: string): 'Running' | 'Cycling' | 'Swimming' | 'Hiking' | null {
  const s = label.toLowerCase();
  if (s.includes('hik') || s.includes('mountain')) {
    return 'Hiking';
  }
  if (s.includes('swim')) {
    return 'Swimming';
  }
  if (s.includes('cycl') || s.includes('bik') || s.includes('ride') || s.includes('spin')) {
    return 'Cycling';
  }
  if (s.includes('run') || s.includes('treadmill') || s.includes('jog') || s.includes('trail')) {
    return 'Running';
  }
  return null;
}

function stripXmlTag(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = xml.match(re);
  return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : null;
}

/**
 * Parse a GPX file (trackpoints with lat/lon/time and optional heart rate).
 */
export function parseGpx(xml: string, filename = ''): ImportedCardioEntry[] {
  const name = stripXmlTag(xml, 'name') || filename.replace(/\.gpx$/i, '');
  const rawType = stripXmlTag(xml, 'type') || name;
  const workoutType = detectCardioType(rawType) ?? 'Running';

  const ptRegex = /<trkpt\b[^>]*lat=["']([^"']+)["'][^>]*lon=["']([^"']+)["'][^>]*>([\s\S]*?)<\/trkpt>/gi;
  let match: RegExpExecArray | null;
  let prevLat: number | null = null;
  let prevLon: number | null = null;
  let totalMeters = 0;
  let firstTimeMs: number | null = null;
  let lastTimeMs: number | null = null;
  let firstTimeRaw: string | null = null;
  let hrSum = 0;
  let hrCount = 0;

  while ((match = ptRegex.exec(xml)) !== null) {
    const lat = parseFloat(match[1]);
    const lon = parseFloat(match[2]);
    const body = match[3];

    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      if (prevLat != null && prevLon != null) {
        totalMeters += haversineMeters(prevLat, prevLon, lat, lon);
      }
      prevLat = lat;
      prevLon = lon;
    }

    const timeStr = stripXmlTag(body, 'time');
    if (timeStr) {
      const ms = Date.parse(timeStr);
      if (Number.isFinite(ms)) {
        if (firstTimeMs == null || ms < firstTimeMs) {
          firstTimeMs = ms;
          firstTimeRaw = timeStr;
        }
        if (lastTimeMs == null || ms > lastTimeMs) {
          lastTimeMs = ms;
        }
      }
    }

    const hrMatch = body.match(/<(?:[\w-]+:)?hr>(\d+(?:\.\d+)?)<\/(?:[\w-]+:)?hr>/i);
    if (hrMatch) {
      const hr = parseFloat(hrMatch[1]);
      if (Number.isFinite(hr) && hr > 0) {
        hrSum += hr;
        hrCount += 1;
      }
    }
  }

  if (firstTimeMs == null && totalMeters === 0) {
    throw new Error('No trackpoints found in GPX file.');
  }

  const { date, day } = firstTimeRaw ? dateFromTimestamp(firstTimeRaw) : getBangkokDateInfo();
  const durationSec =
    firstTimeMs != null && lastTimeMs != null && lastTimeMs > firstTimeMs
      ? (lastTimeMs - firstTimeMs) / 1000
      : 0;
  const distKm = totalMeters > 0 ? round2(totalMeters / 1000) : null;

  const entry: ImportedCardioEntry = {
    date,
    day,
    type: workoutType,
  };
  if (durationSec > 0) entry.duration_minutes = round2(durationSec / 60);
  if (distKm != null) entry.distance_km = distKm;
  if (workoutType === 'Running' && durationSec > 0 && distKm != null && distKm > 0) {
    entry.pace = formatPaceFromSecPerKm(durationSec / distKm);
  }
  if (hrCount > 0) entry.avg_heart_rate_bpm = Math.round(hrSum / hrCount);
  if (name) entry.note = name;

  return [entry];
}

/**
 * Parse a TCX file (Garmin Training Center XML with Activity + Laps).
 */
export function parseTcx(xml: string, filename = ''): ImportedCardioEntry[] {
  const actRegex = /<Activity\b[^>]*Sport=["']([^"']+)["'][^>]*>([\s\S]*?)<\/Activity>/gi;
  const results: ImportedCardioEntry[] = [];
  let actMatch: RegExpExecArray | null;

  while ((actMatch = actRegex.exec(xml)) !== null) {
    const sport = actMatch[1];
    const body = actMatch[2];
    const workoutType = detectCardioType(sport) ?? 'Running';
    const idTs = stripXmlTag(body, 'Id') || '';
    const note = stripXmlTag(body, 'Notes') || filename.replace(/\.tcx$/i, '');

    const lapRegex = /<Lap\b[^>]*>([\s\S]*?)<\/Lap>/gi;
    let lapMatch: RegExpExecArray | null;
    let totalSec = 0;
    let totalMeters = 0;
    let totalCal = 0;
    let hrWeightedSum = 0;
    let hrWeight = 0;

    while ((lapMatch = lapRegex.exec(body)) !== null) {
      const lap = lapMatch[1];
      const sec = parseFloat(stripXmlTag(lap, 'TotalTimeSeconds') ?? '0') || 0;
      const dist = parseFloat(stripXmlTag(lap, 'DistanceMeters') ?? '0') || 0;
      const cal = parseFloat(stripXmlTag(lap, 'Calories') ?? '0') || 0;
      totalSec += sec;
      totalMeters += dist;
      totalCal += cal;

      const avgHrBlock = stripXmlTag(lap, 'AverageHeartRateBpm');
      const hrVal = avgHrBlock ? parseFloat(stripXmlTag(avgHrBlock, 'Value') ?? '0') : 0;
      if (hrVal > 0) {
        const w = sec > 0 ? sec : 1;
        hrWeightedSum += hrVal * w;
        hrWeight += w;
      }
    }

    const { date, day } = idTs ? dateFromTimestamp(idTs) : getBangkokDateInfo();
    const distKm = totalMeters > 0 ? round2(totalMeters / 1000) : null;

    const entry: ImportedCardioEntry = {
      date,
      day,
      type: workoutType,
    };
    if (totalSec > 0) entry.duration_minutes = round2(totalSec / 60);
    if (distKm != null) entry.distance_km = distKm;
    if (workoutType === 'Running' && totalSec > 0 && distKm != null && distKm > 0) {
      entry.pace = formatPaceFromSecPerKm(totalSec / distKm);
    }
    if (hrWeight > 0) entry.avg_heart_rate_bpm = Math.round(hrWeightedSum / hrWeight);
    if (totalCal > 0) entry.calories = Math.round(totalCal);
    if (note) entry.note = note;

    results.push(entry);
  }

  if (results.length === 0) {
    throw new Error('No <Activity> elements found in TCX file.');
  }
  return results;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseDurationToMinutes(raw: string): number | null {
  const clean = raw.trim();
  if (!clean || clean === '--') return null;
  const parts = clean.split(':').map((p) => parseFloat(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 3) {
    return round2(parts[0] * 60 + parts[1] + parts[2] / 60);
  }
  if (parts.length === 2) {
    return round2(parts[0] + parts[1] / 60);
  }
  return null;
}

function parseNumberCell(raw: string): number | null {
  const clean = raw.replace(/,/g, '').trim();
  if (!clean || clean === '--') return null;
  const v = parseFloat(clean);
  return Number.isFinite(v) && v > 0 ? v : null;
}

/**
 * Parse a Garmin Connect Activities.csv export.
 */
export function parseGarminCsv(csvText: string): ImportedCardioEntry[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('CSV file has no data rows.');
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const col = (...names: string[]) => headers.findIndex((h) => names.some((n) => h.includes(n)));

  const idxType = col('activity type', 'type');
  const idxDate = col('date');
  const idxTitle = col('title', 'name');
  const idxDist = col('distance');
  const idxCal = col('calories');
  const idxTime = col('moving time', 'time');
  const idxHr = col('avg hr', 'average heart rate');
  const idxPace = col('avg pace', 'pace');

  if (idxType === -1 || idxDate === -1) {
    throw new Error('CSV missing required "Activity Type" or "Date" column.');
  }

  const results: ImportedCardioEntry[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]);
    const workoutType = detectCardioType(cells[idxType] ?? '');
    if (!workoutType) continue;

    const rawDate = cells[idxDate] ?? '';
    const isoMatch = rawDate.match(/\d{4}-\d{2}-\d{2}/);
    const { date, day } = isoMatch
      ? { date: isoMatch[0], day: dayNameFromIsoDate(isoMatch[0]) }
      : dateFromTimestamp(rawDate);

    const durMin = idxTime >= 0 ? parseDurationToMinutes(cells[idxTime] ?? '') : null;
    const distKm = idxDist >= 0 ? parseNumberCell(cells[idxDist] ?? '') : null;
    const cal = idxCal >= 0 ? parseNumberCell(cells[idxCal] ?? '') : null;
    const hr = idxHr >= 0 ? parseNumberCell(cells[idxHr] ?? '') : null;
    const rawPace = idxPace >= 0 ? (cells[idxPace] ?? '').trim() : '';
    const title = idxTitle >= 0 ? (cells[idxTitle] ?? '').trim() : '';

    const entry: ImportedCardioEntry = { date, day, type: workoutType };
    if (durMin != null) entry.duration_minutes = durMin;
    if (distKm != null) entry.distance_km = round2(distKm);

    if (workoutType === 'Running') {
      if (rawPace && rawPace !== '--' && /\d+:\d+/.test(rawPace)) {
        entry.pace = rawPace.includes('min/km') ? rawPace : `${rawPace} min/km`;
      } else if (durMin != null && distKm != null && distKm > 0) {
        entry.pace = formatPaceFromSecPerKm((durMin * 60) / distKm);
      }
    }
    if (hr != null) entry.avg_heart_rate_bpm = Math.round(hr);
    if (cal != null) entry.calories = Math.round(cal);
    if (title) entry.note = title;

    results.push(entry);
  }

  if (results.length === 0) {
    throw new Error('No Running or Cycling rows found in CSV.');
  }
  return results;
}

export function parseCardioFile(filename: string, content: string): ImportedCardioEntry[] {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.gpx') || content.includes('<gpx')) {
    return parseGpx(content, filename);
  }
  if (lower.endsWith('.tcx') || content.includes('<TrainingCenterDatabase')) {
    return parseTcx(content, filename);
  }
  if (lower.endsWith('.csv')) {
    return parseGarminCsv(content);
  }
  throw new Error('Unsupported file type. Please upload .gpx, .tcx, or Garmin .csv.');
}

function isDuplicateCardio(existing: WorkoutSession[], item: ImportedCardioEntry): boolean {
  return existing.some((e) => {
    if (e.date !== item.date || e.type !== item.type) return false;
    if (item.type === 'Running') {
      const distClose =
        e.distance_km != null &&
        item.distance_km != null &&
        Math.abs(e.distance_km - item.distance_km) <= 0.15;
      const durClose =
        e.duration_minutes != null &&
        item.duration_minutes != null &&
        Math.abs(e.duration_minutes - item.duration_minutes) <= 2;
      return distClose || durClose;
    }
    if (item.type === 'Cycling' || item.type === 'Swimming' || item.type === 'Hiking') {
      const durClose =
        e.duration_minutes != null &&
        item.duration_minutes != null &&
        Math.abs(e.duration_minutes - item.duration_minutes) <= 2;
      const distClose =
        (item.type === 'Swimming' || item.type === 'Hiking') &&
        e.distance_km != null &&
        item.distance_km != null &&
        Math.abs(e.distance_km - item.distance_km) <= 0.15;
      return durClose || distClose;
    }
    return false;
  });
}

export function mergeImportedCardio(
  existing: WorkoutSession[],
  incoming: ImportedCardioEntry[]
): { workouts: WorkoutSession[]; added: number; skipped: number } {
  const next = [...existing];
  let added = 0;
  let skipped = 0;

  for (const item of incoming) {
    if (isDuplicateCardio(next, item)) {
      skipped += 1;
      continue;
    }
    const baseId = `${item.date}-${item.type.toLowerCase()}-imp`;
    let id = baseId;
    let n = 2;
    while (next.some((w) => w.id === id)) {
      id = `${baseId}-${n}`;
      n += 1;
    }
    next.push({ id, ...item });
    added += 1;
  }

  return { workouts: sortWorkoutsDesc(next), added, skipped };
}
