/* One set of icons, and pixel drawings whose dots are a whole number of screen pixels. Figures with text may scale on a phone. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../cloud/serve.ts';
import { art } from '../src/icons.ts';
import { startFakeGitHub } from './fake-github.ts';

for (const [name, rows] of Object.entries(art)) assert.match(rows, /^[.#]{9}(\|[.#]{9}){8}$/, name + ' needs 9 rows of 9 dots');

const fake = await startFakeGitHub({ seed: true });
const server = await startServer({ port: 0, env: fake.env });
const browser = await chromium.launch({ channel: 'chrome' });
const pages = ['index.html', 'manifesto.html', 'web.html', 'identity.html', 'lesson.html', 'lesson.html?lesson=slice-lab', 'lesson.html?lesson=paired-angles',
  'app.html', 'app.html?courses', 'app.html?course=python-lists', 'app.html?reviews', 'app.html?plan', 'app.html?graph',
  'community.html', 'community.html#experiences', 'community.html#experiences/lin/orbit', 'community.html#courses/linear-regression',
  'community.html#courses/linear-regression/projection', 'community.html#courses/projectile-motion', 'community.html#courses/linear-regression/pulls/1', 'community.html#@ada'];

const inspect = () => {
  const wrong: string[] = [], whole = (n: number) => Math.abs(n - Math.round(n)) < .01;
  for (const el of document.querySelectorAll<SVGSVGElement | HTMLImageElement>('svg, img')) {
    const { width, height } = el.getBoundingClientRect();
    if (!width || !height || !el.classList.contains('icon') && el.closest('figure, .plot, .machine')) continue;
    if (el instanceof HTMLImageElement) {
      // Chrome gives a picture without a size 300 × 150 dots of room. Only the grid of the file counts.
      const grid = /wordmark/.test(el.src) ? 72 : /leporo/.test(el.src) ? 101 : /hare/.test(el.src) ? 16 : /meadow/.test(el.src) ? 152 : /art\//.test(el.src) ? 26 : 0;
      if (grid && !whole(width / grid)) wrong.push(el.src + ' at ' + width / grid);
    } else if (el.classList.contains('icon')) {
      // Only the button over a video shows its icon at twice the size.
      const size = el.closest('.lp-cover') ? 36 : 18;
      if (width !== size || height !== size || el.getAttribute('viewBox') !== '0 0 9 9') wrong.push(el.getAttribute('class') + ' at ' + width + ' × ' + height);
    } else if (!whole(el.getScreenCTM()!.a) && !whole(el.getScreenCTM()!.a * 3)) wrong.push('svg ' + (el.id || el.getAttribute('class')) + ' at ' + el.getScreenCTM()!.a);
  }
  const sign = document.body.innerText.match(/.{0,20}[←↑↓↗✓✗].{0,20}|.{0,20}→$/m);
  if (sign) wrong.push('Use an icon in “' + sign[0] + '”');
  return wrong;
};

try {
  for (const width of [1280, 390]) await Promise.all([0, 1, 2].map(async turn => {
    const page = await browser.newPage({ viewport: { width, height: 860 }, reducedMotion: 'reduce' });
    for (const path of pages.filter((_, i) => i % 3 === turn)) {
      await page.goto(server.url + '/' + path);
      await page.reload();
      await page.waitForLoadState('networkidle');
      assert.deepEqual(await page.evaluate(inspect), [], path + ' at ' + width);
    }
  }));
  console.log(Object.keys(art).length + ' icons and every pixel drawing keep whole dots');
} finally {
  await browser.close();
  await server.close();
  await fake.close();
}
