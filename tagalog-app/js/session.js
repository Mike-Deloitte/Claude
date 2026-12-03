// Session logic with no DOM. A session is a short run of questions.
// Progress is recorded per answer, so stopping at any point loses nothing.

import { resolveExercise } from './content.js';
import { planSlots } from './assessment.js';
import { uid, shuffle } from './util.js';

export function newSession({ mode, target, stats }) {
  return {
    id: uid(),
    startedAt: Date.now(),
    endedAt: null,
    endReason: null,
    mode,
    modesUsed: [mode],
    target,
    answered: 0,
    correct: 0,
    tally: {},             // area id -> { c: correct, n: answered }
    slots: planSlots(target, stats),
    used: new Set(),
    lastId: null,
    current: null,         // { base, ex, correct, chosen, ... } while a question is up
    phase: 'question',     // 'question' | 'feedback' | 'block' | 'done'
  };
}

export function makeCurrent(base, mode) {
  const ex = resolveExercise(base, mode);
  return {
    base,
    ex,
    correct: null,         // null until answered
    chosen: null,
    placed: [],            // sentence_build: indices into bank, in order
    bank: ex.tokens ? shuffle(ex.tokens.map((t) => ({ t }))) : [],
    leftPick: null,        // matching: selected left item
    wrongRight: null,      // matching: right item just tapped in error
    matchedPairs: new Set(),
    rightOrder: ex.pairs ? shuffle(ex.pairs.map((_, i) => i)) : [],
    hintShown: false,
    typed: '',             // translation: what the learner has typed so far
    autoplayed: false,
    listening: false,
    heard: null,
    alts: [],
  };
}

export function pickExercise({ area, exercises, unlocked, mode, lastSeen, used, avoid, allowRepeat }) {
  const pool = exercises.filter(
    (e) =>
      e.area === area &&
      unlocked.has(e.unitId) &&
      resolveExercise(e, mode) &&
      (allowRepeat ? e.id !== avoid : !used.has(e.id))
  );
  if (!pool.length) return null;
  // Least recently seen first; never-seen exercises first; random tie-break.
  const scored = pool.map((e) => ({ e, t: lastSeen.get(e.id) ?? -1, r: Math.random() }));
  scored.sort((a, b) => a.t - b.t || a.r - b.r);
  return scored[0].e;
}

// Moves to the next question. Sets phase to 'done' when the session should end.
export function nextQuestion(session, ctx) {
  if (session.answered >= session.target) return finish(session, 'complete');
  const primary = session.slots[session.answered];
  const areaOrder = [primary, ...ctx.stats.map((s) => s.id).filter((id) => id !== primary)];
  // First pass: unseen exercises. Second pass: repeats, so a small pool never ends a session early.
  for (const allowRepeat of [false, true]) {
    for (const area of areaOrder) {
      const ex = pickExercise({
        area,
        exercises: ctx.exercises,
        unlocked: ctx.unlocked,
        mode: session.mode,
        lastSeen: ctx.lastSeen,
        used: session.used,
        avoid: session.lastId,
        allowRepeat,
      });
      if (ex) {
        session.used.add(ex.id);
        session.lastId = ex.id;
        session.current = makeCurrent(ex, session.mode);
        session.phase = 'question';
        return session;
      }
    }
  }
  return finish(session, 'no-exercises');
}

// Switching modes keeps progress. The current question is re-shown in the new mode if it can be.
export function setMode(session, mode, ctx) {
  if (session.mode === mode) return;
  session.mode = mode;
  if (!session.modesUsed.includes(mode)) session.modesUsed.push(mode);
  if (session.phase === 'question' && session.current) {
    const base = session.current.base;
    if (resolveExercise(base, mode)) {
      session.current = makeCurrent(base, mode);
    } else {
      session.used.delete(base.id);
      nextQuestion(session, ctx);
    }
  }
}

// Records the result of the current question. Returns the attempt record to store, or null.
export function recordAnswer(session, { correct }) {
  const cur = session.current;
  if (!cur || cur.correct !== null) return null;
  cur.correct = !!correct;
  session.phase = 'feedback';
  session.answered++;
  if (correct) session.correct++;
  const area = cur.ex.area;
  const t = session.tally[area] || (session.tally[area] = { c: 0, n: 0 });
  t.n++;
  if (correct) t.c++;
  return {
    id: uid(),
    ts: Date.now(),
    sessionId: session.id,
    exerciseId: cur.base.id,
    unitId: cur.base.unitId,
    area,
    type: cur.ex.type,
    correct: !!correct,
    mode: session.mode,
    standIn: !!cur.ex.standIn,
  };
}

export function finish(session, reason) {
  session.endedAt = Date.now();
  session.endReason = reason;
  session.phase = 'done';
  session.current = null;
  return session;
}

export function sessionRecord(s) {
  return {
    id: s.id,
    startedAt: s.startedAt,
    endedAt: s.endedAt,
    endReason: s.endReason,
    mode: s.mode,
    modesUsed: s.modesUsed.slice(),
    target: s.target,
    answered: s.answered,
    correct: s.correct,
    tally: s.tally,
  };
}
