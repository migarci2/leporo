const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = process.argv[2] || pathToFileURL(resolve(__dirname, '..') + '/').href;

(async () => {
  const { inspectPage } = await import('../extension/extract.js');
  const { parsePage } = await import('../extension/reading.js');
  const guide = readFileSync(resolve(__dirname, '../docs/web.md'), 'utf8');
  const example = guide.match(/<script type="application\/leporo\+json">([\s\S]*?)<\/script>/)[1];
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const width of [320, 1280]) {
      const page = await browser.newPage({ offline: root.startsWith('file:'), viewport: { width, height: 800 } });
      page.setDefaultTimeout(7500);
      const errors = [];
      page.on('pageerror', err => errors.push(err.message));
      page.on('requestfailed', req => errors.push(req.url()));
      await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
        value: { writeText(text) { window.copied = text; } }
      }));
      await page.goto(root + 'web.html');
      await page.evaluate(() => document.fonts.ready);
      const { raw } = await page.evaluate(inspectPage);
      const { title, concepts } = parsePage(JSON.parse(raw));
      assert.equal(title, await page.locator('h1').innerText());
      assert.deepEqual(concepts[0], parsePage(JSON.parse(example)).concepts[0]);
      assert.deepEqual(concepts.map(c => c.requires), [['projection'], [concepts[0].id]]);
      assert(await page.locator('article [href*="lesson=projection"]').count());

      const control = page.getByRole('slider', { name: 'Move the hare' });
      const result = () => page.locator('output').innerText();
      assert.match(await result(), /B, 5 m away/);
      await control.press('Home');
      assert.match(await result(), /A, 5 m away/);
      await control.press('ArrowRight');
      assert.match(await result(), /A, 4.24 m away/);
      for (let i = 0; i < 4; i++) await control.press('ArrowRight');
      assert.match(await result(), /straight below, 3 m away/);
      assert.equal(await page.locator('#route').getAttribute('d'), 'M192 60L192 156');

      await page.getByText('For authors').click();
      const field = page.locator('textarea'), copy = page.getByText('Copy HTML');
      await copy.click();
      await page.getByText('HTML copied.').waitFor();
      const copied = await page.evaluate(() => window.copied);
      assert.equal(copied, await field.inputValue());
      assert.equal(copied, '<script type="application/leporo+json">\n' + raw.trim() + '\n</script>');
      await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('Denied')); });
      await copy.click();
      await page.getByText('Copy the selected HTML manually.').waitFor();
      assert.equal(await field.evaluate(e => e.value.slice(e.selectionStart, e.selectionEnd)), copied);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(width + 'px article, projection, publisher markup and clipboard fallback passed');
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
