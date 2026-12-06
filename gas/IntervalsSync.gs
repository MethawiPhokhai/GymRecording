/**
 * GymRecording v2 — Intervals.icu Free Personal API Sync (Garmin / Apple Watch)
 *
 * Script Properties required:
 *   - INTERVALS_API_KEY    (from https://intervals.icu/settings -> Developer Settings)
 *   - INTERVALS_ATHLETE_ID (optional; defaults to "0" = authenticated athlete)
 *
 * Can be run either:
 *   1. Automatically via an Apps Script Time-driven Trigger calling `scheduledIntervalsSync`
 *   2. On demand from the GymRecording web app via POST { action: "syncIntervals", key, daysBack }
 */

const ICU_RUN_TYPES = {
  Run: true,
  TrailRun: true,
  VirtualRun: true,
  Treadmill: true,
};

const ICU_CYCLE_TYPES = {
  Ride: true,
  VirtualRide: true,
  MountainBikeRide: true,
  GravelRide: true,
  EBikeRide: true,
  IndoorCycling: true,
};

const ICU_SWIM_TYPES = {
  Swim: true,
  OpenWaterSwim: true,
};

const ICU_HIKE_TYPES = {
  Hike: true,
  Hiking: true,
  Mountaineering: true,
};

const DAY_NAMES_EN = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/**
 * Entry point for Apps Script Time-driven Trigger (e.g. every 6 hours or daily).
 */
function scheduledIntervalsSync() {
  const folder = getOrCreateFolder_(FOLDER_NAME);
  const res = syncIntervalsActivities_(folder, 14);
  Logger.log(JSON.stringify(res));
  return res;
}

function syncIntervalsActivities_(folder, daysBack) {
  const props = PropertiesService.getScriptProperties();
  const icuKey = (props.getProperty('INTERVALS_API_KEY') || '').trim();
  const athleteId = (props.getProperty('INTERVALS_ATHLETE_ID') || '0').trim() || '0';

  if (!icuKey) {
    return {
      ok: false,
      error: 'INTERVALS_API_KEY is not configured in Apps Script Project Settings -> Script Properties.',
    };
  }

  const lookback = Math.max(1, Math.min(365, Number(daysBack) || 30));
  const oldestDate = new Date(Date.now() - lookback * 86400000);
  const oldestIso = Utilities.formatDate(oldestDate, 'Asia/Bangkok', 'yyyy-MM-dd');

  const url =
    'https://intervals.icu/api/v1/athlete/' +
    encodeURIComponent(athleteId) +
    '/activities?oldest=' +
    encodeURIComponent(oldestIso);

  const authHeader = 'Basic ' + Utilities.base64Encode('API_KEY:' + icuKey);
  const resp = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
    },
    muteHttpExceptions: true,
  });

  const status = resp.getResponseCode();
  if (status < 200 || status >= 300) {
    return {
      ok: false,
      error: 'Intervals.icu API HTTP ' + status + ': ' + resp.getContentText().slice(0, 200),
    };
  }

  const activities = JSON.parse(resp.getContentText());
  if (!Array.isArray(activities)) {
    return { ok: false, error: 'Unexpected Intervals.icu response (expected array).' };
  }

  const incoming = [];
  for (var i = 0; i < activities.length; i++) {
    const mapped = mapIntervalsActivity_(activities[i]);
    if (mapped) incoming.push(mapped);
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const existing = readJsonFile_(folder, WORKOUTS_FILE, []);
    const result = mergeCardioWithoutDuplicates_(existing, incoming);
    const now = new Date().toISOString();

    if (result.added > 0) {
      writeJsonFile_(folder, WORKOUTS_FILE, result.workouts);
    }

    return {
      ok: true,
      added: result.added,
      skipped: result.skipped,
      workouts: result.workouts,
      updatedAt: now,
    };
  } finally {
    lock.releaseLock();
  }
}

function mapIntervalsActivity_(act) {
  if (!act || !act.id || !act.start_date_local) return null;

  var rawType = String(act.type || '');
  var workoutType = null;
  if (ICU_RUN_TYPES[rawType]) workoutType = 'Running';
  else if (ICU_CYCLE_TYPES[rawType]) workoutType = 'Cycling';
  else if (ICU_SWIM_TYPES[rawType]) workoutType = 'Swimming';
  else if (ICU_HIKE_TYPES[rawType]) workoutType = 'Hiking';
  else return null;

  var dateStr = String(act.start_date_local).slice(0, 10);
  var dayName = weekdayFromIso_(dateStr);
  var sec = Number(act.moving_time || act.elapsed_time || 0);
  var distM = Number(act.distance || 0);
  var durMin = sec > 0 ? Math.round((sec / 60) * 100) / 100 : null;
  var distKm = distM > 0 ? Math.round((distM / 1000) * 100) / 100 : null;

  var entry = {
    id: 'icu-' + String(act.id),
    date: dateStr,
    day: dayName,
    type: workoutType,
  };

  if (durMin != null) entry.duration_minutes = durMin;
  if (workoutType === 'Running' && distKm != null) {
    entry.distance_km = distKm;
    if (sec > 0 && distKm > 0) {
      entry.pace = formatPaceMinPerKm_(sec / distKm);
    }
  } else if (workoutType === 'Cycling' && distKm != null && distKm > 0) {
    entry.distance_km = distKm;
  } else if (workoutType === 'Swimming' && distKm != null && distKm > 0) {
    entry.distance_km = distKm;
    if (sec > 0 && distM > 0) {
      entry.pace = formatPacePer100m_(sec / (distM / 100));
    }
  } else if (workoutType === 'Hiking' && distKm != null && distKm > 0) {
    entry.distance_km = distKm;
    if (sec > 0 && distKm > 0) {
      entry.pace = formatPaceMinPerKm_(sec / distKm);
    }
  }

  if (act.average_heartrate != null && Number(act.average_heartrate) > 0) {
    entry.avg_heart_rate_bpm = Math.round(Number(act.average_heartrate));
  }
  if (act.calories != null && Number(act.calories) > 0) {
    entry.calories = Math.round(Number(act.calories));
  }
  if (act.name && String(act.name).trim()) {
    entry.note = String(act.name).trim();
  }

  return entry;
}

function formatPaceMinPerKm_(secPerKm) {
  var totalSec = Math.round(secPerKm);
  var mins = Math.floor(totalSec / 60);
  var secs = totalSec % 60;
  return mins + ':' + (secs < 10 ? '0' : '') + secs + ' min/km';
}

function formatPacePer100m_(secPer100m) {
  var totalSec = Math.round(secPer100m);
  var mins = Math.floor(totalSec / 60);
  var secs = totalSec % 60;
  return mins + ':' + (secs < 10 ? '0' : '') + secs + ' /100m';
}

function weekdayFromIso_(isoDate) {
  var parts = isoDate.split('-');
  if (parts.length !== 3) return '-';
  var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0));
  return DAY_NAMES_EN[d.getUTCDay()] || '-';
}

function mergeCardioWithoutDuplicates_(existing, incoming) {
  var list = existing.slice();
  var added = 0;
  var skipped = 0;

  for (var i = 0; i < incoming.length; i++) {
    var item = incoming[i];
    if (isDuplicateCardio_(list, item)) {
      skipped++;
      continue;
    }
    list.push(item);
    added++;
  }

  list.sort(function (a, b) {
    var dc = String(b.date || '').localeCompare(String(a.date || ''));
    if (dc !== 0) return dc;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });

  return { workouts: list, added: added, skipped: skipped };
}

function isDuplicateCardio_(existing, item) {
  for (var i = 0; i < existing.length; i++) {
    var e = existing[i];
    if (e.id === item.id) return true;
    if (e.date !== item.date || e.type !== item.type) continue;

    if (item.type === 'Running') {
      var distClose =
        e.distance_km != null &&
        item.distance_km != null &&
        Math.abs(Number(e.distance_km) - Number(item.distance_km)) <= 0.15;
      var durClose =
        e.duration_minutes != null &&
        item.duration_minutes != null &&
        Math.abs(Number(e.duration_minutes) - Number(item.duration_minutes)) <= 2;
      if (distClose || durClose) return true;
    } else if (item.type === 'Cycling' || item.type === 'Swimming' || item.type === 'Hiking') {
      var cDurClose =
        e.duration_minutes != null &&
        item.duration_minutes != null &&
        Math.abs(Number(e.duration_minutes) - Number(item.duration_minutes)) <= 2;
      var sDistClose =
        (item.type === 'Swimming' || item.type === 'Hiking') &&
        e.distance_km != null &&
        item.distance_km != null &&
        Math.abs(Number(e.distance_km) - Number(item.distance_km)) <= 0.15;
      if (cDurClose || sDistClose) return true;
    }
  }
  return false;
}
