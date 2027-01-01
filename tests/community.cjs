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
    await page.click('#draft [type=submit]');
    assert(await page.locator('#options input:invalid').count() > 0);
    await page.fill('#options input[type=text]', '1/3');
    await page.click('#draft [type=submit]');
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
      assert.equal(await page.locator('#experience').isVisible(), kind === 'lesson');
      if (kind === 'lesson') await page.selectOption('#experience', 'code');
      await page.fill('#topic', 'Music theory');
      await page.click('#copy-brief');
      await page.locator('#agent-start .status:not(:empty)').waitFor();
      const text = await clipboard();
      assert(text.includes(kind) && text.includes('Music theory') && !text.includes(draft));
      assert.equal(text.includes('code experience'), kind === 'lesson');
      if (kind === 'lesson') {
        assert.deepEqual(await page.locator('#experience option').allTextContents(), ['Standard lesson', 'Code', 'Mixed lesson']);
        await page.selectOption('#experience', 'mixed');
        await page.click('#copy-brief');
        assert.match(await clipboard(), /mixed experience.*id and from.*review tasks/);
      }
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
    await page.click('#draft [type=submit]');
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
    await page.click('#draft [type=submit]');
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

    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(root + 'community.html#courses/python-lists');
    await page.locator('#outline button').last().click();
    assert.match(await page.locator('#example-title').innerText(), /Python \/ JavaScript/);
    assert.equal(await page.locator('#read').getAttribute('href'), 'lesson.html?lesson=slice-lab&from=courses/python-lists');
    const codeLesson = await page.evaluate(() => {
      const pack = LeporoCourses.pack(LEPORO_LIBRARY, 'python-lists');
      LeporoCourses.saveCopy(pack);
      return pack.lessons['slice-lab'];
    });
    await page.goto(root + 'community.html?copy=python-lists#lessons/slice-lab');
    assert.match(await page.locator('#counts').innerText(), /^3 exercises/);
    await page.click('#edit');
    assert(await page.locator('#options').isHidden());
    const testInput = page.locator('#cases .input').first();
    const submit = () => page.click('#draft [type=submit]');
    await testInput.fill('[1,');
    await page.selectOption('#exercise', '1');
    await page.selectOption('#exercise', '0');
    assert.equal(await testInput.inputValue(), '[1,');
    await submit();
    assert(await testInput.evaluate(el => !el.validity.valid));
    await testInput.fill('[1,2,3,4]');
    await page.locator('#cases .expected').first().fill('[1,2,3]');
    await page.click('#add-case');
    await page.getByRole('button', { name: 'Remove test case 5' }).click();
    await page.fill('#hint', '');
    await page.fill('#challenge-title', 'First three jobs');
    await page.click('#edit-media summary');
    await page.click('#add-image');
    await page.fill('#media-items .src', 'javascript:alert(1)');
    await page.fill('#media-items textarea', 'A queue of four jobs');
    await submit();
    assert(await page.locator('#draft-error').isVisible());
    await page.fill('#media-items .src', 'https://example.org/jobs.png');
    await fit();
    await submit();
    assert.equal(await page.locator('#preview table tr').count(), 5);
    await page.click('#changes summary');
    assert.match(await page.locator('#comparison').innerText(), /First three jobs/);
    await page.click('#save-copy');
    await page.locator('#save-copy:disabled').waitFor();
    const lab = () => page.evaluate(() => LeporoCourses.readCopy('python-lists').lessons['slice-lab']);
    const firstCase = codeLesson.steps[0];
    delete firstCase.hint;
    firstCase.title = 'First three jobs';
    firstCase.cases[0] = { input: [1,2,3,4], expected: [1,2,3] };
    firstCase.media = [{ type: 'image', src: 'https://example.org/jobs.png', alt: 'A queue of four jobs' }];
    assert.deepEqual(await lab(), codeLesson);
    await page.click('#back-to-edit');
    await page.getByRole('button', { name: 'Remove image 1' }).click();
    await submit();
    await page.click('#save-copy');
    await page.locator('#save-copy:disabled').waitFor();
    assert.equal((await lab()).steps[0].media, undefined);
    await page.click('#close-editor');
    await page.goto(root + 'community.html?copy=python-lists#lessons/list-slices');
    await page.getByRole('button', {name: 'Edit lesson'}).click();
    const chooseStep = async n => page.selectOption('#exercise', await page.locator('#exercise option')
      .filter({ hasText: new RegExp('^Step ' + n + ' ·') }).getAttribute('value'));
    await chooseStep(1);
    assert(await page.locator('#explanation').isHidden());
    assert(await page.locator('#options').isHidden());
    await page.fill('#media-items .caption', 'My diagram');
    await chooseStep(2);
    assert(await page.locator('#explanation').isVisible());
    await chooseStep(1);
    await submit();
    assert(await page.locator('#preview img').isVisible());
    assert.match(await page.locator('#preview').innerText(), /My diagram/);
    await page.click('#save-copy');
    await page.locator('#save-copy:disabled').waitFor();
    await page.click('#close-editor');
    await page.click('#read');
    await page.getByText('My diagram', {exact: true}).waitFor();
    await page.goto(root + 'lesson.html?lesson=list-slices');
    assert.notEqual(await page.locator('.media figcaption').innerText(), 'My diagram');
    await page.goto(root + 'community.html#lessons/fractions');
    await page.click('#edit');
    await page.click('#edit-media summary');
    await page.click('#add-video');
    const clip = await page.evaluate(() => LEPORO_LIBRARY.lessons['list-slices'].steps.flatMap(s => s.media || []).find(m => m.type === 'video'));
    await page.setInputFiles('#media-items [type=file]', {
      name: 'jobs.webm', mimeType: 'video/webm', buffer: Buffer.from(clip.src.split(',')[1], 'base64')
    });
    await page.waitForFunction(() => document.querySelector('#media-items .src').value.startsWith('data:video/'));
    await page.fill('#media-items textarea', clip.transcript);
    await submit();
    assert(await page.locator('#preview .lp-screen video:not([controls])').isVisible());
    assert(await page.locator('#preview .lp-controls button[aria-label="Play"]').isVisible());
    assert(await page.locator('#preview [aria-label="Seek"]').isVisible());
    await page.selectOption('#preview [aria-label="Playback speed"]', '1.5');
    assert.equal(await page.locator('#preview video').evaluate(el => el.playbackRate), 1.5);
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
    const mediaEdit = JSON.parse(require('node:fs').readFileSync(await download.path(), 'utf8'));
    assert.deepEqual(mediaEdit.media, [{ type: 'video', src: clip.src, transcript: clip.transcript }]);
    assert.equal(mediaEdit.type, 'question');
    assert(!('cases' in mediaEdit));
    await fit();
    await page.click('#close-editor');
    console.log('Code samples, draft switching, test editing, media validation, embedding and removal passed');

    await page.goto(root + 'community.html#courses/projectile-motion');
    const mixed = await page.evaluate(() => LEPORO_LIBRARY.lessons['paired-angles']);
    const sequence = page.locator('#sample-steps button');
    const practice = mixed.steps.filter(step => ['question', 'code', 'trajectory'].includes(step.type));
    const launch = mixed.steps.find(step => step.type === 'trajectory' && step.from);
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 });
      assert.equal(await sequence.count(), mixed.steps.length);
      assert.match(await page.locator('#counts').innerText(), new RegExp(practice.length + ' exercises'));
      for (const [i, step] of mixed.steps.entries()) {
        await sequence.nth(i).click();
        assert.equal(await sequence.nth(i).getAttribute('aria-current'), 'step');
        assert.equal(await page.locator('#reveal').isVisible(), !!step.solution);
        const preview = await page.locator('#sample').textContent();
        assert(preview.includes(step.body[0].replaceAll('`', '').replaceAll('**', '')));
        if (step.body.some(line => line.includes('**'))) assert(await page.locator('#example strong').count() > 0);
        if (step.from) assert.match(preview, /Uses the result from step/);
        for (const check of [mixed.held, ...mixed.reviews]) assert(!preview.includes(check.body[0].replaceAll('`', '')));
        await fit();
      }
      await sequence.nth(mixed.steps.indexOf(launch)).click();
      await page.click('#edit');
      assert.equal(await page.locator('#exercise option').count(), practice.length);
      assert.equal(await page.locator('#exercise').inputValue(), String(practice.indexOf(launch)));
      assert.match(await page.locator('#angle-source').innerText(), /starting angle/);
      await fit();
      await submit();
      assert.match(await page.locator('#preview').innerText(), /Launch speed.*Target/);
      assert.equal(await page.locator('#download').getAttribute('download'),
        'paired-angles-exercise-' + (practice.indexOf(launch) + 1) + '.json');
      await fit();
      await page.click('#close-editor');
    }

    await page.evaluate(() => LeporoCourses.saveCopy(LeporoCourses.pack(LEPORO_LIBRARY, 'projectile-motion')));
    const copy = structuredClone(mixed);
    await page.goto(root + 'community.html?copy=projectile-motion#lessons/paired-angles');
    const saveStep = async () => {
      await page.click('#save-copy');
      await page.locator('#save-copy:disabled').waitFor();
      await page.click('#back-to-edit');
    };
    const choose = step => page.selectOption('#exercise', { index: copy.steps.indexOf(step) });
    const video = copy.steps.find(step => step.type === 'video');
    await sequence.nth(copy.steps.indexOf(video)).click();
    assert(await page.locator('#example .lp-screen video').isVisible());
    await page.click('#edit');
    assert.equal(await page.locator('#exercise option').count(), copy.steps.length);
    assert.equal(await page.locator('#edit-media summary').innerText(), 'Replace video');
    assert.equal(await page.locator('#edit-media button:visible, #explanation:visible, #options:visible').count(), 0);
    video.media[0].src = clip.src;
    await page.fill('#media-items .src', video.media[0].src);
    video.media[0].transcript = 'Watch the two angles.';
    await page.fill('#media-items textarea', video.media[0].transcript);
    await submit();
    assert((await page.locator('#preview .lp-player').textContent()).includes(video.media[0].transcript));
    await fit();
    await saveStep();

    const text = copy.steps.find(step => step.type === 'text');
    await choose(text);
    text.body = ['Try a pair of launch angles.'];
    await page.fill('#question', text.body[0]);
    await submit();
    await saveStep();
    const code = copy.steps.find(step => step.id === launch.from);
    await choose(code);
    const expectedResult = page.locator('#cases .expected').first();
    await expectedResult.fill('95');
    await submit();
    assert.match(await page.locator('#draft-error').innerText(), /angle/);
    const angle = code.cases[0].input === 36 ? 25 : 36;
    code.cases[0] = { input: angle, expected: 90 - angle };
    await testInput.fill(String(angle));
    await expectedResult.fill(String(90 - angle));
    await submit();
    await saveStep();
    const flight = copy.steps.find(step => step.type === 'trajectory' && step.from);
    await choose(flight);
    await page.fill('#trajectory [name=speed]', '41');
    assert.equal(await page.locator('#trajectory input:invalid').count(), 1);
    await page.fill('#trajectory [name=speed]', '5');
    await page.fill('#trajectory [name=target]', '160');
    await submit();
    assert.match(await page.locator('#draft-error').innerText(), /within reach/);
    const numbers = { speed: flight.speed === 22 ? 21 : 22, angle: 12, target: 43, tolerance: 2 };
    for (const [key, value] of Object.entries(numbers)) await page.fill('#trajectory [name=' + key + ']', String(value));
    Object.assign(flight, numbers);
    await choose(video);
    await choose(flight);
    await submit();
    assert((await page.locator('#preview').innerText()).includes(flight.speed + ' m/s · Default angle 12° · Target 43 m ± 2 m'));
    await page.click('#changes summary');
    assert.match(await page.locator('#comparison').innerText(), /Launch speed/);
    await saveStep();
    const question = copy.steps.find(step => step.type === 'question');
    await choose(question);
    await page.fill('#question', mixed.reviews[0].body.join('\n'));
    await submit();
    assert(await page.locator('#draft-error').isVisible());
    question.body = ['My local practice question'];
    await page.fill('#question', question.body[0]);
    await submit();
    await saveStep();
    await page.click('#close-editor');
    await page.reload();
    assert.deepEqual(await page.evaluate(() => LeporoCourses.readCopy('projectile-motion').lessons['paired-angles']), copy);
    assert.deepEqual(await page.evaluate(() => LEPORO_LIBRARY.lessons['paired-angles']), mixed);
    console.log('Mixed previews, separate checks and reviews, linked exercises and video replacement passed');

    for (const from of ['home', 'focus', 'reuse', 'untrusted']) {
      await page.goto(root + 'lesson.html?lesson=projection&from=' + from);
      assert.equal(await page.locator('#steps section').count(), 2);
      const back = await page.locator('#pause a').getAttribute('href');
      assert.equal(back, from === 'untrusted' ? 'community.html#lessons/projection' :
        'index.html' + (from === 'home' ? '' : '#' + from));
    }
    await page.goto(root + 'community.html#lessons/least-squares');
    const example = original.lessons['least-squares'];
    await page.click('#read');
    await page.locator('#steps .action').waitFor();
    for (const step of example.steps) {
      if (step.type === 'question') await page.keyboard.press(String(step.answer + 1));
      if (step.type !== 'text') await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
    }
    assert(!await page.getByText('Open independent check').count());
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
    await page.click('#read');
    await page.getByRole('button', { name: 'Open independent check' }).click();
    assert((await page.locator('#steps').innerText()).includes(example.held.body[0]));
    await page.keyboard.press(String((example.held.answer + 1) % 4 + 1));
    await page.keyboard.press('Enter');
    assert(await page.locator('.verdict.wrong').isVisible());
    await page.keyboard.press('Enter');
    await page.getByText(/Next review ·/).waitFor();
    await goBack();
    assert.equal(await page.locator('#entry-title').innerText(), example.title);
    await page.goto(root + 'lesson.html?lesson=__proto__');
    assert.equal(await page.locator('#paused-title').innerText(), 'Lesson unavailable');
    assert(await page.locator('#reader').isHidden());
    assert.deepEqual(errors, []);
    console.log('Community, shared progress, course copies, edit conflicts, previews, exports and prompts passed');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
