/* A course copy contains data only. Keep the same format in the app, reader and CLI. */
const LeporoCourses = (() => {
  const format = 'leporo-course/1';
  const slug = value => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 120;
  const text = value => typeof value === 'string' && value.trim().length > 0 && !/[\0\ud800-\udfff]/u.test(value);
  const record = value => value && typeof value === 'object' && !Array.isArray(value);
  const list = (items, valid) => Array.isArray(items) && items.length > 0 && items.every(valid);
  const refs = ids => list(ids, slug) && new Set(ids).size === ids.length;
  const fields = (item, allowed) => record(item) && Object.keys(item).every(k => allowed.includes(k));
  const entry = item => record(item) && text(item.title) && (item.stamp === undefined ||
      ['code', 'mathematics', 'languages', 'hares'].includes(item.stamp))
    && (item.summary === undefined || text(item.summary));
  const common = ['type','body','table','method'];
  const stepFields = {
    text: [...common,'title'], example: [...common,'title','solution'],
    question: [...common,'options','answer','solution']
  };
  const validStep = (step, type) => fields(step, stepFields[type])
    && step.type === type && list(step.body, text)
    && (step.table === undefined || list(step.table, row => list(row, text) && row.length === step.table[0].length))
    && (step.method === undefined || list(step.method, text))
    && (type === 'text' || list(step.solution, text))
    && (type === 'question' ? list(step.options, text) && step.options.length === 4
      && new Set(step.options.map(option => option.trim())).size === 4
      && Number.isInteger(step.answer) && step.answer >= 0 && step.answer < 4 : text(step.title));
  const types = ['text', 'example', 'question', 'question'];
  function lesson(item) {
    return entry(item) && fields(item, ['stamp','title','summary','steps','held']) && Array.isArray(item.steps) && item.steps.length === 12
      && item.steps.every((step, i) => validStep(step, types[i % 4]))
      && list(item.steps[0].method, text) && validStep(item.held, 'question')
      && item.steps.every(s => s.type !== 'question' || JSON.stringify([s.body,s.table]) !== JSON.stringify([item.held.body,item.held.table]));
  }
  function ensure(ok) {
    if (!ok) throw new Error('This course is incomplete or has an invalid format.');
  }
  function pack(library, id) {
    ensure(slug(id) && record(library?.courses) && record(library.units) && record(library.lessons));
    const course = library.courses[id];
    ensure(entry(course) && fields(course, ['title','summary','stamp','units']) && refs(course.units));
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
    return { format, course: id, courses: { [id]: course }, units, lessons };
  }
  function parse(raw, expected) {
    if (typeof raw !== 'string') throw new Error('This copy is not saved in this browser.');
    if (new TextEncoder().encode(raw).length > 2_000_000) throw new Error('This course exceeds the 2 MB import limit.');
    const data = JSON.parse(raw);
    ensure(fields(data, ['format','course','courses','units','lessons']) && data.format === format && (!expected || expected === data.course));
    return pack(data, data.course);
  }
  function key(id) {
    ensure(slug(id));
    return 'leporo.course.' + id + '.v1';
  }
  const readCopy = id => parse(localStorage.getItem(key(id)), id);
  function saveCopy(data, previous = null) {
    const name = key(data.course);
    const current = localStorage.getItem(name);
    if (current !== (previous && JSON.stringify(previous))) {
      throw new Error('A different copy is already saved. Reopen it before making changes.');
    }
    const clean = parse(JSON.stringify(data), data.course);
    localStorage.setItem(name, JSON.stringify(clean));
  }
  function progressKey(id, copy) {
    ensure(slug(id) && (!copy || slug(copy)));
    return 'leporo.' + (copy ? 'copy.' + copy + '.' : '') + id + '.preview.v1';
  }
  function progress(item, id, copy) {
    const s = JSON.parse(localStorage.getItem(progressKey(id, copy)));
    if (!record(s) || typeof s.check !== 'boolean' || typeof s.open !== 'boolean' || !record(s.answers)) return null;
    const seq = s.check ? [item.held] : item.steps;
    if (!Number.isInteger(s.at) || s.at < 0 || s.at > seq.length) return null;
    const present = (v, step) => Number.isInteger(v) && v >= 0 && v < step?.options?.length;
    const valid = seq.every((st, i) => st.type !== 'question' ||
      (i < s.at || i === s.at && s.open ? present(s.answers[i], st) : s.answers[i] === undefined))
      && (s.choice === null || present(s.choice, seq[s.at]))
      && (!s.open || ['question', 'example'].includes(seq[s.at]?.type));
    if (!valid) return null;
    if (!Number.isFinite(s.updatedAt)) delete s.updatedAt;
    if (!Number.isInteger(s.intervalDays) || s.intervalDays < 1 || s.intervalDays > 30) delete s.intervalDays;
    if (!Number.isFinite(s.reviewAt) || s.reviewAt <= 0 || s.reviewAt > 8.64e15) delete s.reviewAt;
    return s;
  }
  return { slug, pack, parse, key, readCopy, saveCopy, progressKey, progress };
})();
