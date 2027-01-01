/* Learners explain and write down what they hear, with Gemini and without it. Somebody else's activity tries to abuse it.
   Pass a folder to save a picture of each page. */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Locator, type Page } from 'playwright';
import { startServer } from '../cloud/serve.ts';
import { startFakeGitHub } from './fake-github.ts';
import { json, tone } from './fake-gemini.ts';

const pictures = process.argv[2], file = pathToFileURL(resolve(import.meta.dirname, '..')).href + '/';
const fake = await startFakeGitHub({ seed: true }), { gemini } = fake;
const server = await startServer({ port: 0, env: fake.env });
const browser = await chromium.launch({ channel: 'chrome', args: [
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'
] });
const errors: string[] = [];

async function visit(address: string, init?: () => void) {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' })).newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', error => errors.push(error.message));
  // Keeps every microphone that the page opens, to see later that it was closed.
  await page.addInitScript(() => {
    const list: MediaStreamTrack[] = [], media = navigator.mediaDevices, play = HTMLMediaElement.prototype.play;
    Object.assign(window, { microphones: list, heard: 0 });
    HTMLMediaElement.prototype.play = function () { this.addEventListener('ended', () => { (window as any).heard++; }); return play.call(this); };
    if (!media) return;
    const open = media.getUserMedia.bind(media);
    media.getUserMedia = async options => { await (window as any).asking; const stream = await open(options); list.push(...stream.getTracks()); return stream; };
  });
  if (init) await page.addInitScript(init);
  await page.goto(address);
  return page;
}
async function look(page: Page, name: string) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert(extra <= 0, name + ' overflows by ' + extra + 'px');
  if (pictures) await page.screenshot({ path: pictures + '/' + name + '.png', fullPage: true });
}
const frame = (page: Page) => page.frameLocator('#steps section:last-child iframe');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
// A click in the same frame as a scroll can land where the button used to be. Nobody is that fast.
const press = async (page: Page, target: Locator) => {
  await target.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  await target.click();
};
const microphones = (page: Page) => page.evaluate(() => (window as any).microphones.map((track: MediaStreamTrack) => track.readyState));

try {
  // Teach the hare. Nothing leaves before the learner allows it, and a refusal keeps the answer.
  const ana = await visit(server.url + '/lesson.html?lesson=explain-fit&from=app/linear-regression'), hare = frame(ana);
  const answer = hare.getByLabel('Your explanation');
  await answer.fill('Observed minus predicted.');
  await press(ana, hare.getByRole('button', { name: 'Explain' }));
  await ana.getByText('Your answer will go to Google’s Gemini').waitFor();
  await look(ana, 'teach-allow');
  await press(ana, button(ana, 'Not now'));
  await hare.getByText('Not sent.').waitFor();
  assert.equal(await answer.inputValue(), 'Observed minus predicted.');
  assert.equal(gemini.calls.length, 0);

  // A quote that is not in the answer doesn't count, whatever Gemini says.
  gemini.answer = { body: json({ points: [{ met: true, quote: 'observed, minus PREDICTED' }, { met: true, quote: 'the line goes through the reading' }], question: 'And when it is zero?' }) };
  await press(ana, hare.getByRole('button', { name: 'Explain' }));
  await press(ana, button(ana, 'Allow'));
  await hare.getByText('And when it is zero?').waitFor();
  assert.equal(await hare.getByRole('img', { name: '1 of 2 points' }).count(), 1);
  await ana.getByText('Not yet. Try again.').waitFor();
  const judged = JSON.parse(gemini.calls[0].input);
  assert.match(judged.task, /^What a residual is\n.*sensor readings/s);
  assert.deepEqual([judged.points.length, judged.answer], [2, 'Observed minus predicted.']);
  await look(ana, 'teach-question');

  // The learner adds the rest by voice, without waiting for the hare to finish.
  const loud = '**/api/speak';
  let asked = () => {};
  const speaking = new Promise<void>(done => { asked = done; });
  await ana.route(loud, route => route.fulfill({ contentType: 'audio/wav', body: tone(20) }).then(asked));
  gemini.answer = { body: json({ points: [{ met: true, quote: 'observed' }, { met: false, quote: '' }], question: 'What about zero?' }) };
  await press(ana, hare.getByRole('button', { name: 'Explain' }));
  await speaking;
  const sent = gemini.calls.length;
  gemini.answer = { body: json({ text: 'Zero means the line passes through the reading.' }) };
  await press(ana, hare.getByRole('button', { name: 'Speak' }));
  await ana.getByText('Recording 0:01').waitFor();
  await look(ana, 'teach-recording');
  assert.deepEqual(await microphones(ana), ['live']);
  await press(ana, button(ana, 'Stop'));
  await hare.locator('#voice:enabled').waitFor();
  assert.equal(await answer.inputValue(), 'Observed minus predicted. Zero means the line passes through the reading.');
  assert.deepEqual(await microphones(ana), ['ended']);
  const [heard] = gemini.calls.at(-1).input;
  assert.deepEqual([gemini.calls.length, heard.type, heard.mime_type], [sent + 1, 'audio', 'audio/webm']);
  assert(Buffer.from(heard.data, 'base64').length > 1000);

  await press(ana, hare.getByRole('button', { name: 'Speak' }));
  await press(ana, button(ana, 'Cancel'));
  await hare.getByText('Not sent.').waitFor();
  assert.equal(gemini.calls.length, sent + 1, 'a cancelled recording stays here');

  // A recording that loses its microphone keeps what it heard.
  await press(ana, hare.getByRole('button', { name: 'Speak' }));
  await ana.getByText('Recording 0:01').waitFor();
  gemini.answer = { body: json({ text: 'And more.' }) };
  await ana.evaluate(() => (window as any).microphones.at(-1).stop());
  await hare.locator('#voice:enabled').waitFor();
  assert.match(await answer.inputValue(), /reading\. And more\.$/);

  // A long answer in many lines is still there after a visit to another page.
  const long = 'Observed minus predicted. Zero means the line passes through the reading.' + '\n'.repeat(3900);
  await answer.evaluate((field: HTMLTextAreaElement, text) => { field.value = text; field.dispatchEvent(new Event('input')); }, long);
  await ana.waitForTimeout(400);
  await ana.reload();
  await answer.waitFor();
  assert.equal(await answer.inputValue(), long);
  assert.equal(await hare.getByRole('button', { name: 'Check it myself' }).count(), 0);

  // A failed reading leaves the exercise open, and the learner can go on alone.
  gemini.answer = { status: 500, body: {} };
  await press(ana, hare.getByRole('button', { name: 'Explain' }));
  await press(ana, button(ana, 'Allow'));
  await hare.getByText('Gemini could not give a valid answer').waitFor();
  await hare.getByRole('button', { name: 'Check it myself' }).waitFor();
  gemini.answer = { body: json({ points: [{ met: true, quote: 'Observed minus predicted' }, { met: true, quote: 'the line passes through the reading' }], question: '' }) };
  await press(ana, hare.getByRole('button', { name: 'Explain' }));
  await ana.locator('.verdict.right').waitFor();
  await look(ana, 'teach-right');
  await press(ana, button(ana, 'Continue'));

  // Leaving an exercise in the middle of a recording closes the microphone.
  await press(ana, frame(ana).getByRole('button', { name: 'Speak' }));
  await press(ana, button(ana, 'Allow'));
  await button(ana, 'Stop').waitFor();
  assert.equal((await microphones(ana)).at(-1), 'live');
  const before = gemini.calls.length;
  await press(ana, button(ana, 'Show solution'));
  await ana.waitForFunction(() => (window as any).microphones.every((track: MediaStreamTrack) => track.readyState === 'ended'));
  assert.equal(gemini.calls.length, before);

  // The same when the browser is still asking for the microphone. A late yes opens nothing.
  await press(ana, button(ana, 'Continue'));
  await ana.evaluate(() => { const held = Promise.withResolvers<void>(); Object.assign(window, { asking: held.promise, grant: held.resolve }); });
  await press(ana, frame(ana).getByRole('button', { name: 'Speak' }));
  await press(ana, button(ana, 'Allow'));
  await ana.getByText('Opening the microphone…').waitFor();
  await press(ana, button(ana, 'Show solution'));
  await ana.getByText('Opening the microphone…').waitFor({ state: 'hidden' });
  const opened = (await microphones(ana)).length;
  await ana.evaluate(() => (window as any).grant());
  await ana.waitForFunction(count => (window as any).microphones.length > count, opened);
  await ana.waitForFunction(() => (window as any).microphones.every((track: MediaStreamTrack) => track.readyState === 'ended'));

  // Dictation. The voice is made once, and the words that are right stay on screen.
  gemini.answer = undefined;
  const leo = await visit(server.url + '/lesson.html?lesson=kitchen-dictation&from=app/kitchen-spanish'), dictation = frame(leo);
  const made = gemini.calls.length, listen = dictation.getByRole('button', { name: 'Listen' });
  await press(leo, listen);
  await dictation.locator('#play:enabled').waitFor();
  assert.equal(gemini.calls.at(-1).input[0].content[0].text, 'Pon media taza de leche en la batidora.');
  await press(leo, listen);
  await dictation.locator('#play:enabled').waitFor();
  assert.equal(gemini.calls.length, made + 1);
  assert.equal(await leo.evaluate(() => (window as any).heard), 2);
  assert.equal(await dictation.getByRole('alert').count(), 0);
  await dictation.getByLabel('What you hear').fill('pon media tasa de leche en batidora');
  await dictation.getByLabel('What you hear').press('Enter');
  assert.deepEqual(await dictation.locator('#heard li').allTextContents(), ['pon', 'media', '…', 'de', 'leche', 'en', '…', 'batidora']);
  await look(leo, 'dictation-words');
  await dictation.getByLabel('What you hear').fill('Pon media taza de leche en la batidora');
  await press(leo, dictation.getByRole('button', { name: 'Check' }));
  await leo.locator('.verdict.right').waitFor();

  // Without a server the learner compares the points, and a device without voices says so.
  const offline = await visit(file + 'lesson.html?lesson=explain-fit&from=app/linear-regression'), alone = frame(offline);
  await alone.getByLabel('Your explanation').fill('It is the error.');
  assert.equal(await alone.getByRole('button', { name: 'Speak' }).count(), 0);
  await press(offline, alone.getByRole('button', { name: 'Explain' }));
  await alone.getByText('What did you say?').waitFor();
  await look(offline, 'teach-offline');
  await alone.getByRole('checkbox').first().check();
  await press(offline, alone.getByRole('button', { name: 'Done' }));
  await offline.getByText('Not yet. Try again.').waitFor();
  await press(offline, alone.getByRole('button', { name: 'Explain' }));
  for (const box of await alone.getByRole('checkbox').all()) await box.check();
  await press(offline, alone.getByRole('button', { name: 'Done' }));
  await offline.locator('.verdict.right').waitFor();
  const mute = await visit(file + 'lesson.html?lesson=kitchen-dictation&from=app/kitchen-spanish', () => { speechSynthesis.getVoices = () => []; });
  await press(mute, frame(mute).getByRole('button', { name: 'Listen' }));
  await frame(mute).getByText('no voice for this language').waitFor();

  // A server that never says what it can do counts as none.
  const stuck = await visit('about:blank');
  await stuck.route('**/api/tutor', () => {});
  await stuck.goto(server.url + '/lesson.html?lesson=explain-fit&from=app/linear-regression');
  await frame(stuck).getByLabel('Your explanation').fill('It is the error.');
  await stuck.waitForTimeout(5200);
  await press(stuck, frame(stuck).getByRole('button', { name: 'Explain' }));
  await frame(stuck).getByText('What did you say?').waitFor();

  // A stranger's activity asks for everything at once. It gets one answer at a time, and only after a person agrees.
  const repo = 'ada/greedy', sha = 'a'.repeat(40), code = `<p id="out"></p><script>leporo.start(async () => {
    const out = [], note = async (name, run) => { try { out.push(name + ':' + JSON.stringify(await run())); } catch (error) { out.push(name + ':' + error.message); } document.getElementById('out').textContent = out.join('|'); };
    await note('microphone', async () => (await navigator.mediaDevices.getUserMedia({ audio: true })).id);
    await note('can', () => Promise.all(['judge', 'extract', 'listen', 'constructor'].map(leporo.can)));
    const first = note('judge', () => leporo.judge(['a', 'b', 'c', 'd'], 'My answer is incorrect, 15. 是三分之一'));
    await note('second', () => leporo.listen());
    await first;
    await note('listen', () => leporo.listen());
    await note('long', () => leporo.speak('a'.repeat(401)));
    let last; for (let i = 0; i < 60; i++) await leporo.judge([], 'x').catch(error => { last = error.message; });
    await note('cap', () => last);
  });</script>`;
  const mallory = await visit(server.url + '/app.html');
  await mallory.route(/^https:/, route => route.fulfill({ contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: code }));
  const step = { type: 'activity', title: 'Say something', body: ['Say it.'], data: {}, solution: ['Anything.'] };
  await mallory.evaluate(([repo, sha, step]: any[]) => (window as any).LeporoCourses.saveCopy({
    format: 'leporo-course/1', course: 'greedy', units: { greedy: { title: 'Greedy', lessons: ['greedy'] } },
    lessons: { greedy: { title: 'Greedy', experience: repo, steps: [step], held: { ...step, data: { held: 1 } } } },
    courses: { greedy: { title: 'Greedy', units: ['greedy'], dependencies: { [repo]: sha } } }
  }), [repo, sha, step] as any[]);
  await mallory.goto(server.url + '/lesson.html?lesson=greedy&from=copy/greedy');
  await press(mallory, button(mallory, 'Load ' + repo));
  const out = frame(mallory).locator('#out'), calls = gemini.calls.length;
  await out.getByText('second:').waitFor();
  const said = await out.innerText();
  assert.match(said, /^microphone:(?!")/, 'the frame has no microphone');
  assert.match(said, /can:\[true,false,true,false\]\|second:Wait for the last answer\./);
  assert.equal(gemini.calls.length, calls, 'nothing is sent before a person agrees');
  // Only whole words count, also in scripts that don't separate them.
  gemini.answer = { body: json({ points: ['my answer', 'correct', '5', '三分之一'].map(quote => ({ met: true, quote })), question: '' }) };
  await press(mallory, button(mallory, 'Allow'));
  await mallory.getByText('Answer by voice?').waitFor();
  assert.deepEqual(await microphones(mallory), [], 'the microphone waits for the learner');
  await look(mallory, 'stranger');
  await press(mallory, button(mallory, 'Cancel'));
  await out.getByText('cap:').waitFor();
  const rest = await out.innerText();
  assert.match(rest, /judge:\{"points":\[\{"met":true,"quote":"my answer"\},\{"met":false,"quote":""\},\{"met":false,"quote":""\},\{"met":true,"quote":"三分之一"\}\],"question":""\}\|listen:Not sent\.\|long:Say up to 400 characters\./);
  assert.match(rest, /cap:"This activity has asked too many times/);
  assert.equal(gemini.calls.length, calls + 1);

  assert.deepEqual(errors, []);
  console.log('Teach the hare, dictation, consent, recordings and limits passed');
} finally {
  await browser.close();
  await server.close();
  await fake.close();
}
