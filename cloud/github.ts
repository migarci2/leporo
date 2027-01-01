export interface Env {
  GITHUB_API?: string;
  GITHUB_WEB?: string;
  GITHUB_RAW?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_KEY?: string;
  LEPORO_GITHUB_TOKEN?: string;
  GEMINI_API?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_TTS_MODEL?: string;
  GEMINI_DAILY?: string;
  /** Takes part of the day’s requests for a login, or for the guests. */
  meter?: (who: string, cost: number, total: number) => Promise<boolean>;
}

export const messages = {
  signin: 'Sign in with GitHub to continue.',
  scope: 'Sign in again to allow changes to public repositories.',
  forbidden: 'Check your permissions and try again from this site.',
  missing: 'Check the address and try again.',
  invalid: 'Check the submitted fields and try again.',
  conflict: 'Refresh the course and check the latest changes before trying again.',
  limited: 'Wait for the GitHub rate limit to reset and try again.',
  github: 'GitHub could not complete this request, please try again later.',
  gemini: 'Gemini could not give a valid answer. Try again or change the text.'
};

export class Problem extends Error {
  code: keyof typeof messages;
  status: number;
  retryAfter?: number;
  constructor(code: keyof typeof messages, status: number, message = messages[code], retryAfter?: number) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export function check(condition: unknown, status = 400): asserts condition {
  if (!condition) throw new Problem('invalid', status);
}

export async function readJson(input: Request | Response, limit = 2_000_000, plain = false) {
  check(Number(input.headers.get('content-length')) <= limit);
  if (!input.body) return plain ? '' : {};
  const reader = input.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      limit -= value.length;
      check(limit >= 0);
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return plain ? text : text ? JSON.parse(text) : {};
  } catch {
    void reader.cancel().catch(() => {});
    throw new Problem('invalid', 400);
  }
}

export const encode = encodeURIComponent;
export const official = 'migarci2/leporo';
export const owner = /^[a-z\d][a-z\d-]{0,38}$/i;
export const name = /^[a-z\d_-][a-z\d_.-]{0,99}$/i;
export function repoPath(repo: string) {
  const [user, project, ...rest] = repo.split('/');
  check(user && project && !rest.length && owner.test(user) && name.test(project));
  return encode(user) + '/' + encode(project);
}
export function sha(value: unknown) {
  check(typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value));
  return value;
}

type Options = { token?: string; method?: string; body?: unknown; raw?: boolean; text?: boolean; oauth?: boolean; timeout?: number };
type CacheEntry = { text: string; etag: string | null; until: number; pinned: boolean };
const cache = new Map<string, CacheEntry>();
let chars = 0;
function forget(url: string) {
  chars -= cache.get(url)!.text.length;
  cache.delete(url);
}

export function github(env: Env) {
  let available = 8;
  const waiting: (() => void)[] = [];
  // GitHub allows 60 anonymous reads an hour for each address, which a Worker shares with strangers.
  // Public reads identify the app instead, or the owner's account in local mode, and get 5,000.
  const reader = env.LEPORO_GITHUB_TOKEN ? 'Bearer ' + env.LEPORO_GITHUB_TOKEN
    : env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET ? 'Basic ' + btoa(env.GITHUB_CLIENT_ID + ':' + env.GITHUB_CLIENT_SECRET) : '';

  return async function call(path: string, options: Options = {}) {
    const { method = 'GET', body, token, raw, oauth } = options;
    const base = raw ? env.GITHUB_RAW || 'https://raw.githubusercontent.com'
      : oauth ? env.GITHUB_WEB || 'https://github.com' : env.GITHUB_API || 'https://api.github.com';
    // The cache keeps a file read as text apart from the same file read as JSON.
    const url = base + path + (options.text ? '#text' : '');
    const shared = !token && method === 'GET';
    const cached = shared ? cache.get(url) : undefined;
    if (cached && cached.until > Date.now()) return JSON.parse(cached.text);

    if (available) available--;
    else await new Promise<void>(resolve => waiting.push(resolve));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeout ?? 10_000);
    try {
      const headers = new Headers({ 'user-agent': 'Leporo-Cloud', accept: 'application/json' });
      if (token && !raw) headers.set('authorization', 'Bearer ' + token);
      else if (reader && shared && !raw && !oauth) headers.set('authorization', reader);
      if (body !== undefined) headers.set('content-type', 'application/json');
      if (cached?.etag) headers.set('if-none-match', cached.etag);
      const response = await fetch(url, {
        method, headers, body: JSON.stringify(body), signal: controller.signal, redirect: 'manual'
      });
      const { status, headers: h } = response;
      const pinned = !!raw || /(?:\/commits\/|\?ref=)[a-f0-9]{40}$/i.test(path) ||
        /\/compare\/[a-f0-9]{40}\.\.\.[a-f0-9]{40}\?/i.test(path);
      const until = Date.now() + (pinned ? 3_600_000 : 60_000);
      if ((method !== 'GET' && !oauth && response.ok) || status === 409) {
        for (const [key, entry] of cache) {
          if (!entry.pinned && key.startsWith(base + '/')) entry.until = 0;
        }
      }
      if (status === 304 && cached) {
        cached.until = until;
        return JSON.parse(cached.text);
      }
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        if (status === 429 || (status === 403 && (h.has('retry-after') || h.get('x-ratelimit-remaining') === '0'))) {
          const wait = Number(h.get('retry-after')) || Math.ceil(Number(h.get('x-ratelimit-reset')) - Date.now() / 1000);
          throw new Problem('limited', 429, messages.limited, wait > 0 ? wait : 60);
        }
        if (status === 401) throw new Problem('signin', 401);
        if (status === 403) throw new Problem('forbidden', 403);
        if (status === 404) throw new Problem('missing', 404);
        if (status === 409 || (status === 405 && path.endsWith('/merge'))) throw new Problem('conflict', 409);
        if (status === 422) throw new Problem('invalid', 422);
        throw new Problem('github', 502);
      }
      if (status === 204) return true;
      const data = await readJson(response, raw ? 2_000_000 : 8_000_000, options.text);
      if (token && JSON.stringify(data).includes(token)) throw new Problem('github', 502);
      if (path === '/user') data.scopes = h.get('x-oauth-scopes');
      if (shared) {
        const text = JSON.stringify(data);
        if (cache.has(url)) forget(url);
        cache.set(url, { text, etag: h.get('etag'), until, pinned });
        chars += text.length;
        while (chars > 12_000_000 || cache.size > 512) forget(cache.keys().next().value!);
      }
      return data;
    } catch (error) {
      if (error instanceof Problem && error.status !== 400) throw error;
      throw new Problem('github', 502);
    } finally {
      clearTimeout(timer);
      if (waiting.length) waiting.shift()!();
      else available++;
    }
  };
}
export type GitHub = ReturnType<typeof github>;

export async function optional(call: Promise<any>) {
  try { return await call; }
  catch (error) {
    if (error instanceof Problem && error.status === 404) return null;
    throw error;
  }
}
