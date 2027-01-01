const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const root = process.argv[2] || pathToFileURL(resolve(__dirname, '..') + '/').href;
const lesson = require('../examples/projection.json');
const reader = 'lesson.html?lesson=projection&from=app/linear-regression';
const day = 86400000;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({
      offline: root.startsWith('file:'), viewport: { width: 320, height: 720 },
      reducedMotion: 'reduce', timezoneId: 'Europe/Madrid'
    });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(10000);
    const open = path => page.goto(root + path);
    let time = Date.parse('2027-01-03T11:00Z');
    const setTime = timestamp => page.clock.setFixedTime(new Date(time = timestamp));
    const active = page.locator('#steps section').last();
    const press = name => page.getByRole('button', { name, exact: true }).click();
    const enter = () => page.keyboard.press('Enter');
    const solve = async answer => {
      await page.keyboard.press(String(answer + 1));
      await enter();
      await enter();
    };
    const progress = (id = 'projection') => page.evaluate(id =>
      JSON.parse(localStorage.getItem(LeporoCourses.progressKey(id))), id);
    const fits = async () => assert(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth && ![...document.querySelectorAll('#app')].some(n => n.scrollWidth > n.clientWidth)));
    await setTime(time);
    await open('app.html?graph&concept=least-squares');
    assert.match(await page.locator('.previous').innerText(), /Pass first.*Orthogonal projection/s);
    assert.match(await page.locator('.insight').innerText(), /Read ahead/);
    assert.doesNotMatch(await page.locator('.insight').innerText(), /Orthogonal projection/);
    await fits();
    const rejected = await page.evaluate(() => {
      const pack = LeporoCourses.pack(LEPORO_LIBRARY, 'linear-regression');
      const p = pack.lessons.projection;
      const invalid = [[], ['missing'], ['least-squares'], ['projection'], ['fractions'], ['bad.id'], [42]];
      const links = invalid.map(requires => {
        try {
          LeporoCourses.parse(JSON.stringify({ ...pack, lessons: { ...pack.lessons, projection: { ...p, requires } } }));
          return false;
        } catch { return true; }
      });
      return [...links, ...[p, LEPORO_LIBRARY.lessons['slice-lab']].flatMap(item =>
        [[], [item.held], [item.reviews[0], item.reviews[0]], [item.steps[0]], [{ ...item.reviews[0], script: 'x' }]]
          .map(reviews => !LeporoCourses.lesson({ ...item, reviews })))];
    });
    assert(rejected.every(Boolean));
    await open(reader);
    await enter();
    await press('One step at a time');
    await page.reload();
    assert.equal(await active.locator('.action').innerText(), 'Next step');
    assert.equal(await active.locator('.solution p').count(), 1);
    await enter();
    assert.equal(await active.locator('.solution p').count(), 2);
    await enter();
    await enter();
    const missed = [2, 7];
    for (const [i, step] of lesson.steps.entries()) {
      if (i < 2) continue;
      if (step.type === 'question') await solve((step.answer + Number(missed.includes(i))) % 4);
      else {
        if (step.type === 'example') await enter();
        await enter();
      }
    }
    const original = await progress();
    await open(reader + '&check=1');
    assert(!(await progress()).check);
    assert.equal(await page.getByText('Open independent check').count(), 0);
    await page.locator('#steps a').click();
    assert.match(await page.locator('.plan').innerText(), /Corrections.*2 steps/s);
    await page.click('#start');
    await page.locator('#track i').first().waitFor();
    assert.equal(await page.locator('#track i').count(), 2);
    await page.getByText('Worked example', {exact:true}).click();
    assert.match(await active.locator('details').innerText(), /coefficient/);
    await fits();
    await active.locator('.option').nth(lesson.steps[2].answer).click();
    await enter();
    await enter();
    await page.reload();
    assert.equal((await progress()).drill.at, 1);
    await solve((lesson.steps[7].answer + 1) % 4);
    assert.deepEqual((await progress()).fixed, {2: lesson.steps[2].answer});
    await press('Practice mistakes');
    assert.equal(await page.locator('#track i').count(), 1);
    await solve(lesson.steps[7].answer);
    assert.deepEqual((await progress()).answers, original.answers);
    assert(!(await progress()).passes);
    await press('Open independent check');
    assert.equal(await page.locator('details, .option:visible').count(), 0);
    await enter();
    await page.keyboard.press(String(lesson.held.answer + 1));
    await page.reload();
    assert(await active.locator('.option[aria-pressed=true]').isVisible());
    await enter();
    await enter();
    const first = await progress();
    assert.equal(first.reviewAt, time + 2 * day);
    assert.equal(first.passes, 1);
    assert.match(await active.innerText(), /\+10 XP/);
    await page.reload();
    assert.doesNotMatch(await active.innerText(), /XP/);
    await page.locator('#steps a').click();
    assert.match(await page.locator('.rewards summary').innerText(), /^10 XP/);
    assert.match(await page.locator('.plan').innerText(), /Warm up with Orthogonal projection/);
    await fits();
    await open('app.html');
    await page.getByText(/Show more/).click();
    const nextLessons = await page.locator('.task .button').evaluateAll(nodes =>
      nodes.map(a => new URL(a.href).searchParams.get('lesson')));
    assert.deepEqual(nextLessons, ['fractions', 'least-squares', 'paired-angles', 'pca']);
    await open('app.html?course=linear-regression');
    await page.getByText(/Warm up with/).click();
    await page.getByText('Quick practice').waitFor();
    assert((await active.innerText()).includes(lesson.steps[2].body[0]));
    await solve(lesson.steps[2].answer);
    assert.equal((await progress()).reviewAt, first.reviewAt);
    assert.equal((await progress()).passes, 1);
    await press('Continue to Least squares through the origin');
    assert.match(page.url(), /lesson=least-squares/);
    await open(reader + '&review=1');
    assert.equal((await progress()).at, 1, 'Early attempts stay closed');
    await press('Study again');
    await enter();
    await page.reload();
    assert.equal((await progress()).drill.at, 1);
    await open(reader);
    assert.match(await active.innerText(), /Next review ·/);
    await press('Resume practice');
    assert.equal(await page.locator('#track i').count(), lesson.steps.length);
    assert.equal((await progress()).reviewAt, first.reviewAt);
    assert.equal((await progress()).passes, 1);
    console.log('Small steps, corrective practice, prerequisites, warm-ups and early replay passed');

    for (const [variant, interval, xp] of [[1, 4, 20], [2, 8, 35], [0, 1, 30], [0, 2, 40]]) {
      await setTime((await progress()).reviewAt);
      await open(reader + '&review=1');
      assert.equal((await progress()).variant, variant);
      assert.equal(await page.locator('#title').innerText(), 'Review');
      if (interval === 4) {
        assert.equal((await progress()).drill.at, 1, 'A scheduled review keeps a paused replay');
      }
      if (interval === 1) {
        await press('I don’t know');
        await page.reload();
        assert.match(await active.innerText(), /Skipped/);
        await enter();
      } else {
        await solve((variant ? lesson.reviews[variant - 1] : lesson.held).answer);
      }
      const result = await progress();
      assert.equal(result.reviewAt, time + interval * day);
      if (xp === 35) assert.match(await active.innerText(), /\+15 XP/);
      if (interval === 1) assert.doesNotMatch(await active.innerText(), /XP/);
      assert.equal(await page.evaluate(s => LeporoCourses.points(s), result), xp);
      await page.locator('#steps a').click();
      assert.match(await page.locator('.rewards summary').innerText(), new RegExp('^' + xp + ' XP'));
      if (xp === 20) {
        await open(reader);
        await press('Resume practice');
        assert.equal((await progress()).drill.at, 1);
        for (const step of lesson.steps.slice(1)) {
          if (step.type === 'question') await solve(step.answer);
          else {
            if (step.type === 'example') await enter();
            await enter();
          }
        }
        assert.equal((await progress()).drill, undefined);
        assert.equal((await progress()).passes, 2);
      }
      if (xp === 35) assert.match(await page.locator('.rewards summary').innerText(), /1 of 10 skills fluent/);
      if (interval === 1) {
        assert.match(await page.locator('#start').innerText(), /Review solution/);
        await page.getByText('Practice one step').click();
        await page.getByText('Quick practice').waitFor();
        await solve(lesson.steps[2].answer);
        assert.equal((await progress()).reviewAt, result.reviewAt);
        assert.equal((await progress()).streak, 0);
      }
    }
    console.log('Variant rotation, review streak, XP, failed recall, retry and no credit for drills passed');

    await page.setViewportSize({ width: 1280, height: 830 });
    await open('app.html');
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('leporo.plan.v1', JSON.stringify({goals: Array(7).fill(5)}));
      for (const [i, id] of ['projection', 'least-squares', 'pca', 'fractions', 'list-slices'].entries()) {
        const item = LEPORO_LIBRARY.lessons[id];
        const saved = { check: true, at: 1, open: false, choice: null, answers: {0: item.held.answer},
          reviewAt: Date.now() - 10000 + i, intervalDays: 256 };
        localStorage.setItem(LeporoCourses.progressKey(id), JSON.stringify(saved));
      }
    });
    await open('app.html?reviews'); // Old bookmarks share the same Today queue.
    const order = ['projection', 'fractions', 'least-squares', 'list-slices', 'pca'];
    const ids = await page.locator('.task .button').evaluateAll(nodes =>
      nodes.map(a => new URL(a.href).searchParams.get('lesson')));
    assert.deepEqual(ids, order);
    assert.deepEqual(await page.locator('nav a').allTextContents(), ['Today', 'Courses', 'Plan', 'Graph']);
    assert.equal(await page.locator('h1').innerText(), 'Today');
    assert.equal(await page.locator('.task .reason').count(), 0);
    assert.equal(await page.getByText('Review now').count(), 5);
    await page.getByLabel('Include Working with lists in Python today').uncheck();
    assert.equal(await page.getByText('Review now').count(), 4);
    assert.equal(await page.locator('.task .button[href*="lesson=list-slices"]').count(), 0);
    await page.getByLabel('Include Working with lists in Python today').check();
    await page.locator('.task .button').first().click();
    for (const id of order) {
      await page.getByText('Show choices').waitFor();
      assert.equal(new URL(page.url()).searchParams.get('lesson'), id);
      await setTime(time + 5000);
      await solve(require('../examples/' + id + '.json').reviews[0].answer);
      assert.equal((await progress(id)).intervalDays, 365);
      assert.match(await active.innerText(), /2028/);
      assert.equal(await page.locator('#steps section').count(), 1);
      assert.equal(await page.locator('#steps h2').count(), 0);
      assert.equal(await page.locator('#steps a').getAttribute('href'), 'app.html');
      await press('Next task');
    }
    await page.getByText('Daily goal reached').waitFor();
    assert.equal(await page.locator('.task').count(), 0);
    await page.locator('.schedule summary').click();
    assert.equal(await page.locator('.upcoming').count(), 5);
    assert.match(await page.locator('.schedule summary').innerText(), /2028/);
    assert.match(await page.locator('.daily').innerText(), /5 \/ 5 steps/);
    await page.getByText(/Study more/).click();
    assert(await page.locator('.task').count() > 0);
    assert.equal(await page.getByText('Review now').count(), 0);
    await fits();
    assert.deepEqual(errors, []);
    console.log('Mixed review across subjects, shared progress, legacy records and long intervals passed');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
