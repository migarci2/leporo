const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const { parsePage, parseReading, sourceUrl } = await import('../extension/reading.js');
  const { inspectPage, outline } = await import('../extension/extract.js');
  const { promptFor, inChrome, parseReply } = await import('../extension/agent.js');
  const base = { id: 'scale', title: 'Scaling', summary: 'Multiply the amount by a factor.' };
  const item = { ...base, id: 'scale-time', requires: ['scale', 'fractions'] };
  const data = { format: 'leporo-page/1', title: '  Changing tempo  ', concepts: [item, base] };
  const normalized = parsePage(data);
  assert.equal(normalized.title, 'Changing tempo');
  assert.deepEqual(normalized.concepts, [item, { ...base, requires: [] }]);
  normalized.concepts[0].requires.pop();
  assert.deepEqual(item.requires, ['scale', 'fractions']);
  const url = 'https://reader.test/blog?key=private#section';
  for (const via of ['publisher', 'agent', 'outline', 'manual']) {
    assert.equal(parseReading({ ...data, url, via }).url, 'https://reader.test/blog');
  }
  assert.equal(sourceUrl('http://127.0.0.1:8000/read?a=1'), 'http://127.0.0.1:8000/read');
  for (const invalid of [42, '/relative', 'file:/read', 'javascript:void(0)', 'data:text/plain,x',
    'https://alice:pass@reader.test/', 'https://user@reader.test', 'http://', 'https://exa\nmple.test',
    'https://reader.test/' + 'a'.repeat(4096)]) {
    assert.throws(() => sourceUrl(invalid), /HTTP/);
  }
  assert.throws(() => parseReading({ ...data, url, via: 'unknown' }));
  assert.throws(() => parseReading({ ...data, url, via: 'agent', savedAt: 1 }));
  for (const invalid of [null, '{}', {}, [], { ...data, url }, { ...data, format: 'leporo-page/2' },
    { ...data, title: ' ' }, { ...data, title: 'a'.repeat(201) }, { ...data, concepts: [] },
    { ...data, concepts: [item, item] }, { ...data, concepts: [item, { ...base, requires: [item.id] }] },
    { ...data, concepts: Array.from({ length: 17 }, (_, n) => ({ ...base, id: 'x-' + n })) }]) {
    assert.throws(() => parsePage(invalid));
  }
  for (const change of [{ id: 'abc--def' }, { id: 'Bad' }, { id: 'a'.repeat(121) }, { title: '' },
    { summary: null }, { title: 'x\u202e' }, { summary: 'a\0b' }, { summary: 'a'.repeat(701) },
    { requires: ['scale'] }, { requires: ['x', 'x'] }, { requires: null }, { requires: 'x' },
    { requires: Array.from('abcdefghi') }, { requires: ['../x'] }, { requires: [1] }, { known: true }]) {
    assert.throws(() => parsePage({ ...data, concepts: [{ ...base, ...change }] }));
  }
  for (const title of ['Cómo medir', '視覺化', '可積分函數', '', '🌱', 'a'.repeat(199) + '🐇']) {
    const draft = outline(title, '  例子\n  ' + '🐇'.repeat(400));
    assert.deepEqual(parsePage(draft), draft);
    assert.match(draft.concepts[0].summary, /^例子 🐇+…$/u);
    assert.deepEqual(draft.concepts[0].requires, []);
  }
  assert.throws(() => outline('No article', '\n   '), /Select a passage/);
  console.log('Page fields, prerequisite graph, source addresses and local excerpts passed');

  const passage = 'Tiempo y ritmo', title = 'Música', reply = JSON.stringify(data);
  assert(promptFor(title, passage).endsWith(JSON.stringify({ title, text: passage })));
  assert.deepEqual(parseReply('```json\n' + reply + '\n```'), parsePage(data));
  assert.throws(() => parseReply('x'.repeat(65537)));
  let closed = 0, concepts = [base];
  globalThis.LanguageModel = {
    async create(options) {
      assert.deepEqual(options.expectedOutputs[0].languages, ['es']);
      assert(!options.initialPrompts[0].content.includes(passage));
      return {
        async prompt(input, { responseConstraint }) {
          assert.deepEqual(JSON.parse(input), { title, text: passage });
          assert.deepEqual(responseConstraint.required, ['concepts']);
          return JSON.stringify({ concepts });
        },
        destroy() { closed++; }
      };
    }
  };
  const extract = () => inChrome({ title, language: 'es', url }, passage);
  assert.deepEqual(await extract(), parsePage({ ...data, title, concepts }));
  concepts = [item, item];
  await assert.rejects(extract(), /unique/);
  assert.equal(closed, 2);
  delete globalThis.LanguageModel;
  console.log('Own-agent prompts and simulated on-device extraction with invalid reply cleanup passed');

  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ offline: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://reader.test/**', route => route.fulfill({ contentType: 'text/html', body: '<body></body>' }));
    await page.goto(url);
    const tag = raw => '<script type="application/leporo+json">' + raw + '</script>';
    await page.setContent('<html lang="es-ES"><title>My blog</title>' + tag(JSON.stringify(data)) +
      '<nav>Menu</nav><div hidden><article>Not visible</article></div>' +
      '<main>Related links<article><h1>Rhythm</h1><p>Double the <strong>tempo</strong>.</p>' +
      '<script type="text/plain">never reported</script><style>.invisible{opacity:0}</style>' +
      '<aside>Other posts</aside><form>Private <input value="password"><textarea>Draft</textarea></form>' +
      '<p class="invisible">Hidden</p><p style="display:none">Hidden</p><p style="visibility:hidden">Hidden</p>' +
      '<div aria-hidden="true">Hidden</div><div contenteditable>Draft</div><div data-private>Secret</div>' +
      '<button>Click</button><details>Closed</details><pre contenteditable="false"><code>for x in song:\n    play(x)</code></pre>' +
      '<p id="quote">Start 看<span hidden>Private</span><em>看</em>这个 end</p>' +
      '<footer>Footnotes</footer></article></main>');
    const inspect = () => page.evaluate(inspectPage);
    assert.deepEqual(await inspect(), {
      url, title: 'My blog', language: 'es', raw: JSON.stringify(data), selection: false, truncated: false,
      text: 'Rhythm\nDouble the tempo.\nfor x in song:\n    play(x)\nStart 看看这个 end'
    });
    await page.evaluate(() => {
      const el = document.getElementById('quote');
      getSelection().setBaseAndExtent(el.firstChild, 6, el.lastChild, 2);
    });
    const selected = await inspect();
    assert.equal(selected.selection, true);
    assert.equal(selected.text, '看看这个');
    await page.evaluate(() => getSelection().selectAllChildren(document.querySelector('[data-private]')));
    assert.equal((await inspect()).text, '');
    await page.setContent('<article>Reader<input type="password" value="secret"><textarea>Draft</textarea></article>');
    for (const selector of ['input', 'textarea']) {
      await page.locator(selector).evaluate(el => { el.focus(); el.select(); });
      assert.doesNotMatch((await inspect()).text, /secret|Draft/);
    }
    await page.setContent('<main><p>Only text</p></main><nav>Skip</nav>');
    assert.equal((await inspect()).raw, null);
    assert.equal((await inspect()).text, 'Only text');
    await page.setContent(tag('{}') + tag('{}') + '<p>Blog without an article</p>');
    assert.equal((await inspect()).raw, '');
    assert.equal((await inspect()).text, 'Blog without an article');
    await page.setContent('<title>' + 'a'.repeat(199) + '🐇</title>' + tag('x'.repeat(65537)) +
      '<article>' + 'a'.repeat(11999) + '🐇' + '</article>');
    const long = await inspect();
    assert.equal(long.raw, '');
    assert(long.truncated);
    assert.equal(long.title, 'a'.repeat(199));
    assert.equal(long.text, 'a'.repeat(11999));
    assert.deepEqual(errors, []);
    console.log('Offline Chrome capture, selection, hidden fields, code, metadata and size limits passed');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
