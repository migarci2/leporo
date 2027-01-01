const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = process.argv[2] || pathToFileURL(resolve(__dirname, '..') + '/').href;
const sha = 'a'.repeat(40);
const course = 'linear-regression';
const key = 'leporo.projection.preview.v1';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const errors = [];
    async function open(width) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce', offline: root.startsWith('file:') });
      page.on('pageerror', err => errors.push(err.message));
      // Leaving a page cancels what it was still loading.
      page.on('requestfailed', req => {
        const reason = req.failure().errorText;
        if (reason !== 'net::ERR_ABORTED') errors.push(req.url() + ' ' + reason);
      });
      page.setDefaultTimeout(10000);
      return page;
    }
    const page = await open(390);
    const goto = async path => {
      await page.evaluate(() => document.fonts.ready);
      await page.goto(root + path);
    };
    await goto('index.html');
    await page.click('#main-nav a[href="app.html"]');
    await page.getByRole('heading', { name: 'Today', exact: true }).waitFor();
    assert.equal(await page.locator('.task').count(), 2);
    await page.getByRole('navigation', { name: 'Study' }).getByText('Courses').click();
    await page.locator('.row').first().waitFor();
    assert.equal(await page.locator('.row').count(), await page.evaluate(() => Object.keys(LEPORO_LIBRARY.courses).length));
    const original = await page.evaluate(id => LeporoCourses.pack(LEPORO_LIBRARY, id), course);
    const item = original.lessons.projection;
    await page.locator('.row').first().click();
    assert.equal(await page.locator('#plan-title').innerText(), item.title);
    await page.click('#start');
    await page.locator('#steps .action').waitFor();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.click('#pause a');
    assert.match(await page.locator('#start').innerText(), /Continue/);
    await goto('app.html?course=dimensionality-reduction');
    assert.match(await page.locator('.plan').innerText(), /Step 2 of 12/);
    await page.click('#start');
    await page.locator('#steps .action').waitFor();
    for (const step of item.steps.slice(1)) {
      if (step.type === 'question') await page.keyboard.press(String(step.answer + 1));
      if (step.type !== 'text') await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
    }
    await page.locator('#steps a').click();
    assert.match(await page.locator('#start').innerText(), /Take the check/);
    await page.click('#start');
    await page.getByText('Show choices').waitFor();
    assert(!await page.locator('#steps .option').first().isVisible());
    assert.equal(await page.locator('#steps section').count(), 1);
    async function check(choice, interval, correct) {
      await page.keyboard.press(String(choice + 1));
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await page.getByText(/Next review ·/).waitFor();
      assert.equal(await page.locator('#steps section').count(), 1);
      assert.equal(await page.locator('.verdict.right').count(), Number(correct));
      const saved = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
      assert.equal(saved.intervalDays, interval);
      assert(Math.abs(saved.reviewAt - saved.updatedAt - interval * 86400000) < 1000);
      await page.locator('#steps a').click();
      await page.locator('#start').waitFor();
    }
    await check(item.held.answer, 2, true);
    assert.match(await page.locator('#start').getAttribute('href'), /lesson=pca/);
    await page.evaluate(k => {
      const saved = JSON.parse(localStorage.getItem(k));
      saved.reviewAt = Date.now() - 1000;
      localStorage.setItem(k, JSON.stringify(saved));
    }, key);
    await goto('app.html?course=' + course);
    assert.match(await page.locator('#start').innerText(), /Review now/);
    await page.click('#start');
    await page.getByText('Show choices').click();
    assert((await page.locator('#steps').innerText()).includes('A cart moves'));
    await check((item.reviews[0].answer + 1) % 4, 1, false);
    assert.match(await page.locator('#start').innerText(), /Review solution/);
    const before = await page.evaluate(k => localStorage.getItem(k), key);
    await goto('community.html#courses/' + course);
    await page.click('#clone');
    await page.click('#clone-local');
    await page.getByText('A copy is saved in this browser.').waitFor();
    assert.match(await page.locator('#start').innerText(), /Start lesson/);
    await page.getByText('Edit my copy', { exact: false }).click();
    await page.getByRole('button', { name: 'Edit exercise' }).click();
    const changed = 'My question <em>as plain text</em>';
    await page.fill('#question', changed);
    await page.getByRole('button', { name: 'Try it' }).click();
    await page.getByRole('button', { name: 'Save to my copy' }).click();
    await page.getByText('Saved to your copy.').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Open lesson' }).click();
    await page.locator('#steps .action').waitFor();
    for (let i = 0; i < 3; i++) await page.keyboard.press('Enter');
    await page.getByText(changed, { exact: true }).waitFor();
    assert.equal(await page.locator('#steps em').count(), 0);
    await page.keyboard.press('Escape');
    await page.click('#pause a');
    await page.locator('#start').waitFor();
    assert.match(await page.locator('.plan').innerText(), /Step 3 of 12/);
    await goto('app.html?clone=' + course);
    await page.getByText(/already have a copy/).waitFor();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('Download course').click()]);
    const data = await fs.readFile(await download.path(), 'utf8');
    const copy = JSON.parse(data);
    assert.equal(copy.lessons.projection.steps[2].body[0], changed);
    assert(!data.includes('intervalDays') && !data.includes('updatedAt'));
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), before);
    assert.deepEqual(await page.evaluate(id => LeporoCourses.pack(LEPORO_LIBRARY, id), course), original);
    await goto('lesson.html?lesson=projection&from=copy/missing');
    await page.getByText('Lesson unavailable').waitFor();
    await goto('app.html?course=missing');
    await page.getByText('Course unavailable').waitFor();
    console.log('Resume, independent check, delayed review and editable copies passed');

    const fresh = await open(320);
    await fresh.goto(root + 'app.html?add');
    await fresh.locator('#upload').waitFor();
    const upload = content => fresh.setInputFiles('#upload', {
      name: 'test.leporo.json', mimeType: 'application/json', buffer: Buffer.from(content)
    });
    const bad = structuredClone(copy);
    bad.lessons.projection.steps[2].answer = 7;
    await upload(JSON.stringify(bad));
    await fresh.locator('[role="alert"]').waitFor();
    assert.equal(await fresh.evaluate(() => localStorage.length), 0);
    await upload(data);
    await fresh.getByText('Save to my library').click();
    await fresh.locator('#start').waitFor();
    assert.deepEqual(await fresh.evaluate(id => LeporoCourses.readCopy(id), course), copy);
    assert.equal(await fresh.evaluate(() => document.documentElement.scrollWidth), 320);
    await fresh.goto(root + 'app.html?add');
    await upload(JSON.stringify(original));
    await fresh.getByText('Save to my library').click();
    await fresh.locator('[role="alert"]').waitFor();
    assert.deepEqual(await fresh.evaluate(id => LeporoCourses.readCopy(id), course), copy);
    await fresh.close();
    console.log('Course download, file import and conflict protection passed');

    const remote = await open(1280);
    const paths = [];
    await remote.route(/^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//, async route => {
      const req = route.request(), url = new URL(req.url());
      paths.push(url.pathname);
      assert.equal(req.method(), 'GET');
      assert(!req.headers().authorization && !req.headers().cookie);
      if (url.hostname === 'api.github.com') return route.fulfill({ json: [{ sha }] });
      const file = url.pathname.split('/').pop();
      assert(['catalog.json', 'projection.json', 'least-squares.json', 'explain-fit.json'].includes(file));
      await route.fulfill({ path: resolve(__dirname, '../examples', file), contentType: 'application/json' });
    });
    await remote.goto(root + 'app.html?repo=bad%2F..%2Frepo');
    await remote.locator('[role="alert"]').waitFor();
    await remote.goto(root + 'app.html?repo=org/course&ref=bad');
    await remote.locator('[role="alert"]').waitFor();
    assert.deepEqual(paths, []);
    await remote.goto(root + 'app.html?add');
    await remote.fill('#repository', 'org/course');
    await remote.locator('form button').click();
    await remote.locator('.row.remote').getByText('Linear regression', { exact: true }).click();
    await remote.locator('.confirm').waitFor();
    assert.deepEqual(paths, ['/repos/org/course/commits', ...['catalog','catalog','projection','least-squares','explain-fit'].map(name =>
      '/org/course/' + sha + '/examples/' + name + '.json')]);
    assert.equal(await remote.evaluate(() => localStorage.length), 0);
    await remote.getByText('Save to my library').click();
    await remote.locator('#start').waitFor();
    assert.deepEqual(await remote.evaluate(id => LeporoCourses.readCopy(id), course), original);
    await remote.evaluate(() => document.fonts.ready);
    await remote.close();
    assert.deepEqual(errors, []);
    console.log('Public GitHub import with pinned JSON requests and explicit save passed');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
