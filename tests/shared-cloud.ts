/* Two people share an experience and a course starts to depend on it. Pass a folder to save a picture of each page. */
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import { startServer } from '../cloud/serve.ts';
import { startFakeGitHub } from './fake-github.ts';

const pictures = process.argv[2];
const fake = await startFakeGitHub({ seed: true });
const server = await startServer({ port: 0, env: fake.env });
const browser = await chromium.launch({ channel: 'chrome' });
const errors: string[] = [];

async function visitor(login: string, width = 1280) {
  const page = await (await browser.newContext({ viewport: { width, height: 860 }, reducedMotion: 'reduce' })).newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(server.url + '/community.html#experiences');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: login }).click();
  await page.getByLabel('Account ' + login).waitFor();
  return page;
}
async function look(page: Page, name: string) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert(extra <= 0, name + ' overflows by ' + extra + 'px');
  if (pictures) await page.screenshot({ path: pictures + '/' + name + '.png', fullPage: true });
}
const open = (page: Page, hash: string) => page.goto(server.url + '/community.html#' + hash);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const press = async (page: Page, name: string | RegExp) => { await button(page, name).scrollIntoViewIfNeeded(); await button(page, name).click(); };
const frame = (page: Page) => page.frameLocator('.stage iframe');

try {
  const noor = await visitor('noor');
  await noor.locator('.card').nth(1).waitFor();
  assert.equal(await noor.locator('.card').count(), 2);
  await look(noor, 'experiences');

  // Nothing runs before a click. The example answers like a lesson.
  await noor.locator('.card', { hasText: 'Number line' }).click();
  await button(noor, 'Run').waitFor();
  assert.equal(await noor.locator('iframe').count(), 0);
  await button(noor, 'Run').click();
  await frame(noor).locator('input').fill('0.1');
  await frame(noor).getByRole('button').click();
  await noor.locator('.verdict.wrong').waitFor();
  await frame(noor).locator('input').fill('0.75');
  await frame(noor).getByRole('button').click();
  await noor.locator('.verdict.right').waitFor();
  await noor.getByRole('link', { name: 'Kitchen maths in Spanish' }).waitFor();
  await look(noor, 'experience');

  // Writing one: the preview follows the code, and mistakes are caught before publishing.
  await open(noor, 'new/experience');
  await frame(noor).locator('input').waitFor();
  const code = noor.getByLabel('experience.html');
  await code.fill('<button>Ring</button><script>leporo.start(({ data }) => { document.querySelector("button").onclick = () => leporo.finish(data.rings === 1, data.rings) })</script>');
  await frame(noor).getByRole('button', { name: 'Ring' }).click();
  await noor.locator('.verdict.wrong').waitFor();
  await button(noor, 'Example').click();
  const example = noor.getByLabel('Example lesson');
  await example.fill('{');
  await noor.getByRole('alert').getByText('The example needs').waitFor();
  assert(await button(noor, 'Publish experience').isDisabled());
  const step = (title: string, rings: number, body: string) => ({ type: 'activity', title, body: [body], data: { rings }, solution: ['Press it once.'] });
  await example.fill(JSON.stringify({ steps: [step('One ring', 1, 'Ring the bell once.')], held: step('Another ring', 1, 'Ring it again.') }));
  await noor.locator('.lesson h3', { hasText: 'One ring' }).waitFor();
  await frame(noor).getByRole('button', { name: 'Ring' }).click();
  await noor.locator('.verdict.right').waitFor();
  await noor.fill('#title', 'Bell');
  await noor.fill('#summary', 'Ring a bell.');
  assert.equal(await noor.locator('#repo-name').inputValue(), 'bell');
  await look(noor, 'new-experience');
  await button(noor, 'Publish experience').click();
  await button(noor, 'noor').click();
  await button(noor, 'Publish experience').click();
  await noor.locator('#entry-title', { hasText: 'Bell' }).waitFor();
  assert.equal(new URL(noor.url()).hash, '#experiences/noor/bell');

  // A new course depends on exactly this commit.
  await press(noor, 'Use in a course');
  await noor.selectOption('#into', '');
  await noor.fill('#course-name', 'Bells');
  await look(noor, 'use');
  await button(noor, 'Add lesson').click();
  await noor.waitForURL(/copy=bells#lessons\/bell$/);
  await noor.getByText('One ring').waitFor();
  const copy = () => noor.evaluate(() => LeporoCourses.readCopy('bells'));
  const first = (await copy()).courses.bells.dependencies!['noor/bell'];
  assert.match(first, /^[a-f0-9]{40}$/);

  // A second lesson joins the same course and opens, not the first one.
  await open(noor, 'experiences/ada/number-line');
  await press(noor, 'Use in a course');
  await noor.selectOption('#into', 'bells');
  await button(noor, 'Add lesson').click();
  await noor.waitForURL(/#lessons\/number-line$/);
  await noor.locator('#lesson-title', { hasText: 'Number line' }).waitFor();
  const both = await copy();
  assert.deepEqual(Object.keys(both.courses.bells.dependencies!).sort(), ['ada/number-line', 'noor/bell']);
  await noor.evaluate(() => {
    const now = LeporoCourses.readCopy('bells'), next = structuredClone(now);
    delete next.lessons['number-line'];
    delete next.courses.bells.dependencies!['ada/number-line'];
    next.units.bells.lessons = ['bell'];
    LeporoCourses.saveCopy(next, now);
  });
  await noor.goto(server.url + '/community.html?copy=bells#lessons/bell');
  await noor.reload();

  // The author writes another exercise and a different check, trying each one with the real activity.
  await button(noor, 'Add an exercise').click();
  await noor.fill('#step-title', 'Two rings');
  const data = noor.getByLabel('Data for the activity');
  await data.fill('{"rings": ');
  await button(noor, 'Try it').click();
  assert(await data.evaluate((field: HTMLTextAreaElement) => !field.validity.valid));
  await data.fill('{"rings": 2}');
  await button(noor, 'Try it').click();
  await noor.locator('#trial').getByRole('button', { name: 'Run' }).click();
  await frame(noor).getByRole('button', { name: 'Ring' }).click();
  await noor.locator('#trial .verdict.wrong').waitFor();
  await look(noor, 'edit-activity');
  await press(noor, 'Save to my copy');
  await noor.locator('#editor').waitFor({ state: 'detached' });
  await button(noor, 'Independent check').click();
  await button(noor, 'Edit exercise').click();
  await noor.fill('#question', 'Ring it once more.');
  await button(noor, 'Try it').click();
  await press(noor, 'Save to my copy');
  await noor.getByText('Saved to your copy.').waitFor();
  const lesson = (await copy()).lessons.bell;
  assert.deepEqual(lesson.steps.map(s => s.data), [{ rings: 1 }, { rings: 2 }]);
  assert.deepEqual(lesson.held.body, ['Ring it once more.']);

  // The reader already has the code, so the lesson runs without asking GitHub.
  await noor.goto(server.url + '/lesson.html?lesson=bell&from=copy/bells');
  await noor.frameLocator('iframe').getByRole('button', { name: 'Ring' }).click();
  await noor.locator('.verdict.right').waitFor();

  // The published course says what it uses, and the experience says who uses it.
  await open(noor, 'new');
  await noor.fill('#repo-name', 'bell-course');
  await button(noor, 'Publish course').click();
  await noor.locator('.uses').getByRole('link', { name: 'noor/bell' }).waitFor();
  await look(noor, 'uses');
  await noor.locator('.uses a').click();
  await noor.getByRole('link', { name: 'Bells' }).waitFor();

  // Someone improves it. The owner plays both versions, reads the lines that changed and merges.
  const ada = await visitor('ada', 390);
  await look(ada, 'experiences-phone');
  await open(ada, 'experiences/noor/bell');
  await ada.getByRole('link', { name: 'Edit' }).click();
  await button(ada, 'Run').waitFor();
  await ada.getByLabel('experience.html').fill('<button>Ring louder</button><script>leporo.start(() => { document.querySelector("button").onclick = () => leporo.finish(true) })</script>');
  await frame(ada).getByRole('button', { name: 'Ring louder' }).waitFor();
  await ada.fill('#change', 'Ring louder');
  await look(ada, 'edit-phone');
  await button(ada, 'Open pull request').click();
  await button(ada, 'ada').click();
  await button(ada, 'Open pull request').click();
  await ada.getByRole('heading', { name: 'Ring louder' }).first().waitFor();
  const request = new URL(ada.url()).hash.slice(1);
  assert.equal(request, 'experiences/noor/bell/pulls/1');
  await open(noor, request);
  await noor.locator('.after pre', { hasText: 'Ring louder' }).waitFor();
  assert.equal(await noor.locator('iframe').count(), 0, 'a proposal does not run by itself');
  await noor.locator('.change .after').getByRole('button', { name: 'Run' }).click();
  await noor.frameLocator('.after iframe').getByRole('button', { name: 'Ring louder' }).waitFor();
  await look(noor, 'experience-pull');
  const { head } = await (await fetch(server.url + '/api/repos/noor/bell/pulls/1')).json();
  const version = async (ref = '') => (await fetch(server.url + '/api/repos/noor/bell/experience' + ref)).json();
  assert.equal((await version('?ref=' + head.sha)).accepted, false, 'a commit of a fork is not part of the experience');
  await press(noor, 'Merge pull request');
  const sure = noor.locator('dialog.sure[open]');
  assert(await sure.getByRole('button', { name: 'Merge' }).isDisabled(), 'a double click is not an answer');
  await sure.getByRole('button', { name: 'Cancel' }).click();
  assert.equal((await (await fetch(server.url + '/api/repos/noor/bell/pulls/1')).json()).pull.state, 'open');
  await press(noor, 'Merge pull request');
  await sure.getByRole('button', { name: 'Merge' }).click();
  await noor.locator('.state.merged').waitFor();
  await noor.getByRole('link', { name: 'History' }).click();
  await noor.locator('.history li', { hasText: 'Ring louder' }).first().waitFor();
  const latest = await version();
  assert.match(latest.html, /Ring louder/);
  assert.equal((await version('?ref=' + first)).accepted, true);

  // Courses keep the version they chose until their author moves them.
  await noor.goto(server.url + '/community.html?copy=bells');
  assert.equal((await copy()).courses.bells.dependencies!['noor/bell'], first);
  await button(noor, 'Update').click();
  await button(noor, 'Update').waitFor({ state: 'detached' });
  assert.equal((await copy()).courses.bells.dependencies!['noor/bell'], latest.sha);
  await button(noor, 'Run').click();
  await frame(noor).getByRole('button', { name: 'Ring louder' }).waitFor();

  // A request that points a course at code its owner never accepted says so.
  const pull = await fake.repin('ada', 'noor/bell-course', 'noor/bell', head.sha);
  await open(noor, '@noor/bell-course/bells/pulls/' + pull);
  await noor.getByRole('alert').getByText('This code isn’t part of noor/bell').waitFor();
  await noor.getByRole('heading', { name: 'Other files' }).waitFor();
  await look(noor, 'warning');

  // A link is anybody's text. One that climbs out of its repository opens nothing.
  for (const hash of ['@noor/bell-course%2F..%2F..%2Fada%2Fkitchen-maths/kitchen-maths', '@noor/bell-course/bells/pulls/..%2F..%2F..%2Fbell%2Fpulls%2F1', 'experiences/noor/..']) {
    await open(noor, hash);
    await noor.getByRole('heading', { name: /^(Discover|Experiences)$/ }).waitFor();
  }

  await open(ada, '@noor');
  await ada.getByRole('heading', { name: 'Experiences' }).waitFor();
  await ada.setViewportSize({ width: 320, height: 700 });
  for (const hash of ['experiences', 'experiences/lin/orbit', 'experiences/lin/orbit/topics', 'experiences/noor/bell/history', request, 'new/experience', 'experiences/lin/orbit/edit']) {
    await open(ada, hash);
    await ada.waitForLoadState('networkidle');
    await look(ada, 'small');
  }
  assert.deepEqual(errors, []);
  console.log('Creating, publishing, using, pinning, improving and updating a shared experience passed');
} catch (error) {
  for (const page of browser.contexts().flatMap(context => context.pages())) {
    console.error(page.url() + '\n' + await page.evaluate(() => document.body.innerText.slice(0, 600)).catch(String));
  }
  throw error;
} finally {
  await browser.close();
  await server.close();
  await fake.close();
}
