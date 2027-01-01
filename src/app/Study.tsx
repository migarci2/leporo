import { Icon } from '../Icon';
import { useState } from 'preact/hooks';
import { date, type Course } from './model';
import type { queue, Assignment } from './plan';
import { nameOf } from './Workspace';
import { Scene } from './Scene';

const actions = {
  learn: 'Start lesson', resume: 'Continue lesson', check: 'Take the check', review: 'Review now',
  done: 'See last check', missed: 'Review solution', repair: 'Practice mistakes'
};
const labels = {
  learn: 'New lesson', resume: 'In progress', check: 'Independent check', review: 'Review',
  done: 'Next review', missed: 'Practice', repair: 'Corrections'
};

function Card({ item, expanded, today }: { item: Assignment; expanded: boolean; today?: boolean }) {
  const { task, courses } = item, first = courses[0];
  const type = task.mode;
  const detail = type === 'learn' || type === 'repair' ? task.remaining + (task.remaining === 1 ? ' step' : ' steps') :
    type === 'done' ? date(task.reviewAt) : type === 'resume' || type === 'missed' ? task.label :
    task.experience ? '1 exercise' : '1 question';
  const warmup = type === 'learn' && first.lessons.filter(t => task.requires.includes(t.id) && t.mode === 'done' && !t.practicing && !t.fluent)
    .sort((a, b) => a.streak - b.streak || a.attemptedAt - b.attemptedAt)[0];
  const summary = type === 'learn' && (today || !first.entry.summary) && first.data.lessons[task.id].summary;
  const origin = today ? '&return=today' : '';
  const drill = type === 'done' || type === 'missed';
  const practice = drill && (today || task.practicing);
  const content = <>
    <div class="kind">
      <Icon name={type === 'learn' || type === 'resume' ? 'book' : type === 'check' ? 'check' : 'review'} />
      <strong>{labels[type]}</strong><span>·</span>{task.experience && task.experience + ' · '}{detail}
      {today && <Icon name="chevron" />}
    </div>
    <h2 id={today ? undefined : 'plan-title'}>{task.title}</h2>
    {today && <p class="belongs">{courses.map(nameOf).join(' · ')}</p>}
  </>;
  const practiceLabel = task.practicing ? 'Resume practice' : 'Practice one step';
  const start = <>
    {summary && <p class="reason">{summary}</p>}
    <div class="button-row">
      <a class="button primary" id={today ? undefined : 'start'} href={(practice ? task.practice : task.href) + origin}>
        {practice ? practiceLabel : actions[type]} <Icon name="right" />
      </a>
      {warmup && <a class="subtle" href={warmup.practice + '&then=' + task.id + origin}>Warm up with {warmup.title}</a>}
      {drill ? <a class="subtle" href={(practice ? task.href : task.practice) + origin}>{practice ? actions[type] : practiceLabel}</a> :
        today && !warmup && (courses.length === 1 ? <a class="subtle" href={first.href}>View course</a> :
          <a class="subtle" href="app.html?courses">View courses</a>)}
    </div>
  </>;
  return today ? <details class="task" name="lesson" open={expanded}><summary>{content}</summary>{start}</details>
    : <section class="task plan" aria-labelledby="plan-title">{content}{start}</section>;
}

export function Today({ agenda }: { agenda: ReturnType<typeof queue> }) {
  const [more, setMore] = useState(false);
  const { items, scheduled, upcoming, goal, included, total, completed } = agenda;
  const tasks = more ? items : scheduled;
  return <>
    <div class="greeting">
      <div><h1>Today</h1><p>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
      <Scene />
    </div>
    <a class="jump-goal" href="#progress"><span>{goal ? completed + ' / ' + goal + ' steps' : 'Rest day'}</span>
      <span>{included} of {total} courses <Icon name="down" /></span></a>
    {tasks.map((item, i) => <Card key={item.key} item={item} expanded={!i} today />)}
    {!tasks.length && <div class="empty">
      <h2>{!included ? (total ? 'All courses paused for today' : 'Choose a course') :
        items.length ? (goal ? 'Daily goal reached' : 'Rest day') : 'You’re caught up'}</h2>
      {!included && <a class="subtle" href={total ? '#progress' : 'app.html?courses'}>
        {total ? 'Choose courses' : 'Manage courses'} <Icon name="right" /></a>}
    </div>}
    {tasks.length < items.length && <button class="subtle" onClick={() => setMore(true)}>
      {tasks.length ? 'Show more' : 'Study more'} ({items.length - tasks.length}) <Icon name="down" />
    </button>}
    {!!upcoming.length && <details class="schedule">
      <summary>Upcoming · {date(upcoming[0].task.reviewAt)}</summary>
      {upcoming.map(({ task, courses, key }) => <a class="upcoming" key={key} href={task.href + '&return=today'}>
        <span><strong>{task.title}</strong><small>{courses.map(nameOf).join(' · ')}</small></span>
        <span>{task.mode === 'missed' ? 'Retry ' : ''}{date(task.reviewAt)}</span>
      </a>)}
    </details>}
  </>;
}

export function CourseStart({ course }: { course: Course }) {
  return <Card item={{ task: course.next, courses: [course], key: course.key }} expanded />;
}
