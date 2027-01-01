import { Icon } from '../Icon';
import { useState } from 'preact/hooks';
import { freeId, languageNames, type Copy } from './model';

const newId = (title: string) => freeId(title, id => id in LEPORO_LIBRARY.courses || localStorage.getItem(LeporoCourses.key(id)) !== null);

/** The pins that these units need. A course keeps its own version when another one pins a different commit. */
function pinned(units: string[], source: Pick<Copy, 'units' | 'lessons'>, own: Record<string, string> = {}) {
  const needs = LeporoCourses.needs(units.flatMap(unit => source.units[unit].lessons.map(key => source.lessons[key])));
  const known = Object.assign({}, ...Object.values(LEPORO_LIBRARY.courses).map(course => course.dependencies), own);
  return needs.length ? Object.fromEntries(needs.map(repo => [repo, known[repo]])) : undefined;
}

export function CourseEditor({ data }: { data?: Copy }) {
  // Keep the version we opened even if another tab updates this course.
  const [original] = useState(data);
  const source = {
    units: { ...LEPORO_LIBRARY.units, ...original?.units },
    lessons: { ...LEPORO_LIBRARY.lessons, ...original?.lessons }
  };
  const course = original?.courses[original.course];
  const [title, setTitle] = useState(course?.title || '');
  const [summary, setSummary] = useState(course?.summary || '');
  const [units, setUnits] = useState(course?.units || []);
  const [error, setError] = useState('');
  // An imported lesson may have the same ID as unrelated catalog content.
  const available = Object.keys(LEPORO_LIBRARY.units).filter(id => !units.includes(id) &&
    !source.units[id].lessons.some(key => original && Object.hasOwn(original.lessons, key)));

  function update(order: string[], id: string, action: string) {
    setError('');
    setUnits(order);
    requestAnimationFrame(() => document.getElementById(action + '-' + id)?.focus());
  }
  function move(i: number, by: number) {
    const order = units.slice(), to = i + by;
    [order[i], order[to]] = [order[to], order[i]];
    update(order, units[i], to === 0 || (by > 0 && to < order.length - 1) ? 'down' : 'up');
  }
  function save() {
    if (!title.trim()) return setError('Enter a course title.');
    if (!units.length) return setError('Add at least one unit.');
    try {
      const id = original?.course || newId(title);
      const entry = { ...course, title: title.trim(), units, summary: summary.trim() || undefined,
        dependencies: pinned(units, source, course?.dependencies) };
      const next = LeporoCourses.pack({ ...source, courses: { [id]: entry } }, id);
      LeporoCourses.saveCopy(next, original);
      location.assign('app.html?copy=' + id);
    } catch (err) {
      setError(err instanceof Error && err.constructor === Error ? err.message :
        'Could not save your course. Check your browser storage and try again.');
    }
  }
  function label(id: string) {
    const unit = source.units[id], count = unit.lessons.length;
    const languages = new Set(unit.lessons.map(key => languageNames(source.lessons[key])).filter(Boolean));
    return <span class="unit-label">{unit.title}<small>{count} {count === 1 ? 'lesson' : 'lessons'}
      {languages.size > 0 && ' · ' + [...languages].join(', ')}</small></span>;
  }
  return <form class="course-editor" onSubmit={event => { event.preventDefault(); save(); }}>
    <h1>{original ? 'Edit course' : 'New course'}</h1>
    <label>Course title
      <input required value={title} onInput={event => setTitle(event.currentTarget.value)} />
    </label>
    <label>Description <small>(optional)</small>
      <textarea rows={2} value={summary} onInput={event => setSummary(event.currentTarget.value)} />
    </label>
    <h2>Course outline</h2>
    <p>{original ? 'Add or reorder units. Saved units keep your edits and progress.' :
      'Add units from the catalog in the order you want to study them.'}</p>
    {!!units.length && <ol>
      {units.map((id, i) => <li key={id}>
        <span class="ordinal" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
        {label(id)}
        <button type="button" id={'up-' + id} aria-label={'Move ' + source.units[id].title + ' up'}
          disabled={!i} onClick={() => move(i, -1)}><Icon name="up" /></button>
        <button type="button" id={'down-' + id} aria-label={'Move ' + source.units[id].title + ' down'}
          disabled={i === units.length - 1} onClick={() => move(i, 1)}><Icon name="down" /></button>
        {!course?.units.includes(id) && <button type="button" id={'remove-' + id} aria-label={'Remove ' + source.units[id].title}
          onClick={() => update(units.filter(key => key !== id), id, 'add')}><Icon name="close" /></button>}
      </li>)}
    </ol>}
    {available.map(id => <button key={id} type="button" id={'add-' + id} class="add-unit"
      aria-label={'Add ' + source.units[id].title} onClick={() => update([...units, id], id, 'remove')}>
      <Icon name="plus" />{label(id)}
    </button>)}
    {error && <p class="problem" role="alert">{error}</p>}
    <div class="editor-actions">
      <button class="button primary" type="submit">{original ? 'Save changes' : 'Create course'}</button>
      <a href={original ? 'app.html?copy=' + original.course : 'app.html?courses'}>Cancel</a>
    </div>
  </form>;
}
