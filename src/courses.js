/* Course packs are data. Built-in experiences interpret them, or a shared one in a closed frame. */
import { fields, list, media, record, text } from './experiences/schema.js';
import { standard } from './experiences/standard.js';
import { code } from './experiences/code.js';
import { external, manifest, needs, repository, revision } from './experiences/external.js';
export { download, keep, kept, maxPage, needs, play, repository } from './experiences/external.js';
export { languages } from './experiences/code.js';

export const experiences = new Map([standard, code].map(plugin => [plugin.id, plugin]));
export function experience({experience: id = 'standard'}) {
  return experiences.get(id) ?? (typeof id === 'string' && repository.test(id) ? external(id) : undefined);
}

const format = 'leporo-course/1';
export const slug = value => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 120;
const refs = ids => list(ids, slug) && new Set(ids).size === ids.length;
const entry = item => record(item) && text(item.title) && (item.stamp === undefined ||
  ['code', 'mathematics', 'languages', 'hares'].includes(item.stamp)) && (item.summary === undefined || text(item.summary));

function validStep(step) {
  return record(step) && list(step.body, text)
    && (step.media === undefined || (list(step.media, media) && step.media.length <= 8));
}

export function lesson(item) {
  const plugin = record(item) && experience(item);
  return !!plugin && entry(item) && fields(item, ['stamp', 'title', 'summary', 'experience', 'steps', 'held', ...plugin.fields])
    && list(item.steps, validStep) && validStep(item.held) && plugin.validate(item);
}

/** What experience.json must contain. `repo` is the repository it comes from. */
export function shared(item, repo) {
  if (!manifest(item)) return false;
  const { format, ...rest } = item;
  return lesson({ ...rest, experience: repo });
}

function ensure(ok) {
  if (!ok) throw new Error('This course is incomplete or has an invalid format.');
}
export function pack(library, id) {
  ensure(slug(id) && record(library?.courses) && record(library.units) && record(library.lessons));
  const course = library.courses[id];
  ensure(entry(course) && fields(course, ['title','summary','stamp','units','dependencies']) && refs(course.units));
  const units = {}, lessons = {};
  for (const key of course.units) {
    const unit = library.units[key];
    ensure(entry(unit) && fields(unit, ['title','summary','stamp','lessons']) && refs(unit.lessons));
    units[key] = unit;
    for (const name of unit.lessons) {
      const item = library.lessons[name];
      ensure(name !== 'catalog' && lesson(item));
      lessons[name] = item;
    }
  }
  // Each shared experience is pinned to one commit. An entry that no lesson uses is a mistake.
  const used = needs(Object.values(lessons)), pins = course.dependencies ?? {};
  ensure(record(pins) && Object.keys(pins).length === used.length && (used.length > 0 || course.dependencies === undefined)
    && used.every(repo => Object.hasOwn(pins, repo) && typeof pins[repo] === 'string' && revision.test(pins[repo])));
  return { format, course: id, courses: { [id]: course }, units, lessons };
}
export function parse(raw, expected) {
  if (typeof raw !== 'string') throw new Error('This copy is not saved in this browser.');
  if (new TextEncoder().encode(raw).length > 2_000_000) throw new Error('This course exceeds the 2 MB import limit.');
  const data = JSON.parse(raw);
  ensure(fields(data, ['format','course','courses','units','lessons']) && data.format === format && (!expected || expected === data.course));
  return pack(data, data.course);
}
export function key(id) {
  ensure(slug(id));
  return 'leporo.course.' + id + '.v1';
}
export const readCopy = id => parse(localStorage.getItem(key(id)), id);
export function saveCopy(data, previous = null) {
  const name = key(data.course);
  const current = localStorage.getItem(name);
  if (current !== (previous && JSON.stringify(previous))) {
    throw new Error('A different copy is already saved. Reopen it before making changes.');
  }
  const clean = parse(JSON.stringify(data), data.course);
  localStorage.setItem(name, JSON.stringify(clean));
}
export function progressKey(id, copy) {
  ensure(slug(id) && (!copy || slug(copy)));
  return 'leporo.' + (copy ? 'copy.' + copy + '.' : '') + id + '.preview.v1';
}
export function progress(item, id, copy) {
  const s = JSON.parse(localStorage.getItem(progressKey(id, copy)));
  if (!record(s) || typeof s.check !== 'boolean' || typeof s.open !== 'boolean' || !record(s.answers)) return null;
  const seq = s.check ? [item.held] : item.steps;
  if (!Number.isInteger(s.at) || s.at < 0 || s.at > seq.length) return null;
  const plugin = experience(item), current = seq[s.at];
  const valid = seq.every((step, i) => !plugin.graded(step) ||
    (i < s.at || i === s.at && s.open ? plugin.validAnswer(step, s.answers[i], item) : s.answers[i] === undefined))
    && (s.choice === null || (current && plugin.validDraft(current, s.choice, item)))
    && (!s.open || (current && plugin.canOpen(current)));
  if (!valid) return null;
  if (!Number.isFinite(s.updatedAt)) delete s.updatedAt;
  if (!Number.isInteger(s.intervalDays) || s.intervalDays < 1 || s.intervalDays > 30) delete s.intervalDays;
  if (!Number.isFinite(s.reviewAt) || s.reviewAt <= 0) delete s.reviewAt;
  return s;
}
