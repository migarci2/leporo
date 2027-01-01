import type { Copy, Lesson, Media, Shared, Step } from '../app/model';

export interface Person { login: string }
export interface Me { person: Person | null; name?: string; write: boolean; local: boolean; signin: boolean; gemini: boolean }
/** A repository that shares an experience, as Discover lists it. */
export interface Tool {
  repo: string; sha: string; title: string; summary?: string; stamp?: string;
  stars: number; forks: number; pulls: number; owner: Person; updatedAt: string; forkOf?: string;
}
export interface Card extends Tool { id: string; units: number; lessons: number; dependencies?: Record<string, string> }
/** One commit of an experience. `accepted` is false when the commit only exists in somebody's fork. */
export interface Version { repo: string; sha: string; about: Shared; html: string; accepted: boolean }
export interface Activity {
  kind: 'pull-opened' | 'pull-merged' | 'discussion' | 'fork' | 'star' | 'commit';
  actor: Person; repo: string; title?: string; number?: number; at: string;
}
export interface Repo {
  repo: string; sha: string; owner: Person; stars: number; forks: number; pulls: number; topics: number;
  license?: string; updatedAt: string; forkOf?: string; starred: boolean; canMerge: boolean;
  people: { login: string; commits: number }[];
}
export interface Comment { id: number; author: Person; body: string; at: string; review?: 'approved' | 'changes' | 'comment' }
export interface Pull {
  number: number; title: string; body: string; author: Person; state: 'open' | 'merged' | 'closed'; draft: boolean;
  createdAt: string; updatedAt: string; comments: number; files?: string[];
}
export interface Topic {
  number: number; title: string; body: string; author: Person; open: boolean; comments: number;
  createdAt: string; updatedAt: string; labels: string[];
}
export interface Commit { sha: string; title: string; author: Person; at: string; lessons: string[] }
export interface PullDetail {
  pull: Pull; base: { repo: string; sha: string }; head: { repo: string; sha: string };
  conversation: Comment[]; mergeable: boolean | null; canMerge: boolean;
  /** Dependencies that change in any course of the repository. Null when its catalog can’t be read. */
  moves: Move[] | null;
}
export interface Move { course: string; title: string; repo: string; from?: string; to?: string }
export interface Proposal { sha: string; lesson: string; step: number | 'held'; value: Step; title: string; body: string }
export type { Copy, Lesson, Media, Shared, Step };

export class Refused extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/' + path, {
      method, headers: method === 'GET' ? {} : { 'content-type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {})
    });
  } catch { throw new Refused('offline', 'You seem to be offline. Try again in a moment.'); }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new Refused(data?.error?.code || 'github', data?.error?.message || 'Something went wrong. Try again.');
  }
  return data;
}

// The same page runs from a folder, on GitHub Pages and on a Leporo Cloud server. Only the last one answers here.
export async function connect(): Promise<Me | null> {
  if (!location.protocol.startsWith('http')) return null;
  try { const me = await api<Me>('me'); cloud = true; return me; } catch { return null; }
}
let cloud = false;

/** The page of an experience at one commit. It stays on the device, so the reader finds it there too. */
export async function page(repo: string, sha: string) {
  const saved = await LeporoCourses.kept(repo, sha);
  if (saved) return saved;
  if (!cloud) return LeporoCourses.download(repo, sha);
  const { html } = await api<Version>('repos/' + repo + '/experience?ref=' + sha);
  await LeporoCourses.keep(repo, sha, html);
  return html;
}

export function signin(write = false) {
  // Lets the course page reopen a draft when the person comes back from GitHub.
  try { sessionStorage.setItem('leporo.resume', '1'); } catch { /* The draft is lost only if storage is blocked. */ }
  const back = location.pathname + location.search + location.hash;
  location.assign('/api/login?' + new URLSearchParams({ return: back, ...(write && { write: '1' }) }));
}

/** Runs an action on GitHub and asks for the account or the permission it needs the first time. */
export async function act<T>(me: Me, run: () => Promise<T>): Promise<T | undefined> {
  if (!me.signin && !me.write) throw new Refused('forbidden', 'This server is read-only. Nobody can sign in here.');
  if (!me.person || !me.write) { signin(true); return; }
  try { return await run(); } catch (error) {
    if (error instanceof Refused && (error.code === 'signin' || error.code === 'scope')) { signin(true); return; }
    throw error;
  }
}

export const official = 'migarci2/leporo';
const step = { second: 60, minute: 60, hour: 24, day: 30, month: 12, year: Infinity };
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'narrow' });
export function ago(at: string) {
  let value = (Date.parse(at) - Date.now()) / 1000;
  for (const [unit, size] of Object.entries(step)) {
    if (Math.abs(value) < size) {
      return unit === 'second' ? 'now' : relative.format(Math.trunc(value), unit as Intl.RelativeTimeFormatUnit);
    }
    value /= size;
  }
  return '';
}
export const count = (n: number, name: string) => n + ' ' + name + (n === 1 ? '' : 's');
