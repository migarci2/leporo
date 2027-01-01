/* Three people change one course from the browser. Pass a folder to save a picture of each page. */
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import { startServer } from '../cloud/serve.ts';
import { startFakeGitHub } from './fake-github.ts';

const pictures = process.argv[2];
const fake = await startFakeGitHub({ seed: true });
const server = await startServer({ port: 0, env: fake.env });
const browser = await chromium.launch({ channel: 'chrome' });
const errors: string[] = [];

async function visitor(login?: string, width = 1280) {
  const context = await browser.newContext({ viewport: { width, height: 860 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(server.url + '/community.html');
  await page.locator('.card').first().waitFor();
  if (login) {
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('button', { name: login }).click();
    await page.getByLabel('Account ' + login).waitFor();
  }
  return page;
}
async function look(page: Page, name: string) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert(extra <= 0, name + ' overflows by ' + extra + 'px');
  if (pictures) await page.screenshot({ path: pictures + '/' + name + '.png', fullPage: true });
}
const open = (page: Page, hash: string) => page.goto(server.url + '/community.html#' + hash);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const confirm = async (page: Page, name: string) => {
  await page.getByRole('button', { name, exact: true }).click();
  await page.locator('dialog.sure[open]').getByRole('button', { name: name.split(' ')[0], exact: true }).click();
};
const course = 'courses/linear-regression';

try {
  const guest = await visitor();
  assert.equal(await guest.locator('.card').count(), 7);
  await guest.locator('.feed li').first().waitFor();
  await look(guest, 'discover');

  // A guest edits first and signs in only to send it. The draft survives the trip to GitHub, which asks for writing once.
  await open(guest, course + '/projection');
  await button(guest, 'Edit exercise').click();
  await guest.fill('#question', 'Where does the normal from the point meet the line?');
  await button(guest, 'Try it').click();
  await look(guest, 'propose');
  await button(guest, 'Sign in with GitHub to propose it').click();
  await button(guest, 'noor').click();
  const noor = guest;
  await noor.locator('#editor').waitFor();
  assert.match(await noor.locator('#question').inputValue(), /normal from the point/);
  await button(noor, 'Try it').click();
  await noor.fill('#pull-title', 'Name the normal');
  await noor.fill('#pull-body', 'The picture already shows it.');
  await button(noor, 'Open pull request').click();
  await noor.getByRole('heading', { name: 'Name the normal' }).waitFor();
  const pull = new URL(noor.url()).hash.slice(1);
  assert.match(pull, /^courses\/linear-regression\/pulls\/\d+$/);
  assert.equal(await noor.locator('.change').count(), 1);
  assert.match(await noor.locator('.versions .after mark').allInnerTexts().then(t => t.join(' ')), /normal/);
  assert.equal(await button(noor, 'Approve').count(), 0, 'nobody reviews their own change');
  assert.equal(await button(noor, /Merge/).count(), 0);

  // Courses in one repository share its requests, so the wrong course points at the right one.
  await open(noor, 'courses/python-lists/pulls/' + pull.split('/').at(-1));
  await noor.locator('.changes').getByRole('link', { name: 'Linear regression' }).click();
  await noor.locator('.change').waitFor();
  assert.equal(new URL(noor.url()).hash, '#' + pull);

  // Someone else plays both versions, comments and approves.
  const ada = await visitor('ada', 390);
  await look(ada, 'discover-phone');
  await open(ada, course);
  await ada.getByRole('button', { name: /^.?Star/ }).waitFor();
  await look(ada, 'course-phone');
  await open(ada, pull);
  await ada.locator('.versions .after .choices button').first().click();
  await ada.locator('.versions .after .verdict').waitFor();
  assert.equal(await ada.locator('.versions .verdict').count(), 1, 'each version keeps its own answer');
  await ada.fill('#reply', 'Much clearer. <b>Thanks</b>');
  await confirm(ada, 'Approve');
  await ada.waitForURL(/login\/oauth/);
  await button(ada, 'ada').click();
  await ada.locator('#reply').waitFor();
  assert.equal(await ada.locator('#reply').inputValue(), 'Much clearer. <b>Thanks</b>', 'the comment waits while GitHub asks');
  await confirm(ada, 'Approve');
  await ada.locator('.conversation .approved').waitFor();
  assert.equal(await ada.locator('.conversation .prose b').count(), 0);
  assert(await ada.getByText('<b>Thanks</b>').isVisible());
  await look(ada, 'pull-phone');
  await ada.setViewportSize({ width: 320, height: 700 });
  for (const hash of ['', course, course + '/projection', pull, course + '/topics', course + '/history', 'new', '@ada']) {
    await open(ada, hash);
    await ada.waitForLoadState('networkidle');
    await look(ada, 'small');
  }
  await ada.setViewportSize({ width: 390, height: 860 });

  // The owner merges it and the course changes for everyone.
  const owner = await visitor('migarci2');
  await open(owner, pull);
  await owner.locator('.conversation .approved').waitFor();
  await look(owner, 'pull');
  await confirm(owner, 'Merge pull request');
  await button(owner, 'migarci2').click();
  await confirm(owner, 'Merge pull request');
  await owner.locator('.state.merged').waitFor();
  assert.equal(await owner.locator('.change').count(), 1, 'a merged change stays visible');
  await owner.getByRole('link', { name: 'History' }).click();
  await owner.locator('.history li', { hasText: 'Name the normal' }).waitFor();
  await look(owner, 'history');
  await owner.getByRole('link', { name: 'Course', exact: true }).click();
  await owner.getByText('Where does the normal from the point meet the line?').waitFor();
  await owner.locator('.box .trail a', { hasText: 'Name the normal' }).waitFor();
  await look(owner, 'course');
  await owner.locator('.box .trail a').first().click();
  await owner.locator('.reading .trail [aria-current]').waitFor();
  await look(owner, 'lesson');

  // Stars follow a course, forks open as their own course and both survive a reload.
  await open(ada, course);
  await button(ada, /^Starred/).click();
  await button(ada, /^Star \d/).click();
  await button(ada, /^Starred/).waitFor();
  await ada.reload();
  await button(ada, /Starred/).waitFor();
  await open(ada, '');
  await button(ada, 'Starred').click();
  await ada.locator('.feed li').first().waitFor();
  await open(ada, course);
  await button(ada, /^Fork/).click();
  await ada.getByText('forked from migarci2/leporo').waitFor();
  assert.match(new URL(ada.url()).hash, /^#@ada\/leporo\/linear-regression$/);

  // Discussions
  await open(ada, course);
  await ada.getByRole('link', { name: 'Discussions' }).click();
  await ada.locator('.list .item').first().waitFor();
  await look(ada, 'topics-phone');
  await owner.getByRole('link', { name: 'Pull requests' }).click();
  await owner.locator('.list .item').first().waitFor();
  await look(owner, 'pulls');
  await ada.getByRole('link', { name: 'New discussion' }).click();
  await ada.fill('#topic-title', 'A lesson on residuals?');
  await ada.fill('#topic-body', 'It would fit after least squares.');
  await button(ada, 'Start discussion').click();
  await ada.getByRole('heading', { name: 'A lesson on residuals?' }).waitFor();
  await open(noor, new URL(ada.url()).hash.slice(1));
  await noor.fill('#reply', 'I can write it.');
  await button(noor, 'Comment').click();
  await noor.locator('.conversation').getByText('I can write it.').waitFor();
  await look(noor, 'topic');

  // A new course becomes a repository of its own.
  await open(noor, 'new');
  const file = await noor.evaluate(() => JSON.stringify(LeporoCourses.pack(LEPORO_LIBRARY, 'python-lists')));
  await noor.setInputFiles('#file', { name: 'lists.leporo.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await noor.fill('#repo-name', 'lists-by-noor');
  await look(noor, 'new');
  await button(noor, 'Publish course').click();
  await noor.locator('#entry-title', { hasText: 'Working with lists in Python' }).waitFor();
  assert.match(new URL(noor.url()).hash, /^#@noor\/lists-by-noor\/python-lists$/);
  await open(noor, '@noor');
  await noor.locator('.card').first().waitFor();
  assert.equal(await noor.locator('.item', { hasText: 'Name the normal' }).getAttribute('href'), '#' + pull);
  await look(noor, 'person');

  // The app knows the same account.
  await noor.goto(server.url + '/app.html');
  await noor.getByLabel('Account noor').waitFor();
  await look(noor, 'app');

  // A server without an OAuth app reads everything and says why it cannot write.
  const { GITHUB_API, GITHUB_WEB, GITHUB_RAW } = fake.env;
  const mirror = await startServer({ port: 0, env: { GITHUB_API, GITHUB_WEB, GITHUB_RAW } });
  const reader = await (await browser.newContext()).newPage();
  await reader.goto(mirror.url + '/community.html#' + course);
  await button(reader, /^Star/).click();
  await reader.getByRole('alert').getByText('read-only').waitFor();
  assert.equal(await button(reader, 'Sign in').count(), 0);
  await mirror.close();

  // Nothing readable by scripts holds the account.
  assert.equal(await noor.evaluate(() => document.cookie), '');
  await noor.locator('.account summary').click();
  await button(noor, 'Sign out').click();
  await button(noor, 'Sign in').waitFor();
  assert.deepEqual(errors, []);
  console.log('Accounts, proposals, reviews, merges, stars, forks, discussions and publishing passed');
} finally {
  await browser.close();
  await server.close();
  await fake.close();
}
