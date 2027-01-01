import { Icon } from '../Icon';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { library, type Course } from './model';
import { localDay, planKey, queue, readPlan, week, type Plan } from './plan';
import { Header, Sidebar, type Tab } from './Workspace';
import { Today } from './Study';
import { Courses, CoursePage } from './Courses';
import { CourseEditor } from './CourseEditor';
import { WeekPlan } from './WeekPlan';
import { ImportCourse } from './ImportCourse';
import { Proposals } from './Proposals';
import { Graph } from './Graph';
import { connect, type Me } from '../community/api';

const params = new URLSearchParams(location.search);
const app = document.getElementById('app')!;
let notice = '';
let me: Me | null = null;

function clone(id: string) {
  params.delete('clone');
  params.set('copy', id);
  try {
    const data = LeporoCourses.pack(LEPORO_LIBRARY, id);
    const existing = localStorage.getItem(LeporoCourses.key(id)) !== null;
    if (!existing) LeporoCourses.saveCopy(data);
    notice = existing ? 'You already have a copy. Your edits are intact.' : 'A copy is saved in this browser.';
    try { history.replaceState(null, '', 'app.html?copy=' + id); } catch { /* Local files may restrict URL changes. */ }
  } catch (e) {
    notice = e instanceof DOMException ? 'Could not save this copy. Check your browser storage.' : 'This course is unavailable.';
  }
}
if (params.has('clone') && !params.has('repo') && !params.has('changes')) clone(params.get('clone')!);

function App() {
  const [problem, setProblem] = useState('');
  const now = new Date();
  const { courses, warning } = library(now.getTime());
  const days = week(now), plan = readPlan(days.today.id);
  const active = courses.filter(c => !plan.archived.includes(c.key));
  let refresh = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  for (const course of courses) for (const task of course.lessons) {
    if (task.reviewAt > now.getTime()) refresh = Math.min(refresh, task.reviewAt);
  }
  useEffect(() => {
    const timer = window.setTimeout(show, Math.max(1, refresh - Date.now()));
    return () => clearTimeout(timer);
  }, [refresh]);

  function update(changes: Partial<Plan>) {
    try {
      localStorage.setItem(planKey, JSON.stringify({ ...readPlan(localDay(new Date())), ...changes }));
      setProblem('');
      show();
      return true;
    } catch {
      setProblem('Could not save these changes. Check the storage available in your browser.');
      return false;
    }
  }

  let selected: Course | undefined;
  let tab: Tab = 'courses', title = 'Courses', content;
  if (params.has('graph')) {
    tab = 'graph';
    title = 'Graph';
    content = <Graph courses={active} initial={params.get('concept')} me={me} />;
  } else if (params.has('changes')) {
    title = 'Pull requests';
    content = <Proposals params={params} />;
  } else if (params.has('repo') || params.has('add')) {
    title = 'Import a course';
    content = <ImportCourse params={params} />;
  } else if (params.has('copy') || params.has('course')) {
    const local = params.has('copy'), id = params.get(local ? 'copy' : 'course');
    selected = courses.find(c => c.local === local && c.id === id);
    if (!selected) {
      title = 'Course unavailable';
      content = <><h1>{title}</h1>
        <p role="alert">{notice || 'Check the link or open a copy saved on this device.'}</p>
        <a class="text-link" href="app.html?courses"><Icon name="left" /> Courses</a></>;
    } else {
      title = selected.entry.title;
      content = local && params.has('edit') ? <CourseEditor data={selected.data} />
        : <CoursePage course={selected} plan={plan} update={update} notice={notice} />;
    }
  } else if (params.has('new')) {
    title = 'New course';
    content = <CourseEditor />;
  } else if (params.has('courses')) {
    content = <Courses courses={courses} plan={plan} update={update} />;
  } else if (params.has('plan')) {
    tab = 'plan';
    title = 'Plan';
    content = <WeekPlan courses={active} plan={plan} update={update} />;
  } else {
    tab = 'today';
    title = 'Today';
    const agenda = queue(active, plan, days);
    if (params.has('next') && agenda.scheduled.length) {
      const { task } = agenda.scheduled[0];
      location.replace((task.mode === 'missed' ? task.practice : task.href) + '&return=today');
      return null;
    }
    if (params.has('next') || params.has('reviews')) {
      params.delete('next');
      params.delete('reviews');
      try { history.replaceState(null, '', 'app.html'); } catch { /* Local files may restrict URL changes. */ }
    }
    content = <Today key={days.today.id} agenda={agenda} />;
  }
  document.title = title + ' · Leporo';
  return <>
    <a class="skip" href="#work">Skip to study area</a>
    <Header tab={tab} courses={active} selected={selected} me={me} />
    <div class="workspace band">
      <main id="work" tabindex={-1}>
        {warning && <p class="problem" role="status">{warning}</p>}
        {problem && <p class="problem" role="alert">{problem}</p>}
        {content}
      </main>
      <Sidebar courses={active} tab={tab} plan={plan} days={days} update={update} />
    </div>
  </>;
}

function show() { render(<App />, app); }
show();
connect().then(answer => { if (answer) { me = answer; show(); } });
window.addEventListener('pageshow', event => { if (event.persisted) show(); });
window.addEventListener('storage', event => { if (!event.key || event.key.startsWith('leporo.')) show(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) show(); });
