const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const slices = require('../examples/list-slices.json');
const lab = require('../examples/slice-lab.json');

const root = process.argv[2] || pathToFileURL(resolve(__dirname, '..') + '/').href;
const course = 'app.html?course=python-lists';
const lesson = 'lesson.html?lesson=slice-lab&from=app/python-lists';
const key = 'leporo.slice-lab.preview.v1';
const solutions = {
  python: ['[:3]', '[3:6]', '[-3:]', '[-4:-1]', '[1:-1]', '[2:][-3:]'].map(expr => 'def solve(value):\n    return value' + expr),
  javascript: ['slice(0, 3)', 'slice(3, 6)', 'slice(-3)', 'slice(-4, -1)', 'slice(1, -1)', 'slice(2).slice(-3)']
    .map(expr => 'function solve(value) { return value.' + expr + '; }')
};

async function study(browser, width, language) {
  const page = await browser.newPage({ viewport: { width, height: 800 }, offline: root.startsWith('file:'), reducedMotion: 'reduce' });
  const errors = [], external = [];
  let runs = 0;
  page.on('pageerror', err => errors.push(err.message));
  page.on('worker', () => runs++);
  page.on('request', req => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(root)) external.push(req.url());
  });
  page.setDefaultTimeout(7500);
  const goto = path => page.goto(root + path);
  const active = page.locator('#steps section').last();
  const field = active.getByRole('textbox', { name: 'Your code' });
  const picker = active.getByLabel('Programming language');
  const press = name => page.getByRole('button', { name, exact: true }).click();
  const progress = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const run = async source => {
    await field.fill(source);
    await field.press('Control+Enter');
    await active.locator('.verdict').waitFor();
  };
  const submit = async (source, pass) => {
    await run(source);
    assert(await active.locator('.verdict.' + (pass ? 'right' : 'wrong')).isVisible());
    assert(await field.evaluate(el => el.readOnly));
    assert(await active.locator('.solution').isVisible());
    await fits();
    await press('Continue');
  };

  await page.clock.setFixedTime(new Date('2027-01-03T12:00Z'));
  await goto(course);
  await page.evaluate(() => {
    const item = LEPORO_LIBRARY.lessons['list-slices'];
    const prerequisite = { check: true, at: 1, answers: {0: item.held.answer}, open: false, choice: null, reviewAt: Date.now() + 30 * 86400000 };
    localStorage.setItem(LeporoCourses.progressKey('list-slices'), JSON.stringify(prerequisite));
  });
  await page.reload();
  await page.locator('details').filter({ hasText: 'Slicing in code' }).locator('summary').click();
  const link = page.locator('.lesson[href*="slice-lab"]');
  assert.match(await link.innerText(), /Python \/ JavaScript/);
  assert.equal(await link.locator('.icon').evaluate(icon => getComputedStyle(icon).transform), 'none', 'the arrow of a lesson points forward');
  await link.click();
  await field.waitFor();
  await fits();
  assert.equal(await page.locator('#steps').getByText(lab.held.title).count(), 0);
  assert.equal(await picker.inputValue(), 'python');
  await page.keyboard.press('Enter');
  await field.press('End');
  await field.press('Enter');
  await field.press('1');
  assert.match(await field.inputValue(), /\n\s*1/);
  await field.fill(solutions.python[0]);
  await picker.selectOption('javascript');
  await field.fill(solutions.javascript[0]);
  await field.press('Escape');
  await page.locator('#pause a').click();
  await page.locator('#start').click();
  assert.equal(await field.inputValue(), solutions.javascript[0]);
  await picker.selectOption('python');
  assert.equal(await field.inputValue(), solutions.python[0]);
  assert.equal(runs, 0);
  await active.locator('.hint summary').click();
  await run('def solve(value):\n    print(value)\n    return value');
  assert.equal(await active.locator('.results .wrong').count(), 1);
  assert.match(await active.locator('.console').innerText(), /42, 17/);
  assert.equal((await progress()).open, false);
  assert.equal(await page.evaluate(() => localStorage.getItem('leporo.activity.v1')), null);
  await fits();
  await run('def solve(value):\n    return missing');
  assert.match(await active.locator('.verdict').innerText(), /NameError/);
  await picker.selectOption('javascript');
  await run('function solve(value {');
  assert.match(await active.locator('.verdict').innerText(), /SyntaxError/);
  if (width === 320) {
    await field.fill('function solve() { while (true) {} }');
    await press('Run code');
    await press('Stop');
    await active.getByText(/Run stopped/).waitFor();
    await run('function solve() { return [typeof document, typeof fetch, typeof localStorage]; }');
    assert.match(await active.locator('.results').innerText(), /"undefined","undefined","undefined"/);
    await picker.selectOption('python');
    await run('def solve(value):\n    while True: pass');
    assert.match(await active.locator('.verdict').innerText(), /Time limit/);
  }
  for (const [i, step] of lab.steps.entries()) {
    assert.equal(await active.locator('h2').innerText(), step.title);
    const id = i === 0 ? (language === 'javascript' ? 'python' : 'javascript') : language;
    await picker.selectOption(id);
    await submit(solutions[id][i], true);
    assert.equal((await progress()).at, i + 1);
    if (!i) {
      await page.reload();
      assert.equal(await page.locator('textarea:read-only').first().inputValue(), solutions[id][i]);
      assert.equal(await picker.inputValue(), id);
    }
  }
  assert.match(await active.innerText(), /3 of 3 correct/);
  await goto('app.html');
  await page.getByText('Take the check').click();
  assert.equal(await active.locator('h2').innerText(), lab.held.title);
  assert.equal(await picker.inputValue(), language);
  assert.equal(await page.locator('.hint, .lab .solution:visible').count(), 0);
  assert.equal(await page.locator('.lab').count(), 1);
  await submit(await field.inputValue(), false);
  assert.equal((await progress()).intervalDays, 1);
  await page.locator('#steps a').click();
  await page.locator('.schedule summary').click();
  const retry = page.locator('.upcoming').filter({ hasText: lab.title });
  assert.match(await retry.innerText(), /Retry/);
  await retry.click();
  assert(await page.locator('textarea').evaluate(el => el.readOnly));
  for (const [i, interval] of [2, 4, 8].entries()) {
    const due = (await progress()).reviewAt;
    await page.clock.setFixedTime(new Date(due));
    await goto('app.html');
    await page.getByText('Review now').click();
    assert.equal(await picker.inputValue(), language);
    assert.equal((await progress()).variant, i);
    await submit(solutions[language][3 + i], true);
    assert.equal((await progress()).reviewAt, due + interval * 86400000);
  }
  await goto(course);
  const data = await page.locator('[download]').getAttribute('href');
  const pack = JSON.parse(decodeURIComponent(data.split(',')[1]));
  assert.deepEqual(pack, await page.evaluate(() => LeporoCourses.pack(LEPORO_LIBRARY, 'python-lists')));
  assert(!/"(sources?|answers|updatedAt|intervalDays|reviewAt|passed)":/.test(JSON.stringify(pack)));
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log(width + 'px · ' + language + ' · drafts, feedback, fresh check, retry and spaced reviews passed');
  await page.close();
}

async function mediaAndCopies(browser) {
  const page = await browser.newPage({ viewport: { width: 320, height: 800 }, offline: root.startsWith('file:'), reducedMotion: 'reduce' });
  page.setDefaultTimeout(7500);
  const enter = () => page.keyboard.press('Enter');
  await page.goto(root + 'lesson.html?lesson=list-slices&from=app/python-lists');
  const img = page.locator('.media img');
  assert.equal(await img.getAttribute('alt'), slices.steps[0].media[0].alt);
  await img.evaluate(el => el.decode());
  for (const step of slices.steps.slice(0, 8)) {
    if (step.type === 'question') await page.keyboard.press(String(step.answer + 1));
    if (step.type !== 'text') await enter();
    await enter();
  }
  const film = page.locator('.media video');
  await page.getByText('Video transcript').click();
  assert.equal(await page.locator('.media details p').innerText(), slices.steps[8].media[0].transcript);
  await film.evaluate(el => { el.muted = true; return el.play(); });
  assert(await film.evaluate(el => el.videoWidth > 0 && !el.paused));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click('#exit');
  assert(await film.evaluate(el => el.paused));

  const requests = [];
  await page.route('https://media.example.org/**', route => {
    requests.push(route.request().url());
    return route.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' },
      body: Buffer.from(slices.steps[0].media[0].src.split(',')[1], 'base64') });
  });
  const remote = 'https://media.example.org/tray.png';
  const item = structuredClone(lab);
  delete item.requires; // Standalone lab fixture.
  item.steps[0].media = [{ type: 'image', src: remote, alt: 'Tickets' }];
  item.steps[0].body = ['<b>Just text</b>'];
  item.languages = ['javascript'];
  const invalid = await page.evaluate(item => {
    const change = patch => ({ ...item, steps: [{ ...item.steps[0], ...patch }] });
    const pic = item.steps[0].media[0];
    return [
      { ...item, experience: 'unknown' }, { ...item, languages: ['other'] },
      { ...item, languages: ['python', 'python'] }, { ...item, held: item.steps[0] },
      change({starter: 'program'}), change({cases: [{input: 1, expected: true, script: 'test'}]}),
      change({cases: [{input: [[1]], expected: 1}]}), change({cases: [{input: 1.5, expected: 1}]}),
      change({media: [{...pic, alt: ''}]}), change({media: [{...pic, src: 'data:image/svg+xml;base64,AAAA'}]}),
      change({media: [{type: 'video', src: pic.src}]})
    ].filter(LeporoCourses.lesson);
  }, item);
  assert.deepEqual(invalid, []);
  await page.evaluate(item => LeporoCourses.saveCopy({
    format: 'leporo-course/1', course: 'test', courses: { test: { title: 'Test', units: ['lab'] } },
    units: { lab: { title: 'Lab', lessons: ['slice-lab'] } }, lessons: { 'slice-lab': item }
  }), item);
  await page.goto(root + lesson.replace('app/python-lists', 'copy/test'));
  await page.getByText('<b>Just text</b>').waitFor();
  assert(await page.locator('select').isDisabled());
  assert.deepEqual(requests, []);
  await page.getByText('Load image from media.example.org').click();
  await img.evaluate(el => el.decode());
  assert.deepEqual(requests, [remote]);
  await page.getByText('Run code').click();
  await page.getByText('Show solution').click();
  await page.getByText('Continue').click();
  assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null);
  assert.equal(await page.evaluate(() => LeporoCourses.progress(
    LeporoCourses.readCopy('test').lessons['slice-lab'], 'slice-lab', 'test').answers[0].passed), false);
  console.log('Offline image and video, transcript, explicit remote load and separate copy progress passed');
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    await study(browser, 320, 'python');
    await study(browser, 1280, 'javascript');
    await mediaAndCopies(browser);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
