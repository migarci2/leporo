const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const home = pathToFileURL(resolve(__dirname, '../index.html')).href;
const repo = 'https://github.com/migarci2/leporo';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const width of [320, 390, 1440]) {
      const page = await browser.newPage({
        viewport: { width, height: 800 }, offline: true, reducedMotion: 'reduce',
        permissions: ['clipboard-read', 'clipboard-write']
      });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('requestfailed', req => errors.push(req.url()));
      await page.goto(home);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator('.running').count(), 0);
      assert.equal(await page.getByRole('link', { name: 'GitHub' }).getAttribute('href'), repo);
      const prompt = await page.locator('#prompt').inputValue();
      assert(prompt.includes(repo) && prompt.includes('lesson.html'));
      const setup = page.locator('#setup');
      const initialBox = await setup.boundingBox();
      await page.click('#setup');
      await page.getByText('Prompt copied', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), prompt);
      assert.deepEqual(await setup.boundingBox(), initialBox);

      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
      await page.click('#setup');
      assert(await page.locator('#prompt').isVisible());
      assert(await page.locator('#prompt').evaluate(field => field === document.activeElement));
      assert.equal(await page.evaluate(() => window.getSelection().toString()), prompt);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.click('summary');
      assert(await page.locator('#prompt').isHidden());
      await page.waitForFunction(() => !document.querySelector('#feedback').textContent);
      assert.deepEqual(await setup.boundingBox(), initialBox);
      await page.getByRole('link', { name: 'Try a lesson' }).click();
      await page.getByRole('button', { name: 'Continue', exact: true }).waitFor();
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: 'Show solution' }).waitFor();
      await page.keyboard.press('Escape');
      if (width === 390) await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.locator('#pause a').click();
      assert.equal(page.url(), home);
      if (width !== 390) await page.click('#hare');
      await page.locator('#hare.running').waitFor();
      await page.locator('#hare.running').waitFor({ state: 'detached' });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.locator('a[href="lesson.html"]').click();
      await page.getByRole('button', { name: 'Show solution' }).waitFor();
      assert.equal(await page.locator('#steps > section').count(), 2);
      if (width === 390) {
        await page.setViewportSize({ width: 667, height: 320 });
        for (const key of ['Enter', 'Enter', '4', 'Enter']) await page.keyboard.press(key);
        const verdict = await page.locator('.verdict').boundingBox();
        const progress = await page.locator('.progress').boundingBox();
        assert(verdict.y >= progress.y + progress.height && verdict.y + verdict.height <= 320);
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log(width + 'px passed');
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
