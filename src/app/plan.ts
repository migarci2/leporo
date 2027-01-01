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
const rank = { review: 0, check: 1, missed: 2, resume: 3, learn: 4, done: 5 };

// A shared lesson has one study record. Editable copies have their own records.
export function queue(courses: Course[], plan: Plan, reviews = false) {
  const groups = new Map<string, Assignment>();
  const priority = (course: Course) => plan.priority[course.key] ?? 1;
  for (const course of [...courses].sort((a, b) => priority(b) - priority(a))) {
    for (const task of course.lessons) {
      if (reviews ? !Number.isFinite(task.reviewAt) && task.mode !== 'check' :
        task.mode === 'done' || (task !== course.next && task.mode !== 'review' && task.mode !== 'check')) continue;
      const key = LeporoCourses.progressKey(task.id, course.local ? course.id : undefined);
      const group = groups.get(key);
      if (group) group.courses.push(course);
      else groups.set(key, { key, task, courses: [course] });
    }
  }
  return [...groups.values()].sort((a, b) => {
    const order = rank[a.task.mode] - rank[b.task.mode];
    if (reviews && rank[a.task.mode] > 1 && rank[b.task.mode] > 1) return a.task.reviewAt - b.task.reviewAt;
    return order || a.task.reviewAt - b.task.reviewAt ||
      priority(b.courses[0]) - priority(a.courses[0]) || b.task.updatedAt - a.task.updatedAt;
  });
}
