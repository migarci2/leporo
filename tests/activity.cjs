const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const lesson = require('../examples/projection.json');

const root = process.argv[2] || pathToFileURL(resolve(__dirname, '..') + '/').href;
const key = 'leporo.activity.v1';
const url = root + 'lesson.html?lesson=projection&from=';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const context = await browser.newContext({
      offline: root.startsWith('file:'), reducedMotion: 'reduce', timezoneId: 'America/Los_Angeles'
    });
    const errors = [];
    context.on('weberror', err => errors.push(err.error().message));
    const page = await context.newPage();
    const enter = () => page.keyboard.press('Enter');
    const activity = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
    const back = selector => page.locator(selector).getAttribute('href');
    await page.clock.setFixedTime(new Date('2027-01-02T07:59Z'));
    await page.goto(url + 'app/linear-regression&return=today');
    await page.keyboard.press('Escape');
    assert.equal(await back('#pause a'), 'app.html');
    assert.match(await page.locator('#pause a').innerText(), /Back to Today/);
    await page.click('#resume');
    assert.equal(await activity(), null);

    await page.evaluate(item => LeporoCourses.saveCopy({
      format: 'leporo-course/1', course: 'test',
      courses: { test: { title: 'Test', units: ['lines'] } },
      units: { lines: { title: 'Lines', lessons: ['projection'] } },
      lessons: { projection: item }
    }), lesson);
    const copy = await context.newPage();
    await copy.goto(url + 'copy/test&return=reviews');
    assert.equal(await copy.locator('#pause a').getAttribute('href'), 'app.html?reviews');
    await page.evaluate(() => {
      const old = document.querySelector('#steps .action');
      old.click();
      old.click();
    });
    assert.deepEqual(await activity(), { '2027-01-01': 1 });
    await copy.keyboard.press('Enter');
    assert.deepEqual(await activity(), { '2027-01-01': 2 });
    await copy.close();

    await page.clock.setFixedTime(new Date('2027-01-02T08:01Z'));
    await enter(); // reveal the example
    await page.reload();
    assert.deepEqual(await activity(), { '2027-01-01': 2 });
    await enter();
    for (const [i, step] of lesson.steps.entries()) {
      if (i < 2) continue;
      if (step.type === 'question') await page.keyboard.press(String(step.answer + 1));
      if (step.type !== 'text') await enter();
      assert.equal((await activity())['2027-01-02'], i - 1);
      await enter();
    }
    assert.equal(await back('#steps a'), 'app.html');
    await page.goto(url + 'app/linear-regression&check&return=reviews');
    await page.keyboard.press('1');
    await enter();
    assert.equal((await activity())['2027-01-02'], 11);
    await enter();
    assert.equal(await back('#steps a'), 'app.html?reviews');
    assert.match(await page.locator('#steps a').innerText(), /Back to reviews/);
    await page.reload();
    assert.deepEqual(await activity(), { '2027-01-01': 2, '2027-01-02': 12 });

    await page.goto(url + 'app/linear-regression&return=https://example.org/');
    assert.equal(await back('#pause a'), 'app.html?course=linear-regression');
    await page.goto(url + 'focus&return=reviews');
    assert.equal(await back('#pause a'), 'index.html#focus');
    await page.goto(url + 'app/../&return=today');
    assert.equal(await back('#pause a'), 'community.html#lessons/projection');
    await page.goto(url + 'copy/test');
    assert.equal(await back('#pause a'), 'app.html?copy=test');
    await page.evaluate(k => localStorage.setItem(k, '{'), key);
    await enter();
    await enter();
    assert.deepEqual(await activity(), { '2027-01-02': 1 });
    await page.evaluate(k => {
      const put = Storage.prototype.setItem;
      Storage.prototype.setItem = function(name, value) {
        if (name === k) throw new DOMException('Full', 'QuotaExceededError');
        return put.call(this, name, value);
      };
    }, key);
    await page.keyboard.press('1');
    await enter();
    await enter();
    await page.reload();
    assert.equal(await page.locator('#steps section').count(), 4);
    assert.deepEqual(await activity(), { '2027-01-02': 1 });
    await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Denied', 'SecurityError'); }
    }));
    await page.goto(url + 'app/linear-regression');
    await enter();
    assert.equal(await page.locator('#steps section').count(), 2);
    await page.keyboard.press('Escape');
    assert.match(await page.locator('#position').innerText(), /kept in this tab/);
    assert.deepEqual(errors, []);
    console.log('Local-day activity, interleaved tabs, return links and storage errors passed');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
