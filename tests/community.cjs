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
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', req => errors.push(req.url()));
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    const selectShelf = group => page.locator('.shelves a[href="#' + group + '"]').click();
    const rows = page.locator('#listing .entry');
    const fit = async () => assert(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('dialog[open]')].every(d => d.scrollWidth <= d.clientWidth)
    ), 'content fits ' + page.viewportSize().width + 'px');
    const goBack = async () => {
      await page.keyboard.press('Escape');
      await page.locator('#pause a').click();
      await page.locator('#entry-title').waitFor();
    };
    await page.goto(root + 'community.html');
    assert.equal(await page.locator('#crowd use').count(), 25);
    await fit();
    for (const [slug, first, second] of [
      ['projection', 'linear-regression', 'dimensionality-reduction'],
      ['fractions', 'kitchen-spanish', 'python-lists']
    ]) {
      for (const course of [first, second]) {
        await page.locator('#listing a[href="#courses/' + course + '"]').click();
        await page.locator('#detail').waitFor();
        const title = await page.locator('#entry-title').innerText();
        assert.equal(await page.locator('#study').getAttribute('href'), 'app.html?course=' + course);
        assert.equal(await page.locator('#read').getAttribute('href'), 'lesson.html?lesson=' + slug + '&from=courses/' + course);
        assert(!await page.locator('#detail pre:visible, #detail code:visible').count());
        await fit();
        await page.locator('#read').click();
        await page.locator('#steps .action').waitFor();
        assert.equal(await page.locator('#steps figure[role="img"]').count(), 1, slug);
        assert.equal(await page.locator('#steps section').count(), course === first ? 1 : 2, slug);
        if (course === first) await page.keyboard.press('Enter');
        await goBack();
        assert.equal(await page.locator('#entry-title').innerText(), title);
        await page.click('#back');
      }
    }
    await page.setViewportSize({ width: 1100, height: 830 });
    await page.locator('#listing a[href="#courses/linear-regression"]').click();
    await page.locator('#outline button').nth(1).click();
    assert.equal(await page.locator('#sample-title').innerText(), 'Least squares through the origin');
    assert.equal(await page.locator('#read').getAttribute('href'), 'lesson.html?lesson=least-squares&from=courses/linear-regression');
    await page.click('#reveal summary');
    assert((await page.locator('#worked').innerText()).length > 10);
    await page.locator('#outline button').first().click();
    assert(await page.locator('#worked').isHidden());
    assert.equal(await page.locator('#related a').getAttribute('href'), '#courses/dimensionality-reduction');
    assert.equal(await page.locator('#pulls').getAttribute('href'), 'app.html?changes=migarci2/leporo&course=linear-regression');
    await fit();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.locator('#clone').press('Enter');
    assert.equal(await page.locator('#clone-local').getAttribute('href'), 'app.html?clone=linear-regression');
    await page.click('#copy-command');
    await page.locator('#clone-dialog .status:not(:empty)').waitFor();
    assert.equal(await clipboard(), './leporo clone linear-regression');
    await page.getByRole('button', { name: 'HTTPS' }).click();
    await page.click('#clone-agent');
    await page.locator('#clone-dialog .status:not(:empty)').waitFor();
    assert((await clipboard()).includes('./leporo clone linear-regression --https'));
    await fit();
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'clone');
    await page.locator('#outline .unit').first().click();
    await page.locator('a#read[href$="from=units/vector-projection"]').waitFor();
    await page.click('#back');
    await page.setViewportSize({ width: 360, height: 760 });
    await selectShelf('units');
    await page.locator('.shelves [aria-current=true][href="#units"]').waitFor();
    assert(await rows.count() >= 6);
    await selectShelf('lessons');
    await page.locator('.shelves [aria-current=true][href="#lessons"]').waitFor();
    assert(await rows.count() >= 8);
    const spanish = rows.filter({ hasText: 'Reading fractions in Spanish' });
    await spanish.click();
    await page.locator('#read').click();
    assert.equal(await page.locator('#steps section').count(), 1, 'separate lesson');
    await goBack();

    const lesson = page.locator('#detail');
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
    await page.locator('.choice').first().click();
    assert.match(await page.locator('#result strong').textContent(), /The answer is/);
    await page.locator('.choice').nth(2).click();
    assert.equal(await page.locator('#result strong').textContent(), 'Correct');
    await page.click('#changes summary');
    assert((await page.locator('#comparison').innerText()).includes(draft));
    assert.equal(await page.locator('#comparison b, #preview b').count(), 0);
    assert(await page.locator('#save-copy').isHidden());
    await page.click('#cli-review summary');
    await page.click('#copy-apply');
    await page.getByText('Edit commands copied.', { exact: true }).waitFor();
    assert((await clipboard()).includes('./leporo exercise apply spanish-portions 1 ../spanish-portions-exercise-1.json'));
    await page.click('#copy-pr');
    await page.getByText('Preview commands copied.', { exact: true }).waitFor();
    const commands = await clipboard();
    assert(commands.includes('./leporo publish --dry-run') && commands.includes('./leporo pr create --repo migarci2/leporo'));
    assert(!commands.includes('--confirm'));
    await fit();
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
    await page.click('#back');
    await page.click('#main-nav a[href="#contribute"]');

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
    await selectShelf('courses');
    await page.locator('#listing a[href="#courses/linear-regression"]').click();
    await page.click('#share');
    assert.equal(await page.locator('#public-link').inputValue(), 'https://migarci2.github.io/leporo/community.html#courses/linear-regression');
    await page.click('#clone');
    await page.click('#copy-command');
    assert.equal(await page.locator('#clone-dialog textarea').inputValue(), './leporo clone linear-regression');
    await page.keyboard.press('Escape');

    // A copy is a separate course, even if it shares a lesson ID with the public catalog.
    const original = await page.evaluate(() => {
      const pack = LeporoCourses.pack(LEPORO_LIBRARY, 'linear-regression');
      LeporoCourses.saveCopy(pack);
      return pack;
    });
    await page.goto(root + 'community.html?copy=linear-regression#courses/linear-regression');
    assert(await page.locator('#copy-badge').isVisible());
    assert(await page.locator('#clone').isHidden() && await page.locator('#share').isHidden());
    assert.equal(await page.locator('#read').getAttribute('href'), 'lesson.html?lesson=projection&from=copy/linear-regression');
    assert.equal(await page.locator('#back').getAttribute('href'), 'app.html?copy=linear-regression');
    await page.click('#edit');
    await page.selectOption('#exercise', '1');
    const replacement = 'A revised question just for my copy';
    await page.fill('#question', replacement);
    await page.click('#draft button');
    assert(await page.locator('#cli-review').isHidden());
    await page.click('#save-copy');
    await page.locator('#save-copy:disabled').waitFor();
    const expected = structuredClone(original);
    expected.lessons.projection.steps[3].body = [replacement];
    const stored = () => page.evaluate(() => LeporoCourses.readCopy('linear-regression'));
    assert.deepEqual(await stored(), expected);
    assert.deepEqual(await page.evaluate(() => LeporoCourses.pack(LEPORO_LIBRARY, 'linear-regression')), original);
    await page.goto(root + 'community.html?copy=linear-regression#lessons/projection');
    await page.reload();
    await page.click('#edit');
    await page.selectOption('#exercise', '1');
    assert.equal(await page.locator('#question').inputValue(), replacement);
    await page.fill('#question', 'A conflicting draft');
    await page.click('#draft button');
    await page.evaluate(() => {
      const previous = LeporoCourses.readCopy('linear-regression');
      const next = structuredClone(previous);
      next.lessons.projection.title = 'Newer edit in another tab';
      LeporoCourses.saveCopy(next, previous);
    });
    await page.click('#save-copy');
    assert.match(await page.locator('#draft-note').innerText(), /Could not save your copy/);
    expected.lessons.projection.title = 'Newer edit in another tab';
    assert.deepEqual(await stored(), expected);
    await page.goto(root + 'community.html?copy=missing#lessons/projection');
    assert.equal(await page.locator('#listing h1').innerText(), 'Copy unavailable');
    assert(await page.locator('#edit').isHidden());

    await page.goto(root + 'community.html#lessons/least-squares');
    const example = original.lessons['least-squares'];
    await page.click('#read');
    await page.locator('#steps .action').waitFor();
    for (const step of example.steps) {
      if (step.type === 'question') await page.keyboard.press(String(step.answer + 1));
      if (step.type !== 'text') await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
    }
    await page.getByRole('button', { name: 'Open independent check' }).click();
    assert((await page.locator('#steps').innerText()).includes(example.held.body[0]));
    await page.keyboard.press(String((example.held.answer + 1) % 4 + 1));
    await page.keyboard.press('Enter');
    assert(await page.locator('.verdict.wrong').isVisible());
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Independent check complete' }).waitFor();
    await goBack();
    assert.equal(await page.locator('#entry-title').innerText(), example.title);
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
    console.log('Community, shared progress, course copies, edit conflicts, previews, exports and prompts passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
