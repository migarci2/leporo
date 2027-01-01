/* Course packs are data. Built-in experiences interpret them, or a shared one in a closed frame. */
import { fields, list, media, record, text } from './experiences/schema.js';
import { standard } from './experiences/standard.js';
import { code } from './experiences/code.js';
import { trajectory } from './experiences/trajectory.js';
import { video } from './experiences/video.js';
import { dictation, external, manifest, needs, repository, revision, teach } from './experiences/external.js';
export { download, keep, kept, maxPage, needs, pages, play, repository } from './experiences/external.js';
export { abilities, ask } from './experiences/tutor.js';
export { videoPlayer } from './experiences/video.js';
export { languages } from './experiences/code.js';

const builtin = new Map([standard, code, trajectory, video, teach, dictation].map(plugin => [plugin.id, plugin]));
const mixed = {id: 'mixed', name: 'Mixed lesson'};
const find = id => builtin.get(id) ?? (typeof id === 'string' && repository.test(id) ? external(id) : undefined);
export function experience({experience: id = 'standard'}, step) {
  if (id === mixed.id) return step ? find(step.experience) : mixed;
  return find(id);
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

const lessonFields = ['stamp', 'title', 'summary', 'requires', 'experience', 'steps', 'held', 'reviews'];
function validMix(item) {
  const {steps, held, reviews = []} = item;
  if (!fields(item, [...lessonFields, 'languages']) || steps.length > 24) return false;
  const outputs = new Map(), kinds = new Set();
  let practice = false;
  for (const [i, step] of [...steps, held, ...reviews].entries()) {
    const {experience: kind, id, from, ...data} = step;
    const plugin = find(kind);
    if (!plugin?.validStep(data)) return false;
    kinds.add(kind);
    if (i < steps.length) {
      if (from !== undefined) {
        const source = outputs.get(from);
        if (!source || (plugin.accepts && !plugin.accepts(source))) return false;
      }
      if (id !== undefined) {
        if (!slug(id) || outputs.has(id) || !plugin.output) return false;
        outputs.set(id, step);
      }
      if (plugin.graded(step)) practice = true;
    } else if (id !== undefined || from !== undefined || !plugin.graded(step)) return false;
  }
  return practice && kinds.size > 1 && (kinds.has(code.id) ? code.validLanguages(item.languages) : item.languages === undefined);
}

export function lesson(item) {
  if (!entry(item) || !list(item.steps, validStep) || !validStep(item.held) ||
      (item.requires !== undefined && !refs(item.requires)) ||
      (item.reviews !== undefined && (!list(item.reviews, validStep) || item.reviews.length > 8))) return false;
  const plugin = experience(item);
  if (plugin === mixed) {
    if (!validMix(item)) return false;
  } else if (!plugin?.validate || !fields(item, [...lessonFields, ...plugin.fields]) || !plugin.validate(item)) return false;
  const prompt = plugin.prompt ?? (step => JSON.stringify(plugin === standard ? [step.body, step.table] : step.body));
  const seen = new Set(item.steps.map(prompt));
  for (const step of [item.held, ...(item.reviews || [])]) {
    const key = prompt(step);
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

export function assessment(lesson, variant = 0) {
  return variant === 0 ? lesson.held : lesson.reviews?.[variant - 1];
}

// Keep a missed task for the retry. Rotate only after it has been solved.
export function nextVariant(lesson, saved) {
  const index = saved.variant ?? 0, step = assessment(lesson, index);
  return experience(lesson, step).correct(step, saved.answers[0]) ? (index + 1) % (1 + (lesson.reviews?.length ?? 0)) : index;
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
export function prerequisiteOrder(lessons) {
  const pending = new Map(), children = new Map(), ready = [];
  for (const [id, {requires = []}] of Object.entries(lessons)) {
    pending.set(id, requires.length);
    if (!requires.length) ready.push(id);
    for (const previous of requires) {
      if (!Object.hasOwn(lessons, previous)) throw new Error('Include ' + previous + ' as a prerequisite of ' + id + '.');
      if (!children.has(previous)) children.set(previous, []);
      children.get(previous).push(id);
    }
  }
  for (const id of ready) for (const next of children.get(id) || []) {
    const n = pending.get(next) - 1;
    pending.set(next, n);
    if (!n) ready.push(next);
  }
  if (ready.length !== pending.size) throw new Error('These prerequisites form a loop.');
  return ready;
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
  prerequisiteOrder(lessons);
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

// Keep the first attempt readable. Correct only its misses, then rotate short drills
// through standalone practice problems without consuming a scheduled assessment.
export function practiceSteps(item, saved) {
  if (saved.check && saved.drill?.replay === true) return item.steps;
  const candidates = item.steps.filter((step, i) => experience(item, step).graded(step) &&
    (saved.check ? !step.from : !experience(item, step).correct(step, saved.answers[i]) && saved.fixed?.[i] === undefined));
  if (!saved.check) return candidates;
  const first = Math.max(0, candidates.indexOf(item.steps[saved.weak]));
  return [candidates[(first + (saved.drills || 0)) % candidates.length]];
}

function validSession(item, seq, s) {
  if (!record(s) || typeof s.open !== 'boolean' || !record(s.answers) ||
      !Number.isInteger(s.at) || s.at < 0 || s.at > seq.length) return false;
  const current = seq[s.at], plugin = current && experience(item, current);
  return seq.every((step, i) => {
    const owner = experience(item, step);
    return owner.graded(step) && (i < s.at || i === s.at && s.open)
      ? owner.validAnswer(step, s.answers[i], item) : s.answers[i] === undefined;
  }) && (s.choice === null || (plugin && !s.open && plugin.validDraft?.(current, s.choice, item)))
    && (!s.open || plugin?.canOpen(current));
}

export function progress(item, id, copy, raw = localStorage.getItem(progressKey(id, copy))) {
  const s = JSON.parse(raw);
  if (!record(s) || typeof s.check !== 'boolean') return null;
  if (s.variant !== undefined && (!s.check || !Number.isInteger(s.variant) || !assessment(item, s.variant))) return null;
  const seq = s.check ? [assessment(item, s.variant)] : item.steps;
  if (!validSession(item, seq, s)) return null;
  if (!record(s.defaults)) delete s.defaults;
  if (!record(s.playback)) delete s.playback;
  if (!Number.isFinite(s.updatedAt)) delete s.updatedAt;
  if (!Number.isFinite(s.attemptedAt)) delete s.attemptedAt;
  if (!Number.isInteger(s.intervalDays) || s.intervalDays < 1 || s.intervalDays > 365) delete s.intervalDays;
  if (!Number.isFinite(s.reviewAt) || s.reviewAt <= 0) delete s.reviewAt;
  if (!s.check || s.review !== true) delete s.review;
  for (const key of ['passes', 'streak', 'drills']) {
    if (!s.check || !Number.isSafeInteger(s[key]) || s[key] < 0 || s[key] > 1_000_000) delete s[key];
  }
  if (s.streak > (s.passes || 0)) delete s.streak;
  const index = i => Number.isInteger(i) && i >= 0 && i < item.steps.length;
  if (!index(s.weak)) delete s.weak;
  if (s.fixed !== undefined && (s.check || s.at !== seq.length || !record(s.fixed) ||
      !Object.entries(s.fixed).every(([i, answer]) => {
        if (!index(Number(i)) || String(Number(i)) !== i) return false;
        const step = seq[i], owner = experience(item, step);
        return owner.graded(step) && owner.validAnswer(step, answer, item) && owner.correct(step, answer);
      }))) delete s.fixed;
  if (s.drill !== undefined) {
    const steps = s.check || s.at === seq.length ? practiceSteps(item, s) : [];
    if (s.drill?.check !== false || typeof s.drill.replay !== 'boolean' || (s.drill.replay && !s.check) ||
        !validSession(item, steps, s.drill) || s.drill.at === steps.length) delete s.drill;
  }
  return s;
}

const hasStreak = s => s?.streak >= 3;
export function points(s) {
  return 10 * (s?.passes || 0) + (hasStreak(s) ? 5 : 0);
}

export function studyStatus(lessons, copy) {
  const status = new Map();
  for (const id of prerequisiteOrder(lessons)) {
    const item = lessons[id];
    let saved = null;
    try { saved = progress(item, id, copy); } catch { /* Storage is optional. */ }
    const step = assessment(item, saved?.variant);
    const passed = !!saved?.check && saved.at === 1 && experience(item, step).correct(step, saved.answers[0]);
    const missing = (item.requires || []).filter(key => !status.get(key).mastered);
    const mastered = passed && !missing.length;
    status.set(id, { saved, passed, missing, mastered, fluent: mastered && hasStreak(saved) });
  }
  return status;
}
