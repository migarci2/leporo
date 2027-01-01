import { parseReading, type Reading } from '../../extension/reading.js';
import type { Course } from './model';

const prefix = 'leporo.reading.v1.';
export const provenance = { publisher: 'From the author', agent: 'Agent draft', outline: 'Passage', manual: 'Edited by you' };

export function readings() {
  const sources: Reading[] = [];
  let warning = '';
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      try {
        const reading = parseReading(JSON.parse(localStorage.getItem(key)!));
        if (key !== prefix + reading.url) throw new Error();
        sources.push(reading);
      } catch { warning = 'A reading could not be opened. Its original data is still in this browser.'; }
    }
  } catch { warning = 'Storage is unavailable. You can still explore the course graph.'; }
  sources.sort((a, b) => a.title.localeCompare(b.title));
  return { sources, warning };
}

// Only explicit prerequisites constrain the graph. The order of lessons is a separate hint.
function checkLinks(items: Reading[]) {
  const children = new Map<string, string[]>(), counts = new Map<string, number>();
  for (const page of items) for (const { id, requires } of page.concepts) {
    counts.set(id, (counts.get(id) || 0) + requires.length);
    for (const previous of requires) {
      if (!children.has(previous)) children.set(previous, []);
      children.get(previous)!.push(id);
      if (!counts.has(previous)) counts.set(previous, 0);
    }
  }
  const ready = [...counts.keys()].filter(id => !counts.get(id));
  for (const id of ready) for (const next of children.get(id) || []) {
    const n = counts.get(next)! - 1;
    counts.set(next, n);
    if (!n) ready.push(next);
  }
  if (ready.length !== counts.size) throw new Error('These prerequisites create a loop with another reading. Check the links.');
}

export function changeReading(previous?: Reading, next?: Reading) {
  const key = prefix + (next || previous)!.url;
  if (localStorage.getItem(key) !== (previous ? JSON.stringify(previous) : null)) {
    throw new Error('This reading changed in another tab. Reopen it before making changes.');
  }
  if (!next) return localStorage.removeItem(key);
  const clean = parseReading(next);
  checkLinks([...readings().sources.filter(r => r.url !== clean.url), clean]);
  localStorage.setItem(key, JSON.stringify(clean));
}

export interface Idea {
  id: string;
  title: string;
  lessons: Course[];
  pages: Reading[];
  before: Map<string, string>;
  after: Map<string, string>;
}

export function connections(courses: Course[], sources: Reading[]) {
  const graph = new Map<string, Idea>();
  function idea(id: string, title?: string) {
    let entry = graph.get(id);
    if (!entry) {
      entry = { id, title: '', before: new Map(), after: new Map(), pages: [], lessons: [] };
      graph.set(id, entry);
    }
    if (!entry.title && title) entry.title = title;
    return entry;
  }
  for (const course of courses) {
    // IDs in editable copies are private to the copy and may describe different exercises.
    if (course.local) continue;
    course.lessons.forEach(({ id, title }, i) => {
      const current = idea(id, title);
      current.lessons.push(course);
      const previous = course.lessons[i - 1];
      if (!previous) return;
      current.before.set(previous.id, 'Previous lesson');
      idea(previous.id).after.set(id, 'Next lesson');
    });
  }
  for (const source of sources) for (const concept of source.concepts) {
    const current = idea(concept.id, concept.title);
    current.pages.push(source);
    for (const previous of concept.requires) {
      current.before.set(previous, 'Requires');
      idea(previous).after.set(current.id, 'Builds on this');
    }
  }
  for (const entry of graph.values()) if (!entry.title) entry.title = entry.id.replaceAll('-', ' ');
  return graph;
}

export type Delivery = { reading: Reading; excerpt?: string };

export function validateDelivery(value: unknown): Delivery {
  const { reading, excerpt } = (value || {}) as Delivery;
  const clean = parseReading(reading);
  if (excerpt === undefined) return { reading: clean };
  if (clean.via !== 'outline' || typeof excerpt !== 'string' || !excerpt.trim() || excerpt.length > 12000 ||
      !['localhost', '127.0.0.1'].includes(location.hostname)) {
    throw new Error('Open the passage in your local Leporo app.');
  }
  return { reading: clean, excerpt };
}

type Messenger = { sendMessage(id: string, request: object): Promise<unknown> };

export async function receive() {
  const match = /^#leporo=([a-p]{32})\.([a-f0-9-]{36})$/.exec(location.hash);
  const runtime = (window as Window & { chrome?: { runtime?: Messenger } }).chrome?.runtime;
  try {
    if (!match || !runtime) throw new Error();
    const item = await runtime.sendMessage(match[1], { type: 'leporo.receive', ticket: match[2] });
    return validateDelivery(item);
  } catch {
    throw new Error('Could not open this draft. Leave the extension panel open and try again, or import the downloaded file.');
  } finally { history.replaceState(null, '', location.pathname + location.search); }
}
