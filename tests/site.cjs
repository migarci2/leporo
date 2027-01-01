const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const home = pathToFileURL(resolve(__dirname, '../index.html')).href;
const repo = 'https://github.com/migarci2/leporo';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    // Pass widths as arguments to run them separately.
    const widths = process.argv.slice(2).map(Number);
    for (const width of widths.length ? widths : [320, 390, 1440]) {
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
      assert(prompt.includes(repo) && prompt.includes('community.html') && prompt.includes('lesson.html'));
      const agents = page.locator('[data-agent]');
      assert.deepEqual(await agents.evaluateAll(buttons => buttons.map(b => b.dataset.agent)),
        ['Antigravity', 'Codex', 'Cursor', 'OpenCode']);
      const setup = page.locator('#setup');
      const initialBox = await setup.boundingBox();
      await agents.first().click();
      await page.getByText('Paste it into Antigravity.', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), prompt);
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
      // Hares stay seated with reduced motion and wander without it.
      if (width === 1440) {
        const ground = page.locator('.ground'), look = async () => (await ground.screenshot()).toString('base64');
        const box = await ground.boundingBox();
        await page.mouse.move(box.x + box.width / 5, box.y + box.height / 2);
        assert(await page.locator('#home:hover').count(), 'the ground hares should receive pointer movement');
        await page.waitForTimeout(200);
        const seated = await look();
        await page.waitForTimeout(600);
        assert.equal(await look(), seated, 'reduced motion should be still');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        for (let tries = 0; await look() === seated; tries++) {
          assert(tries < 20, 'the hares should move');
          await page.waitForTimeout(250);
        }
        // Scrolling sends one of the three surface hares down the tunnel and brings it back.
        const journey = await page.evaluate(async () => {
          const draw = Hare.prototype.draw, seen = new Set(), counts = [];
          const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
          const entry = document.querySelector('#harness').getBoundingClientRect().top;
          const lead = document.querySelector('.lead');
          Hare.prototype.draw = function (ctx) {
            if (ctx.canvas.closest('.ground')) seen.add(this);
            return draw.call(this, ctx);
          };
          try {
            for (const top of [0, entry / 2, 0]) {
              scrollTo({ top, behavior: 'instant' });
              await frame();
              seen.clear();
              await frame();
              counts.push([seen.size, !!lead && !lead.hidden]);
              if (top > 0) {
                const paused = scrollY, start = performance.now(), positions = new Set();
                while (performance.now() - start < 1100) {
                  const now = await frame();
                  if (now - start > 400) positions.add(lead.style.transform);
                }
                if (scrollY !== paused || positions.size < 3) throw new Error('The hare should keep falling while the page is still');
              }
            }
          } finally { Hare.prototype.draw = draw; }
          return counts;
        });
        assert.deepEqual(journey, [[3, false], [2, true], [3, false]], 'one hare should leave the surface and return');
        // The hare lands at the printer, even if the screen changes mid-flight.
        const burrow = page.locator('.burrow');
        assert.equal(await burrow.evaluate(canvas => getComputedStyle(canvas).visibility), 'visible');
        await page.click('.enter');
        await page.waitForFunction(() => scrollY > 10);
        await page.setViewportSize({ width, height: 900 });
        await page.waitForURL(home + '#harness');
        assert(await page.locator('#harness').evaluate(el => Math.abs(el.getBoundingClientRect().top) <= 1));
        assert.equal(await burrow.evaluate(canvas => getComputedStyle(canvas).visibility), 'hidden');
        await page.waitForFunction(() => document.querySelector('#print-plan span').textContent === 'Print Tuesday'
          && !document.querySelector('#ticket').style.transform);
        assert(await page.locator('#print-plan').evaluate(button => button === document.activeElement));
        await page.goBack();
        await page.waitForURL(home);
        await page.waitForFunction(() => scrollY <= 1);
        await page.setViewportSize({ width, height: 800 });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(await page.evaluate(() => {
          const hare = new Hare({ x: 4 });
          hare.go(8, true);
          hare.go(4);
          hare.step(50);
          return hare.x;
        }), 4, 'returning to the starting point should cancel a pending run');
      }
      await page.click('a[href="#method"]');
      assert.equal(page.url(), home + '#method');
      const progressBefore = await page.evaluate(() => JSON.stringify(localStorage));
      const trail = page.locator('#method nav.trail');
      await trail.getByRole('link').first().waitFor();
      assert.deepEqual(await trail.getByRole('link').evaluateAll(links => links.map(a => a.hash)),
        ['#harness', '#graph', '#focus', '#reuse', '#review']);
      assert.equal(await page.locator('#method a[href*="lesson.html"], #probe, #review-question, #coefficient, #parameter').count(), 0);
      assert.equal(await trail.locator('[aria-current="step"]').getAttribute('href'), '#harness');
      async function visit(step) {
        const link = trail.locator('a[href="' + step + '"]');
        await link.click();
        await trail.locator('a[aria-current="step"][href="' + step + '"]').waitFor();
        assert.equal(page.url(), home + step);
        const bar = await trail.boundingBox();
        const title = await page.locator(step).getByRole('heading').first().boundingBox();
        assert(title.y >= bar.y + bar.height - 1 && title.y + title.height <= page.viewportSize().height,
          step + ' heading should be visible below the trail');
        const pronunciation = page.locator(step + ' .pronunciation').first();
        assert(await pronunciation.isVisible() && /^\/.+\/$/.test((await pronunciation.innerText()).trim()), step + ' should show pronunciation');
      }

      // The machine prints one sample week without changing the learner’s progress.
      await visit('#harness');
      assert.match(await page.locator('#harness h2').innerText(), /Learning harness/i);
      const print = page.locator('button#print-plan'), ticket = page.locator('#ticket');
      const monday = await ticket.innerText();
      for (const pattern of [/Monday/i, /Learn/i, /Mandarin tones/i, /Review/i, /Exam/i, /Fri/i, /\d+:\d\d/])
        assert.match(monday, pattern);
      await print.click();
      assert.match(await ticket.innerText(), /Tuesday.*Review.*Mandarin tones/is);
      for (const day of [/Wednesday/i, /Thursday/i, /Friday.*Exam.*Today/is]) {
        await print.press('Enter');
        assert.match(await ticket.innerText(), day);
      }
      await print.press('Space');
      assert.equal(await ticket.innerText(), monday);

      // Explore the links from pitch to music and speech with the keyboard and pointer.
      if (width === 390) await page.setViewportSize({ width: 375, height: 667 });
      await visit('#graph');
      const atlas = page.locator('#atlas'), lens = page.locator('.lens'), concept = page.locator('#concept');
      assert.equal(await page.locator('#graph input, #graph datalist').count(), 0);
      assert(await lens.evaluate(element => element.inert));
      assert.match(await page.locator('#graph .lede').first().innerText(), /1,309.*18/s);
      await atlas.press('Enter');
      await page.locator('.stage.open').waitFor();
      assert(await lens.getByRole('button').first().evaluate(button => button === document.activeElement));
      const neighbour = lens.getByRole('button', { name: 'Mandarin tones', exact: true });
      await neighbour.press('Enter');
      assert.equal(await concept.locator('h3').innerText(), 'Mandarin tones');
      assert.match(await concept.locator('.pronunciation').innerText(), /toʊnz/);
      assert(await lens.evaluate(element => element.contains(document.activeElement)));
      await page.keyboard.press('Escape');
      assert(await atlas.evaluate(canvas => canvas === document.activeElement));
      assert(await lens.evaluate(element => element.inert));
      await page.evaluate(() => scrollBy(0, innerHeight));
      await page.locator('.stage.open').waitFor();
      assert.equal(await concept.locator('h3').innerText(), 'Pitch');
      for (const name of ['Mandarin tones', 'Musical acoustics', 'Phonetics'])
        assert(await lens.getByRole('button', { name, exact: true }).isVisible(), name);
      if (width === 1440) await page.emulateMedia({ reducedMotion: 'no-preference' });
      await lens.getByRole('button', { name: 'Musical acoustics', exact: true }).click();
      assert.equal(await concept.locator('h3').innerText(), 'Musical acoustics');
      if (width === 1440) await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.keyboard.press('Escape');
      assert.equal(await concept.locator('h3').innerText(), 'Pitch');
      assert.equal((await concept.locator('.pronunciation').innerText()).trim(), '/pɪtʃ/');
      if (width === 390) await page.setViewportSize({ width, height: 800 });

      await visit('#focus');
      await visit('#reuse');
      await visit('#review');
      const outcomes = page.locator('#review .options'), feedback = page.locator('#review-feedback');
      await outcomes.getByRole('button', { name: 'Missed it' }).click();
      assert.match(await feedback.innerText(), /tomorrow/i);
      await page.click('.reprint');
      assert.equal(page.url(), home + '#harness');
      assert.match(await ticket.innerText(), /Wednesday.*Review.*Tone pairs.*10 min/is);
      await visit('#review');
      await outcomes.getByRole('button', { name: 'Recalled it' }).click();
      assert.match(await feedback.innerText(), /Thursday/i);
      await page.click('.reprint');
      assert.match(await ticket.innerText(), /Wednesday.*Review.*Pitch contours.*5 min/is);
      assert.equal(await page.getByRole('link', { name: 'Explore Community' }).getAttribute('href'), 'community.html');
      assert.equal(await page.evaluate(() => JSON.stringify(localStorage)), progressBefore);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

      // Old links from the previous walkthrough still return to the right section.
      await page.goto(new URL('lesson.html?lesson=pca&from=reuse', home).href);
      await page.getByRole('heading', { name: 'Principal component analysis', exact: true }).waitFor();
      await page.click('#exit');
      await page.locator('#pause a').click();
      await page.waitForURL(home + '#reuse');
      await trail.locator('a[aria-current="step"][href="#reuse"]').waitFor();
      await page.getByRole('link', { name: 'Try a lesson' }).click();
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
