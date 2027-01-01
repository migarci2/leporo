import { useEffect, useRef } from 'preact/hooks';
import type { Course } from './model';
import { toggle, type Plan, type week } from './plan';

const paths = {
  today: 'M6 1h2v2h4V1h2v2h3v14H3V3h3zM5 5v2h10V5zM5 9v6h10V9zm2 2h2v2H7z',
  courses: 'M1 3h7v1h4V3h7v13h-7v1H8v-1H1zM3 5v9h5v1h1V6H7V5zm8 1v9h1v-1h5V5h-4v1z',
  reviews: 'M8 2h6v2h2v2h2v8h-2v2h-2v2H6v-2H4v-3h2v2h2v1h5v-2h2v-2h1V8h-1V6h-2V4H8v1H6v2H5v1h3v2H2V4h2v2h1V4h2V3h1zm1 5h2v3h3v2H9z',
  plan: 'M3 2h14v16H3zM5 4v12h10V4zM7 6h6v2H7zm0 3h6v2H7zm0 3h4v2H7z',
  graph: 'M7 1h6v5h-2v3h6v4h2v6h-6v-6h2v-2H5v2h2v6H1v-6h2V9h6V6H7z',
  arrow: 'M2 5h3v3h3v3h4V8h3V5h3v4h-3v3h-3v3H8v-3H5V9H2z',
  people: 'M4 3h4v1h1v5H8v1H4V9H3V4h1zm9 1h3v1h1v4h-1v1h-3V9h-1V5h1zM3 12h6v1h2v4H1v-4h2zm9 0h5v1h2v4h-6v-4h-1z',
  archive: 'M1 3h18v6h-1v8H2V9H1zm2 2v2h14V5zm1 4v6h12V9zm4 1h4v2H8z',
  check: 'M8 2h6v2h2v2h2v8h-2v2h-2v2H6v-2H4v-2H2V6h2V4h2V2zm-2 2v2H4v8h2v2h8v-2h2V6h-2V4zm6 3h2v2h-2v2h-2v2H8v-2H6V9h2v2h2V9h2z'
};
export function Icon({name}: {name: keyof typeof paths}) {
  return <svg class="glyph" width="20" height="20" viewBox="0 0 20 20" fill="currentColor"
    aria-hidden="true" shape-rendering="crispEdges"><path fill-rule="evenodd" d={paths[name]} /></svg>;
}

const tabs = { today: 'Today', courses: 'Courses', plan: 'Plan', graph: 'Graph' };
export type Tab = keyof typeof tabs;
export type Update = (changes: Partial<Plan>) => boolean;
export type Week = ReturnType<typeof week>;
export const nameOf = (course: Course) => course.entry.title + (course.local ? ' · My copy' : '');

export function Header({ tab, courses, selected }: {
  tab: Tab; courses: Course[]; selected?: Course;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const picker = menu.current!;
    const close = (e: Event) => { if (!picker.contains(e.target as Node)) picker.open = false; };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && picker.open) {
        picker.open = false;
        picker.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  return <header class="app-head">
    <div class="band">
      <a href="index.html" class="brand"><img src="brand/leporo.svg" alt="Leporo" width="111" height="31" /></a>
      <details class="switcher" ref={menu}>
        <summary><span>{selected ? nameOf(selected) : 'All courses'}</span><Icon name="arrow" /></summary>
        <div class="menu">
          <a href="app.html">All courses</a>
          {courses.map(c => <a key={c.key} href={c.href} aria-current={c === selected ? 'page' : undefined}>
            <span>{nameOf(c)}</span><small>{c.passed}/{c.lessons.length}</small>
          </a>)}
          <a href="app.html?courses">Manage courses <span aria-hidden="true">→</span></a>
        </div>
      </details>
      <nav aria-label="Study">
        {(Object.keys(tabs) as Tab[]).map(id => <a key={id} href={id === 'today' ? 'app.html' : 'app.html?' + id}
          aria-current={tab === id ? 'page' : undefined}>
          <Icon name={id} /><span>{tabs[id]}</span>
        </a>)}
      </nav>
      <a class="community-link" href="community.html" aria-label="Community"><Icon name="people" /><span>Community</span></a>
    </div>
  </header>;
}

export function Sidebar({ courses, plan, days, update, tab }: {
  courses: Course[]; plan: Plan; days: Week; update: Update; tab: Tab;
}) {
  const goal = plan.goals[days.index], current = days.today.steps;
  const skills = new Map<string, Course['next']>();
  for (const course of courses) for (const task of course.lessons) {
    skills.set(LeporoCourses.progressKey(task.id, course.local ? course.id : undefined), task);
  }
  const unique = [...skills.values()];
  const xp = unique.reduce((sum, task) => sum + task.xp, 0);
  const fluent = unique.filter(task => task.fluent).length;
  return <aside aria-label="Study progress" class="study-side" id="progress">
    <a class="daily" href="app.html?plan">
      <div class="pair"><h2>Daily goal</h2><span>{goal ? current + ' / ' + goal + ' steps' : 'Rest day'}</span></div>
      <div class="meter" style={{ '--segments': goal && goal <= 36 ? goal : 24 }} aria-hidden="true">
        <i style={{ width: (goal ? Math.min(current / goal, 1) * 100 : 0) + '%' }} />
      </div>
      <div class="week" aria-label="Steps this week">
        {days.days.map(({ id, name, steps }, i) => <span key={id} aria-current={days.index === i ? 'date' : undefined}
          title={name + ' · ' + steps + ' steps'}>
          <span class="sr">{name}, {steps} steps</span>
          <span aria-hidden="true">{name[0]}</span><b aria-hidden="true" class={steps ? 'counted' : ''}>{steps || (i > days.index ? '–' : 0)}</b>
        </span>)}
      </div>
    </a>
    {!!unique.length && <details class="rewards">
      <summary><strong>{xp} XP</strong> · {fluent} of {unique.length} skills fluent</summary>
      <p>10 XP per check or review passed. Three in a row earn 5 extra XP until the next miss.</p>
      <p>Shared lessons count once across active courses.</p>
    </details>}
    <div class="side-courses">
      <div class="pair"><h2>{tab === 'today' ? 'Study today' : 'My courses'}</h2>
        <a href={tab === 'courses' ? 'app.html?new' : 'app.html?courses'}>{tab === 'courses' ? '+ New' : 'Manage →'}</a>
      </div>
      {courses.map(c => {
        const on = !plan.paused.includes(c.key);
        const info = <>
          <span>{nameOf(c)}<span class="track" aria-hidden="true"><i style={{width: c.passed * 100 / c.lessons.length + '%'}} /></span></span>
          <small aria-label={c.passed + ' of ' + c.lessons.length + ' checks passed'}>{c.passed}/{c.lessons.length}</small>
        </>;
        return tab === 'today' ? <label class="subject" key={c.key}>
          <input type="checkbox" checked={on} aria-label={'Include ' + nameOf(c) + ' today'}
            onChange={event => {
              if (!update({ paused: toggle(plan.paused, c.key) })) event.currentTarget.checked = on;
            }} />{info}
        </label> : <a class="subject" key={c.key} href={c.href}>{info}</a>;
      })}
    </div>
  </aside>;
}
