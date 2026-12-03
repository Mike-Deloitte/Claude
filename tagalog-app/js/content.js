// Loads lesson content from content/*.json and checks it.
// Bad exercises are skipped and reported in `problems`, so one typo never breaks the app.

export const AUDIO_TYPES = new Set(['listen_choice', 'speak']);
const TYPES = new Set(['multiple_choice', 'fill_blank', 'sentence_build', 'matching', 'translation', 'listen_choice', 'speak']);

async function fetchJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function loadContent() {
  const meta = await fetchJSON('content/meta.json');
  const areas = meta.areas;
  const areaIds = new Set(areas.map((a) => a.id));
  const problems = [];
  const units = [];

  for (const path of meta.units) {
    try {
      const unit = checkUnit(await fetchJSON(path), path, areaIds, problems);
      if (unit) units.push(unit);
    } catch (err) {
      problems.push(`${path}: ${err.message}`);
    }
  }

  units.sort((a, b) => a.order - b.order);
  const exercises = [];
  for (const u of units) {
    for (const ex of u.exercises) exercises.push({ ...ex, unitId: u.id, unitTitle: u.title, unitOrder: u.order });
  }
  return { meta, areas, units, exercises, problems };
}

function checkUnit(u, path, areaIds, problems) {
  if (!u || typeof u.id !== 'string' || typeof u.order !== 'number' || !Array.isArray(u.exercises)) {
    problems.push(`${path}: needs id, order, and exercises`);
    return null;
  }
  const ok = [];
  for (const ex of u.exercises) {
    const err = checkExercise(ex, areaIds);
    if (err) problems.push(`${u.id} ${ex?.id ?? '(no id)'}: ${err}`);
    else ok.push(ex);
  }
  return { ...u, phrases: Array.isArray(u.phrases) ? u.phrases : [], exercises: ok };
}

function checkExercise(ex, areaIds) {
  if (!ex || typeof ex.id !== 'string') return 'missing id';
  if (!areaIds.has(ex.area)) return `unknown area "${ex.area}"`;
  return checkShape(ex);
}

function checkShape(ex) {
  if (!TYPES.has(ex.type)) return `unknown type "${ex.type}"`;
  switch (ex.type) {
    case 'multiple_choice':
    case 'fill_blank':
    case 'listen_choice':
      if (!Array.isArray(ex.options) || ex.options.length < 2) return 'needs at least 2 options';
      if (!Number.isInteger(ex.answer) || ex.answer < 0 || ex.answer >= ex.options.length) return 'answer must be an option index';
      break;
    case 'sentence_build':
      if (!Array.isArray(ex.tokens) || !Array.isArray(ex.answers) || !ex.answers.length) return 'needs tokens and answers';
      if (ex.answers.some((a) => a.length !== ex.tokens.length || a.some((t) => !ex.tokens.includes(t)))) return 'each answer must use exactly the tokens';
      break;
    case 'matching':
      if (!Array.isArray(ex.pairs) || ex.pairs.length < 2 || ex.pairs.some((p) => !Array.isArray(p) || p.length !== 2)) return 'needs pairs [tagalog, english]';
      break;
    case 'translation':
      if (!Array.isArray(ex.accept) || !ex.accept.length) return 'needs an accept list';
      break;
    case 'speak':
      if (typeof ex.say !== 'string') return 'needs say';
      break;
  }
  if (ex.type === 'listen_choice' && typeof ex.say !== 'string') return 'needs say';
  if (ex.display === 'tagalog' && typeof ex.text !== 'string') return 'display "tagalog" needs text';
  if (ex.silent) {
    if (AUDIO_TYPES.has(ex.silent.type)) return 'silent variant cannot use audio';
    const err = checkShape(ex.silent);
    if (err) return `silent variant: ${err}`;
  }
  return null;
}

// Returns the version of an exercise to show in this mode, or null if it cannot be shown.
// Audio exercises swap to their silent stand-in; everything else is shown as is.
export function resolveExercise(ex, mode) {
  if (!AUDIO_TYPES.has(ex.type) || mode !== 'silent') return ex;
  if (!ex.silent) return null;
  return {
    ...ex.silent,
    id: ex.id,
    area: ex.area,
    unitId: ex.unitId,
    unitTitle: ex.unitTitle,
    unitOrder: ex.unitOrder,
    standIn: true,
    audioType: ex.type,
  };
}
