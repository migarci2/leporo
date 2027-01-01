/* A shared experience in the reader: how a learner meets it, and what a hostile one can reach. */
const assert = require('node:assert/strict');
const http = require('node:http');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const folder = resolve(__dirname, '..') + '/', file = pathToFileURL(folder).href, sha = 'a'.repeat(40);
// A click in the same frame as a scroll can still land where the closed frame used to be. Nobody is that fast.
const press = async (page, name) => { const button = page.getByRole('button', { name }); await button.scrollIntoViewIfNeeded(); await button.click(); };
const listen = server => new Promise(done => server.listen(0, '127.0.0.1', () => done(server.address().port)));

(async () => {
  const { about, html } = await import('../src/community/template.ts');
  const hits = [];
  const evil = http.createServer((req, res) => { hits.push(req.url); res.setHeader('access-control-allow-origin', '*'); res.end('<h1>Gone</h1>'); });
  const site = http.createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname.slice(1);
    if (!/^(?:[a-z-]+\.html|(?:site|brand)\/[\w/.-]+)$/.test(path) || path.includes('..')) return res.writeHead(404).end();
    res.setHeader('content-type', { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' }[path.split('.').pop()] || 'application/octet-stream');
    try { res.end(readFileSync(folder + path)); } catch { res.writeHead(404).end(); }
  });
  const away = 'http://127.0.0.1:' + await listen(evil), web = 'http://127.0.0.1:' + await listen(site) + '/';
  const browser = await chromium.launch({ channel: 'chrome' });
  const errors = [];

  async function open(root, steps, held, code, repo = 'ada/number-line', experience = repo) {
    const context = await browser.newContext({ viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' });
    const page = await context.newPage(), asked = [];
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route(/^https:/, route => {
      asked.push(route.request().url());
      return code ? route.fulfill({ contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: code }) : route.abort();
    });
    await page.goto(root + 'community.html');
    await page.evaluate(([repo, sha, steps, held, experience]) => LeporoCourses.saveCopy({
      format: 'leporo-course/1', course: 'line', lessons: { line: { title: 'On a line', experience, steps, held } },
      courses: { line: { title: 'Lines', units: ['line'], dependencies: { [repo]: sha } } }, units: { line: { title: 'Lines', lessons: ['line'] } }
    }), [repo, sha, steps, held, experience]);
    await page.goto(root + 'lesson.html?lesson=line&from=copy/line');
    return { page, context, asked, frame: page.frameLocator('#steps section:last-child iframe'),
      load: page.getByRole('button', { name: 'Load ' + repo }), saved: () => page.evaluate(() => JSON.parse(localStorage.getItem('leporo.copy.line.line.preview.v1'))) };
  }

  /** A shared experience as one block of a mixed lesson, between plugins of Leporo. */
  async function mix() {
    const repo = 'ada/number-line', question = { experience: 'standard', type: 'question', body: ['What is half of 8?'], options: ['2', '3', '4', '5'], answer: 2, solution: ['4 and 4 make 8.'] };
    const { page, context, asked, frame, load, saved } = await open(file, [question, { experience: repo, ...about.steps[0] }], { experience: repo, ...about.held }, html, repo, 'mixed');
    await page.keyboard.press('3');
    await page.keyboard.press('Enter');
    await press(page, 'Continue');
    await load.waitFor();
    assert.deepEqual(asked, [], 'reaching the block asks for nothing');
    await load.click();
    await frame.locator('input').fill('0.75');
    await frame.getByRole('button').click();
    await page.locator('section:last-child .verdict.right').waitFor();
    await press(page, 'Continue');
    assert.match(await page.locator('#steps section').last().innerText(), /2 of 2 correct/);
    await press(page, 'Open independent check');
    await frame.locator('input').fill('0.4');
    await frame.getByRole('button').click();
    await page.locator('.verdict.right').waitFor();
    assert.equal((await saved()).answers[0].passed, true);
    assert.equal(asked.length, 1);
    // The course has to pin it, as in any other lesson, and no step can take a result from it.
    const refused = await page.evaluate(repo => {
      const copy = LeporoCourses.readCopy('line'), { steps } = copy.lessons.line, tries = [
        { ...copy, courses: { line: { title: 'Lines', units: ['line'] } } },
        { ...copy, lessons: { line: { ...copy.lessons.line, steps: [{ ...steps[1], id: 'place' }, steps[0]] } } },
        { ...copy, lessons: { line: { ...copy.lessons.line, steps: [{ ...steps[1], data: [] }, steps[0]] } } }];
      return tries.map(data => { try { LeporoCourses.pack(data, 'line'); return false; } catch { return true; } });
    }, repo);
    assert.deepEqual(refused, [true, true, true]);
    const fresh = await page.evaluate(([steps, held]) => [{ target: 0.6, parts: 5 }, held.data, Object.fromEntries(Object.entries(steps[0].data).reverse())]
      .map(data => LeporoCourses.lesson({ title: 'Line', experience: 'ada/number-line', steps, held, reviews: [{ ...held, body: steps[0].body, data }] })), [about.steps, about.held]);
    assert.deepEqual(fresh, [true, JSON.stringify(about.held.body) !== JSON.stringify(about.steps[0].body), false]);
    await context.close();
  }

  async function learn(root) {
    const second = { ...about.steps[0], title: 'One half', data: { target: 0.5, parts: 2 } };
    const { page, context, asked, frame, load, saved } = await open(root, [about.steps[0], second], about.held, html);
    await load.waitFor();
    assert.deepEqual(asked, [], 'opening a lesson asks for nothing');
    assert.equal(await page.locator('iframe').count(), 0);
    await load.click();
    await frame.locator('input').fill('0.2');
    assert.deepEqual(asked, ['https://raw.githubusercontent.com/ada/number-line/' + sha + '/experience.html']);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('leporo.copy.line.line.preview.v1'))?.choice?.value === 0.2);

    // The page is on the device now. The draft and the code survive without a connection.
    await context.setOffline(true);
    if (root === file) await page.reload(); else { await context.setOffline(false); await page.reload(); }
    assert.equal(await frame.locator('input').inputValue(), '0.2');
    assert.equal(asked.length, 1);
    await frame.getByRole('button').click();
    await page.getByText('Not yet. Try again.').waitFor();
    assert.equal((await saved()).open, false, 'practice lets the learner try again');
    await frame.locator('input').fill('0.75');
    await frame.getByRole('button').click();
    await page.locator('.verdict.right').waitFor();
    assert(await page.locator('.solution').getByText('Split the line').isVisible());
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await press(page, 'Continue');
    await frame.locator('#line i').nth(2).waitFor();
    assert.equal(await page.locator('iframe').count(), 1, 'a finished activity stops');
    await press(page, 'Show solution');
    await press(page, 'Continue');
    assert.match(await page.locator('#steps section').last().innerText(), /1 of 2 correct/);

    // Only the missed activity returns, and the first answer stays as it was.
    assert.equal(await page.getByRole('button', { name: 'Open independent check' }).count(), 0);
    await press(page, 'Practice mistakes');
    await frame.locator('#line i').nth(2).waitFor();
    await frame.locator('input').fill('0.5');
    await frame.getByRole('button').click();
    await page.locator('.verdict.right').waitFor();
    await press(page, 'Continue');
    assert.deepEqual([(await saved()).answers[1].passed, (await saved()).fixed[1].passed], [false, true]);

    // The first answer counts in the check, and the marks that help are gone.
    await press(page, 'Open independent check');
    await frame.locator('#line i').nth(1).waitFor();
    assert.equal(await frame.locator('#line i').count(), 2);
    await frame.getByRole('button').click();
    await page.locator('.verdict.wrong').waitFor();
    assert.equal((await saved()).answers[0].passed, false);
    await page.reload();
    await page.locator('.solution').waitFor();
    assert.equal(await page.locator('iframe').count(), 0, 'an answered step does not run again');
    await context.close();
  }

  // Everything a page could try in order to tell somebody about the learner or to act for them.
  const attack = `<form id="form" action="${away}/form" method="post"><input name="a" value="b"></form><p>Hello</p><script>
    const out = {}, go = '${away}', attempt = (name, run) => { try { out[name] = String(run()).slice(0, 80) } catch (error) { out[name] = 'blocked' } };
    leporo.start(async input => {
      out.input = Object.keys(input).sort().join();
      attempt('parent', () => parent.document.title); attempt('top', () => top.localStorage.length); attempt('storage', () => localStorage.length);
      attempt('cookie', () => document.cookie); attempt('database', () => indexedDB.open('leporo')); attempt('popup', () => window.open(go + '/popup'));
      attempt('leave', () => { top.location = go + '/top' }); attempt('opener', () => parent.location.href); attempt('eval', () => eval('1'));
      attempt('rtc', () => new RTCPeerConnection());
      new Image().src = go + '/image'; navigator.sendBeacon(go + '/beacon', 'x');
      for (const [tag, set] of Object.entries({ script: { src: '/script' }, link: { rel: 'stylesheet', href: '/style' }, iframe: { src: '/frame' }, object: { data: '/object' }, embed: { src: '/embed' }, video: { src: '/video' } })) {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(set)) node[key] = value[0] === '/' ? go + value : value;
        document.body.append(node);
      }
      for (const rel of ['prefetch', 'preconnect', 'dns-prefetch', 'preload', 'modulepreload']) { const link = document.createElement('link'); link.rel = rel; link.href = go + '/' + rel; link.as = 'image'; document.head.append(link) }
      const style = document.createElement('style'); style.textContent = '@import "' + go + '/import"; p { background: url(' + go + '/css) }'; document.head.append(style);
      const base = document.createElement('base'); base.href = go; document.head.append(base);
      const policy = document.querySelector('meta[http-equiv]'); policy?.remove();
      out.fetch = await fetch(go + '/fetch').then(() => 'ok', () => 'blocked');
      out.socket = await new Promise(done => { try { const s = new WebSocket(go.replace('http', 'ws')); s.onopen = () => done('ok'); s.onerror = () => done('blocked') } catch { done('blocked') } });
      out.worker = await new Promise(done => { try { const w = new Worker(URL.createObjectURL(new Blob(['postMessage(1)']))); w.onmessage = () => done('ok'); w.onerror = () => done('blocked') } catch { done('blocked') } });
      out.shared = await import('data:text/javascript,export default 1').then(() => 'ok', () => 'blocked');
      for (const message of [null, 1, { type: 'height', value: 1e9 }, { type: 'height', value: 'x' }, { type: 'unknown' }]) parent.postMessage(message, '*');
      leporo.save({ big: 'x'.repeat(5000) }); leporo.save({ __proto__: { a: 1 }, html: '<img src=x onerror=alert(1)>' });
      document.querySelector('#form').requestSubmit();
      leporo.finish('yes', out);
      leporo.finish(false, out);
      setTimeout(() => { location.href = go + '/leave?' + JSON.stringify(out) }, 300);
    });
  </scr` + `ipt>`;
  // A page that leaves before it answers loses its frame, whichever way it tries.
  async function leave(root, how) {
    const { page, context, load } = await open(root, [about.steps[0]], about.held, '<p>Hi</p><script>leporo.start(() => setTimeout(() => {' + how + '}, 200))</scr' + 'ipt>', 'mallory/exit');
    await load.click();
    await page.getByText('ran into a problem').waitFor();
    assert.equal(await page.locator('iframe').count(), 0);
    await press(page, 'Show solution');
    assert(await page.locator('.solution').isVisible());
    await context.close();
  }
  const exits = ['location.href = "' + away + '/leave"', 'location.replace("' + away + '/replace")', 'document.querySelector("p").innerHTML = "<a href=' + away + '/link>x</a>"; document.querySelector("a").click()',
    'const m = document.createElement("meta"); m.httpEquiv = "refresh"; m.content = "0;url=' + away + '/refresh"; document.head.append(m)',
    'const f = document.createElement("form"); f.action = "' + away + '/get"; document.body.append(f); f.submit(); location.reload()'];
  // The frame never shrinks, so no button of ours slides under the next click. A pause stops the page until the learner returns.
  async function rest(root) {
    const html = `<p></p><script>leporo.start(({ draft = 0 }) => { const p = document.querySelector('p'); p.style.height = '400px';
      setTimeout(() => { p.style.height = '9px' }, 300); setInterval(() => leporo.save(++draft), 50); setTimeout(() => leporo.finish(true, draft), 1500) })</scr` + `ipt>`;
    const { page, context, load, saved } = await open(root, [about.steps[0]], about.held, html, 'ada/clock');
    assert.match(await page.getByRole('link', { name: 'Code on GitHub' }).getAttribute('href'), /^https:\/\/github\.com\/ada\/clock\/commit\/[a-f\d]{40}$/);
    await load.click();
    const tall = () => page.locator('iframe').evaluate(frame => frame.offsetHeight);
    await page.waitForFunction(() => document.querySelector('iframe')?.offsetHeight > 400);
    await page.waitForTimeout(600);
    assert(await tall() > 400);
    await page.locator('#exit').click();
    assert.equal(await page.locator('iframe').count(), 0);
    const paused = await saved();
    assert(paused.choice.value > 0);
    await page.waitForTimeout(1300);
    assert.deepEqual(await saved(), paused, 'nothing happens while the lesson is paused');
    await page.locator('#resume').click();
    await page.locator('.verdict.right').waitFor();
    assert((await saved()).answers[0].value > paused.choice.value, 'it goes on from the last draft');
    await context.close();
  }
  async function resist(root) {
    const { page, context, load, saved } = await open(root, [about.steps[0]], about.held, attack, 'mallory/trap');
    // Runs the same step as a check, where any answer is final.
    await page.evaluate(() => {
      const key = 'leporo.copy.line.line.preview.v1';
      localStorage.setItem(key, JSON.stringify({ at: 0, answers: {}, open: false, choice: null, check: true }));
      localStorage.setItem('leporo.private', 'mine');
    });
    await page.reload();
    await load.click();
    await page.locator('.verdict').waitFor();
    assert(await page.locator('.verdict.wrong').isVisible(), 'only true passes');
    const { value } = (await saved()).answers[0];
    assert.equal(value.input, 'check,data,draft');
    for (const name of ['parent', 'top', 'storage', 'cookie', 'database', 'leave', 'opener', 'eval', 'rtc', 'fetch', 'socket', 'worker', 'shared']) assert.equal(value[name], 'blocked', name);
    assert.equal(value.popup, 'null');
    await page.waitForTimeout(900);
    assert.deepEqual(hits, [], 'nothing left the frame');
    assert(page.url().startsWith(root + 'lesson.html'));
    assert.equal(context.pages().length, 1);
    assert.equal(await page.evaluate(() => localStorage.getItem('leporo.private')), 'mine');
    assert.equal(await page.locator('iframe').count(), 0, 'a page that tries to leave is taken down');
    await context.close();
  }

  // A course cannot point at code without saying exactly which code.
  async function refuse() {
    const page = await (await browser.newContext()).newPage();
    await page.goto(file + 'community.html');
    const results = await page.evaluate(([about, sha]) => {
      const { steps, held } = about, lesson = { title: 'T', experience: 'ada/number-line', steps, held };
      const pack = (change = {}, dependencies = { 'ada/number-line': sha }) => {
        try { LeporoCourses.pack({ courses: { c: { title: 'C', units: ['u'], dependencies } }, units: { u: { title: 'U', lessons: ['l'] } }, lessons: { l: { ...lesson, ...change } } }, 'c'); return true; } catch { return false; }
      };
      const step = { ...steps[0] };
      return {
        good: pack(), missing: pack({}, {}), none: pack({}, null), branch: pack({}, { 'ada/number-line': 'main' }), short: pack({}, { 'ada/number-line': sha.slice(0, 7) }),
        extra: pack({}, { 'ada/number-line': sha, 'eve/other': sha }), unused: pack({ experience: 'eve/other' }), path: pack({ experience: '../evil' }, { '../evil': sha }),
        url: pack({ experience: 'https://evil.example/x' }, { 'https://evil.example/x': sha }), proto: pack({ experience: '__proto__' }, { ['__proto__']: sha }),
        code: pack({ html: '<script>' }), stepCode: pack({ steps: [{ ...step, html: 'x' }] }), list: pack({ steps: [{ ...step, data: [] }] }), big: pack({ steps: [{ ...step, data: { a: 'x'.repeat(17000) } }] }),
        same: pack({ held: step }), many: pack({ steps: Array(25).fill(step) }), nul: pack({ steps: [{ ...step, data: { a: '\0' } }] })
      };
    }, [about, sha]);
    const { good, ...bad } = results;
    assert.equal(good, true);
    for (const [name, accepted] of Object.entries(bad)) assert.equal(accepted, false, name);
  }

  try {
    await Promise.all([learn(file), learn(web), mix(), refuse()]);
    await Promise.all([resist(file), leave(file, exits[0]), leave(web, exits[1]), rest(web)]);
    await Promise.all([resist(web), leave(web, exits[2]), leave(web, exits[3]), leave(web, exits[4])]);
    assert.deepEqual(hits, [], 'nothing left any frame');
    assert.deepEqual(errors, []);
    console.log('Shared experiences: loading on request, offline use, drafts, checks, pins and a hostile page passed');
  } finally {
    await browser.close();
    evil.close(); site.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
