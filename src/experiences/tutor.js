/* What an activity may ask of Leporo: a voice, a recording in writing and a reading of an answer.
   Leporo does it outside the frame, so the activity never gets the key, the microphone or the network. */
import tutor from './tutor.json' with { type: 'json' };
import { list, record as object, text as plain } from './schema.js';
import { keep, kept } from './store.js';
import { pages } from './pages.js';

const { limits } = tutor;
const seconds = 60;
let server;

/** What the server of this page can do. A folder or a static site has none. */
export const abilities = () => server ??= (location.protocol.startsWith('http')
  ? fetch('/api/tutor', { signal: AbortSignal.timeout(5000) }).then(response => response.ok ? response.json() : null).catch(() => null) : Promise.resolve(null))
  .then(found => Array.isArray(found?.can) ? found : { source: null, can: [] });

/** Asks the server. A problem comes back as a sentence that a person can read. */
export async function ask(ability, input, signal) {
  const limit = AbortSignal.timeout(75_000);
  let response;
  try {
    response = await fetch('/api/' + ability, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
      body: JSON.stringify(input), signal: signal ? AbortSignal.any([signal, limit]) : limit
    });
    if (response.ok) return await (ability === 'speak' ? response.blob() : response.json());
  } catch { throw new Error('Could not reach Gemini. Check your connection and try again.'); }
  // The local reader answers with a plain sentence and Leporo Cloud with a code and a sentence.
  const { error } = await response.json().catch(() => ({}));
  throw new Error(error?.message || (typeof error === 'string' && error) || 'The server did not answer. Try again in a moment.');
}

// Whole words, so that “correct” isn’t found in “incorrect”. Some scripts don’t separate them, and there each letter stands alone.
const joined = '\\p{sc=Han}\\p{sc=Hira}\\p{sc=Kana}\\p{sc=Thai}\\p{sc=Lao}\\p{sc=Khmr}\\p{sc=Mymr}';
const word = new RegExp(`[${joined}]\\p{M}*|(?:(?![${joined}])[\\p{L}\\p{M}\\p{N}])+`, 'gu');
const words = text => (text.normalize('NFKC').toLowerCase().match(word) ?? []).map(part => part + ' ').join('');
/** A point only counts with words that are really in the answer. The model may not make them up. */
export function ground({ points, question }, answer) {
  const said = ' ' + words(answer);
  return {
    points: points.map(({ met, quote }) => met && words(quote) && said.includes(' ' + words(quote)) ? { met, quote } : { met: false, quote: '' }),
    question
  };
}

const wait = (signal, run) => new Promise((done, fail) => {
  signal.throwIfAborted();
  signal.addEventListener('abort', () => fail(signal.reason), { once: true });
  run(done, fail);
});

async function speakHere(text, lang, signal) {
  const synth = globalThis.speechSynthesis;
  if (synth && !synth.getVoices().length) {
    await wait(signal, done => { synth.addEventListener('voiceschanged', done, { once: true }); setTimeout(done, 1000); });
  }
  const [base] = lang.toLowerCase().split('-'), fit = (synth?.getVoices() ?? []).filter(voice => voice.lang.toLowerCase().split(/[-_]/)[0] === base);
  const voice = fit.find(item => item.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()) ?? fit[0];
  if (!voice) throw new Error('This device has no voice for this language.');
  const speech = new SpeechSynthesisUtterance(text);
  Object.assign(speech, { voice, lang: voice.lang });
  signal.addEventListener('abort', () => synth.cancel(), { once: true });
  synth.cancel();
  await wait(signal, (done, fail) => {
    speech.onend = done;
    speech.onerror = () => fail(new Error('This device could not read it aloud.'));
    synth.speak(speech);
  });
}

async function speak(text, lang, signal) {
  let sound;
  if ((await abilities()).can.includes('speak')) {
    sound = await kept('voice', text);
    if (!(sound instanceof Blob)) {
      sound = await ask('speak', { text }, signal).catch(() => undefined);
      if (sound) await keep('voice', text, sound);
    }
  }
  signal.throwIfAborted();
  if (!sound) return speakHere(text, lang, signal);
  const url = URL.createObjectURL(sound), audio = new Audio(url);
  try {
    await wait(signal, (done, fail) => {
      audio.onended = done;
      audio.onerror = () => fail(new Error('This recording doesn’t play here.'));
      audio.play().catch(() => fail(new Error('Press the button again to listen.')));
    });
  } finally {
    audio.pause();
    URL.revokeObjectURL(url);
  }
}

/** Answers one activity. `panel` goes below its frame, and only the buttons in it can share an answer or open the microphone. */
export function helper(html, task) {
  const own = Object.values(pages).includes(html), leaving = new AbortController(), { signal } = leaving;
  const panel = document.createElement('div');
  panel.className = 'lp-ask';
  panel.setAttribute('role', 'status');
  panel.hidden = true;
  let allowed = false, left = 40, running, voice;

  function show(message, ...buttons) {
    const line = document.createElement('p');
    line.textContent = message;
    panel.replaceChildren(line, ...buttons.map(([label, press], i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.className = i ? 'quiet' : '';
      button.onclick = press;
      return button;
    }));
    panel.hidden = false;
    panel.scrollIntoView({ block: 'nearest' });
    return line;
  }
  const choose = (message, yes, no) => wait(signal, (done, fail) => {
    show(message, [yes, () => done()], [no, () => fail(new Error('Not sent.'))]);
    // An activity decides when this appears. A click meant for something else must not land here.
    const buttons = panel.querySelectorAll('button');
    for (const button of buttons) button.disabled = true;
    setTimeout(() => { for (const button of buttons) button.disabled = false; }, 500);
  });
  async function allow() {
    if (!allowed) await choose('Your answer will go to Google’s Gemini. Leave out anything private.', 'Allow', 'Not now');
    allowed = true;
  }

  async function hear() {
    // Somebody else’s activity can’t open the microphone by itself.
    if (!own) await choose('Answer by voice?', 'Record', 'Cancel');
    show('Opening the microphone…');
    const opening = navigator.mediaDevices.getUserMedia({ audio: true }), close = stream => stream.getTracks().forEach(track => track.stop());
    const stream = await wait(signal, (done, fail) => opening.then(done, () => fail(new Error('Allow the microphone in your browser to answer by voice.'))))
      // The learner may leave first and answer the browser later.
      .catch(error => { opening.then(close, () => {}); throw error; });
    let clock;
    const parts = [];
    try {
      signal.throwIfAborted();
      const type = ['audio/webm', 'audio/mp4', 'audio/ogg'].find(name => MediaRecorder.isTypeSupported(name));
      // ponytail: sends what the browser records. Turn it into WAV if Gemini ever refuses one of these.
      const recorder = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32_000 });
      recorder.ondataavailable = event => parts.push(event.data);
      const stopped = new Promise(done => { recorder.onstop = done; });
      await wait(signal, (done, fail) => {
        const start = Date.now(), line = show('Recording 0:00', ['Stop', () => done()], ['Cancel', () => fail(new Error('Not sent.'))]);
        // The clock is for the eyes. A screen reader would count over the learner’s voice.
        line.setAttribute('aria-live', 'off');
        recorder.onerror = () => fail(new Error('The recording stopped. Try again.'));
        // Without its microphone it stops by itself. What it has is still good.
        stopped.then(done);
        recorder.start();
        clock = setInterval(() => {
          const now = Math.floor((Date.now() - start) / 1000);
          line.textContent = 'Recording 0:' + String(now).padStart(2, '0');
          if (now >= seconds - 1) done();
        }, 250);
      });
      if (recorder.state !== 'inactive') recorder.stop();
      await stopped;
      const sound = new Blob(parts, { type });
      if (sound.size > limits.audio) throw new Error('That recording is too long. Try a shorter one.');
      const url = await new Promise((done, fail) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result);
        reader.onerror = () => fail(new Error('This browser could not save the recording.'));
        reader.readAsDataURL(sound);
      });
      return { audio: url.slice(url.indexOf(',') + 1), type };
    } finally {
      clearInterval(clock);
      close(stream);
    }
  }

  const does = {
    async speak({ text, lang = 'en' }) {
      if (!plain(text) || text.length > limits.speak || /\p{Cc}/u.test(text) || typeof lang !== 'string') throw new Error('Say up to ' + limits.speak + ' characters.');
      if (!own && (await abilities()).can.includes('speak')) await allow();
      panel.hidden = true;
      voice = new AbortController();
      try { await speak(text, lang, AbortSignal.any([signal, voice.signal])); } finally { voice = undefined; }
      return true;
    },
    async listen() {
      if (!await can('listen')) throw new Error('Answering by voice isn’t available here.');
      await allow();
      const recording = await hear();
      show('Writing it down…');
      return (await ask('listen', recording, signal)).text;
    },
    async judge({ points, answer }) {
      if (!await can('judge')) throw new Error('Gemini isn’t available here.');
      if (!list(points, point => plain(point) && point.length <= limits.point) || points.length > limits.points || !plain(answer) || answer.length > limits.answer) {
        throw new Error('Write an answer of up to ' + limits.answer + ' characters.');
      }
      await allow();
      show('Reading your answer…');
      return ground(await ask('judge', { task: task.slice(0, limits.task).toWellFormed(), points, answer }, signal), answer);
    }
  };
  const can = async ability => Object.hasOwn(does, ability) && (ability === 'speak' && 'speechSynthesis' in window
    || (await abilities()).can.includes(ability) && (ability !== 'listen' || !!navigator.mediaDevices && 'MediaRecorder' in window));

  async function answer(ability, value) {
    if (ability === 'can') return can(value);
    if (!Object.hasOwn(does, ability) || !object(value)) throw new Error('Leporo can’t do that.');
    signal.throwIfAborted();
    // The next request cuts a voice short, so nobody has to hear it to the end.
    if (voice) {
      voice.abort(new Error('Stopped.'));
      await running;
      signal.throwIfAborted();
    }
    if (running) throw new Error('Wait for the last answer.');
    // ponytail: a fixed number of requests for each exercise, so a broken page can’t use up the day.
    if (left-- <= 0) throw new Error('This activity has asked too many times. Open it again.');
    let finish;
    running = new Promise(done => { finish = done; });
    try { return await does[ability](value); }
    finally {
      running = undefined;
      panel.hidden = true;
      panel.replaceChildren();
      finish();
    }
  }
  return { panel, answer, leave: () => leaving.abort(new Error('Closed.')) };
}
