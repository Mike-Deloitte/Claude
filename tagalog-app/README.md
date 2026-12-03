# Tagalog Practice

A mobile-first web app (PWA) for learning everyday Tagalog. It runs in the browser, installs to your home screen, works offline after the first load, and keeps all data on your device. There is no server and no account.

Each session can be **Full** (with audio and speaking practice) or **Silent** (reading and writing only, for noisy or public places). Every answer counts toward a per-area score in four areas:

1. Vocabulary & phrases
2. Grammar & sentences
3. Listening & pronunciation
4. Reading & writing

Weaker areas get more questions. About a fifth of each session revisits your strongest area so it doesn't fade.

---

## Run it

The app is plain HTML, CSS, and JavaScript modules. It has no build step and no dependencies.

Browsers only allow service workers (needed for offline use) on `https://` or `localhost`, so serve the folder over one of those:

```bash
cd tagalog-app
python3 -m http.server 8080
# then open http://localhost:8080 on this computer
```

To use it on a phone, put the folder on any static HTTPS host (GitHub Pages, Netlify, Cloudflare Pages, etc.) and open that URL on the phone.

### Install on your phone

- **Android (Chrome):** menu (⋮) → *Install app* or *Add to Home screen*.
- **iPhone (Safari):** Share (□↑) → *Add to Home Screen*. Install from Safari; other iPhone browsers can't do this.

After it's installed, open it once while online so the lessons are saved for offline use.

---

## Project layout

```
tagalog-app/
  index.html               page shell
  manifest.webmanifest     install metadata
  sw.js                    offline cache (service worker)
  icon.svg                 app icon
  css/styles.css
  js/
    app.js                 state, navigation, event handling
    views.js               HTML for each screen
    session.js             session logic (no DOM)
    assessment.js          scoring, unit unlocking, question planning
    content.js             loads and checks lesson content
    audio.js               speech playback, voice detection, optional speech recognition
    db.js                  IndexedDB storage and settings
    export.js              backup and restore
    util.js                helpers
  tools/
    check-content.mjs      validates lesson content (run with node)
  content/
    meta.json              list of areas and units
    units/unit-01.json ... unit-05.json   lesson content (data only)
```

---

## Using the app

**Home**
- **Session mode:** Full or Silent. This choice applies to the session you're about to start.
- **Session length:** starts at your time setting (Settings → Time per session). The app suggests a length from your recent sessions. Use − and + to adjust it, or tap *Use the suggestion*.
- **Focus:** shows which areas will get more practice next.

**During a session**
- Questions are grouped into blocks of five. After each block you'll see a "Good stopping point" card. Stopping there is fine.
- *End session* stops at any time. Everything you've answered is already saved.
- *Switch to silent / full* changes mode mid-session without losing progress. The current question is shown in the new mode.
- Audio exercises in Silent mode are marked *Reading stand-in for audio*. They test the same skill through reading.

**Lessons:** shows each unit's key phrases. Tap 🔊 to hear one (if audio is available). Units unlock after 6 or more answers in the previous unit at 70% or better.

**Progress:** each area's accuracy over your last 30 answers, plus totals. Scores can go up or down, and that's expected.

---

## Backup, restore, and moving to a new phone

Your progress lives only in this browser on this device.

- **Export:** Settings → *Export my progress*. This downloads a `.json` file with your settings, answers, and session history.
- **Import:** Settings → *Import a backup*, then choose the file. Importing adds to what's already on the device. Entries with the same ID are updated, not duplicated. Nothing is deleted.
- **New phone:** export on the old phone, send the file to yourself (email or cloud storage), install the app on the new phone, and import the file there.

**Warning:** clearing browser or site data erases your progress unless you have exported a backup first. On iPhone, Safari may clear website data for sites you haven't opened in a long time, so export regularly.

---

## Editing lesson content

Lessons are JSON files in `content/`. You can change or add content without touching the code. The app skips any exercise with an error and shows how many were skipped on the home screen, so one typo won't break the app.

### Units

`content/units/unit-NN.json`:

```json
{
  "id": "unit-01",
  "order": 1,
  "title": "Greetings",
  "titleTl": "Mga Pagbati",
  "summary": "One-line description.",
  "phrases": [
    { "tl": "Magandang umaga", "en": "Good morning", "note": "Used until about noon." }
  ],
  "exercises": [ ... ]
}
```

Units are ordered by `order`. List every unit file in `content/meta.json` under `units`.

### Areas

`content/meta.json` defines the four area IDs used by exercises: `vocab`, `grammar`, `listening`, `reading`. Each exercise must use one of them.

### Exercise types

Every exercise has `id`, `area`, `type`, and `explain` (a short correction shown after answering).

| type | fields | notes |
|---|---|---|
| `multiple_choice` | `prompt`, `options`, `answer` (index) | Add `"display": "tagalog", "text": "..."` to show a Tagalog phrase large under the prompt. |
| `fill_blank` | `prompt` (use `___` for the gap), `options`, `answer` | Tap the missing word. |
| `sentence_build` | `prompt` (English), `tokens`, `answers` | Tap words in order. `answers` is a list of accepted orders; each must use exactly the tokens. |
| `matching` | `prompt`, `pairs` as `[["Tagalog", "English"], ...]` | Tap a Tagalog item, then its meaning. |
| `translation` | `prompt` (English), `accept` (list), optional `hint` | Typed answer. Case, accents, and punctuation are ignored. Other spelling must match an entry in `accept`. |
| `listen_choice` | `say`, `prompt`, `options`, `answer`, **`silent`** | Audio. Plays `say`, then the learner picks the meaning. |
| `speak` | `say`, `prompt`, **`silent`** | Audio. Learner repeats aloud and rates themselves. |

### Audio exercises need a silent stand-in

`listen_choice` and `speak` are audio-only. Each one must include a `silent` object: a complete exercise of a non-audio type (usually `multiple_choice`) that tests the same skill by reading. For example, `speak` pairs with a stress or syllable question, and `listen_choice` pairs with a reading question. Without a `silent` object, the exercise is skipped in Silent mode.

Example:

```json
{
  "id": "u01-l1",
  "area": "listening",
  "type": "listen_choice",
  "prompt": "Listen, then choose the meaning.",
  "say": "Magandang hapon po.",
  "options": ["Good afternoon", "Good evening", "Good morning"],
  "answer": 0,
  "explain": "Po adds respect when speaking to elders or strangers.",
  "silent": {
    "type": "multiple_choice",
    "display": "tagalog",
    "text": "Magandang hapon po.",
    "prompt": "Read the phrase. What does it mean?",
    "options": ["Good afternoon", "Good evening", "Good morning"],
    "answer": 0,
    "explain": "Po adds respect when speaking to elders or strangers."
  }
}
```

### Checking your edits

Run the checker from the `tagalog-app` folder (needs Node 18 or newer):

```bash
node tools/check-content.mjs
```

It lists each unit's exercises per area and prints every problem it found. It exits with an error if any item would be skipped. The app also shows a "lesson item(s) were skipped" banner on the home screen.

### Adding a unit

1. Create `content/units/unit-06.json` with at least one exercise per area.
2. Add its path to `content/meta.json` under `units`.
3. Add the same path to the `SHELL` list in `sw.js`, and change `VERSION` (for example `tagalog-v2`). This makes the new unit available offline right away. Without this step it still caches on the next online visit.

---

## Assessment rules (v1)

- **Area score:** accuracy over the last 30 answers in that area.
- **Next session:** question share is proportional to each area's weakness, with a small base share so every area still appears. About 20% of questions revisit the strongest area.
- **Repeats:** the app prefers exercises you haven't seen recently. It repeats only when a unit's pool runs out.
- **Unlocking:** the next unit opens after 6 or more answers in the previous unit at 70% or better.
- **Length suggestion:** starts at your time setting (1 question per minute). If you usually finish fewer questions, it suggests a shorter session.

All of this is in `js/assessment.js`. The rules are intentionally simple so they're easy to change.

---

## Testing

- **Content:** `node tools/check-content.mjs` (see *Checking your edits*).
- **App:** there's no automated browser test in the repo yet. The app was checked by hand-run headless Chromium at 375 px width: a silent session to completion, full mode with a stubbed Filipino voice, mid-session mode switching, export and import, and an offline reload.

After changing `sw.js`, reload the page twice (or close and reopen the installed app) so the new service worker takes over.

---

## Known limitations

**Audio and voices**
- Tagalog voices are not guaranteed. The app detects one at startup. If none is installed, it defaults to Silent mode and offers the device's default voice. That voice may mispronounce Tagalog.
- Voice quality depends on the device and browser. Some voices are robotic or stress syllables oddly. Use the 🐢 Slow button for hard phrases.
- iOS Safari supports speech playback, but the Tagalog voice list varies by iOS version. Check Settings → Accessibility → Spoken Content on the iPhone to see which voices are installed. Some browsers only start speech after a tap. Auto-play runs when a question appears, but a tap on 🔊 always works.
- Playback in a browser tab can be interrupted if the phone locks or the app is backgrounded.

**Speech recognition**
- Off by default and marked experimental in Settings.
- It works mainly on Android Chrome. It isn't available on most iPhone browsers or on Firefox.
- Recognition with Tagalog is not always accurate, and it may not handle accents or regional speech well. Self-rating ("Sounded right" / "Needs practice") always works and is the default.

**Storage**
- Data lives in IndexedDB on this device. iOS may clear website data for sites not opened for a while. Export regularly.
- In a private browsing window, some browsers don't save data at all. The app shows a warning in that case.

**Content**
- The lesson content was written to be natural everyday Filipino, but it has **not** been reviewed by a native speaker. Check it with one before relying on it for real study.
- Tagalog stress is not written in everyday spelling. The stress questions are teaching aids based on the usual pattern for each word. They are not an authority on pronunciation.
- Taglish forms are marked in the notes where they're common, but the app doesn't mark every regional or generational variant.
- Matching and translation answers are strict about spelling (beyond case, accents, and punctuation). A correct answer spelled differently from the `accept` list counts as wrong. The `explain` text shows the accepted form.

**Assessment**
- Scores come from a small number of exercises per area in the first five units. Early numbers are noisy. The suggestions get more reliable with more answers.
- Accuracy doesn't account for how hard an exercise is or how long a learner took.

**Platform**
- The iPhone home-screen icon uses the SVG icon. iOS prefers a 180×180 PNG `apple-touch-icon`, which isn't included yet. Without it, iOS may use a screenshot of the page as the icon.
- Layout was tested at 375 px width in Chromium. Test on a real phone before relying on it, especially the bottom button bar on iOS.

---

## Credits

Built as a learning tool. Tagalog example sentences are common everyday phrases. Verify them with a native speaker before relying on them.
