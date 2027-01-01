import { Icon } from '../Icon';
import { useState } from 'preact/hooks';
import { date, type Course, type Task } from './model';
import { queue, type Assignment, type Plan } from './plan';
import { nameOf, type Week } from './Workspace';
import { Scene } from './Scene';

const actions = {
  learn: 'Start lesson', resume: 'Continue lesson', check: 'Take the check', review: 'Review now',
  done: 'See last check', missed: 'Review solution'
};
const labels = {
  learn: 'New lesson', resume: 'In progress', check: 'Independent check', review: 'Review due',
  done: 'Next review', missed: 'Revisit'
};

function reason(task: Task, course: Course) {
  switch (task.mode) {
    case 'learn': return course.data.lessons[task.id].summary || 'Study the examples, then try the practice questions on your own.';
    case 'check': return 'Try a new problem without the worked example. Your answer sets the next review date.';
    case 'resume': return task.label + '. Continue where you left off.';
    case 'missed': return 'Your last check was incorrect. Read the solution, then try it from memory on ' + date(task.reviewAt) + '.';
    case 'review': return 'This check is due. Try it from memory before starting something new.';
    case 'done': return 'All checks complete. Your next review is on ' + date(task.reviewAt) + '.';
  }
}

function Card({ item, expanded, back }: { item: Assignment; expanded: boolean; back?: 'today' | 'reviews' }) {
  const { task, courses } = item, first = courses[0];
  const type = task.mode;
  const detail = type === 'learn' ? task.remaining + (task.remaining === 1 ? ' step' : ' steps') :
    type === 'resume' || type === 'missed' || type === 'done' ? task.label : task.experience ? '1 exercise' : '1 question';
  const content = <>
    <div class="kind">
      <Icon name={type === 'learn' || type === 'resume' ? 'book' : type === 'check' ? 'check' : 'review'} />
      <strong>{labels[type]}</strong><span>·</span>{task.experience && task.experience + ' · '}{detail}
      {back && <Icon name="chevron" />}
    </div>
    <h2 id={back ? undefined : 'plan-title'}>{task.title}</h2>
    {back && <p class="belongs">{courses.map(nameOf).join(' · ')}</p>}
  </>;
  const start = <>
    <p class="reason">{reason(task, first)}{courses.length > 1 && ' One check counts toward ' +
      (courses.length === 2 ? 'both courses.' : 'all ' + courses.length + ' courses.')}</p>
    <div class="button-row">
      <a class="button primary" id={back ? undefined : 'start'} href={task.href + (back ? '&return=' + back : '')}>
        {actions[type]} <Icon name="right" />
      </a>
      {back && (courses.length === 1 ? <a class="subtle" href={first.href}>View course</a> :
        <a class="subtle" href="app.html?courses">View courses</a>)}
    </div>
  </>;
  return back ? <details class="task" name="lesson" open={expanded}><summary>{content}</summary>{start}</details>
    : <section class="task plan" aria-labelledby="plan-title">{content}{start}</section>;
}

export function Today({ courses, plan, days }: { courses: Course[]; plan: Plan; days: Week }) {
  const [more, setMore] = useState(false);
  const included = courses.filter(c => !plan.paused.includes(c.key));
  const all = queue(included, plan);
  const goal = plan.goals[days.index];
  let left = goal - days.today.steps;
  const tasks = all.filter(({ task }) => {
    if (!more && left <= 0 && task.mode !== 'review' && task.mode !== 'check' && task.mode !== 'missed') return false;
    if (task.mode !== 'missed') left -= task.remaining;
    return true;
  });
  const upcoming = !all.length && queue(included, plan, true)[0];
  return <>
    <div class="greeting">
      <div><h1>Today</h1><p>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
      <Scene />
    </div>
    <a class="jump-goal" href="#progress"><span>{goal ? days.today.steps + ' / ' + goal + ' steps' : 'Rest day'}</span>
      <span>{included.length} of {courses.length} courses <Icon name="down" /></span></a>
    {tasks.map((item, i) => <Card key={item.key} item={item} expanded={!i} back="today" />)}
    {!tasks.length && <div class="empty">
      <h2>{!included.length ? (courses.length ? 'All courses paused for today' : 'Choose a course') :
        all.length ? (goal ? 'Daily goal reached' : 'Rest day') : 'You’re caught up'}</h2>
      <p>{!included.length ? (courses.length ? 'Select a course in Study today to put it back in the queue.' :
        'Create a course, import one or restore an archived course.') :
        upcoming ? 'Your next review is on ' + date(upcoming.task.reviewAt) + '.' :
        all.length ? 'You can stop here or pick another lesson.' : 'Explore another course whenever you’re ready.'}</p>
      {!all.length && <a class="subtle" href={courses.length && !included.length ? '#progress' : 'app.html?courses'}>
        {courses.length && !included.length ? 'Choose courses' : 'Manage courses'} <Icon name="right" /></a>}
    </div>}
    {tasks.length < all.length && <button class="subtle" onClick={() => setMore(true)}>
      {tasks.length ? 'Show more lessons' : 'Study more'} ({all.length - tasks.length}) <Icon name="down" />
    </button>}
  </>;
}

export function Reviews({ items }: { items: Assignment[] }) {
  const ready = items.filter(({task}) => task.mode === 'review' || task.mode === 'check');
  const later = items.slice(ready.length);
  return <>
    <h1>Reviews</h1>
    <p class="intro">{ready.length ? 'Try these from memory before looking at a solution.' :
      later.length ? 'You’re up to date. Your next review is on ' + date(later[0].task.reviewAt) + '.' :
      'Finish a lesson to unlock its independent check. Your answer sets the next review date.'}</p>
    {ready.map((item, i) => <Card key={item.key} item={item} expanded={!i} back="reviews" />)}
    {!items.length && <a class="button primary" href="app.html">Go to Today <Icon name="right" /></a>}
    {!!later.length && <section>
      <h2 class="section-title">Upcoming</h2>
      {later.map(({ task, courses, key }) => <a class="upcoming" key={key} href={task.href + '&return=reviews'}>
        <span><strong>{task.title}</strong><small>{courses.map(nameOf).join(' · ')}</small></span>
        <span>{task.mode === 'missed' ? 'Retry ' : ''}{date(task.reviewAt)}</span>
      </a>)}
      <p class="hint">Open a review to see the last solution. A new attempt unlocks when it’s due.</p>
    </section>}
  </>;
}

export function CourseStart({ course }: { course: Course }) {
  return <Card item={{ task: course.next, courses: [course], key: course.key }} expanded />;
}
