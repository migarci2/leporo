const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const root = process.argv[2] || pathToFileURL(resolve(__dirname, '..') + '/').href;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ offline: root.startsWith('file:'), viewport: { width: 320, height: 670 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(7500);
    const open = async () => {
      await page.goto(root + 'app.html?graph');
      await page.locator('.graph h1').waitFor();
      await page.evaluate(() => document.fonts.ready);
    };
    const storage = () => page.evaluate(() => Object.entries(localStorage));
    const fits = () => page.evaluate(() => ['#app', 'html'].every(sel => {
      const area = document.querySelector(sel);
      return area.scrollWidth <= area.clientWidth;
    }));
    const load = item => page.locator('.graph input[type=file]').setInputFiles({
      name: 'reading.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(item))
    });
    const click = name => page.getByRole('button', { name, exact: true }).click();
    const save = () => page.click('.reading-editor [type=submit]');
    const back = () => page.locator('.neighborhood').waitFor();
    const reading = {
      url: 'https://reader.test/guide', title: 'The trail', via: 'publisher', format: 'leporo-page/1',
      concepts: [
        { id: 'clamp', title: 'Clamping', summary: 'Limit a value to the interval.', requires: ['projection'] },
        { id: 'distance', title: 'Shortest distance', summary: 'Measure the gap.', requires: ['clamp'] }
      ]
    };

    await open();
    assert(await fits());
    assert.equal(await page.getByRole('button', { name: 'Read with Gemini' }).count(), 0, 'only a server with a key offers it');
    await load({ ...reading, url: 'file:/local' });
    await page.getByRole('alert').waitFor();
    assert.deepEqual(await storage(), []);
    await load({ ...reading, concepts: [{ ...reading.concepts[0], id: 'projection', requires: ['least-squares'] }] });
    await save();
    assert.match(await page.getByRole('alert').innerText(), /loop/);
    await click('Cancel');
    assert.deepEqual(await storage(), []);
    await load({ ...reading, url: reading.url + '?private=1#s' });
    await page.getByText('Save to graph').waitFor();
    assert(await fits());
    assert.match(await page.locator('.reading-editor').innerText(), /Builds on Orthogonal/);
    await click('Cancel');
    assert.deepEqual(await storage(), []);
    await load(reading);
    await save();
    await back();
    const [saved] = await storage();
    assert.deepEqual(JSON.parse(saved[1]), reading);
    assert.deepEqual(await storage(), [saved]);
    assert.equal(await page.locator('.here').innerText(), 'Clamping');
    assert(!new URL(page.url()).search.includes('clamp'));
    assert.match(await page.locator('.previous').innerText(), /Orthogonal/);
    assert.match(await page.locator('.following').innerText(), /Shortest distance/);
    assert(await fits());
    await page.locator('.previous button').click();
    await page.getByText('Open lesson').click();
    await page.locator('#steps .action').first().waitFor();
    await page.keyboard.press('Escape');
    await page.click('#pause a');
    await back();
    assert.match(await page.locator('.here').innerText(), /Orthogonal/);
    assert.match(await page.locator('.following').innerText(), /Clamping/);

    await load(reading);
    await click('View in graph');
    await back();
    assert.equal(await page.locator('.saved-reading').count(), 1);
    const link = { id: 'projection', title: 'Projection', summary: 'Review the geometric idea.', requires: ['distance'] };
    await load({ ...reading, url: 'https://reader.test/two', title: 'Trail notes', concepts: [link] });
    await save();
    assert.match(await page.getByRole('alert').innerText(), /loop/);
    await click('Edit draft');
    await page.locator('fieldset summary').click();
    await page.getByLabel(/Prerequisite IDs,/).fill('');
    await save();
    await back();
    assert.equal(await page.locator('.saved-reading').count(), 2);
    assert.equal(await page.locator('.insight a').count(), 2);
    console.log('Reading review, stable identity, cross-site cycle prevention and return from lesson passed');

    await page.setViewportSize({ width: 1320, height: 880 });
    await open();
    const entry = page.locator('.saved-reading').filter({ hasText: reading.title });
    await entry.locator('summary').click();
    await click('Edit reading');
    await page.locator('fieldset summary').first().click();
    await page.getByLabel('Concept ID', { exact: true }).first().fill('clamp-value');
    await click('Add concept');
    await page.getByLabel('Title', { exact: true }).last().fill('学習 <i>notes</i>');
    await page.getByLabel('What to remember').last().fill('A private idea.');
    await page.getByLabel('Concept ID', { exact: true }).last().fill('study');
    await save();
    await back();
    assert.match(await page.locator('.following').innerText(), /Shortest distance/);
    await page.locator('.concept-picker select').selectOption('study');
    assert.equal(await page.locator('.here').textContent(), '学習 <i>notes</i>');
    assert.equal(await page.locator('.here i').count(), 0);
    await page.reload();
    await back();
    assert.equal(await page.locator('.here').textContent(), '学習 <i>notes</i>');
    await load({ ...reading, via: 'outline', concepts: [{ ...reading.concepts[0], id: 'clamp-value',
      summary: 'A second passage from the same source.', requires: [] }] });
    await click('Keep both passages');
    assert.equal(await page.locator('.reading-preview').count(), 4);
    await save();
    await back();
    assert.equal(await page.locator('.here').innerText(), 'A second passage from the same source.');
    assert.equal(await page.locator('.saved-reading').count(), 2);
    await entry.locator('summary').click();
    await click('Edit reading');
    const before = await storage();
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find(k => k.startsWith('leporo.reading') && k.endsWith('/guide'));
      const item = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ ...item, title: 'Edited elsewhere' }));
    });
    await page.getByLabel('Article title').fill('My stale title');
    await save();
    await page.getByText(/changed in another tab/).waitFor();
    assert(!JSON.stringify(await storage()).includes('My stale title'));
    assert.notDeepEqual(await storage(), before);
    await click('Cancel');
    await page.locator('.saved-reading').filter({ hasText: 'Edited elsewhere' }).locator('summary').click();
    await click('Remove');
    await click('Cancel');
    assert.equal(await page.locator('.saved-reading').count(), 2);
    await click('Remove');
    await click('Remove reading');
    assert.equal(await page.locator('.saved-reading').count(), 1);
    assert.deepEqual(errors, []);
    console.log('Reading edits, inert Unicode text, stale-write protection and confirmed removal passed');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
