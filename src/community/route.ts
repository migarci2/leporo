import { official } from './api';

export type Tab = 'course' | 'pulls' | 'topics' | 'history';
export type Route =
  | { page: 'discover' } | { page: 'new' } | { page: 'person'; login: string }
  | { page: 'course'; repo: string; id: string; tab: Tab; item?: string; lesson?: string };

const tabs: string[] = ['pulls', 'topics', 'history'];

/* #courses/<id> is the built-in library. #@owner/repo/<id> is any other repository, #@owner is a person. */
export function read(hash: string): Route {
  const parts = hash.replace(/^#/, '').split('/').map(part => { try { return decodeURIComponent(part); } catch { return ''; } });
  const course = (repo: string, [id, tab, item]: string[]): Route => tabs.includes(tab)
    ? { page: 'course', repo, id, tab: tab as Tab, item }
    : { page: 'course', repo, id, tab: 'course', lesson: tab };
  if (parts[0] === 'new' || parts[0] === 'contribute') return { page: 'new' };
  if (parts[0].startsWith('@')) {
    const owner = parts[0].slice(1);
    if (!/^[a-z\d][a-z\d-]{0,38}$/i.test(owner)) return { page: 'discover' };
    return parts.length < 3 ? { page: 'person', login: owner } : course(owner + '/' + parts[1], parts.slice(2));
  }
  if (parts[0] === 'courses' && parts[1]) return course(official, parts.slice(1));
  // Older links and the reader point at a unit or a lesson. Open the course that teaches it.
  const courses = Object.entries(LEPORO_LIBRARY.courses);
  if (parts[0] === 'units') {
    const found = courses.find(([, c]) => c.units.includes(parts[1]));
    if (found) return course(official, [found[0], LEPORO_LIBRARY.units[parts[1]].lessons[0]]);
  }
  if (parts[0] === 'lessons') {
    const found = courses.find(([, c]) => c.units.some(u => LEPORO_LIBRARY.units[u].lessons.includes(parts[1])));
    if (found) return course(official, [found[0], parts[1]]);
  }
  return { page: 'discover' };
}

export const courseLink = (repo: string, id: string, ...rest: (string | number)[]) =>
  '#' + [repo === official ? 'courses' : '@' + repo, id, ...rest].join('/');
export const personLink = (login: string) => '#@' + login;
