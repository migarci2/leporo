const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = process.argv[2] || pathToFileURL(resolve(__dirname, '..') + '/').href;
const planKey = 'leporo.plan.v1';
const a = 'Orthogonal projection onto a line', b = 'Finding a fraction of a quantity';
const physics = 'Two angles, one target';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 }, offline: root.startsWith('file:'), timezoneId: 'Europe/Madrid', reducedMotion: 'reduce'
    });
    const page = await context.newPage(), errors = [];
    context.on('weberror', err => errors.push(err.error().message));
    page.setDefaultTimeout(7500);
    await page.clock.setFixedTime(new Date('2027-01-01T10:00Z'));
    const open = async (q = '') => {
      await page.goto(root + 'app.html' + q);
      await page.locator('#work h1').first().waitFor();
      await page.evaluate(() => document.fonts.ready);
    };
    const plan = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), planKey);
    const queue = () => page.locator('.task h2').allTextContents();
    const first = page.locator('.task').first();
    const friday = page.getByLabel('Friday', { exact: true });
    const spanish = page.locator('select[name="course=kitchen-spanish"]');
    const save = async () => {
      await page.getByRole('button', { name: 'Save plan' }).click();
      await page.getByText('Plan saved.', { exact: true }).waitFor();
    };
    const checkbox = name => page.getByLabel('Include ' + name + ' today');
    await open();
    assert.equal(await plan(), null);
    assert.deepEqual(await queue(), [a, b]);
    assert.deepEqual(await page.locator('nav a').allTextContents(), ['Today', 'Courses', 'Plan', 'Graph']);
    assert.equal(await first.locator('.belongs').innerText(), 'Linear regression · Dimensionality reduction');
    await page.locator('.switcher summary').press('Enter');
    assert(await page.locator('.menu').isVisible());
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'SUMMARY');
    await checkbox('Linear regression').uncheck();
    assert(!/Linear regression/.test(await first.innerText()));
    await checkbox('Dimensionality reduction').uncheck();
    assert.deepEqual(await queue(), [b, physics]);
    await open();
    assert.deepEqual(await queue(), [b, physics]);
    await page.clock.setFixedTime(new Date('2027-01-01T23:01Z'));
    await open();
    assert.deepEqual(await queue(), [a,b]);
    assert.equal(await page.locator('.week [aria-current=date]').getAttribute('title'), 'Saturday · 0 steps');

    await page.clock.setFixedTime(new Date('2027-01-08T10:00Z'));
    await open('?plan');
    assert.equal(await spanish.inputValue(), '1');
    await friday.fill('-1');
    await page.click('[type=submit]');
    assert.equal((await plan()).goals[4], 24);
    await friday.fill('12');
    await spanish.selectOption('2');
    await save();
    assert.equal((await plan()).goals[4], 12);
    await open('?plan');
    assert.equal(await spanish.inputValue(), '2');
    assert.equal(await friday.inputValue(), '12');
    await open();
    assert.deepEqual(await queue(), [b]);
    await first.getByText('Start lesson').click();
    await page.locator('#steps .action').waitFor();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.locator('#pause a').click();
    await page.locator('.daily').waitFor();
    assert.match(await page.locator('.daily').innerText(), /1 \/ 12 steps/);
    assert.match(await first.innerText(), /Step 2 of 12/);
    await page.getByText(/Show more/).click();
    assert.deepEqual(await queue(), [b, a, physics]);
    console.log('Shared study tasks, pause for one day, goals, priority and return to Today passed');

    await open('?plan');
    await friday.fill('0');
    await save();
    await open();
    assert.deepEqual(await queue(), []);
    assert.match(await page.locator('#work').innerText(), /Rest day/);
    await page.evaluate(() => {
      const item = LEPORO_LIBRARY.lessons.projection;
      const progress = { check: true, at: 1, answers: {0: item.held.answer}, open: false, choice: null, reviewAt: Date.now() - 10 };
      localStorage.setItem(LeporoCourses.progressKey('projection'), JSON.stringify(progress));
    });
    await open();
    assert.deepEqual(await queue(), [a]);
    assert.match(await first.innerText(), /Review/);
    assert.equal(await first.locator('.reason').count(), 0);
    assert.match(await first.locator('.button').getAttribute('href'), /review=1&return=today/);
    await first.locator('.button').click();
    await page.getByText('Show choices').waitFor();
    await page.keyboard.press('1');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.locator('#steps a').click();
    await page.locator('.schedule summary').click();
    assert.equal(await page.locator('.upcoming').count(), 1);
    assert.equal(await page.locator('.task').count(), 0);

    await page.setViewportSize({ width: 320, height: 680 });
    await open('?courses');
    assert(await page.evaluate(() => document.querySelector('#app').getBoundingClientRect().bottom <=
      document.querySelector('.app-head nav').getBoundingClientRect().top + 1));
    const archive = () => page.getByRole('button', { name: /^Archive / });
    const total = await archive().count();
    for (let i = 0; i < total; i++) await archive().first().click();
    assert.equal((await plan()).archived.length, total);
    await open();
    assert.match(await page.locator('#work').innerText(), /Choose a course/);
    await open('?courses');
    await page.getByRole('button', { name: 'Restore Linear regression' }).click();
    const saved = await page.evaluate(() => localStorage.getItem(LeporoCourses.progressKey('projection')));
    assert(saved);
    assert.equal((await plan()).archived.length, total - 1);
    await open('?clone=linear-regression');
    assert.match(await page.locator('#start').innerText(), /Start lesson/);
    assert.equal(await page.evaluate(() => localStorage.getItem(LeporoCourses.progressKey('projection'))), saved);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);

    await open('?plan');
    await friday.fill('9');
    await page.evaluate(k => {
      const next = JSON.parse(localStorage.getItem(k));
      next.goals[4] = 15;
      localStorage.setItem(k, JSON.stringify(next));
    }, planKey);
    await page.click('[type=submit]');
    await page.getByText(/plan changed in another tab/).waitFor();
    assert.equal((await plan()).goals[4], 15);
    assert.equal(await friday.inputValue(), '9');
    assert.deepEqual(errors, []);
    console.log('Reviews on rest days, archive and restore, independent copies and plan conflicts passed');

    const overnight = await browser.newPage({ timezoneId: 'Europe/Madrid', reducedMotion: 'reduce' });
    overnight.setDefaultTimeout(7500);
    await overnight.clock.install({ time: new Date('2027-01-01T22:59:30Z') });
    await overnight.goto(root + 'app.html');
    const linear = overnight.getByLabel('Include Linear regression today');
    await linear.uncheck();
    await overnight.clock.fastForward(35000);
    await overnight.getByText('Saturday, January 2').waitFor();
    assert(await linear.isChecked());
    await overnight.evaluate(() => {
      Storage.prototype.setItem = () => { throw new DOMException('No space', 'QuotaExceededError'); };
    });
    await linear.click();
    await overnight.getByRole('alert').waitFor();
    assert(await linear.isChecked());
    console.log('Open tab rolls over at midnight and a failed save restores the checkbox');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
