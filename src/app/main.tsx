import { render } from 'preact';
import { copies, date, schedule, type Copy } from './model';
import { ImportCourse } from './ImportCourse';
import { Proposals } from './Proposals';
import { Account } from '../community/Account';
import { connect } from '../community/api';

const params = new URLSearchParams(location.search);
const app = document.getElementById('app')!;
const titles = {
  learn: 'Start lesson', resume: 'Continue lesson', check: 'Take the check', review: 'Review now', done: 'See last check', missed: 'Review solution'
};

function Study({data, local, notice}: {data: Copy; local: boolean; notice?: string}) {
  const id = data.course, course = data.courses[id];
  const { lessons, next } = schedule(data, local);
  const number = lessons.indexOf(next);
  const why = {
    learn: lessons.length === 1 ? 'Work through the examples, then try the independent check.' : number === 0 ? 'Start here. The next lesson builds on this one.' : 'You’ve finished the check for ' + lessons[number - 1]?.title + '.',
    resume: next.label + '. Continue where you left off.',
    check: 'Try a new problem without the worked example. Your answer sets the next review date.',
    missed: 'Your last check was incorrect. Read the solution, then try it from memory on ' + date(next.reviewAt) + '.',
    review: 'This check is due. Try it from memory before starting something new.',
    done: 'All checks complete. Your next review is on ' + date(next.reviewAt) + '.'
  };
  document.title = course.title + ' · Leporo';
  return <>
    <a class="back" href="app.html">← My library</a>
    <h1 class="course-title">{course.title}</h1>
    {notice && <p role="status">{notice}</p>}
    <section class="plan" aria-labelledby="plan-title">
      <img src="brand/hare.svg" width="48" height="48" alt="" />
      <p class="phase">{next.mode === 'missed' ? 'Revisit' : next.mode === 'done' ? 'Next review' : next.mode === 'review' ? 'Review' : next.mode === 'check' ? 'Independent check' : 'Up next'}</p>
      <h2 id="plan-title">{next.title}</h2>
      <p>{why[next.mode]}</p>
      <a href={next.href} class="button primary" id="start">{titles[next.mode]} <span aria-hidden="true">→</span></a>
    </section>
    <div class="bar"><h2>Lessons</h2>
      <a href={'community.html' + (local ? '?copy=' + id : '') + '#courses/' + id}>
        {local ? 'Edit my copy' : 'View syllabus'} →
      </a>
    </div>
    {lessons.map((row, i) => <a class="row lesson" key={row.id} href={row.href}>
      <span class="number">{String(i + 1).padStart(2, '0')}</span>
      <strong>{row.title}</strong><small>{row.label}</small>
    </a>)}
    {local ? <a class="text-link" download={id + '.leporo.json'}
      href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(data))}>Download course</a>
      : <a class="text-link" href={'app.html?clone=' + id}>Clone course to edit</a>}
    <p class="hint">{local ? 'Your copy lives in this browser. The download leaves out your answers.' :
      'Lessons shared by several courses keep the same progress.'}</p>
  </>;
}

function Library() {
  const { saved, warning } = copies();
  const courses = [...saved, ...Object.keys(LEPORO_LIBRARY.courses).map(id => LeporoCourses.pack(LEPORO_LIBRARY, id))];
  const rows = courses.map((data, i) => {
    const local = i < saved.length, id = data.course;
    const course = data.courses[id], { lessons, next, updated } = schedule(data, local);
    const detail = next.mode === 'learn' ? (!updated ? lessons.length + (lessons.length === 1 ? ' lesson' : ' lessons') : 'Next · ' + next.title)
      : next.mode === 'resume' ? 'Continue · ' + next.title : next.label + ' · ' + next.title;
    const href = 'app.html?' + (local ? 'copy' : 'course') + '=' + id;
    return { course, detail, href, local, updated, due: next.mode === 'review' };
  }).sort((a, b) => Number(b.due) - Number(a.due) || b.updated - a.updated);
  return <>
    <img class="mark" src="brand/hare.svg" alt="" width="68" height="68" />
    <h1>My library</h1>
    <p class="lead">{rows[0]?.due ? 'A review is ready. Start from memory.' : 'Choose a course to see what’s next.'}</p>
    {warning && <p role="status" class="problem">{warning}</p>}
    <div class="bar"><h2>Courses</h2><a href="app.html?add">＋ Add course</a></div>
    {rows.map(({ course, detail, href, local }) =>
      <a class="row" href={href} key={href}>
        <img src={course.stamp ? 'brand/art/' + course.stamp + '.svg' : 'brand/hare.svg'} alt="" width="39" height="48" />
        <span><strong>{course.title}</strong><small>{local && 'My copy · '}{detail}</small></span>
        <span aria-hidden="true">→</span>
      </a>)}
    <a href="community.html" class="text-link">Explore Community →</a>
  </>;
}

function route() {
  if (params.has('changes')) return <Proposals params={params} />;
  if (params.has('repo') || params.has('add')) return <ImportCourse params={params} />;
  const clone = params.get('clone'), copy = params.get('copy'), course = params.get('course');
  try {
    if (clone !== null) {
      const data = LeporoCourses.pack(LEPORO_LIBRARY, clone);
      const existing = localStorage.getItem(LeporoCourses.key(clone)) !== null;
      if (!existing) LeporoCourses.saveCopy(data);
      try { history.replaceState(null, '', 'app.html?copy=' + clone); } catch { /* Local files may restrict rewriting the URL. */ }
      return <Study data={existing ? LeporoCourses.readCopy(clone) : data} local notice={existing ?
        'You already have a copy. Your edits are intact.' : 'A copy is saved in this browser.'} />;
    }
    if (copy !== null) return <Study data={LeporoCourses.readCopy(copy)} local />;
    if (course !== null) return <Study data={LeporoCourses.pack(LEPORO_LIBRARY, course)} local={false} />;
    return <Library />;
  } catch (e) {
    return <>
      <h1>Course unavailable</h1>
      <p role="alert">{e instanceof DOMException ? 'Check that your browser allows local storage.' : 'Check the link or open a copy saved on this device.'}</p>
      <a class="text-link" href="app.html">← My library</a>
    </>;
  }
}

function show() { render(route(), app); }
show();
connect().then(me => render(<Account me={me} />, document.getElementById('account')!));
window.addEventListener('pageshow', event => { if (event.persisted) show(); });
window.addEventListener('storage', event => { if (event.key?.startsWith('leporo.') && !params.has('repo') && !params.has('add')) show(); });
