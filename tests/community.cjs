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
    // Leaving a page cancels what it was still loading.
    page.on('requestfailed', req => {
      const reason = req.failure().errorText;
      if (reason !== 'net::ERR_ABORTED') errors.push(req.url() + ' ' + reason);
    });
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    const read = page.getByRole('link', { name: 'Open lesson' });
    const fit = async () => assert(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('dialog[open]')].every(d => d.scrollWidth <= d.clientWidth)
    ), 'content fits ' + page.viewportSize().width + 'px');
    const goBack = async () => {
      await page.keyboard.press('Escape');
      await page.locator('#pause a').click();
      await page.locator('#lesson-title').waitFor();
    };
    await page.goto(root + 'community.html');
    assert.equal(await page.locator('#crowd use').count(), 25);
    await fit();

    // Discover. Without a server there are no accounts, and nothing pretends to be activity.
    const cards = page.locator('.card');
    assert.equal(await cards.count(), await page.evaluate(() => Object.keys(LEPORO_LIBRARY.courses).length));
    assert.equal(await page.getByRole('button', { name: 'Sign in' }).count(), 0);
    assert.equal(await page.getByRole('heading', { name: 'Activity' }).count(), 0);
    await page.fill('#search', 'spanish');
    assert.equal(await cards.count(), 1);
    await page.fill('#search', 'nothing like this');
    await page.getByText('No course on that yet.').waitFor();
    await page.fill('#search', '');
    await page.getByRole('button', { name: 'Code' }).click();
    assert.equal(await cards.count(), 1);
    await page.getByRole('button', { name: 'All' }).click();
    await page.locator('.try .choices button').first().click();
    assert.match(await page.locator('.try .verdict').innerText(), /Correct|The answer is/);
    assert(await page.locator('.try details p').first().isVisible());
    await page.getByRole('button', { name: 'Another' }).click();
    assert.equal(await page.locator('.try .verdict').count(), 0);

    // Every course opens on its first lesson, and the reader comes back to it.
    for (const [lesson, ...courses] of [
      ['projection', 'linear-regression', 'dimensionality-reduction'],
      ['fractions', 'kitchen-spanish', 'python-lists']
    ]) {
      for (const [visit, course] of courses.entries()) {
        await page.goto(root + 'community.html');
        await page.locator('.card[href="#courses/' + course + '"]').click();
        const title = await page.locator('#entry-title').innerText();
        assert.equal(await page.title(), title + ' · Community · Leporo');
        assert.equal(await page.locator('#study').getAttribute('href'), 'app.html?course=' + course);
        assert.equal(await read.getAttribute('href'), 'lesson.html?lesson=' + lesson + '&from=courses/' + course);
        await fit();
        await read.click();
        await page.locator('#steps .action').waitFor();
        assert.equal(await page.locator('#steps figure[role="img"]').count(), 1, lesson);
        assert.equal(await page.locator('#steps section').count(), visit + 1, 'courses share the progress of ' + lesson);
        if (!visit) await page.keyboard.press('Enter');
        await goBack();
        assert.equal(await page.locator('.reading h1 a').innerText(), title);
        assert.equal(new URL(page.url()).hash, '#courses/' + course + '/' + lesson);
      }
    }

    await page.setViewportSize({ width: 1100, height: 830 });
    await page.goto(root + 'community.html#courses/linear-regression');
    await page.locator('.box .trail a').nth(1).click();
    await page.locator('.reading .trail [aria-current]').getByText('Least squares through the origin').waitFor();
    assert.equal(await page.locator('#lesson-title').innerText(), 'Least squares through the origin');
    assert.equal(await page.locator('.also').innerText(), 'After Orthogonal projection onto a line');
    assert.equal(await page.locator('.also a').getAttribute('href'), '#courses/linear-regression/projection');
    await page.locator('.reading .trail a').first().click();
    // Both lessons have a line here, so wait for the one of the new page.
    await page.locator('.also', { hasText: 'Also in' }).waitFor();
    assert.equal(await page.locator('.also a').getAttribute('href'), '#courses/dimensionality-reduction/projection');
    await page.locator('.example summary').first().click();
    assert((await page.locator('.example .exercise').last().innerText()).length > 10);
    assert.equal(await page.getByRole('link', { name: 'Pull requests' }).getAttribute('href'),
      'app.html?changes=migarci2%2Fleporo&course=linear-regression');
    await fit();

    await page.setViewportSize({ width: 320, height: 568 });
    await fit();
    await page.locator('.reading h1 a').click();
    await page.locator('#clone').press('Enter');
    const clone = page.locator('#clone-dialog');
    assert.equal(await page.locator('#clone-local').getAttribute('href'), 'app.html?clone=linear-regression');
    await clone.getByRole('button', { name: 'Copy' }).click();
    await clone.getByText('Copied').waitFor();
    assert.equal(await clipboard(), 'leporo clone linear-regression');
    await clone.getByRole('button', { name: 'HTTPS' }).click();
    assert.equal(await clone.locator('code').innerText(), 'leporo clone linear-regression --https');
    await fit();
    await page.keyboard.press('Escape');
    await clone.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'clone');

    // Older links still lead to the course that teaches the unit or the lesson.
    for (const [hash, title, lesson] of [
      ['units/vector-projection', 'Linear regression', 'projection'],
      ['lessons/spanish-portions', 'Cooking in Spanish', 'spanish-portions'],
      ['courses/__proto__', 'Course not found'], ['@migarci2/leporo/linear-regression', 'Linear regression', 'projection']
    ]) {
      await page.goto(root + 'community.html#' + hash);
      await page.locator('h1', { hasText: title }).waitFor();
      await fit();
      if (lesson) assert(new URL(await read.getAttribute('href'), root).searchParams.get('lesson') === lesson);
    }

    // An edit is tried before it is proposed, and never runs as HTML.
    await page.goto(root + 'community.html#courses/kitchen-spanish/spanish-portions');
    const progress = await page.evaluate(() => JSON.stringify(localStorage));
    const editor = page.locator('#editor'), answers = editor.locator('.options input[type=text]');
    await page.getByRole('button', { name: 'Edit exercise' }).click();
    const draft = '<b>Draft</b> – ¿Cuánto?';
    await page.fill('#question', draft);
    await answers.first().fill('1/2');
    await editor.getByRole('button', { name: 'Try it' }).click();
    assert(await editor.locator('.options input:invalid').count() > 0);
    await answers.first().fill('1/3');
    await editor.getByRole('button', { name: 'Try it' }).click();
    const trial = page.locator('#trial');
    assert.equal(await trial.locator('.exercise p').first().innerText(), draft);
    assert.equal(await trial.locator('.exercise b').count(), 0);
    assert(await trial.locator('mark').count() > 0);
    await trial.locator('.choices button').first().click();
    assert.match(await trial.locator('.verdict').innerText(), /The answer is/);
    await trial.locator('.choices button').nth(2).click();
    assert.match(await trial.locator('.verdict').innerText(), /Correct/);
    const commands = await trial.locator('pre').innerText();
    assert(commands.includes('leporo exercise apply spanish-portions 1 ../spanish-portions-exercise-1.json'));
    assert(commands.includes('leporo publish --dry-run') && commands.includes('leporo pr create --repo migarci2/leporo'));
    assert(!commands.includes('--confirm'));
    await fit();
    await trial.getByRole('button', { name: 'Copy for agent' }).click();
    await trial.getByText('Copied').waitFor();
    const prompt = await clipboard();
    assert(prompt.includes('examples/spanish-portions.json') && prompt.includes(draft) && !prompt.includes('.preview.v1'));
    const downloaded = page.waitForEvent('download');
    await page.click('#download');
    const json = require('node:fs').readFileSync(await (await downloaded).path(), 'utf8');
    assert.equal(JSON.parse(json).body[0], draft);
    await page.keyboard.press('Escape');
    await editor.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Exercise 2', exact: true }).click();
    await page.getByRole('button', { name: 'Edit exercise' }).click();
    assert.notEqual(await page.locator('#question').inputValue(), draft);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Exercise 1', exact: true }).click();
    await page.getByRole('button', { name: 'Edit exercise' }).click();
    assert.equal(await page.locator('#question').inputValue(), draft, 'the draft waits in this tab');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), progress);

    // A new course starts with an agent or with a file. Publishing says what it needs.
    await page.goto(root + 'community.html#contribute');
    await page.fill('#topic', 'Music theory');
    await page.getByRole('button', { name: 'Copy for your agent' }).click();
    await page.getByText('Copied').waitFor();
    assert((await clipboard()).includes('"Music theory"'));
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await page.getByRole('button', { name: /Cop/ }).click();
    assert(await page.locator('textarea.manual').isVisible());
    await page.setInputFiles('#file', { name: 'no.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await page.getByRole('alert').waitFor();

    // A copy is a separate course, even if it shares a lesson ID with the public catalog.
    const original = await page.evaluate(() => {
      const pack = LeporoCourses.pack(LEPORO_LIBRARY, 'linear-regression');
      LeporoCourses.saveCopy(pack);
      return pack;
    });
    await page.setInputFiles('#file', { name: 'course.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(original)) });
    await page.locator('.ready h3', { hasText: 'Linear regression' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Publish' }).count(), 0);
    await fit();
    await page.goto(root + 'community.html?copy=linear-regression#courses/linear-regression');
    await page.getByText('My copy', { exact: true }).waitFor();
    assert.equal(await page.locator('#clone').count(), 0);
    assert.equal(await page.locator('.tabs').count(), 0);
    assert.equal(await read.getAttribute('href'), 'lesson.html?lesson=projection&from=copy/linear-regression');
    assert.equal(await page.locator('#study').getAttribute('href'), 'app.html?copy=linear-regression');
    await page.getByRole('button', { name: 'Exercise 2', exact: true }).click();
    await page.getByRole('button', { name: 'Edit exercise' }).click();
    const replacement = 'A revised question just for my copy';
    await page.fill('#question', replacement);
    await editor.getByRole('button', { name: 'Try it' }).click();
    assert.equal(await trial.locator('pre').count(), 0);
    await editor.getByRole('button', { name: 'Save to my copy' }).click();
    await editor.getByText('Saved to your copy.').waitFor();
    const expected = structuredClone(original);
    expected.lessons.projection.steps[3].body = [replacement];
    const stored = () => page.evaluate(() => LeporoCourses.readCopy('linear-regression'));
    assert.deepEqual(await stored(), expected);
    assert.deepEqual(await page.evaluate(() => LeporoCourses.pack(LEPORO_LIBRARY, 'linear-regression')), original);
    await page.goto(root + 'community.html?copy=linear-regression#lessons/projection');
    await page.reload();
    await page.getByRole('button', { name: 'Exercise 2', exact: true }).click();
    await page.getByRole('button', { name: 'Edit exercise' }).click();
    assert.equal(await page.locator('#question').inputValue(), replacement);
    await page.fill('#question', 'A conflicting draft');
    await editor.getByRole('button', { name: 'Try it' }).click();
    await page.evaluate(() => {
      const previous = LeporoCourses.readCopy('linear-regression');
      const next = structuredClone(previous);
      next.lessons.projection.title = 'Newer edit in another tab';
      LeporoCourses.saveCopy(next, previous);
    });
    await editor.getByRole('button', { name: 'Save to my copy' }).click();
    assert.match(await editor.getByRole('alert').innerText(), /different copy is already saved/);
    expected.lessons.projection.title = 'Newer edit in another tab';
    assert.deepEqual(await stored(), expected);

    // Code cases and media are edited as data. A mistake never reaches the copy.
    await page.setViewportSize({ width: 320, height: 740 });
    const lab = await page.evaluate(() => {
      const pack = LeporoCourses.pack(LEPORO_LIBRARY, 'python-lists');
      LeporoCourses.saveCopy(pack);
      return pack.lessons['slice-lab'];
    });
    const savedLab = () => page.evaluate(() => LeporoCourses.readCopy('python-lists').lessons['slice-lab']);
    await page.goto(root + 'community.html?copy=python-lists#lessons/slice-lab');
    await page.getByRole('button', { name: 'Edit exercise' }).click();
    const attempt = () => editor.getByRole('button', { name: 'Try it' }).click();
    const input = editor.getByLabel('Input').first();
    await input.fill('[1,');
    await attempt();
    assert(await input.evaluate(field => !field.validity.valid));
    await input.fill('[1,2,3,4]');
    await editor.getByLabel('Expected result').first().fill('[1,2,3]');
    await editor.getByRole('button', { name: 'Add test case' }).click();
    await editor.getByRole('button', { name: 'Remove test case ' + (lab.steps[0].cases.length + 1) }).click();
    await page.fill('#hint', '');
    await page.fill('#step-title', 'First three jobs');
    await editor.getByText('Images and videos').click();
    await editor.getByRole('button', { name: 'Image', exact: true }).click();
    await editor.locator('.src').fill('javascript:alert(1)');
    await editor.locator('.described').fill('A queue of four jobs');
    await attempt();
    await editor.getByRole('alert').waitFor();
    await editor.locator('.src').fill('https://example.org/jobs.png');
    await fit();
    await attempt();
    await editor.getByRole('button', { name: 'Save to my copy' }).click();
    await editor.getByText('Saved to your copy.').waitFor();
    await editor.getByRole('button', { name: 'Close' }).click();
    delete lab.steps[0].hint;
    Object.assign(lab.steps[0], { title: 'First three jobs', media: [{ type: 'image', src: 'https://example.org/jobs.png', alt: 'A queue of four jobs' }] });
    lab.steps[0].cases[0] = { input: [1, 2, 3, 4], expected: [1, 2, 3] };
    assert.deepEqual(await savedLab(), lab);
    await page.getByRole('button', { name: 'Edit exercise' }).click();
    await editor.getByRole('button', { name: 'Remove image' }).click();
    await editor.getByRole('button', { name: 'Video', exact: true }).click();
    const clip = await page.evaluate(() => LEPORO_LIBRARY.lessons['list-slices'].steps.flatMap(s => s.media || []).find(m => m.type === 'video'));
    await editor.locator('[type=file]').setInputFiles({ name: 'jobs.webm', mimeType: 'video/webm', buffer: Buffer.from(clip.src.split(',')[1], 'base64') });
    await editor.getByText('Embedded file').waitFor();
    await editor.locator('.described').fill(clip.transcript);
    await attempt();
    await editor.locator('.lp-player').getByRole('button', { name: 'Play', exact: true }).waitFor();
    await editor.getByRole('button', { name: 'Save to my copy' }).click();
    await editor.getByText('Saved to your copy.').waitFor();
    await editor.getByRole('button', { name: 'Close' }).click();
    assert.deepEqual((await savedLab()).steps[0].media, [{ type: 'video', src: clip.src, transcript: clip.transcript }]);

    // A mixed lesson shows every step in order. Its links and its checks survive an edit.
    const mixed = await page.evaluate(() => LEPORO_LIBRARY.lessons['paired-angles']), picks = page.locator('.steps button');
    const named = mixed.steps.map(step => ['text', 'video'].includes(step.type) ? step.title : 'Exercise');
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(root + 'community.html#courses/projectile-motion');
      assert.equal(await picks.count(), mixed.steps.length);
      for (const [i, step] of mixed.steps.entries()) {
        assert((await picks.nth(i).getAttribute('aria-label')).startsWith(named[i]));
        await picks.nth(i).click();
        const text = await page.locator('.lesson .body').innerText();
        assert(text.includes(step.body[0].replaceAll('`', '').replaceAll('**', '')));
        for (const check of [mixed.held, ...mixed.reviews]) assert(!text.includes(check.body[0].replaceAll('`', '')));
        if (step.type === 'trajectory') assert(text.includes(step.speed + ' m/s from ' + step.angle + '°, target ' + step.target + ' ± ' + step.tolerance + ' m'));
        if (step.from) assert(text.includes('Uses the result of “' + mixed.steps.find(item => item.id === step.from).title + '”.'));
        if (step.type === 'video') await page.locator('.lp-player').getByRole('button', { name: 'Play', exact: true }).waitFor();
        await fit();
      }
    }
    const flight = mixed.steps.findIndex(step => step.from), program = mixed.steps.findIndex(step => step.id), film = mixed.steps.findIndex(step => step.type === 'video');
    const changed = structuredClone(mixed);
    await page.evaluate(() => LeporoCourses.saveCopy(LeporoCourses.pack(LEPORO_LIBRARY, 'projectile-motion')));
    await page.goto(root + 'community.html?copy=projectile-motion#lessons/paired-angles');
    const edit = async i => { await picks.nth(i).click(); await page.locator('.exercise .edit').click(); };
    const keepIt = async () => {
      await editor.getByRole('button', { name: 'Save to my copy' }).click();
      await editor.getByText('Saved to your copy.').waitFor();
      await editor.getByRole('button', { name: 'Close' }).click();
    };
    await edit(film);
    assert.equal(await editor.getByRole('button', { name: /Remove video|^Image$|^Video$/ }).count(), 0);
    await editor.locator('.described').fill('Watch the two angles.');
    await attempt();
    await editor.locator('.lp-player').waitFor();
    await keepIt();
    changed.steps[film].media[0].transcript = 'Watch the two angles.';
    await edit(program);
    await editor.getByLabel('Expected result').first().fill('95');
    await attempt();
    await editor.getByRole('alert').filter({ hasText: 'angle of a launch' }).waitFor();
    await editor.getByLabel('Input').first().fill('36');
    await editor.getByLabel('Expected result').first().fill('54');
    await attempt();
    await keepIt();
    changed.steps[program].cases[0] = { input: 36, expected: 54 };
    await edit(flight);
    await editor.locator('[name=speed]').fill('41');
    await attempt();
    assert.equal(await editor.locator('input:invalid').count(), 1);
    await editor.locator('[name=speed]').fill('5');
    await editor.locator('[name=target]').fill('160');
    await attempt();
    await editor.getByRole('alert').filter({ hasText: 'within reach' }).waitFor();
    Object.assign(changed.steps[flight], { speed: 22, angle: 12, target: 43, tolerance: 2 });
    for (const name of ['speed', 'angle', 'target', 'tolerance']) await editor.locator('[name=' + name + ']').fill(String(changed.steps[flight][name]));
    await fit();
    await attempt();
    await keepIt();
    const mine = () => page.evaluate(() => LeporoCourses.readCopy('projectile-motion').lessons['paired-angles']);
    assert.deepEqual(await mine(), changed);
    // A new step starts from the last one. Taking out a step that another one needs is refused.
    await page.getByRole('button', { name: 'Add an exercise' }).click();
    await page.fill('#question', 'Try the other side of the flag.');
    await attempt();
    await editor.getByRole('button', { name: 'Save to my copy' }).click();
    await editor.waitFor({ state: 'detached' });
    assert.equal((await mine()).steps.length, mixed.steps.length + 1);
    await edit(program);
    await editor.getByRole('button', { name: 'Remove exercise' }).click();
    await editor.getByRole('alert').waitFor();
    await editor.getByRole('button', { name: 'Close' }).click();
    assert.equal((await mine()).steps.length, mixed.steps.length + 1);

    await page.goto(root + 'community.html?copy=missing#lessons/projection');
    await page.locator('h1', { hasText: 'Copy unavailable' }).waitFor();

    for (const from of ['home', 'focus', 'reuse', 'untrusted']) {
      await page.goto(root + 'lesson.html?lesson=projection&from=' + from);
      assert.equal(await page.locator('#steps section').count(), 2);
      const back = await page.locator('#pause a').getAttribute('href');
      assert.equal(back, from === 'untrusted' ? 'community.html#lessons/projection' :
        'index.html' + (from === 'home' ? '' : '#' + from));
    }
    await page.goto(root + 'community.html#lessons/least-squares');
    const example = original.lessons['least-squares'];
    await read.click();
    await page.locator('#steps .action').waitFor();
    for (const step of example.steps) {
      if (step.type === 'question') await page.keyboard.press(String(step.answer + 1));
      if (step.type !== 'text') await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
    }
    assert.equal(await page.getByText('Open independent check').count(), 0);
    await page.getByRole('button', { name: 'Open Orthogonal projection onto a line' }).click();
    await page.getByText('Show solution').waitFor();
    const projection = original.lessons.projection;
    for (const step of projection.steps.slice(1)) {
      if (step.type === 'question') await page.keyboard.press(String(step.answer + 1));
      if (step.type !== 'text') await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
    }
    await page.getByRole('button', { name: 'Open independent check' }).click();
    await page.keyboard.press(String(projection.held.answer + 1));
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.goto(root + 'community.html#lessons/least-squares');
    await page.locator('.also a', { hasText: 'Orthogonal projection onto a line' }).waitFor();
    await read.click();
    await page.getByRole('button', { name: 'Open independent check' }).click();
    assert((await page.locator('#steps').innerText()).includes(example.held.body[0]));
    await page.keyboard.press(String((example.held.answer + 1) % 4 + 1));
    await page.keyboard.press('Enter');
    assert(await page.locator('.verdict.wrong').isVisible());
    await page.keyboard.press('Enter');
    await page.getByText(/Next review ·/).waitFor();
    await goBack();
    assert.equal(await page.locator('#lesson-title').innerText(), example.title);
    await page.goto(root + 'lesson.html?lesson=__proto__');
    assert.equal(await page.locator('#paused-title').innerText(), 'Lesson unavailable');
    assert(await page.locator('#reader').isHidden());
    assert.deepEqual(errors, []);
    console.log('Discover, courses, shared progress, course copies, edit conflicts, previews, exports and prompts passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
