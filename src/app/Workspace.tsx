import { Icon } from '../Icon';
import { useEffect, useRef } from 'preact/hooks';
import { Account } from '../community/Account';
import type { Me } from '../community/api';
import type { Course } from './model';
import { toggle, type Plan, type week } from './plan';

const tabs = { today: 'Today', courses: 'Courses', reviews: 'Reviews', plan: 'Plan', graph: 'Graph' };
export type Tab = keyof typeof tabs;
const icons = { today: 'today', courses: 'book', reviews: 'review', plan: 'plan', graph: 'graph' } as const;
export type Update = (changes: Partial<Plan>) => boolean;
export type Week = ReturnType<typeof week>;
export const nameOf = (course: Course) => course.entry.title + (course.local ? ' · My copy' : '');

export function Header({ tab, courses, selected, due, me }: {
  tab: Tab; courses: Course[]; selected?: Course; due: number; me: Me | null;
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
      <a href="index.html" class="brand"><img src="brand/leporo.svg" alt="Leporo" width="101" height="28" /></a>
      <details class="switcher" ref={menu}>
        <summary><span>{selected ? nameOf(selected) : 'All courses'}</span><Icon name="chevron" /></summary>
        <div class="menu">
          <a href="app.html">All courses</a>
          {courses.map(c => <a key={c.key} href={c.href} aria-current={c === selected ? 'page' : undefined}>
            <span>{nameOf(c)}</span><small>{c.passed}/{c.lessons.length}</small>
          </a>)}
          <a href="app.html?courses">Manage courses <Icon name="right" /></a>
        </div>
      </details>
      <nav aria-label="Study">
        {(Object.keys(tabs) as Tab[]).map(id => <a key={id} href={id === 'today' ? 'app.html' : 'app.html?' + id}
          aria-current={tab === id ? 'page' : undefined}>
          <Icon name={icons[id]} /><span>{tabs[id]}{id === 'reviews' && !!due && <b class="due">{due}</b>}</span>
        </a>)}
      </nav>
      <div class="app-end"><a class="community-link" href="community.html" aria-label="Community"><Icon name="people" /><span>Community</span><Icon name="out" /></a>
        <Account me={me} /></div>
    </div>
  </header>;
}

export function Sidebar({ courses, plan, days, update, tab }: {
  courses: Course[]; plan: Plan; days: Week; update: Update; tab: Tab;
}) {
  const goal = plan.goals[days.index], current = days.today.steps;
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
    <div class="side-courses">
      <div class="pair"><h2>{tab === 'today' ? 'Study today' : 'My courses'}</h2>
        <a href={tab === 'courses' ? 'app.html?new' : 'app.html?courses'}>{tab === 'courses' ? <><Icon name="plus" /> New</> : <>Manage <Icon name="right" /></>}</a>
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
      <p class="side-note">{!courses.length ? 'Add a course or restore an archived one.' :
        tab === 'today' ? 'Uncheck a course to skip it for today.' : 'Progress counts checks passed.'}</p>
    </div>
  </aside>;
}
