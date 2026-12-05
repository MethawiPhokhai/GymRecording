/**
 * GymRecording v2 — Google Apps Script Web App API
 *
 * Stores `templates.json` and `workouts.json` inside the `GymRecording` folder
 * at the root of your Google Drive.
 *
 * Setup:
 *   1. Project Settings -> Script Properties -> add `API_KEY` = <your secret key>
 *   2. Deploy -> New deployment -> Web app
 *      - Execute as: Me
 *      - Who has access: Anyone
 *   3. Paste the Web App URL and API_KEY into GymRecording Settings (gear icon).
 *
 * Note on CORS:
 *   Google Apps Script Web Apps do not answer OPTIONS preflight requests.
 *   The frontend sends POST requests with `Content-Type: text/plain;charset=utf-8`
 *   containing JSON in the body, which bypasses preflight while keeping API_KEY
 *   out of URL query strings.
 */

const FOLDER_NAME = 'GymRecording';
const TEMPLATES_FILE = 'templates.json';
const WORKOUTS_FILE = 'workouts.json';

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'GymRecording Apps Script API',
    message: 'Use POST with Content-Type: text/plain and JSON body.',
  });
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(raw);

    const expectedKey = PropertiesService.getScriptProperties().getProperty('API_KEY');
    if (!expectedKey) {
      return jsonResponse({
        ok: false,
        error: 'API_KEY is not configured in Apps Script Project Settings -> Script Properties.',
      });
    }

    if (!body.key || body.key !== expectedKey) {
      return jsonResponse({ ok: false, error: 'Unauthorized: invalid API key.' });
    }

    const action = body.action || 'load';
    const folder = getOrCreateFolder_(FOLDER_NAME);

    if (action === 'ping') {
      return jsonResponse({
        ok: true,
        folder: folder.getName(),
        updatedAt: new Date().toISOString(),
      });
    }

    if (action === 'load') {
      const templates = readJsonFile_(folder, TEMPLATES_FILE, []);
      const workouts = readJsonFile_(folder, WORKOUTS_FILE, []);
      return jsonResponse({
        ok: true,
        templates: templates,
        workouts: workouts,
        updatedAt: new Date().toISOString(),
      });
    }

    if (action === 'syncIntervals') {
      const daysBack = Number(body.daysBack) || 30;
      return jsonResponse(syncIntervalsActivities_(folder, daysBack));
    }

    // Write operations acquire a script lock to prevent concurrent overwrites.
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      const now = new Date().toISOString();

      if (action === 'saveWorkouts') {
        if (!Array.isArray(body.workouts)) {
          return jsonResponse({ ok: false, error: 'Invalid payload: workouts must be an array.' });
        }
        writeJsonFile_(folder, WORKOUTS_FILE, body.workouts);
        return jsonResponse({ ok: true, updatedAt: now });
      }

      if (action === 'saveTemplates') {
        if (!Array.isArray(body.templates)) {
          return jsonResponse({ ok: false, error: 'Invalid payload: templates must be an array.' });
        }
        writeJsonFile_(folder, TEMPLATES_FILE, body.templates);
        return jsonResponse({ ok: true, updatedAt: now });
      }

      if (action === 'saveAll') {
        if (!Array.isArray(body.templates) || !Array.isArray(body.workouts)) {
          return jsonResponse({ ok: false, error: 'Invalid payload: templates and workouts must be arrays.' });
        }
        writeJsonFile_(folder, TEMPLATES_FILE, body.templates);
        writeJsonFile_(folder, WORKOUTS_FILE, body.workouts);
        return jsonResponse({ ok: true, updatedAt: now });
      }

      return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function getOrCreateFolder_(name) {
  const root = DriveApp.getRootFolder();
  const it = root.getFoldersByName(name);
  if (it.hasNext()) {
    return it.next();
  }
  return root.createFolder(name);
}

function readJsonFile_(folder, filename, fallback) {
  const it = folder.getFilesByName(filename);
  if (!it.hasNext()) {
    return fallback;
  }
  const text = it.next().getBlob().getDataAsString('UTF-8').trim();
  if (!text) return fallback;
  return JSON.parse(text);
}

function writeJsonFile_(folder, filename, data) {
  const content = JSON.stringify(data, null, 2) + '\n';
  const it = folder.getFilesByName(filename);
  if (it.hasNext()) {
    it.next().setContent(content);
  } else {
    folder.createFile(filename, content, 'application/json');
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
