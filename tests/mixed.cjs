const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const lesson = require('../examples/paired-angles.json');

const root = process.argv[2] || pathToFileURL(resolve(__dirname, '..') + '/').href;
const course = 'app.html?course=projectile-motion';
const reader = 'lesson.html?lesson=paired-angles&from=app/projectile-motion';
const key = 'leporo.paired-angles.preview.v1';
const saved = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
const fits = async page => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

async function player(page, touch) {
  const film = page.locator('.lp-screen video');
  const controls = page.locator('.lp-controls');
  const button = name => controls.getByRole('button', { name, exact: true });
  const seek = controls.getByLabel('Seek');
  const position = () => film.evaluate(video => video.currentTime);
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
  assert(await film.evaluate(video => !video.controls && video.playsInline && video.paused));
  assert.equal(await saved(page), null);
  assert(await controls.locator('button,input,select').evaluateAll(nodes =>
    nodes.every(el => !el.offsetWidth || el.offsetWidth >= 44 && el.offsetHeight >= 44)));
  await fits(page);
  const cover = page.getByRole('button', { name: 'Play video', exact: true });
  if (touch) await cover.tap();
  else await cover.click();
  await button('Pause').waitFor();
  await page.waitForFunction(() => document.querySelector('video').currentTime > .1);
  await page.keyboard.press('k');
  await button('Play').waitFor();
  const elapsed = await position();
  await page.keyboard.press('ArrowRight');
  assert(Math.abs(await position() - elapsed - 5) < .1);
  if (!touch) {
    await button('Back 5 seconds').click();
    assert(Math.abs(await position() - elapsed) < .1);
    await button('Forward 5 seconds').click();
    const volume = controls.getByLabel('Volume', {exact: true});
    await volume.fill('0.35');
    await volume.press('ArrowRight');
    assert.equal(await film.evaluate(el => el.volume), .4);
    await seek.hover();
    await page.locator('.lp-preview').waitFor();
  }
  await button('Mute').click();
  assert(await film.evaluate(el => el.muted));
  await page.keyboard.press('m');
  await button('Mute').waitFor();
  assert(!await film.evaluate(el => el.muted));
  await controls.getByLabel('Playback speed').selectOption('1.5');
  assert.equal(await film.evaluate(el => el.playbackRate), 1.5);
  await seek.fill('4.25');
  await page.waitForFunction(k => JSON.parse(localStorage.getItem(k))?.playback?.['0-0'] === 4.3, key);
  assert.equal((await saved(page)).at, 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('leporo.activity.v1')), null);
  await page.reload();
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 4);
  assert(Math.abs(await position() - 4.25) < .1);
  assert(await film.evaluate(el => el.paused));
  if (!touch) {
    await button('Enter fullscreen').click();
    await button('Exit fullscreen').waitFor();
    assert(await page.evaluate(() => document.fullscreenElement.matches('.lp-stage')));
    await page.keyboard.press('f');
    await page.waitForFunction(() => !document.fullscreenElement);
    await seek.press('End');
    await button('Replay').click();
    await button('Pause').waitFor();
    assert(await position() < 2);
    await page.keyboard.press('Escape');
    assert(await film.evaluate(el => el.paused));
    await page.click('#resume');
  }
  await page.getByText('Video transcript').click();
  assert.equal(await page.locator('.lp-transcript p').innerText(), lesson.steps[0].media[0].transcript);
  await button('Play').click();
  await button('Pause').waitFor();
  await page.locator('#steps .action').click();
  assert(await film.evaluate(el => el.paused));
  assert.equal((await saved(page)).at, 1);
}

async function study(browser, width, language) {
  const touch = width === 320;
  const page = await browser.newPage({ viewport: { width, height: 800 }, hasTouch: touch, reducedMotion: 'reduce', offline: root.startsWith('file:') });
  page.setDefaultTimeout(7500);
  const errors = [];
  let runs = 0;
  page.on('pageerror', err => errors.push(err.message));
  page.on('worker', () => runs++);
  page.on('request', req => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(root)) errors.push(req.url());
  });
  const active = page.locator('#steps section').last();
  const advance = () => active.getByRole('button', { name: 'Continue', exact: true }).click();
  const angle = active.getByLabel('Launch angle', {exact: true});
  const field = active.getByLabel('Your code');
  const picker = active.getByLabel('Programming language');
  const solve = async expression => {
    const source = language === 'python' ? 'def solve(value):\n    return ' + expression
      : 'function solve(value) { return ' + expression + '; }';
    await field.fill(source);
    await field.press('Control+Enter');
    await active.locator('.verdict.right').waitFor();
  };
  const launch = async (value, pass) => {
    if (value) await angle.fill(String(value));
    await angle.press('Enter');
    await active.locator(pass ? '.verdict.right' : '.verdict.wrong').waitFor();
    await fits(page);
  };
  const due = async (variant, label, days) => {
    const state = await saved(page);
    assert.equal(state.intervalDays, days);
    await page.clock.setFixedTime(new Date(state.reviewAt));
    await page.goto(root + 'app.html');
    const card = page.locator('.task').filter({ hasText: lesson.title });
    assert((await card.innerText()).includes(label));
    await card.getByText('Review now').click();
    await active.waitFor();
    assert.equal((await saved(page)).variant, variant);
  };
  await page.clock.setFixedTime(new Date('2027-01-03T12:00Z'));
  await page.goto(root + course);
  await page.click('#start');
  await player(page, touch);
  await advance();
  assert.equal(await angle.inputValue(), '25');
  await active.getByText('Side view').click();
  if (!touch) {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await angle.press('Enter');
    await active.getByText('In flight…').waitFor();
    await page.keyboard.press('Escape');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.click('#resume');
  } else await launch(25, false);
  await angle.fill('30');
  await page.keyboard.press('Escape');
  await page.locator('#pause a').click();
  await page.click('#start');
  assert.equal(await angle.inputValue(), '30');
  assert(await active.getByText('3D view').isVisible());
  assert.match(await active.locator('.verdict').innerText(), /short/);
  await launch(null, true);
  await advance();
  await page.keyboard.press('1');
  await page.keyboard.press('Enter');
  assert(await active.locator('.verdict.wrong').isVisible());
  await advance();
  await picker.selectOption(language);
  await solve('90 - value');
  assert.equal((await saved(page)).answers[4].output, 60);
  await advance();
  await page.reload();
  assert.equal(await angle.inputValue(), '60');
  assert.equal(await active.locator('.block-result code').innerText(), '60');
  assert.equal(runs, 1);
  assert.equal(await page.locator('.option.wrong[aria-pressed=true]').count(), 1);
  assert.equal(await page.locator('textarea:read-only').count(), 1);
  assert(!(await page.locator('#steps').innerText()).includes(lesson.held.body[0]));
  await launch(null, true);
  await advance();
  assert.match(await active.innerText(), /3 of 4 correct/);
  await page.goto(root + 'app.html');
  await page.getByText('Practice mistakes').click();
  await page.locator('#track i').waitFor();
  assert.equal(await page.locator('#steps section').count(), 1);
  assert.equal(await page.locator('video,textarea,canvas').count(), 0);
  await page.keyboard.press(String(lesson.steps[3].answer + 1));
  await page.keyboard.press('Enter');
  await advance();
  assert.deepEqual((await saved(page)).fixed, {3: lesson.steps[3].answer});
  assert.equal((await saved(page)).answers[3], 0);
  await page.locator('#steps a').click();
  await page.getByText('Take the check').click();
  await page.getByText('Show choices').waitFor();
  assert.equal(await page.locator('#steps section').count(), 1);
  assert.equal(await page.locator('video,textarea,canvas').count(), 0);
  assert((await active.innerText()).includes(lesson.held.body[0]));
  await page.keyboard.press(String(lesson.held.answer + 1));
  await page.keyboard.press('Enter');
  await advance();
  await due(1, '3D simulation', 2);
  await angle.fill('45');
  await page.keyboard.press('Escape');
  await page.locator('#pause a').click();
  await page.getByText('Review now').click();
  assert.equal((await saved(page)).variant, 1);
  await launch(45, false);
  await page.reload();
  assert.equal(await angle.count(), 0);
  await advance();
  await due(1, '3D simulation', 1);
  await launch(63, true);
  await advance();
  await due(2, 'Code', 2);
  assert.equal(await picker.inputValue(), language);
  assert(!(await field.inputValue()).includes('90 - value'));
  await solve('[value, 90 - value]');
  await advance();
  await due(0, '1 question', 4);
  assert((await active.innerText()).includes(lesson.held.body[0]));
  assert.equal(runs, 2);
  assert.deepEqual(errors, []);
  console.log(width + 'px · custom video, linked ' + language + ' result, simulation, check, retry and alternating reviews passed');
  await page.close();
}

async function copyAndRecovery(browser) {
  const context = await browser.newContext({ viewport: { width: 320, height: 700 }, reducedMotion: 'reduce', offline: root.startsWith('file:') });
  context.setDefaultTimeout(7500);
  const page = await context.newPage();
  const remote = 'https://media.example.org/launch.webm', requests = [];
  await page.route(remote, route => {
    requests.push(route.request().url());
    if (requests.length === 1) return route.abort();
    return route.fulfill({ contentType: 'video/webm', headers: { 'Access-Control-Allow-Origin': '*' },
      body: Buffer.from(lesson.steps[0].media[0].src.split(',')[1], 'base64') });
  });
  await page.goto(root + course);
  const accepted = await page.evaluate(remote => {
    const copy = LeporoCourses.pack(LEPORO_LIBRARY, 'projectile-motion');
    const item = copy.lessons['paired-angles'];
    const [video, , flight, , code, linked] = item.steps;
    video.media[0].src = remote;
    item.steps = [video, code, linked];
    LeporoCourses.saveCopy(copy);
    return [
      {steps: [linked, code]}, {steps: [code, {...linked, id: code.id}]},
      {steps: [{...code, cases: [{ input: 20, expected: '70' }]}, linked]},
      {steps: [{...video, media: []}, code]}, {steps: [{...flight, target: 160}, code]},
      {steps: [code, {...flight, experience: 'other'}]}, {steps: [{...code, script: 'bad'}]},
      {held: linked}, {reviews: [video]}, {reviews: [item.held]}, {reviews: [flight, flight]}
    ].map(patch => LeporoCourses.lesson({...item, ...patch}));
  }, remote);
  assert(!accepted.some(Boolean));
  await page.goto(root + reader.replace('app/', 'copy/'));
  const video = page.locator('.lp-player');
  await video.locator('summary').click();
  assert.deepEqual(requests, []);
  await video.getByText('Load video from media.example.org').click();
  await video.getByText(/Video unavailable/).waitFor();
  assert(await video.locator('p').isVisible());
  await video.getByText(/Video unavailable/).click();
  await page.waitForFunction(() => document.querySelector('video').readyState >= 2);
  assert.equal(requests.length, 2);
  assert(await video.locator('video').evaluate(el => el.paused));
  const active = page.locator('#steps section').last();
  await active.getByText('Continue').click();
  await active.getByText('Run code').click();
  await active.getByText('Show solution').click();
  await active.getByText('Continue').click();
  assert.match(await active.locator('.block-result').innerText(), /unavailable/);
  assert.equal(await active.getByLabel('Launch angle').inputValue(), '25');
  assert.equal(await saved(page), null);
  await page.reload();
  assert.equal(requests.length, 2);
  assert.equal(await active.getByLabel('Launch angle').inputValue(), '25');
  // Correcting the producer supplies the input even in a later round with just the consumer.
  const missLaunch = async () => {
    await active.getByLabel('Launch angle').fill('5');
    await active.getByLabel('Launch angle').press('Enter');
    await active.getByText('Show solution').click();
    await active.getByText('Continue').click();
    await active.getByText('Practice mistakes').click();
  };
  await missLaunch();
  await active.getByLabel('Programming language').selectOption('python');
  await active.getByLabel('Your code').fill('def solve(value):\n    return 90 - value');
  await active.getByText('Run code').click();
  await active.getByText('Continue').click();
  assert.equal(await active.getByLabel('Launch angle').inputValue(), '60');
  await missLaunch();
  await page.reload();
  assert.equal(await page.locator('textarea').count(), 0);
  assert.equal(await active.getByLabel('Launch angle').inputValue(), '60');
  assert.equal(await active.locator('.block-result code').innerText(), '60');
  await page.goto(root + reader);
  const other = await context.newPage();
  await other.goto(root + reader);
  await other.locator('#steps .action').click();
  await video.getByLabel('Seek').fill('2');
  await page.getByRole('alert').filter({ hasText: 'another tab' }).waitFor();
  assert.equal((await saved(page)).at, 1);
  await context.close();
  console.log('Malformed blocks rejected, remote load, retry, skipped result fallback and stale playback protection passed');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    await study(browser, 320, 'python');
    await study(browser, 1280, 'javascript');
    await copyAndRecovery(browser);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
