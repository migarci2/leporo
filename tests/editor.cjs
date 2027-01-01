const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const root = process.argv[2] || pathToFileURL(resolve(__dirname, '..') + '/').href;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ offline: root.startsWith('file:'), viewport: { width: 320, height: 720 } });
    page.setDefaultTimeout(7500);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    const editor = page.locator('.course-editor');
    const title = editor.getByLabel('Course title');
    const save = () => editor.locator('[type=submit]').click();
    const open = async query => {
      await page.goto(root + 'app.html?' + query);
      await title.waitFor();
    };
    const copy = () => page.evaluate(() => LeporoCourses.readCopy('course'));
    await open('new');
    await title.fill('  ');
    await save();
    assert.match(await editor.getByRole('alert').innerText(), /title/);
    await title.fill('数学入門');
    await save();
    assert.match(await editor.getByRole('alert').innerText(), /unit/);
    await editor.getByLabel(/Description/).fill('My first syllabus');
    await editor.getByRole('button', { name: 'Add Equal parts of a whole' }).click();
    await editor.getByRole('button', { name: 'Add Slices and boundaries' }).click();
    await editor.getByRole('button', { name: 'Move Slices and boundaries up' }).press('Enter');
    await editor.locator('#add-recipes').click();
    await editor.locator('#remove-recipes').click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    await save();
    await page.waitForURL('**/app.html?copy=course');
    const first = await copy();
    assert.equal(first.courses.course.title, '数学入門');
    assert.deepEqual(first.courses.course.units, ['slicing', 'equal-parts']);
    assert.deepEqual(Object.keys(first.lessons), ['list-slices', 'splitting-lists', 'fractions']);
    await open('new');
    await title.fill('数学入門');
    await editor.locator('#add-slicing').click();
    await save();
    await page.waitForURL('**/app.html?copy=course-2');
    assert.deepEqual(await page.evaluate(() => LeporoCourses.readCopy('course-2').courses['course-2'].units),
      ['equal-parts', 'slicing']);
    assert.deepEqual(await copy(), first);

    await page.setViewportSize({ width: 1280, height: 900 });
    const edit = 'copy=course&edit';
    const revise = () => page.evaluate(() => {
      const previous = LeporoCourses.readCopy('course'), next = structuredClone(previous);
      next.lessons.fractions.steps[2].body[0] += ' Revised.';
      LeporoCourses.saveCopy(next, previous);
      return next;
    });
    const revised = await revise();
    await open(edit);
    assert.equal(await editor.getByLabel(/Description/).inputValue(), 'My first syllabus');
    await title.fill('A new name');
    await editor.locator('#down-slicing').click();
    await save();
    await page.waitForURL('**/app.html?copy=course');
    revised.courses.course.title = 'A new name';
    revised.courses.course.units.reverse();
    assert.deepEqual(await copy(), revised);

    await open(edit);
    assert.equal(await editor.locator('#remove-equal-parts').count(), 0);
    await editor.locator('#add-recipes').click();
    await editor.locator('#remove-recipes').click();
    await editor.locator('#add-vector-projection').click();
    await save();
    await page.waitForURL('**/app.html?copy=course');
    const extended = await copy();
    assert.deepEqual(extended.courses.course.units, ['equal-parts', 'slicing', 'vector-projection']);
    assert.deepEqual(extended.lessons.fractions, revised.lessons.fractions);
    assert(extended.lessons.projection);

    await open(edit);
    await title.fill('A conflicting edit');
    const newer = await revise();
    await save();
    await editor.getByRole('alert').waitFor();
    assert.equal(await title.inputValue(), 'A conflicting edit');
    assert.deepEqual(await copy(), newer);
    assert.deepEqual(errors, []);
    console.log('Course creation, unique IDs, keyboard ordering, extension, renaming and conflict protection passed');
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
