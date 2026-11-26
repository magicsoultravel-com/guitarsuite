const SESSION_KEY = 'guitarsuite-session';
/** v3: layout + rail replace the v2 modules/zoom/dockOrders blob. */
export const SESSION_VERSION = 3;

let sessionActive = false;
let restoring = false;
/** @type {() => object} */
let musicalCollector = () => ({});

function readRaw() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function isSessionInitialized() {
  return readRaw()?.initialized === true;
}

function writeSession(data) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(data));
  } catch { /* quota / private mode */ }
}

export function isRestoring() {
  return restoring;
}

/** Register collector for musical session fields (roots, song, manual notes). */
export function setMusicalCollector(fn) {
  musicalCollector = typeof fn === 'function' ? fn : () => ({});
}

/** Persist the whole session. Called after any user-driven layout change. */
export function touchSession(layout = null, rail = null) {
  if (restoring) return;
  sessionActive = true;
  writeSession({
    version: SESSION_VERSION,
    initialized: true,
    layout,
    rail,
    musical: musicalCollector(),
    savedAt: Date.now(),
  });
}

/**
 * @param {(layout: object|null, rail: object|null, raw: object) => void} applyLayout
 * @param {(musical: object) => void} [applyMusical]
 */
export function restoreSession(applyLayout, applyMusical) {
  const data = readRaw();
  if (!data?.initialized) return;

  sessionActive = true;
  restoring = true;
  try {
    if (typeof applyLayout === 'function') applyLayout(data.layout ?? null, data.rail ?? null, data);
    if (typeof applyMusical === 'function' && data.musical && typeof data.musical === 'object') {
      applyMusical(data.musical);
    }
  } finally {
    restoring = false;
  }
}

/** Backstop flush: pagehide/visibilitychange cover iOS and bfcache. */
export function initSessionPersistence(collect) {
  const flush = () => {
    if (!sessionActive && !isSessionInitialized()) return;
    collect();
  };
  window.addEventListener('beforeunload', flush);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
}
