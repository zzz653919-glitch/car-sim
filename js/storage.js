// Driving history and settings, kept in localStorage.
const HISTORY = 'roadsim.history.v1', DRAFT = 'roadsim.draft.v1', SETTINGS = 'roadsim.settings.v1';
export const MIN_DISTANCE = 10; // metres: shorter drives are not recorded

export const DEFAULTS = { time: 'night', weather: 'rain', seed: 'neon', traffic: 'medium', quality: 'high', bloom: 'on', rainLevel: 'auto', fogLevel: 'auto', weatherSpeed: 'on', thunder: 'on', sensitivity: 'on', volumetric: 'on', bloomThreshold: 'on', bloomRadius: 'on', reflections: 'on', motionBlur: 'on', shadows: 'auto', textures: 'auto', antialias: 'auto', sound: true, laneAssist: true, headlights: 'auto', camera: 0, paint: 0, mode: 'road', custom: {}, manual: false, telemetry: null /* null: shown on wide screens only */ };

const valid = (r) => r && typeof r.id === 'string' && ['start', 'end', 'distance', 'maxSpeed', 'avgSpeed', 'duration'].every((k) => Number.isFinite(r[k]));

export function makeRecord({ start, end, distance, maxSpeed, duration }) {
  return {
    id: `${start}-${Math.random().toString(36).slice(2, 8)}`, start, end, distance, duration,
    maxSpeed: maxSpeed * 3.6, avgSpeed: duration > 0 ? (distance / duration) * 3.6 : 0,
  };
}

export function summarize(records) {
  const distance = records.reduce((s, r) => s + r.distance, 0), duration = records.reduce((s, r) => s + r.duration, 0);
  return {
    count: records.length, distance, duration,
    maxSpeed: Math.max(0, ...records.map((r) => r.maxSpeed)),
    longest: Math.max(0, ...records.map((r) => r.distance)),
    avgSpeed: duration ? (distance / duration) * 3.6 : 0,
  };
}

export function createStore(backend) {
  const read = (key, fallback) => { try { return JSON.parse(backend.getItem(key)) ?? fallback; } catch { return fallback; } };
  const write = (key, value) => { try { backend.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
  const drop = (key) => { try { backend.removeItem(key); } catch { /* storage blocked */ } };
  const list = () => { const h = read(HISTORY, []); return Array.isArray(h) ? h.filter(valid).sort((a, b) => b.start - a.start) : []; };
  const add = (record) => (record.distance < MIN_DISTANCE ? false : write(HISTORY, [record, ...list().filter((r) => r.id !== record.id)]));
  return {
    list, add,
    remove: (id) => write(HISTORY, list().filter((r) => r.id !== id)),
    clear: () => drop(HISTORY),
    saveDraft: (record) => write(DRAFT, record),
    clearDraft: () => drop(DRAFT),
    /** A drive cut short by a refresh or closed tab is committed on next load. */
    recoverDraft() { const d = read(DRAFT, null); drop(DRAFT); return valid(d) ? add(d) : false; },
    settings: () => {
      const s = { ...DEFAULTS, ...read(SETTINGS, {}) };
      if (s.time === 'day') s.time = DEFAULTS.time; // saved by the earlier version
      return s;
    },
    saveSettings: (s) => write(SETTINGS, s),
  };
}

export const formatDistance = (m) => (m < 1000 ? `${Math.floor(m)} m` : `${(m / 1000).toFixed(2)} km`);
export function formatDuration(sec) {
  const s = Math.floor(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${h ? h + ':' : ''}${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
