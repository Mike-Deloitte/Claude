// Assessment rules. Deliberately simple and transparent:
//  - Each area's score is accuracy over the last 30 answers in that area.
//  - Weaker areas get more of the next session's questions.
//  - About 20% of questions revisit the strongest area, so strengths don't fade.
//  - A unit unlocks after 6+ answers in the previous unit with 70%+ correct.

import { shuffle } from './util.js';

export const RECENT_WINDOW = 30;
export const UNLOCK_MIN_ATTEMPTS = 6;
export const UNLOCK_ACCURACY = 0.7;
export const REVISIT_SHARE = 0.2;
export const BLOCK_SIZE = 5;

export function groupBy(list, fn) {
  const m = new Map();
  for (const x of list) {
    const k = fn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

export function areaStats(attempts, areas) {
  const byArea = groupBy(attempts, (a) => a.area);
  return areas.map((area) => {
    const mine = (byArea.get(area.id) || []).slice().sort((a, b) => b.ts - a.ts);
    const recent = mine.slice(0, RECENT_WINDOW);
    const recentCorrect = recent.filter((a) => a.correct).length;
    return {
      id: area.id,
      label: area.label,
      lifetime: mine.length,
      lifetimeCorrect: mine.filter((a) => a.correct).length,
      recentCount: recent.length,
      recentAccuracy: recent.length ? recentCorrect / recent.length : null,
    };
  });
}

// Weakness: 0 = strong, 1 = weak. Areas with no data count as middling (0.5).
export function weakness(s) {
  return s.recentAccuracy == null ? 0.5 : 1 - s.recentAccuracy;
}

export function weakestAreas(stats, n = 2) {
  return stats.slice().sort((a, b) => weakness(b) - weakness(a)).slice(0, n);
}

export function unlockedUnits(units, attempts) {
  const byUnit = groupBy(attempts, (a) => a.unitId);
  const open = new Set();
  units.forEach((u, i) => {
    if (i === 0) {
      open.add(u.id);
      return;
    }
    const prev = units[i - 1];
    if (!open.has(prev.id)) return;
    const pa = byUnit.get(prev.id) || [];
    const acc = pa.length ? pa.filter((a) => a.correct).length / pa.length : 0;
    if (pa.length >= UNLOCK_MIN_ATTEMPTS && acc >= UNLOCK_ACCURACY) open.add(u.id);
  });
  return open;
}

// Returns an array of area ids, one per question in the session.
export function planSlots(count, stats) {
  const known = stats.filter((s) => s.recentAccuracy !== null && s.recentCount >= 3);
  const revisitN = known.length >= 2 && count >= 5 ? Math.max(1, Math.round(count * REVISIT_SHARE)) : 0;
  const mainN = count - revisitN;

  const weights = stats.map((s) => ({ id: s.id, w: weakness(s) + 0.15 }));
  const total = weights.reduce((t, x) => t + x.w, 0);
  const raw = weights.map((x) => (mainN * x.w) / total);
  const counts = raw.map(Math.floor);
  let left = mainN - counts.reduce((a, b) => a + b, 0);
  raw
    .map((r, i) => [r - Math.floor(r), i])
    .sort((a, b) => b[0] - a[0])
    .slice(0, left)
    .forEach(([, i]) => counts[i]++);

  const slots = [];
  weights.forEach((x, i) => {
    for (let k = 0; k < counts[i]; k++) slots.push(x.id);
  });
  if (revisitN) {
    const strongest = known.slice().sort((a, b) => b.recentAccuracy - a.recentAccuracy)[0];
    for (let k = 0; k < revisitN; k++) slots.push(strongest.id);
  }
  return shuffle(slots);
}

// Suggests a session length from the time the user has, adjusted by how many
// questions they usually finish in recent sessions.
export function suggestLength(minutes, sessions) {
  const finished = sessions
    .filter((s) => s.endedAt && s.answered > 0)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, 5);
  if (finished.length < 3) {
    return { count: minutes, reason: `${minutes} exercises for your ${minutes}-minute slot. We'll fine-tune after a few sessions.` };
  }
  const avg = finished.reduce((s, x) => s + x.answered, 0) / finished.length;
  if (avg < minutes * 0.7) {
    const count = Math.max(5, Math.round(avg / 5) * 5);
    return { count, reason: `You usually finish about ${Math.round(avg)} exercises, so we suggest ${count}. Adjust anytime.` };
  }
  return { count: minutes, reason: `Matches your ${minutes}-minute slot. You usually finish about ${Math.round(avg)}.` };
}
