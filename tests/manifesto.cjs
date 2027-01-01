const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const manifesto = pathToFileURL(resolve(__dirname, '../manifesto.html')).href;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const width of [320, 390, 1280]) {
      for (const reducedMotion of ['reduce', 'no-preference']) {
        const page = await browser.newPage({ offline: true, viewport: { width, height: 800 }, reducedMotion });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('requestfailed', request => errors.push(request.url()));
        await page.clock.install();
        await page.goto(manifesto);
        await page.evaluate(() => document.fonts.ready);
        await page.locator('.plot.live').waitFor();
        const links = page.locator('#contents a');
        assert.deepEqual(await links.evaluateAll(items => items.map(item => item.hash)),
          await page.locator('article section').evaluateAll(sections => sections.map(section => '#' + section.id)));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

        // A quarter of the way across, the two paths reach different heights.
        // The resting hare changes ledges only with motion enabled.
        const checkPath = (gravity, left) => page.evaluate(([gravity, left]) => {
          const ctx = document.querySelector('.plot canvas').getContext('2d');
          const dot = y => ctx.getImageData(180, y, 1, 1).data[3] > 0;
          // Check the ear of the sitting sprite after the 1.05 second leap.
          const [red, green] = ctx.getImageData(left ? 85 : 474, 107, 1, 1).data;
          return dot(87) === gravity && dot(107) !== gravity && red > green;
        }, [gravity, left]);
        assert(await checkPath(true, true));
        const lines = page.getByRole('button', { name: 'Straight lines' });
        await lines.press('Space');
        assert.equal(await lines.getAttribute('aria-pressed'), 'true');
        await page.clock.runFor(1200);
        assert(await checkPath(false, reducedMotion === 'reduce'));
        await page.getByRole('button', { name: 'Gravity' }).click();
        await page.clock.runFor(1200);
        assert(await checkPath(true, true));

        const contents = page.locator('#contents');
        assert.equal(await contents.evaluate(element => element.open), width === 1280);
        if (width < 1280) await contents.locator('summary').press('Enter');
        await contents.locator('[href="#evidence"]').click();
        await page.waitForURL(manifesto + '#evidence');
        await contents.locator('[href="#evidence"][aria-current="location"]').waitFor({ state: 'attached' });
        assert.equal(await contents.evaluate(element => element.open), width === 1280);
        for (const id of ['evidence', 'agents']) {
          const check = page.locator('#' + id + ' details');
          await check.locator('summary').press('Enter');
          assert(await check.locator('p').isVisible());
          await check.locator('summary').press('Space');
          assert(await check.locator('p').isHidden());
        }
        assert.equal(await page.evaluate(() => localStorage.length), 0);
        assert.deepEqual(errors, []);
        console.log(width + 'px', reducedMotion, 'jump, index and reasoning passed');
        await page.close();
      }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
