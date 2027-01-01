import { Icon } from '../Icon';
import { useState } from 'preact/hooks';
import type { Course } from './model';
import { readPlan, weekdays, type Plan } from './plan';
import { nameOf, type Update } from './Workspace';

export function WeekPlan({ plan, courses, update }: { plan: Plan; courses: Course[]; update: Update }) {
  const [message, setMessage] = useState('');
  const [original, setOriginal] = useState(plan);
  const [priority, setPriority] = useState(plan.priority);
  function save(form: HTMLFormElement) {
    const current = readPlan(plan.day);
    if (JSON.stringify([current.goals, current.priority]) !== JSON.stringify([original.goals, original.priority])) {
      setMessage('The plan changed in another tab. Reload this page to see the latest plan.');
      return;
    }
    const fields = new FormData(form);
    const goals = weekdays.map(day => Number(fields.get(day)));
    if (update({ goals, priority })) {
      setOriginal({ ...current, goals, priority });
      setMessage('Plan saved.');
    }
  }
  return <form class="week-plan" onInput={() => setMessage('')} onSubmit={event => {
    event.preventDefault();
    save(event.currentTarget);
  }}>
    <h1>Plan</h1>
    <p class="intro">Choose your pace for each day of the week. You can pause a course for a single day in <a href="app.html">Today</a>.</p>
    <h2 class="section-title">Steps per day</h2>
    <div class="goals">
      {weekdays.map((day, i) => <label key={day}>{day.slice(0, 3)}
        <input aria-label={day} name={day} type="number" inputMode="numeric" min="0" max="500" required defaultValue={original.goals[i]} />
      </label>)}
    </div>
    <p class="hint">A standard lesson has 12 steps. Each block in a mixed lesson, coding exercise, check or review counts as one. Set a day to 0 to rest from new lessons.</p>
    <h2 class="section-title">Course priority</h2>
    <p class="hint">Due reviews and independent checks come first. Higher priority moves a course up the queue.</p>
    {!courses.length && <a class="subtle" href="app.html?courses">Choose courses <Icon name="right" /></a>}
    {courses.map(c => <label class="weight" key={c.key}>{nameOf(c)}
      <select name={c.key} value={String(priority[c.key] ?? 1)}
        onChange={event => setPriority({ ...priority, [c.key]: Number(event.currentTarget.value) })}>
        <option value="2">High</option><option value="1">Normal</option><option value="0">Low</option>
      </select>
    </label>)}
    <div class="button-row">
      <button class="button primary" type="submit">Save plan</button>
      <span role="status">{message}</span>
    </div>
  </form>;
}
