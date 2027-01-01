import type { Course, Task } from './model';

export const planKey = 'leporo.plan.v1';
export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export interface Plan {
  goals: number[];
  priority: Record<string, number>;
  archived: string[];
  paused: string[];
  day: string;
}

export function localDay(d: Date) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

function stored(key: string) {
  try { return JSON.parse(localStorage.getItem(key) || '{}') ?? {}; }
  catch { return {}; }
}

export function readPlan(day: string): Plan {
  const saved = stored(planKey);
  const keys = (value: unknown) => Array.isArray(value) ? value.filter(v => typeof v === 'string') : [];
  const goals = weekdays.map((_, i) => {
    const n = saved.goals?.[i];
    return Number.isInteger(n) && n >= 0 && n <= 500 ? n : 24;
  });
  const priority: Record<string, number> = {};
  for (const [key, value] of Object.entries(saved.priority || {})) {
    if (typeof value === 'number' && [0, 1, 2].includes(value)) priority[key] = value;
  }
  return { goals, priority, archived: keys(saved.archived), paused: saved.day === day ? keys(saved.paused) : [], day };
}

export function week(now: Date) {
  const activity = stored('leporo.activity.v1');
  const index = (now.getDay() + 6) % 7;
  const days = weekdays.map((name, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i - index);
    const id = localDay(date);
    const count = activity[id];
    return { name, id, steps: Number.isSafeInteger(count) && count > 0 ? Number(count) : 0 };
  });
  return { days, index, today: days[index] };
}

export function toggle(list: string[], key: string) {
  return list.includes(key) ? list.filter(x => x !== key) : [...list, key];
}

export type Assignment = { task: Task; courses: Course[]; key: string };
const rank = { review: 0, check: 1, repair: 2, missed: 3, resume: 4, learn: 5, done: 6 };

// Siblings can occur in different courses, e.g. two applications of projection.
function related(a: Task, b: Task) {
  return a.id === b.id || a.requires.includes(b.id) || b.requires.includes(a.id) ||
    a.requires.some(id => b.requires.includes(id));
}

// A shared lesson has one study record. Editable copies have their own records.
export function queue(courses: Course[], plan: Plan, days: ReturnType<typeof week>) {
  const included = courses.filter(c => !plan.paused.includes(c.key));
  const groups = new Map<string, Assignment>();
  const priority = (course: Course) => plan.priority[course.key] ?? 1;
  let last: Task | undefined;
  for (const course of included.sort((a, b) => priority(b) - priority(a))) {
    for (const task of course.lessons) {
      if (task.attemptedAt > (last?.attemptedAt || 0) && localDay(new Date(task.attemptedAt)) === plan.day) last = task;
      if (task.missing.length) continue;
      if (task !== course.next && (task.mode === 'learn' || task.mode === 'resume')) continue;
      const key = LeporoCourses.progressKey(task.id, course.local ? course.id : undefined);
      const group = groups.get(key);
      if (group) group.courses.push(course);
      else groups.set(key, { key, task, courses: [course] });
    }
  }
  const all = [...groups.values()];
  const upcoming = all.filter(({ task }) => task.mode === 'done' || task.mode === 'missed')
    .sort((a, b) => a.task.reviewAt - b.task.reviewAt);
  const items = all.filter(({ task }) => task.mode !== 'done' && !(task.mode === 'missed' && task.practiced));
  items.sort((a, b) => {
    const order = rank[a.task.mode] - rank[b.task.mode];
    return order || a.task.reviewAt - b.task.reviewAt ||
      priority(b.courses[0]) - priority(a.courses[0]) || b.task.updatedAt - a.task.updatedAt;
  });
  // Keep the most urgent work first. Within a tier, separate similar problems
  // when there's an alternative, including on the next visit after an answer.
  for (let i = 0; i < items.length; i++) {
    const { task } = items[i];
    if (last && related(last, task) && (task.mode === 'review' || task.mode === 'learn')) {
      for (let j = i + 1; j < items.length && items[j].task.mode === task.mode; j++) {
        if (related(last, items[j].task)) continue;
        items.splice(i, 0, items.splice(j, 1)[0]);
        break;
      }
    }
    last = items[i].task;
  }
  const goal = plan.goals[days.index];
  let left = goal - days.today.steps;
  const scheduled = items.filter(({ task }) => {
    if (!goal) return task.mode === 'review' || task.mode === 'check' || task.mode === 'repair';
    if (left <= 0) return false;
    left -= task.remaining;
    return true;
  });
  return { items, scheduled, upcoming, goal, included: included.length, total: courses.length, completed: days.today.steps };
}
