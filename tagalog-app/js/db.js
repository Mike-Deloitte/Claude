// On-device storage using IndexedDB. Nothing is sent over the network.
// If IndexedDB is unavailable (some private windows), falls back to memory and sets storage.persistent = false.

const DB_NAME = 'tagalog-app';
const DB_VERSION = 1;
const KEY = { attempts: 'id', sessions: 'id', settings: 'key' };

export const DEFAULT_PREFS = {
  defaultMode: 'full',        // 'full' | 'silent'
  minutes: 10,                // time available per session: 5, 10, 15, or 20
  slowAudio: false,           // play audio at slow speed by default
  allowFallbackVoice: false,  // use the device's default voice when no Tagalog voice is installed
  speechRecognition: false,   // optional: try speech recognition for pronunciation (off by default)
};

export const storage = { persistent: true };
let db = null;
let mem = null;

export async function initDB() {
  try {
    db = await openDB();
  } catch (err) {
    console.warn('IndexedDB unavailable; using memory only.', err);
    mem = { attempts: new Map(), sessions: new Map(), settings: new Map() };
    storage.persistent = false;
  }
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in self)) return reject(new Error('no IndexedDB'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains('attempts')) {
        const s = d.createObjectStore('attempts', { keyPath: 'id' });
        s.createIndex('area', 'area');
        s.createIndex('ts', 'ts');
      }
      if (!d.objectStoreNames.contains('sessions')) d.createObjectStore('sessions', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('settings')) d.createObjectStore('settings', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('database blocked'));
  });
}

export function getAll(store) {
  if (mem) return Promise.resolve([...mem[store].values()]);
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readonly');
    const req = t.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export function getOne(store, key) {
  if (mem) return Promise.resolve(mem[store].get(key) ?? null);
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readonly');
    const req = t.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export function putMany(store, items) {
  if (!items.length) return Promise.resolve();
  if (mem) {
    for (const it of items) mem[store].set(it[KEY[store]], it);
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    const os = t.objectStore(store);
    for (const it of items) os.put(it);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export function clearStores(stores) {
  if (mem) {
    for (const s of stores) mem[s].clear();
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, 'readwrite');
    for (const s of stores) t.objectStore(s).clear();
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function loadPrefs() {
  const row = await getOne('settings', 'prefs');
  if (!row) return { ...DEFAULT_PREFS };
  const { key, ...rest } = row;
  return { ...DEFAULT_PREFS, ...rest };
}

export function savePrefs(prefs) {
  return putMany('settings', [{ key: 'prefs', ...prefs }]);
}
