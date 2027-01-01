const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = pathToFileURL(resolve(__dirname, '..') + '/').href;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({
      offline: true, reducedMotion: 'reduce', viewport: { width: 360, height: 760 },
      permissions: ['clipboard-read', 'clipboard-write']
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', req => errors.push(req.url()));
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    const selectShelf = group => page.locator('.shelves a[href="#' + group + '"]').click();
    const rows = page.locator('#results details');
    const goBack = async () => {
      await page.keyboard.press('Escape');
      await page.locator('#pause a').click();
    };
    await page.goto(root + 'community.html');
    assert.equal(await page.locator('#crowd use').count(), 25);
    for (const [slug, first, second] of [
      ['projection', 'linear-regression', 'dimensionality-reduction'],
      ['fractions', 'kitchen-spanish', 'python-lists']
    ]) {
      for (const course of [first, second]) {
        const read = page.locator('a[href="lesson.html?lesson=' + slug + '&from=courses/' + course + '"]');
        const row = rows.filter({ has: read });
        await row.locator('summary').click();
        await read.click();
        await page.locator('#steps .action').waitFor();
        assert.equal(await page.locator('#steps figure[role="img"]').count(), 1, slug);
        assert.equal(await page.locator('#steps section').count(), course === first ? 1 : 2, slug);
        if (course === first) await page.keyboard.press('Enter');
        await goBack();
        assert.equal(await row.getAttribute('open'), '');
      }
    }
    await selectShelf('units');
    await page.locator('.shelves [aria-current=true][href="#units"]').waitFor();
    assert(await rows.count() >= 6);
    await selectShelf('lessons');
    await page.locator('.shelves [aria-current=true][href="#lessons"]').waitFor();
    assert(await rows.count() >= 8);
    const spanish = rows.filter({ hasText: 'Reading fractions in Spanish' });
    await spanish.locator('summary').click();
    await spanish.locator('.read').click();
    assert.equal(await page.locator('#steps section').count(), 1, 'separate lesson');
    await goBack();

    const lesson = page.locator('details[open]');
    await lesson.getByRole('button', { name: 'Copy link' }).click();
    await lesson.getByText('Copied', { exact: true }).waitFor();
    assert.equal(await clipboard(), 'https://migarci2.github.io/leporo/community.html#lessons/spanish-portions');
    const progress = await page.evaluate(() => JSON.stringify(localStorage));
    await lesson.getByRole('button', { name: 'Edit exercise' }).click();
    const draft = '<b>Draft</b> – ¿Cuánto?';
    await page.fill('#question', draft);
    await page.fill('#options input[type=text]', '1/2');
    await page.click('#draft button');
    assert(await page.locator('#options input:invalid').count() > 0);
    await page.fill('#options input[type=text]', '1/3');
    await page.click('#draft button');
    assert.equal(await page.locator('#preview p').first().innerText(), draft);
    await page.locator('.choice').nth(2).click();
    assert.equal(await page.locator('#result strong').textContent(), 'Correct');
    await page.click('#copy-edit');
    await page.getByText('Copied. Paste it into your coding agent.', { exact: true }).waitFor();
    const prompt = await clipboard();
    assert(prompt.includes('examples/spanish-portions.json') && prompt.includes(draft));
    assert(!prompt.includes('leporo.fractions.preview') && !prompt.includes('leporo.projection.preview'));
    const downloaded = page.waitForEvent('download');
    await page.click('#download');
    const json = require('node:fs').readFileSync(await (await downloaded).path(), 'utf8');
    assert.equal(JSON.parse(json).body[0], draft);
    await page.click('#back-to-edit');
    await page.selectOption('#exercise', '2');
    assert(await page.locator('#data-table table').isVisible());
    await page.selectOption('#exercise', '0');
    assert.equal(await page.locator('#question').inputValue(), draft);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), progress);

    for (const kind of ['lesson', 'unit', 'course']) {
      await page.click('[data-kind="' + kind + '"]');
      await page.fill('#topic', 'Music theory');
      await page.click('#copy-brief');
      await page.locator('#agent-start .status:not(:empty)').waitFor();
      const text = await clipboard();
      assert(text.includes(kind) && text.includes('Music theory') && !text.includes(draft));
    }
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await page.click('#copy-brief');
    assert(await page.locator('#agent-start textarea').isVisible());
    for (const from of ['home', 'focus', 'reuse', 'untrusted']) {
      await page.goto(root + 'lesson.html?lesson=projection&from=' + from);
      assert.equal(await page.locator('#steps section').count(), 2);
      const back = await page.locator('#pause a').getAttribute('href');
      assert.equal(back, from === 'untrusted' ? 'community.html#lessons/projection' :
        'index.html' + (from === 'home' ? '' : '#' + from));
    }
    await page.goto(root + 'lesson.html?lesson=__proto__');
    assert.equal(await page.locator('#paused-title').innerText(), 'Lesson unavailable');
    assert(await page.locator('#reader').isHidden());
    assert.deepEqual(errors, []);
    console.log('Library, shared progress, exercise preview, JSON export and contribution prompts passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
