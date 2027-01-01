const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = process.argv[2] || pathToFileURL(resolve(__dirname, '..') + '/').href;
const main = '1'.repeat(40), base = '2'.repeat(40), head = '3'.repeat(40);
const pr = {
  number: 7, title: 'Make the projection clearer', user: { login: 'contributor' },
  base: { sha: main }, head: { sha: head, repo: { full_name: 'contributor/fork' } }
};

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const width of [320, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 840 }, offline: root.startsWith('file:') });
      page.setDefaultTimeout(7500);
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));
      let empty = false, extraField = false;
      const mediaRequests = [];
      page.on('request', request => { if (request.url().startsWith('https://media.example/')) mediaRequests.push(request.url()); });
      await page.route(/^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//, async route => {
        const request = route.request(), url = new URL(request.url());
        assert.equal(request.method(), 'GET');
        assert(!request.headers().cookie && !request.headers().authorization);
        if (url.hostname === 'api.github.com') {
          const path = url.pathname;
          assert(path.startsWith('/repos/migarci2/leporo/'));
          if (path.endsWith('/pulls')) return route.fulfill({ json: empty ? [] : [pr] });
          if (path.endsWith('/pulls/7')) return route.fulfill({ json: pr });
          assert(path.endsWith('/compare/' + main + '...' + head));
          return route.fulfill({ json: { merge_base_commit: { sha: base } } });
        }
        const file = url.pathname.split('/').pop();
        assert(['catalog.json', 'projection.json', 'least-squares.json', 'explain-fit.json', 'fractions.json', 'list-slices.json',
          'splitting-lists.json', 'slice-lab.json', 'paired-angles.json'].includes(file));
        assert(url.pathname.startsWith('/contributor/fork/' + head + '/') ||
          url.pathname.startsWith('/migarci2/leporo/' + base + '/'));
        const json = JSON.parse(await fs.readFile(resolve(__dirname, '../examples', file), 'utf8'));
        if (file === 'projection.json' && url.pathname.includes(head)) {
          json.steps[2].body = ['Where does the normal meet the line?'];
        }
        if (file === 'slice-lab.json' && url.pathname.includes(head)) {
          if (extraField) json.runner = 'unregistered';
          json.languages = ['python'];
          json.steps.pop();
          json.steps[0].cases.push({ input: [-9], expected: [-9] });
          json.steps[0].hint = 'Take at most three.';
          const sample = JSON.parse(await fs.readFile(resolve(__dirname, '../examples/list-slices.json'), 'utf8'));
          const assets = sample.steps.flatMap(step => step.media || []);
          json.steps[0].media = [assets.find(m => m.type === 'image'), assets.find(m => m.type === 'video'),
            { type: 'video', src: 'https://media.example/demo.webm', transcript: 'Take the first tray.' }];
        }
        if (file === 'paired-angles.json') {
          if (url.pathname.includes(head)) {
            const launch = json.steps.find(step => step.type === 'trajectory' && step.from);
            const previous = launch.from;
            json.steps.find(step => step.id === previous).id = 'updated-angle';
            for (const step of json.steps) if (step.from === previous) step.from = 'updated-angle';
            Object.assign(launch, { speed: 22, angle: 12, target: 43, tolerance: 2 });
            json.held.body = ['Try a different launch.'];
            json.reviews[0].body = ['Predict the range on your next review.'];
          } else {
            json.reviews.push({ ...json.held, body: ['An older review prompt.'] });
          }
        }
        await route.fulfill({ json });
      });
      await page.goto(root + 'community.html#courses/linear-regression');
      await page.getByRole('link', { name: 'Pull requests' }).click();
      await page.getByText(pr.title).click();
      const change = page.locator('.change');
      await change.waitFor();
      assert.equal(await change.count(), 1);
      assert.match(await change.locator('summary').first().innerText(), /Exercise 1/);
      const versions = change.locator('.exercise');
      assert.equal(await versions.count(), 2);
      assert.match(await versions.last().innerText(), /Where does the normal/);
      assert.doesNotMatch(await versions.first().innerText(), /Where does the normal/);
      await versions.last().locator('button').first().click();
      assert.equal(await versions.last().locator('button[aria-pressed=true]').count(), 1);
      assert.equal(await versions.first().locator('button[aria-pressed=true]').count(), 0);
      await versions.last().locator('summary').click();
      assert(await versions.last().locator('details p').first().isVisible());
      assert.equal(await page.evaluate(() => localStorage.length), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.equal(await page.locator('#app .text-link').getAttribute('href'), 'https://github.com/migarci2/leporo/pull/7');
      empty = true;
      await page.click('#app .back');
      await page.getByText('No open pull requests in this repository.').waitFor();

      await page.goto(root + 'app.html?changes=migarci2/leporo&course=python-lists&pull=7');
      await change.first().waitFor();
      assert.equal(await change.count(), 3);
      assert.match(await change.first().locator('p').first().textContent(), /Python \/ JavaScript/);
      assert.doesNotMatch(await change.first().locator('p').last().textContent(), /Python \/ JavaScript/);
      await change.nth(1).locator('summary').first().click();
      const code = change.nth(1).locator('.exercise').last();
      assert.match(await code.innerText(), /Take at most three/);
      assert.match(await code.innerText(), /Take the first tray/);
      assert.match(await code.locator('img').getAttribute('src'), /^data:image\//);
      await code.locator('.lp-player button[aria-label="Play"]').click();
      await code.locator('.lp-player button[aria-label="Pause"]').waitFor();
      assert.equal(await code.locator('video:not([controls])').count(), 1);
      assert.equal(await code.locator('tbody tr').last().locator('td').first().innerText(), '[-9]');
      assert.match(await change.last().textContent(), /Step removed/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await change.nth(1).locator('summary').first().click();
      await page.waitForFunction(() => document.querySelector('.lp-player video').paused);
      await page.goto(root + 'app.html?changes=migarci2/leporo&course=projectile-motion&pull=7');
      await change.first().waitFor();
      for (const row of await change.all()) {
        if (!(await row.evaluate(el => el.open))) await row.locator('summary').first().click();
      }
      const updates = page.locator('.changes');
      assert.match(await updates.innerText(), /Output updated-angle/);
      assert.match(await updates.innerText(), /Input from updated-angle/);
      assert.match(await updates.innerText(), /Launch speed 22 m\/s · Default angle 12° · Target 43 m ± 2 m/);
      const check = change.filter({ hasText: 'Independent check' });
      assert.match(await check.locator('.exercise').last().innerText(), /Try a different launch/);
      const review = change.filter({ hasText: 'Review 1' });
      assert.doesNotMatch(await review.locator('.exercise').first().innerText(), /on your next review/);
      assert.match(await review.locator('.exercise').last().innerText(), /on your next review/);
      assert.match(await change.last().innerText(), /An older review prompt.*Review removed/s);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      extraField = true;
      await page.goto(root + 'app.html?repo=contributor/fork&course=python-lists&ref=' + head);
      await page.locator('#work [role=alert]').waitFor();
      assert.equal(await page.locator('.confirm').count(), 0);
      assert.equal(await page.evaluate(() => localStorage.length), 0);
      assert.deepEqual(mediaRequests, []);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(width + 'px · course review, mixed exercises, outputs, media, alternate reviews and removed steps passed');
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
