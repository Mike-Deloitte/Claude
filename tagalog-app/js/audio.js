// Audio via the browser's built-in speech. Everything here is optional:
// the app must work fully in silent mode when these return "unsupported" or "no-voice".

const TL_LANG = /^(fil|tl)([-_]|$)/i;
const TL_NAME = /filipino|tagalog/i;
let voice = null;

export function ttsSupported() {
  return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

export function recognitionSupported() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

// Resolves to { status: 'ok' | 'no-voice' | 'unsupported' }.
export async function detectVoices(timeoutMs = 3000) {
  if (!ttsSupported()) return { status: 'unsupported' };
  const synth = window.speechSynthesis;
  let list = synth.getVoices();
  if (!list.length) {
    // Some browsers load voices asynchronously; wait briefly for them.
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      synth.onvoiceschanged = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    synth.onvoiceschanged = null;
    list = synth.getVoices();
  }
  voice = list.find((v) => TL_LANG.test(v.lang) || TL_NAME.test(v.name)) || null;
  return voice ? { status: 'ok', voiceName: voice.name } : { status: 'no-voice' };
}

// Resolves true if the phrase finished playing, false if it could not play.
export function speak(text, { slow = false } = {}) {
  return new Promise((resolve) => {
    if (!ttsSupported()) return resolve(false);
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice ? voice.lang : 'fil-PH';
    if (voice) u.voice = voice;
    u.rate = slow ? 0.6 : 0.9;
    const timer = setTimeout(() => resolve(true), 15000); // safety net: some browsers never fire onend
    u.onend = () => {
      clearTimeout(timer);
      resolve(true);
    };
    u.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    synth.speak(u);
  });
}

// Listens once and resolves with an array of transcript alternatives.
export function listen(lang = 'fil-PH') {
  return new Promise((resolve, reject) => {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) return reject(new Error('unsupported'));
    const r = new Rec();
    r.lang = lang;
    r.interimResults = false;
    r.maxAlternatives = 3;
    let got = false;
    r.onresult = (e) => {
      got = true;
      const alts = [];
      for (const alt of e.results[0]) alts.push(alt.transcript);
      resolve(alts);
    };
    r.onerror = (e) => reject(new Error(e.error || 'error'));
    r.onend = () => {
      if (!got) reject(new Error('no-speech'));
    };
    r.start();
  });
}
