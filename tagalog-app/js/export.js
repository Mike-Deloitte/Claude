// Backup and restore. A backup is one JSON file with settings, answers, and session history.

export function buildExport({ prefs, attempts, sessions }) {
  return {
    app: 'tagalog-app',
    schema: 1,
    exportedAt: new Date().toISOString(),
    prefs,
    attempts,
    sessions,
  };
}

export function downloadJSON(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Validates a backup file. Throws a readable error if it is not one of ours.
export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!data || data.app !== 'tagalog-app' || !Array.isArray(data.attempts) || !Array.isArray(data.sessions)) {
    throw new Error('This file is not a Tagalog Practice backup.');
  }
  const attempts = data.attempts.filter(
    (a) => a && typeof a.id === 'string' && typeof a.exerciseId === 'string' && typeof a.area === 'string' && typeof a.ts === 'number'
  );
  const sessions = data.sessions.filter((s) => s && typeof s.id === 'string');
  return {
    attempts,
    sessions,
    prefs: data.prefs && typeof data.prefs === 'object' ? data.prefs : null,
    skipped: data.attempts.length - attempts.length + (data.sessions.length - sessions.length),
  };
}
