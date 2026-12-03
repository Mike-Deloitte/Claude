// HTML for each screen. Pure functions of app state: no storage or audio calls here.
// Event handling lives in app.js (buttons use data-action attributes).

import { esc, pct, normalize } from './util.js';
import { weakestAreas } from './assessment.js';
import { storage } from './db.js';
import { recognitionSupported } from './audio.js';

const NAV = [
  ['home', 'Home', '🏠'],
  ['lessons', 'Lessons', '📚'],
  ['progress', 'Progress', '📈'],
  ['settings', 'Settings', '⚙️'],
];

function nav(route) {
  return `<nav class="nav" aria-label="Main">${NAV.map(
    ([id, label, icon]) => `<a href="#/${id}" ${route === id ? 'aria-current="page"' : ''}><span>${icon} ${label}</span></a>`
  ).join('')}</nav>`;
}

function areaLabel(S, id) {
  return S.content.areas.find((a) => a.id === id)?.label ?? id;
}

export function loadingView(S) {
  if (S.loadError) {
    return `<section class="card"><h1>Almost there</h1><p>${esc(S.loadError)}</p><button class="btn primary" data-action="home">Try again</button></section>`;
  }
  return `<section class="card"><p class="muted">Loading your lessons…</p></section>`;
}

export function homeView(S, d) {
  const banners = [];
  if (!storage.persistent) {
    banners.push(`<div class="banner">This browser is not saving data between visits. Export a backup often.</div>`);
  }
  if (S.audio.status === 'unsupported') {
    banners.push(`<div class="banner">This browser cannot play audio, so sessions use silent mode.</div>`);
  } else if (S.audio.status === 'no-voice' && !S.prefs.allowFallbackVoice) {
    banners.push(`<div class="banner">
      <strong>No Tagalog voice found on this device.</strong>
      <p class="small">Silent mode is on, because pronunciation is hard to judge without a Tagalog voice. You can use the device's default voice instead, which may sound less natural.</p>
      <button class="btn small" data-action="enable-fallback">Use the default voice anyway</button>
    </div>`);
  }
  if (S.content.problems.length) {
    banners.push(`<div class="banner small">${S.content.problems.length} lesson item(s) were skipped because they have errors. See the README for the format.</div>`);
  }

  const silentWhy =
    !d.audioOK && S.prefs.defaultMode === 'full'
      ? `<p class="small muted">Silent is selected because no Tagalog voice is available.</p>`
      : '';

  const focus = weakestAreas(d.stats, 2);
  const focusText = d.stats.every((s) => s.recentCount === 0)
    ? 'Answer a few questions and we will start tracking where to focus.'
    : `Next session we'll spend more time on ${focus.map((a) => `<strong>${esc(a.label)}</strong>`).join(' and ')}. Strong areas still get a quick review.`;

  const resume = S.session
    ? `<section class="card"><h2>Session in progress</h2><p class="small">${S.session.answered} of ${S.session.target} done. Your answers are saved.</p><button class="btn primary" data-action="resume">Resume</button></section>`
    : '';

  return `
    <section class="hero">
      <h1>Kumusta!</h1>
      <p class="muted">Short practice for everyday Tagalog. Everything stays on this device.</p>
    </section>
    ${banners.join('')}
    ${resume}
    <section class="card">
      <h2>Session mode</h2>
      <div class="segmented" role="group" aria-label="Session mode">
        <button aria-pressed="${S.homeMode === 'full'}" data-action="set-home-mode" data-mode="full" ${d.audioOK ? '' : 'disabled'}>🔊 Full<br><small>with audio</small></button>
        <button aria-pressed="${S.homeMode === 'silent'}" data-action="set-home-mode" data-mode="silent">🤫 Silent<br><small>reading &amp; writing</small></button>
      </div>
      ${silentWhy}
      <p class="small muted">${S.homeMode === 'full'
        ? 'Includes listening and speaking practice. Put your phone on speaker or use earphones.'
        : 'No sound and no speaking. Listening and pronunciation are practiced by reading instead.'}</p>
    </section>
    <section class="card">
      <h2>Session length</h2>
      <div class="stepper">
        <button data-action="home-count" data-delta="-5" aria-label="Fewer exercises">−</button>
        <div class="center">
          <div class="big-num">${S.homeCount}</div>
          <div class="muted small">exercises · about ${S.homeCount} min</div>
        </div>
        <button data-action="home-count" data-delta="5" aria-label="More exercises">+</button>
      </div>
      <p class="small muted">${esc(d.sugg.reason)}</p>
      ${S.homeCount !== d.sugg.count ? `<button class="btn link" data-action="home-count-reset">Use the suggestion (${d.sugg.count})</button>` : ''}
    </section>
    <section class="card">
      <h2>Focus</h2>
      <p>${focusText}</p>
    </section>
    <div class="stack">
      <button class="btn primary big" data-action="start">Start session</button>
    </div>
    ${nav('home')}`;
}

export function lessonsView(S, d) {
  const units = S.content.units
    .map((u) => {
      const open = d.unlocked.has(u.id);
      const phrases = u.phrases
        .map(
          (p) => `<div class="phrase">
            <div>
              <div class="tl-small"><strong>${esc(p.tl)}</strong></div>
              <div>${esc(p.en)}</div>
              ${p.note ? `<div class="small muted">${esc(p.note)}</div>` : ''}
            </div>
            ${d.audioOK ? `<button class="btn small ghost" data-action="play" data-text="${esc(p.tl)}" aria-label="Play ${esc(p.tl)}">🔊</button>` : ''}
          </div>`
        )
        .join('');
      return `<details class="card">
        <summary>${esc(u.title)} <span class="muted small">&nbsp;${esc(u.titleTl)}</span>${open ? '' : ' 🔒'}</summary>
        <p class="muted">${esc(u.summary)}</p>
        ${open ? '' : '<p class="small muted">Unlocks after 6+ answers in the previous unit at 70% or better.</p>'}
        ${phrases || '<p class="small muted">No phrases yet.</p>'}
      </details>`;
    })
    .join('');
  return `<h1>Lessons</h1><p class="muted">Key phrases for each unit. Tap 🔊 to hear them${d.audioOK ? '' : ' (audio is off on this device)'}.</p>${units}${nav('lessons')}`;
}

function statusWord(a) {
  if (a.recentCount === 0) return 'No answers yet. Any area is a good place to start.';
  if (a.recentAccuracy < 0.5) return 'Just starting. Regular practice will help.';
  if (a.recentAccuracy < 0.75) return 'Getting there. Keep going.';
  return 'Solid. We will still review it now and then.';
}

export function progressView(S, d) {
  const finished = S.sessions.filter((s) => s.endedAt);
  const answered = S.attempts.length;
  const unlockedCount = d.unlocked.size;
  const areas = d.stats
    .map(
      (a) => `<div class="card">
        <div class="row between"><strong>${esc(a.label)}</strong><span class="muted small">${a.recentCount ? `${pct(a.recentAccuracy)} recent` : 'Not started'}</span></div>
        <div class="bar" role="img" aria-label="${esc(a.label)} recent accuracy ${pct(a.recentAccuracy)}"><span style="width:${a.recentAccuracy == null ? 0 : Math.round(a.recentAccuracy * 100)}%"></span></div>
        <p class="small muted">${statusWord(a)} ${a.lifetime ? `(${a.lifetime} answers so far)` : ''}</p>
      </div>`
    )
    .join('');
  return `<h1>Your progress</h1>
    <p class="muted small">Based on your last ${30} answers in each area. Progress can move up or down, and that's normal.</p>
    ${areas}
    <section class="card">
      <div class="row between"><span>Sessions finished</span><strong>${finished.length}</strong></div>
      <div class="row between"><span>Answers recorded</span><strong>${answered}</strong></div>
      <div class="row between"><span>Units unlocked</span><strong>${unlockedCount} of ${S.content.units.length}</strong></div>
    </section>
    ${nav('progress')}`;
}

export function settingsView(S, d) {
  const p = S.prefs;
  const audioLine =
    S.audio.status === 'ok' ? 'Found a Tagalog voice on this device.'
    : S.audio.status === 'no-voice' ? 'No Tagalog voice installed. Install one in your device’s speech or language settings for better audio.'
    : 'This browser does not support speech playback.';
  return `<h1>Settings</h1>

    <section class="card">
      <h2>Defaults</h2>
      <fieldset class="field">
        <legend>Default session mode</legend>
        <label class="radio"><input type="radio" name="defaultMode" data-pref="defaultMode" value="full" ${p.defaultMode === 'full' ? 'checked' : ''}> 🔊 Full (audio)</label>
        <label class="radio"><input type="radio" name="defaultMode" data-pref="defaultMode" value="silent" ${p.defaultMode === 'silent' ? 'checked' : ''}> 🤫 Silent (reading &amp; writing)</label>
        <p class="small muted">You can change the mode at the start of any session.</p>
      </fieldset>
      <label class="field">Time per session
        <select data-pref="minutes">
          ${[5, 10, 15, 20].map((m) => `<option value="${m}" ${p.minutes === m ? 'selected' : ''}>${m} minutes</option>`).join('')}
        </select>
      </label>
      <label class="radio"><input type="checkbox" data-pref="slowAudio" ${p.slowAudio ? 'checked' : ''}> Play audio slowly by default</label>
    </section>

    <section class="card">
      <h2>Audio</h2>
      <p class="small">${esc(audioLine)}</p>
      <label class="radio"><input type="checkbox" data-pref="allowFallbackVoice" ${p.allowFallbackVoice ? 'checked' : ''}> Use the device's default voice if no Tagalog voice is found</label>
      ${recognitionSupported()
        ? `<label class="radio"><input type="checkbox" data-pref="speechRecognition" ${p.speechRecognition ? 'checked' : ''}> Try speech recognition for pronunciation (experimental)</label>
           <p class="small muted">It works mainly on Android Chrome. Your voice is processed by the browser’s speech service. Self-rating always works.</p>`
        : `<p class="small muted">Speech recognition is not available in this browser, so pronunciation is self-rated.</p>`}
    </section>

    <section class="card">
      <h2>Your data</h2>
      <p class="small">All progress is stored only on this device. Nothing is uploaded and there is no account.</p>
      <p class="small"><strong>Warning:</strong> clearing your browser or site data erases your progress unless you have exported a backup first.</p>
      <div class="stack">
        <button class="btn primary" data-action="export">Export my progress</button>
        <label class="btn" for="import-file">Import a backup</label>
        <input id="import-file" class="sr-only" type="file" accept="application/json,.json">
      </div>
      <p class="small muted">Export saves a file to your device. To move to a new phone, export here, send the file to yourself (email or cloud storage), then import it on the new phone. Importing adds to what is already there and never deletes anything.</p>
      ${S.dataMsg ? `<p class="banner small" role="status">${esc(S.dataMsg)}</p>` : ''}
      <button class="btn ghost" data-action="reset-progress">Erase all progress on this device</button>
    </section>
    ${nav('settings')}`;
}

function questionHtml(S, c, locked) {
  const ex = c.ex;
  const unit = ex.unitTitle ? ` · ${esc(ex.unitTitle)}` : '';
  const head = `<p class="muted small">${esc(areaLabel(S, ex.area))}${unit}</p>${ex.standIn ? '<p><span class="tag">Reading stand-in for audio</span></p>' : ''}`;
  let body = '';

  switch (ex.type) {
    case 'multiple_choice':
    case 'listen_choice':
    case 'fill_blank': {
      if (ex.type === 'listen_choice') {
        body += `<p class="prompt">${esc(ex.prompt)}</p>
          <div class="row">
            <button class="btn" data-action="play" data-text="${esc(ex.say)}">🔊 Play</button>
            <button class="btn ghost" data-action="play" data-slow="1" data-text="${esc(ex.say)}">🐢 Slow</button>
          </div>`;
      } else if (ex.display === 'tagalog') {
        body += `<p class="prompt">${esc(ex.prompt)}</p><div class="tl">${esc(ex.text)}</div>`;
      } else if (ex.type === 'fill_blank') {
        const blank = locked
          ? `<span class="blank">${esc(ex.options[ex.answer])}</span>`
          : `<span class="blank">&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</span>`;
        body += `<p class="prompt">${esc(ex.prompt).replace('___', blank)}</p>`;
      } else {
        body += `<p class="prompt">${esc(ex.prompt)}</p>`;
      }
      body += `<div class="options">${ex.options
        .map((o, i) => {
          let cls = 'option';
          if (locked) {
            if (i === ex.answer) cls += ' right';
            else if (i === c.chosen) cls += ' wrong';
          }
          return `<button class="${cls}" data-action="choose" data-index="${i}" ${locked ? 'disabled' : ''}>${esc(o)}</button>`;
        })
        .join('')}</div>`;
      break;
    }

    case 'sentence_build': {
      body += `<p class="prompt">${esc(ex.prompt)}</p>
        <div class="answer-row">${c.placed.length
          ? c.placed.map((p, pos) => `<button class="chip" data-action="unplace" data-pos="${pos}" ${locked ? 'disabled' : ''}>${esc(c.bank[p].t)}</button>`).join('')
          : '<span class="muted small">Tap the words in order</span>'}</div>`;
      if (!locked) {
        body += `<div>${c.bank
          .map((b, p) => (c.placed.includes(p) ? '' : `<button class="chip bank" data-action="place" data-bank="${p}">${esc(b.t)}</button>`))
          .join('')}</div>
          <p class="small muted">Tap a placed word to take it back.</p>`;
      }
      break;
    }

    case 'matching': {
      const pairs = ex.pairs;
      body += `<p class="prompt">${esc(ex.prompt)}</p>
        <p class="small muted">Tap a Tagalog word, then its meaning.</p>
        <div class="match">
          <div>${pairs
            .map((p, i) => {
              const done = c.matchedPairs.has(i);
              return `<button class="option ${done ? 'right' : ''} ${c.leftPick === i ? 'selected' : ''}" data-action="match-left" data-index="${i}" ${done ? 'disabled' : ''}>${esc(p[0])}</button>`;
            })
            .join('')}</div>
          <div>${c.rightOrder
            .map((pi, k) => {
              const done = c.matchedPairs.has(pi);
              return `<button class="option ${done ? 'right' : ''} ${c.wrongRight === k ? 'wrong' : ''}" data-action="match-right" data-index="${k}" ${done ? 'disabled' : ''}>${esc(pairs[pi][1])}</button>`;
            })
            .join('')}</div>
        </div>`;
      break;
    }

    case 'translation': {
      body += `<p class="prompt">Say it in Tagalog:</p>
        <p class="prompt big-prompt">${esc(ex.prompt)}</p>
        <form id="translate-form" class="form">
          <input class="text-input" name="answer" value="${esc(c.typed || '')}" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Your Tagalog answer" ${locked ? 'disabled' : ''}>
        </form>`;
      if (ex.hint) {
        body += c.hintShown || locked
          ? `<p class="small muted">Hint: ${esc(ex.hint)}</p>`
          : `<button class="btn small ghost" data-action="hint">Show a hint</button>`;
      }
      break;
    }

    case 'speak': {
      body += `<p class="prompt">${esc(ex.prompt)}</p>
        <div class="tl">${esc(ex.say)}</div>
        <div class="row">
          <button class="btn" data-action="play" data-text="${esc(ex.say)}">🔊 Play</button>
          <button class="btn ghost" data-action="play" data-slow="1" data-text="${esc(ex.say)}">🐢 Slow</button>
        </div>`;
      if (S.prefs.speechRecognition && recognitionSupported() && !locked) {
        body += `<div class="row"><button class="btn ghost" data-action="listen-me" ${c.listening ? 'disabled' : ''}>${c.listening ? 'Listening…' : '🎤 Listen to me'}</button></div>`;
      }
      if (c.heard) {
        const match = c.alts.some((a) => normalize(a) === normalize(ex.say));
        body += `<p class="small">I heard: <strong>${esc(c.heard)}</strong> ${match ? '· looks like a match' : '· close? try again slowly'}</p>`;
      }
      if (!locked) {
        body += `<p class="prompt">How did it sound?</p>
          <div class="row">
            <button class="btn primary" data-action="rate" data-value="1">Sounded right</button>
            <button class="btn" data-action="rate" data-value="0">Needs practice</button>
          </div>`;
      }
      break;
    }

    default:
      body += '<p>This exercise type is not supported.</p>';
  }
  return head + body;
}

function correctLine(ex) {
  switch (ex.type) {
    case 'multiple_choice':
    case 'listen_choice':
    case 'fill_blank':
      return `Answer: <strong>${esc(ex.options[ex.answer])}</strong>`;
    case 'sentence_build':
      return `Answer: <strong>${esc(ex.answers[0].join(' '))}</strong>`;
    case 'translation':
      return `Answer: <strong>${esc(ex.accept[0])}</strong>`;
    default:
      return '';
  }
}

function feedbackHtml(c) {
  if (c.correct === null) return '';
  const ex = c.ex;
  const ok = c.correct;
  let line = '';
  if (ex.type === 'speak') {
    line = ok ? 'Great. Keep the same pace on the next one.' : 'Try it a few more times, slowly, and listen to the slow version.';
  } else if (ex.type === 'matching') {
    line = ok ? '' : `Pairs: ${ex.pairs.map((p) => `${esc(p[0])} = ${esc(p[1])}`).join(' · ')}`;
  } else {
    line = correctLine(ex);
  }
  return `<div class="feedback ${ok ? 'ok' : 'bad'}" role="status">
    <strong>${ok ? 'Nice work!' : 'Not quite.'}</strong>
    ${line ? `<div>${line}</div>` : ''}
    ${ex.explain ? `<div class="small">${esc(ex.explain)}</div>` : ''}
  </div>`;
}

export function sessionView(S) {
  const s = S.session;
  const c = s.current;
  const locked = !!c && c.correct !== null;
  const qn = Math.min(locked ? s.answered : s.answered + 1, s.target);
  const other = s.mode === 'full' ? 'silent' : 'full';
  const head = `
    <div class="row between">
      <span class="muted small">Question ${qn} of ${s.target}</span>
      <span class="tag">${s.mode === 'full' ? '🔊 Full' : '🤫 Silent'}</span>
    </div>
    <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${s.target}" aria-valuenow="${s.answered}">
      <span style="width:${Math.round((s.answered / s.target) * 100)}%"></span>
    </div>
    <div class="row between tools">
      <button class="btn small ghost" data-action="switch-mode">Switch to ${other === 'full' ? 'full (audio)' : 'silent'}</button>
      <button class="btn small ghost" data-action="stop">End session</button>
    </div>`;

  if (s.phase === 'block') {
    return `${head}
      <section class="card">
        <h2>Good stopping point</h2>
        <p>You have answered ${s.answered} of ${s.target}. Stopping here is fine. Everything is saved.</p>
      </section>
      <div class="bottombar"><div class="bottombar-inner">
        <button class="btn primary" data-action="continue-block">Keep going</button>
        <button class="btn ghost" data-action="stop">Stop here</button>
      </div></div>`;
  }

  if (!c) return `${head}<p>Loading…</p>`;

  let bottom = '';
  if (locked) {
    bottom = `<button class="btn primary" data-action="next">${s.answered === s.target ? 'See results' : 'Next'}</button>`;
  } else if (c.ex.type === 'sentence_build') {
    bottom = `<button class="btn primary" data-action="check-build" ${c.placed.length === c.bank.length ? '' : 'disabled'}>Check</button>`;
  } else if (c.ex.type === 'translation') {
    bottom = `<button class="btn primary" type="submit" form="translate-form">Check</button>`;
  }

  return `${head}
    <section class="card">${questionHtml(S, c, locked)}</section>
    ${feedbackHtml(c)}
    ${bottom ? `<div class="bottombar"><div class="bottombar-inner">${bottom}</div></div>` : ''}`;
}

export function resultsView(S) {
  const s = S.results;
  const pctC = s.answered ? Math.round((100 * s.correct) / s.answered) : 0;
  const reasons = {
    complete: 'You finished this session.',
    'user-stopped': 'You stopped here. Everything you answered is saved.',
    'no-exercises': 'We ran out of exercises for the units you have unlocked. Keep working in the current unit to unlock the next.',
    closed: 'This session was closed before it finished. Your answers were saved.',
  };
  const rows =
    S.content.areas
      .map((a) => {
        const t = s.tally[a.id];
        return t ? `<div class="row between"><span>${esc(a.label)}</span><span>${t.c} of ${t.n} correct</span></div>` : '';
      })
      .join('') || '<p class="muted small">No answers this time.</p>';
  return `<h1>Session complete</h1>
    <section class="card">
      <p>${esc(reasons[s.endReason] || 'Session finished.')}</p>
      <div class="big-num">${s.correct} of ${s.answered}</div>
      <p class="muted">correct${s.answered ? ` (${pctC}%)` : ''}</p>
    </section>
    <section class="card"><h2>By area</h2>${rows}</section>
    <section class="card"><p class="small muted">Weak areas get more questions next time. Strong areas get a quick review so they don't fade.</p></section>
    <div class="stack">
      <button class="btn primary" data-action="start">Start another session</button>
      <button class="btn" data-action="home">Back to home</button>
    </div>
    ${nav(null)}`;
}
