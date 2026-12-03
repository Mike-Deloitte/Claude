// Checks lesson content with the same loader the app uses.
// Usage (from the tagalog-app folder):  node tools/check-content.mjs
// Exit code 0 = all content usable; 1 = some items would be skipped.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The app fetches content by relative URL; read the same files from disk here.
globalThis.fetch = async (rel) => {
  const text = fs.readFileSync(path.join(root, rel), 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(text) };
};

const { loadContent, resolveExercise } = await import(pathToFileURL(path.join(root, 'js/content.js')).href);
const content = await loadContent();

console.log(`Units: ${content.units.length}   Exercises usable: ${content.exercises.length}`);
let silentGaps = 0;
for (const u of content.units) {
  const counts = {};
  for (const e of u.exercises) counts[e.area] = (counts[e.area] || 0) + 1;
  const missingAreas = content.areas.map((a) => a.id).filter((id) => !counts[id]);
  const silentSkipped = u.exercises.filter((e) => !resolveExercise(e, 'silent')).length;
  silentGaps += silentSkipped;
  console.log(
    `${u.id}  ${content.areas.map((a) => `${a.id}:${counts[a.id] || 0}`).join('  ')}` +
      (missingAreas.length ? `   MISSING AREAS: ${missingAreas.join(', ')}` : '') +
      (silentSkipped ? `   silent-skipped: ${silentSkipped}` : '')
  );
}

if (content.problems.length) {
  console.log('\nProblems (these items are skipped by the app):');
  for (const p of content.problems) console.log('  - ' + p);
  process.exit(1);
}
if (silentGaps) {
  console.log(`\n${silentGaps} audio exercise(s) have no silent stand-in and are skipped in Silent mode.`);
  process.exit(1);
}
console.log('\nAll content is valid.');
