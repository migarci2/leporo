import type { Course } from './model';
import { toggle, type Plan } from './plan';
import { Icon, nameOf, type Update } from './Workspace';
import { CourseStart } from './Study';

interface Props { plan: Plan; update: Update }

function Stamp({ course }: { course: Course }) {
  const name = course.entry.stamp;
  return <img class="stamp" src={name ? 'brand/art/' + name + '.svg' : 'brand/hare.svg'} alt="" width="39" height="48" />;
}

function Archive({ course, plan, update }: Props & { course: Course }) {
  const archived = plan.archived.includes(course.key), label = archived ? 'Restore' : 'Archive';
  return <button class="archive" title={label + ' course'} aria-label={label + ' ' + nameOf(course)}
    onClick={() => update({ archived: toggle(plan.archived, course.key), paused: plan.paused.filter(k => k !== course.key) })}>
    <Icon name={archived ? 'reviews' : 'archive'} /> <span>{label}</span>
  </button>;
}

export function Courses({ courses, plan, update }: Props & { courses: Course[] }) {
  const archived = courses.filter(c => plan.archived.includes(c.key));
  const active = courses.filter(c => !plan.archived.includes(c.key));
  const row = (course: Course) => {
    const { entry, local, next, passed, lessons } = course;
    return <li class="course-row" key={course.key}>
      <a class="row" href={course.href}>
        <Stamp course={course} />
        <span>
          <strong>{entry.title}</strong>
          <small>{local && 'My copy · '}{passed}/{lessons.length} checks passed · {next.mode === 'learn' ? 'Next' : next.label} · {next.title}</small>
        </span>
      </a>
      <Archive course={course} plan={plan} update={update} />
    </li>;
  };
  return <>
    <div class="page-title"><h1>Courses</h1>
      <div class="button-row"><a href="app.html?add" class="button">Import</a><a href="app.html?new" class="button primary">+ New course</a></div>
    </div>
    <p class="intro">Open a course to study, edit its outline or download a copy.</p>
    {active.length ? <ul class="shelf">{active.map(row)}</ul> : <p class="empty">No active courses. Create one or restore a course below.</p>}
    {!!archived.length && <section>
      <h2 class="section-title">Archived</h2>
      <p class="hint">These courses stay out of your plan. Your progress and edits are saved.</p>
      <ul class="shelf">{archived.map(row)}</ul>
    </section>}
    <a class="text-link" href="community.html">Explore Community →</a>
  </>;
}

export function CoursePage({ course, plan, update, notice }: Props & { course: Course; notice?: string }) {
  const { entry, data, local, id, lessons } = course;
  const byId = new Map(lessons.map(row => [row.id, row]));
  const sample = 'community.html' + (local ? '?copy=' + id : '') + '#courses/' + id;
  return <>
    <div class="pair">
      <a class="back" href="app.html?courses">← Courses</a>
      <Archive course={course} plan={plan} update={update} />
    </div>
    <div class="course-name"><Stamp course={course} /><h1>{entry.title}</h1></div>
    {entry.summary && <p class="intro">{entry.summary}</p>}
    {notice && <p role="status">{notice}</p>}
    {plan.archived.includes(course.key) && <p class="hint">Archived. Restore this course to include it in your plan.</p>}
    <CourseStart course={course} />
    <h2 class="section-title">Course outline</h2>
    <div class="units">
      {entry.units.map((key, index) => {
        const unit = data.units[key], rows = unit.lessons.map(id => byId.get(id)!);
        return <details key={key} open={unit.lessons.includes(course.next.id)}>
          <summary><span class="number">{String(index + 1).padStart(2, '0')}</span>
            <strong>{unit.title}</strong><small>{rows.filter(row => row.passed).length}/{rows.length}</small><Icon name="arrow" /></summary>
          {unit.summary && <p>{unit.summary}</p>}
          {rows.map(row => <a key={row.id} href={row.href} class="row lesson">
            <span class={'dot ' + row.mode} aria-hidden="true" /><span>{row.title}
              {row.languages && <small>{row.experience} · {row.languages}</small>}
            </span><small>{row.label} →</small>
          </a>)}
        </details>;
      })}
    </div>
    <div class="tools">
      {local ? <><a href={course.href + '&edit'}>Edit outline</a><a href={sample}>Edit my copy →</a></>
        : <><a href={sample}>View syllabus</a><a href={'app.html?clone=' + id}>Clone course to edit</a></>}
      {!local && !plan.archived.includes(course.key) && <a href={'app.html?graph&concept=' + course.next.id}>View in graph</a>}
      <a download={id + '.leporo.json'} href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(data))}>Download course</a>
    </div>
    <p class="hint">{local ? 'Your copy lives in this browser. The download leaves out your answers.' :
      'Lessons shared by several courses keep the same progress.'}</p>
  </>;
}
