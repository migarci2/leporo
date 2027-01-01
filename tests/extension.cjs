// Use a disposable Chrome for Testing profile. Trigger the real action to grant activeTab.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { resolve, sep } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

async function until(read) {
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    const value = await read();
    if (value) return value;
    await delay(50);
  }
  throw new Error('Timed out waiting for ' + read);
}

// Chrome exposes its native side panel as a DevTools target, outside Playwright's tab list.
async function panelClient(browser, id) {
  const { targetId } = await until(async () => {
    const { targetInfos } = await browser.send('Target.getTargets');
    return targetInfos.find(t => t.url === 'chrome-extension://' + id + '/panel.html');
  });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId });
  let seq = 0;
  return expression => new Promise((resolve, reject) => {
    const id = ++seq;
    const event = data => {
      if (data.sessionId !== sessionId) return;
      const reply = JSON.parse(data.message);
      if (reply.id !== id) return;
      clearTimeout(timer);
      browser.off('Target.receivedMessageFromTarget', event);
      const error = reply.error?.message || reply.result.exceptionDetails?.exception.description;
      if (error) reject(new Error(error));
      else resolve(reply.result.result.value);
    };
    const timer = setTimeout(() => reject(new Error('Panel did not respond')), 10000);
    browser.on('Target.receivedMessageFromTarget', event);
    const message = JSON.stringify({ id, method: 'Runtime.evaluate', params: {
      expression, returnByValue: true, awaitPromise: true, userGesture: true
    } });
    browser.send('Target.sendMessageToTarget', { sessionId, message }).catch(reject);
  });
}

(async () => {
  const context = await chromium.launchPersistentContext('', {
    executablePath: process.env.CHROME, headless: true, viewport: null,
    ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging', '--window-size=1280,920']
  });
  try {
    context.setDefaultTimeout(10000);
    const root = resolve(__dirname, '..');
    const browser = await context.browser().newBrowserCDPSession();
    const { id } = await browser.send('Extensions.loadUnpacked', { path: process.env.EXTENSION || resolve(root, 'dist/chrome') });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const manifest = await worker.evaluate(() => chrome.runtime.getManifest());
    assert(!manifest.host_permissions && !manifest.content_scripts);
    // Toolbar PNGs must carry both the silhouette and its backing on any browser theme.
    for (const size of [16, 32]) {
      const { width, height, ink, paper, coral } = await worker.evaluate(async size => {
        const { action, icons } = chrome.runtime.getManifest();
        const response = await fetch(chrome.runtime.getURL((action.default_icon || icons)[size]));
        const icon = await createImageBitmap(await response.blob());
        const ctx = new OffscreenCanvas(size, size).getContext('2d');
        ctx.drawImage(icon, 0, 0);
        const pixels = ctx.getImageData(0, 0, size, size).data;
        const count = (...rgba) => pixels.filter((_, i) => i % 4 === 0 && rgba.every((v, j) => pixels[i + j] === v)).length;
        return { width: icon.width, height: icon.height, ink: count(23, 23, 23, 255),
          paper: count(255, 255, 255, 255), coral: count(236, 99, 82, 255) };
      }, size);
      assert.equal(width, size);
      assert.equal(height, size);
      assert(ink > size * size / 4 && paper > size * size / 4 && coral > 0);
    }
    const errors = [], sent = [], local = 'http://127.0.0.1:4317/', web = 'https://study.test/leporo/';
    context.on('weberror', err => errors.push(err.error().message));
    await context.route(/^https?:/, async route => {
      const request = route.request(), url = request.url(), name = new URL(url).pathname;
      if (url.startsWith('https://blog.test/')) return route.fulfill({ contentType: 'text/html',
        body: '<title>Ratios</title><article>A personal note<p>Use fractions to resize a recipe.</p></article>' });
      const base = url.startsWith(local) ? local : web;
      assert(url.startsWith(base), 'Unexpected request');
      if (name === '/api/extract') {
        sent.push(request.postDataJSON());
        return route.fulfill({ json: { format: 'leporo-page/1', title: 'Ratios', concepts: [
          { id: 'scale', title: 'Scaling', summary: 'Multiply the recipe amounts.', requires: ['fractions'] }
        ] } });
      }
      assert.equal(request.method(), 'GET');
      const path = resolve(root, name.slice(new URL(base).pathname.length));
      assert(path.startsWith(root + sep));
      await route.fulfill({ path });
    });
    const tab = context.pages()[0];
    const trigger = async () => {
      await tab.bringToFront();
      const { targetInfos } = await browser.send('Target.getTargets', { filter: [{ type: 'tab' }] });
      const source = targetInfos.find(t => t.url === tab.url());
      await browser.send('Extensions.triggerAction', { id, targetId: source.targetId });
    };
    await tab.goto(web + 'web.html');
    await trigger();
    const panel = await panelClient(browser, id);
    const click = selector => panel('document.querySelector(' + JSON.stringify(selector) + ').click()');
    const has = label => until(() => panel('document.body?.innerText.includes(' + JSON.stringify(label) + ')'));
    const transfer = async selector => {
      const opened = context.waitForEvent('page');
      await click(selector);
      const app = await opened;
      await app.locator('.reading-editor h1').waitFor();
      assert.equal(new URL(app.url()).hash, '');
      return app;
    };
    await has('From the author');
    const app = await transfer('button.primary');
    assert.equal(app.url(), local + 'app.html?graph');
    assert.equal(await app.evaluate(() => localStorage.length), 0);
    await app.getByText('Save to graph').click();
    await app.locator('.here').waitFor();
    assert.match(await app.locator('.previous').innerText(), /projection/);
    assert.equal(await app.evaluate(() => localStorage.length), 1);
    console.log('Chrome action → publisher metadata → local app → linked concepts passed');

    await tab.goto('https://blog.test/recipe?private=123#part');
    await tab.bringToFront();
    assert(await panel('document.body.innerText.includes("From the author")'));
    await trigger();
    await has('Article text');
    assert.match(await panel('document.querySelector(".passage textarea").value'), /personal note/);
    await panel('(()=>{const t=document.querySelector(".passage textarea"); t.value="Edited passage"; t.dispatchEvent(new Event("input",{bubbles:true}))})()');
    const passage = await transfer('button.primary');
    assert.match(await passage.locator('.reading-preview').innerText(), /Edited passage/);
    assert(!/personal note/.test(await passage.locator('.reading-editor').innerText()));
    await passage.getByRole('button', { name: 'Cancel' }).click();
    await passage.locator('.here').waitFor();
    assert.equal(await passage.evaluate(() => localStorage.length), 1);
    assert.deepEqual(sent, []);
    console.log('No capture on navigation, edited passage, cancellation and no automatic API call passed');

    await tab.evaluate(() => getSelection().selectAllChildren(document.querySelector('p')));
    await trigger();
    await has('Your selection');
    assert.equal(await panel('document.querySelector(".passage textarea").value'), 'Use fractions to resize a recipe.');
    await click('.agent:last-of-type summary');
    const api = await transfer('.agent:last-of-type button');
    assert.deepEqual(sent, []);
    await api.getByRole('button', { name: 'Send to Gemini' }).click();
    await api.locator('.reading-preview').waitFor();
    assert.deepEqual(sent, [{ title: 'Ratios', text: 'Use fractions to resize a recipe.' }]);
    await api.getByRole('button', { name: 'Save to graph' }).click();
    await api.locator('.here').waitFor();
    assert.equal(await api.locator('.insight .source').getAttribute('href'), 'https://blog.test/recipe');
    assert.match(await api.locator('.previous').innerText(), /fraction/);
    assert(!JSON.stringify(await api.evaluate(() => Object.entries(localStorage))).includes('personal note'));
    console.log('Selection → explicit opt-in → simulated Gemini response → review passed');

    await click('.settings summary');
    await panel('const s=document.querySelector("select"); s.value=""; s.dispatchEvent(new Event("change"))');
    await panel('document.querySelector("input[name=url]").value=' + JSON.stringify(web));
    await click('.settings button');
    await has('study.test');
    await click('.agent summary');
    async function paste(value) {
      await panel('(()=>{const t=document.querySelector(".agent label textarea"); t.value=' + JSON.stringify(value) +
        ';t.dispatchEvent(new Event("input",{bubbles:true}))})()');
      await click('.agent button:last-of-type');
    }
    await paste('invalid');
    await has('Paste just the JSON');
    await paste(JSON.stringify({ format: 'leporo-page/1', title: 'Proporciones', concepts: [
      { id: 'ratio', title: 'Proporción', summary: 'Compara dos cantidades.', requires: ['fractions'] }
    ] }));
    await has('Agent draft');
    const custom = await transfer('button.primary');
    assert.equal(custom.url(), web + 'app.html?graph');
    await custom.getByText('Save to graph').click();
    await custom.locator('.here').waitFor();
    assert.equal(await custom.locator('.here').innerText(), 'Proporción');
    assert.equal(await custom.evaluate(() => localStorage.length), 1);
    const state = await worker.evaluate(async () => [await chrome.storage.local.get(), await chrome.storage.session.get()]);
    assert.deepEqual(state[0], { address: web + 'app.html' });
    assert.deepEqual(state[1], {});
    assert.deepEqual(errors, []);
    console.log('Own agent → validated reply → separate self-hosted library passed');
  } finally { await context.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
