// App controller: state, navigation, and event handling. Screens are rendered by views.js.

import { initDB, getAll, putMany, loadPrefs, savePrefs, clearStores, DEFAULT_PREFS } from './db.js';
import { loadContent } from './content.js';
import { areaStats, unlockedUnits, suggestLength, BLOCK_SIZE } from './assessment.js';
import { detectVoices, speak, listen, recognitionSupported } from './audio.js';
import { buildExport, parseImport, downloadJSON } from './export.js';
import { newSession, nextQuestion, setMode, recordAnswer, finish, sessionRecord } from './session.js';
import * as views from './views.js';
import { fileDate, normalize } from './util.js';

const S = {
  content: null,
  loadError: '',
  prefs: { ...DEFAULT_PREFS },
  attempts: [],
  sessions: [],
  audio: { status: 'checking' },
  homeMode: 'silent',
  homeCount: 10,
  session: null,      // active session, or null
  sessionCtx: null,   // lookup data for the active session
  results: null,      // finished session shown on the results screen
  screen: null,       // null (use hash route) | 'session' | 'results'
  dataMsg: '',
};

const root = document.getElementById('app');
const toastEl = document.getElementById('toast');
const logErr = (err) => console.warn('Save failed:', err);

// ---------- derived data ----------

function audioOK() {
  const s = S.audio.status;
  return s === 'ok' || (s === 'no-voice' && S.prefs.allowFallbackVoice);
}

function derive() {
  const stats = areaStats(S.attempts, S.content.areas);
  const unlocked = unlockedUnits(S.content.units, S.attempts);
  const sugg = suggestLength(S.prefs.minutes, S.sessions);
  return { stats, unlocked, sugg, audioOK: audioOK() };
}

function buildCtx() {
  const { stats, unlocked } = derive();
  const lastSeen = new Map();
  for (const a of S.attempts) {
    const t = lastSeen.get(a.exerciseId);
    if (t === undefined || a.ts > t) lastSeen.set(a.exerciseId, a.ts);
  }
  return { stats, unlocked, lastSeen, exercises: S.content.exercises };
}

// ---------- feedback and persistence ----------

let toastTimer = null;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastEl.hidden = true), 3500);
}

function upsertLocal(list, rec, key = 'id') {
  const i = list.findIndex((x) => x[key] === rec[key]);
  if (i >= 0) list[i] = rec;
  else list.push(rec);
}

function saveSession() {
  if (!S.session) return;
  const rec = sessionRecord(S.session);
  upsertLocal(S.sessions, rec);
  putMany('sessions', [rec]).catch(logErr);
}

function recordAndSave(correct) {
  const rec = recordAnswer(S.session, { correct });
  if (!rec) return;
  S.attempts.push(rec);
  S.sessionCtx.lastSeen.set(rec.exerciseId, rec.ts);
  putMany('attempts', [rec]).catch(logErr);
  saveSession();
}

function openQuestion() {
  const c = S.session?.current;
  return c && c.correct === null ? c : null;
}

function say(text, slow) {
  speak(text, { slow: slow || S.prefs.slowAudio }).then((ok) => {
    if (!ok) toast('Audio did not play. Try Replay, or switch to silent mode.');
  });
}

// ---------- session flow ----------

function startSession() {
  if (S.session) {
    S.screen = 'session';
    return;
  }
  if (S.homeMode === 'full' && !audioOK()) {
    toast('Full mode needs a Tagalog voice on this device.');
    return;
  }
  const ctx = buildCtx();
  const s = newSession({ mode: S.homeMode, target: S.homeCount, stats: ctx.stats });
  S.session = s;
  S.sessionCtx = ctx;
  S.results = null;
  S.screen = 'session';
  nextQuestion(s, ctx);
  if (s.phase === 'done') return finishSession(s.endReason);
  saveSession();
}

function finishSession(reason) {
  const s = S.session;
  if (!s) return;
  finish(s, reason);
  saveSession();
  S.results = s;
  S.session = null;
  S.sessionCtx = null;
  S.screen = 'results';
}

function advance() {
  const s = S.session;
  nextQuestion(s, S.sessionCtx);
  if (s.phase === 'done') return finishSession(s.endReason);
  saveSession();
}

function next() {
  const s = S.session;
  if (!s || s.phase !== 'feedback') return;
  if (s.answered < s.target && s.answered % BLOCK_SIZE === 0) {
    s.phase = 'block';
    saveSession();
    return;
  }
  advance();
}

function switchMode() {
  const s = S.session;
  if (!s) return;
  const target = s.mode === 'full' ? 'silent' : 'full';
  if (target === 'full' && !audioOK()) {
    toast('Full mode needs a Tagalog voice on this device.');
    return;
  }
  setMode(s, target, S.sessionCtx);
  if (s.phase === 'done') return finishSession(s.endReason);
  saveSession();
}

// ---------- answering ----------

function choose(i) {
  const c = openQuestion();
  if (!c) return;
  c.chosen = i;
  recordAndSave(i === c.ex.answer);
}

function matchLeft(i) {
  const c = openQuestion();
  if (!c || c.matchedPairs.has(i)) return;
  c.leftPick = i;
  c.wrongRight = null;
}

function matchRight(k) {
  const c = openQuestion();
  if (!c || c.leftPick === null) return;
  const pair = c.rightOrder[k];
  if (c.matchedPairs.has(pair)) return;
  if (c.leftPick === pair) {
    c.matchedPairs.add(pair);
    c.leftPick = null;
    if (c.matchedPairs.size === c.ex.pairs.length) recordAndSave(c.mistakesCount ? false : true);
  } else {
    c.leftPick = null;
    c.wrongRight = k;
    c.mistakesCount = (c.mistakesCount || 0) + 1;
  }
}

function placeTile(p) {
  const c = openQuestion();
  if (!c || c.placed.includes(p)) return;
  c.placed.push(p);
}

function unplaceTile(pos) {
  const c = openQuestion();
  if (!c) return;
  c.placed.splice(pos, 1);
}

function checkBuild() {
  const c = openQuestion();
  if (!c || c.placed.length !== c.bank.length) return;
  const words = c.placed.map((p) => c.bank[p].t);
  const ok = c.ex.answers.some((a) => a.length === words.length && a.every((w, i) => w === words[i]));
  recordAndSave(ok);
}

function checkTranslation(value) {
  const c = openQuestion();
  if (!c) return;
  const text = String(value ?? '').trim();
  if (!text) {
    toast('Type your answer first.');
    return;
  }
  const ok = c.ex.accept.some((a) => normalize(a) === normalize(text));
  recordAndSave(ok);
}

function rate(v) {
  const c = openQuestion();
  if (!c) return;
  recordAndSave(v === 1);
}

function listenMe() {
  const c = openQuestion();
  if (!c || c.listening) return;
  c.listening = true;
  render();
  listen()
    .then((alts) => {
      c.alts = alts;
      c.heard = alts[0] || '';
    })
    .catch(() => {
      c.heard = null;
      toast('Could not hear that. You can still rate yourself.');
    })
    .finally(() => {
      c.listening = false;
      render();
    });
}

// ---------- settings and data ----------

function updatePref(key, el) {
  const value =
    el.type === 'checkbox' ? el.checked
    : key === 'minutes' ? Number(el.value)
    : el.value;
  S.prefs = { ...S.prefs, [key]: value };
  savePrefs(S.prefs).catch(logErr);
  if (key === 'minutes') S.homeCount = derive().sugg.count;
  if (key === 'defaultMode' && audioOK()) S.homeMode = value;
  if (key === 'allowFallbackVoice' && value) S.homeMode = S.prefs.defaultMode;
  if (key === 'speechRecognition' && value && !recognitionSupported()) {
    toast('Speech recognition is not supported in this browser.');
  }
}

async function reload() {
  S.attempts = await getAll('attempts');
  S.sessions = await getAll('sessions');
}

async function importFile(file) {
  try {
    const data = parseImport(await file.text());
    await putMany('attempts', data.attempts);
    await putMany('sessions', data.sessions);
    if (data.prefs) {
      S.prefs = { ...DEFAULT_PREFS, ...data.prefs };
      await savePrefs(S.prefs);
    }
    await reload();
    S.homeCount = derive().sugg.count;
    const skipped = data.skipped ? ` ${data.skipped} unreadable entries were skipped.` : '';
    S.dataMsg = `Imported ${data.attempts.length} answers and ${data.sessions.length} sessions.${skipped} Anything already on this device with the same ID was updated, not duplicated.`;
  } catch (err) {
    S.dataMsg = err.message;
  }
}

async function resetProgress() {
  if (!confirm('Erase all answers and session history on this device? This cannot be undone unless you have exported a backup.')) return;
  await clearStores(['attempts', 'sessions']);
  S.attempts = [];
  S.sessions = [];
  S.dataMsg = 'Progress erased. Your settings were kept.';
}

// ---------- rendering and events ----------

function autoplay() {
  const c = openQuestion();
  if (!c || S.screen !== 'session' || S.session.mode !== 'full' || !audioOK()) return;
  if (c.autoplayed || !c.ex.say) return;
  c.autoplayed = true;
  say(c.ex.say, false);
}

function render() {
  if (!S.content) {
    root.innerHTML = views.loadingView(S);
    return;
  }
  const d = derive();
  const route = location.hash.replace(/^#\//, '') || 'home';
  let html;
  if (S.screen === 'session' && S.session) html = views.sessionView(S, d);
  else if (S.screen === 'results' && S.results) html = views.resultsView(S, d);
  else if (route === 'lessons') html = views.lessonsView(S, d);
  else if (route === 'progress') html = views.progressView(S, d);
  else if (route === 'settings') html = views.settingsView(S, d);
  else html = views.homeView(S, d);
  root.innerHTML = html;
  autoplay();
}

async function handle(action, d) {
  switch (action) {
    case 'set-home-mode':
      if (d.mode === 'full' && !audioOK()) toast('Full mode needs a Tagalog voice on this device.');
      else S.homeMode = d.mode;
      break;
    case 'home-count':
      S.homeCount = Math.min(30, Math.max(5, S.homeCount + Number(d.delta)));
      break;
    case 'home-count-reset':
      S.homeCount = derive().sugg.count;
      break;
    case 'start':
      S.results = null;
      startSession();
      break;
    case 'resume':
      S.screen = 'session';
      break;
    case 'home':
      S.results = null;
      S.screen = null;
      if (location.hash !== '#/home') location.hash = '#/home';
      break;
    case 'enable-fallback':
      S.prefs = { ...S.prefs, allowFallbackVoice: true };
      savePrefs(S.prefs).catch(logErr);
      S.homeMode = S.prefs.defaultMode;
      break;
    case 'play':
      say(d.text, d.slow === '1');
      break;

    case 'choose': choose(Number(d.index)); break;
    case 'match-left': matchLeft(Number(d.index)); break;
    case 'match-right': matchRight(Number(d.index)); break;
    case 'place': placeTile(Number(d.bank)); break;
    case 'unplace': unplaceTile(Number(d.pos)); break;
    case 'check-build': checkBuild(); break;
    case 'rate': rate(Number(d.value)); break;
    case 'listen-me': listenMe(); break;
    case 'hint': {
      const c = S.session?.current;
      if (c) c.hintShown = true;
      break;
    }
    case 'next': next(); break;
    case 'continue-block': advance(); break;
    case 'stop': finishSession('user-stopped'); break;
    case 'switch-mode': switchMode(); break;

    case 'export':
      downloadJSON(
        buildExport({ prefs: S.prefs, attempts: S.attempts, sessions: S.sessions }),
        `tagalog-progress-${fileDate()}.json`
      );
      S.dataMsg = 'Backup downloaded. On iPhone, find it in the Files app or Downloads.';
      break;
    case 'reset-progress':
      await resetProgress();
      break;
  }
}

root.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  await handle(el.dataset.action, el.dataset);
  render();
});

root.addEventListener('submit', (e) => {
  if (e.target.id !== 'translate-form') return;
  e.preventDefault();
  checkTranslation(new FormData(e.target).get('answer'));
  render();
});

// Only settings and the import picker re-render on change. Re-rendering on every
// change would wipe a typed answer when the input loses focus (tapping Check).
root.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset && t.dataset.pref) {
    updatePref(t.dataset.pref, t);
    render();
  } else if (t.id === 'import-file' && t.files && t.files[0]) {
    await importFile(t.files[0]);
    t.value = '';
    render();
  }
});

// Keep what the learner has typed in state, so it survives any re-render.
root.addEventListener('input', (e) => {
  if (e.target.name !== 'answer') return;
  const c = openQuestion();
  if (c) c.typed = e.target.value;
});

window.addEventListener('hashchange', () => {
  S.screen = null;
  render();
});

// ---------- boot ----------

async function boot() {
  root.innerHTML = views.loadingView(S);
  await initDB();
  S.prefs = await loadPrefs();
  S.attempts = await getAll('attempts');
  S.sessions = await getAll('sessions');

  // Sessions left open by a closed browser are closed now so they still count.
  const orphans = S.sessions.filter((s) => !s.endedAt);
  if (orphans.length) {
    const now = Date.now();
    orphans.forEach((o) => {
      o.endedAt = now;
      o.endReason = 'closed';
    });
    putMany('sessions', orphans).catch(logErr);
  }

  S.audio = await detectVoices();
  try {
    S.content = await loadContent();
  } catch (err) {
    console.error(err);
    S.loadError = 'We could not load the lessons. Connect to the internet once so the app can save them for offline use.';
  }

  if (S.content) {
    S.homeMode = audioOK() ? S.prefs.defaultMode : 'silent';
    S.homeCount = derive().sugg.count;
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(logErr);
  }
  render();
}

boot();
