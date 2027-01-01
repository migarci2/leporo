import type { Copy, Library } from '../src/app/model.ts';
import { base64, decode, type Session } from './auth.ts';
import { check, encode, name, optional, Problem, repoPath, sha, type GitHub } from './github.ts';
import courses from './validator.ts';

export function fields(item: any, ...keys: string[]) {
  check(item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).every(k => keys.includes(k)));
}

export function text(value: unknown, max = 65536, empty = false): asserts value is string {
  check(typeof value === 'string' && (empty || value.trim()) && value.length <= max && !/[\0\ud800-\udfff]/u.test(value));
}

export function titleBody(item: any) {
  text(item.title, 256);
  check(!/[\r\n]/.test(item.title));
  text(item.body, 65536, true);
  return { title: item.title, body: item.body };
}

function valid<T>(fn: () => T): T {
  try { return fn(); }
  catch { throw new Problem('invalid', 422, 'Check the lesson structure, choices and answer, then try again.'); }
}

const lessonFields = ['title', 'experience', 'languages', 'steps', 'held', 'reviews'];

export async function catalog(gh: GitHub, repo: string, commit: string) {
  const root = '/' + repoPath(repo) + '/' + sha(commit) + '/examples/';
  const index = await gh(root + 'catalog.json', { raw: true }) as Library;
  fields(index, 'courses', 'units', 'lessons');
  for (const section of [index.courses, index.units, index.lessons]) {
    check(section && typeof section === 'object' && !Array.isArray(section));
    const ids = Object.keys(section);
    check(ids.length && ids.every(courses.slug));
  }
  for (const [id, item] of Object.entries(index.lessons)) {
    check(id !== 'catalog');
    fields(item, 'stamp', 'summary');
  }
  function references(ids: string[], entries: object) {
    check(Array.isArray(ids) && ids.length && new Set(ids).size === ids.length);
    check(ids.every(key => courses.slug(key) && Object.hasOwn(entries, key)));
  }
  for (const item of Object.values(index.units)) {
    fields(item, 'title', 'summary', 'stamp', 'lessons');
    references(item.lessons, index.lessons);
  }
  for (const item of Object.values(index.courses)) {
    fields(item, 'title', 'summary', 'stamp', 'units', 'dependencies');
    references(item.units, index.units);
    // Which ones a course needs is checked with its lessons. Here the list only has to be safe to show.
    for (const [name, commit] of Object.entries(item.dependencies ?? {})) { check(courses.repository.test(name)); sha(commit); }
  }
  for (const item of [...Object.values(index.courses), ...Object.values(index.units), ...Object.values(index.lessons)]) {
    if ('title' in item || 'units' in item || 'lessons' in item) text(item.title);
    if (item.summary !== undefined) text(item.summary);
    if (item.stamp !== undefined) check(['code', 'mathematics', 'languages', 'hares'].includes(item.stamp));
  }
  return index;
}

/** What a change does to the dependencies of every course in the repository. Merging one merges them all. */
export async function moves(gh: GitHub, before: [string, string], after: [string, string]) {
  const [old, next] = await Promise.all([
    catalog(gh, ...before).catch(() => null), catalog(gh, ...after)
  ]);
  return Object.entries(next.courses).flatMap(([course, { title, dependencies = {} }]) => {
    const previous = old?.courses[course]?.dependencies ?? {};
    return [...new Set([...Object.keys(previous), ...Object.keys(dependencies)])].filter(repo => previous[repo] !== dependencies[repo])
      .map(repo => ({ course, title, repo, from: previous[repo], to: dependencies[repo] }));
  });
}

export function lessonIds(index: Library, id: string) {
  check(Object.hasOwn(index.courses, id));
  return [...new Set(index.courses[id].units.flatMap(key => index.units[key].lessons))];
}

export async function load(gh: GitHub, repo: string, commit: string, id: string) {
  check(courses.slug(id));
  const index = await catalog(gh, repo, commit);
  if (!Object.hasOwn(index.courses, id)) throw new Problem('missing', 404);
  const ids = lessonIds(index, id);
  check(ids.length <= 128);
  const lessons: Library['lessons'] = {};
  let remaining = 2_000_000;
  for (let i = 0; i < ids.length; i += 8) {
    await Promise.all(ids.slice(i, i + 8).map(async key => {
      const file = await gh('/' + repoPath(repo) + '/' + sha(commit) + '/examples/' + encode(key) + '.json', { raw: true });
      fields(file, ...lessonFields);
      remaining -= new TextEncoder().encode(JSON.stringify(file)).length;
      check(remaining >= 0);
      lessons[key] = { ...index.lessons[key], ...file };
    }));
  }
  const course = valid(() => courses.parse(JSON.stringify({ ...index, lessons, format: 'leporo-course/1', course: id })));
  return { repo, sha: commit, course };
}

export async function fork(gh: GitHub, info: any, session: Session) {
  const repo = repoPath(info.full_name);
  const { token, login } = session;
  const target = login + '/' + repo.split('/')[1];
  const existing = await optional(gh('/repos/' + repoPath(target), { token }));
  if (existing?.parent?.full_name?.toLowerCase() === repo.toLowerCase() && existing.private === false) return target;
  // A fork can have a different name from its parent.
  if (info.forks_count) {
    for (let page = 1; ; page++) {
      const forks = await gh('/repos/' + repo + '/forks?per_page=100&page=' + page, { token });
      const mine = forks.find((item: any) => item.owner?.login === login && item.private === false);
      if (mine) {
        check(mine.full_name.startsWith(login + '/'));
        return repoPath(mine.full_name);
      }
      if (forks.length < 100) break;
    }
  }
  if (existing) throw new Problem('conflict', 409, 'Choose a different name for the existing repository first.');
  const result = await gh('/repos/' + repoPath(repo) + '/forks', { token, method: 'POST', body: {} });
  check(result.full_name?.toLowerCase() === target.toLowerCase());
  const end = Date.now() + 20_000;
  while (Date.now() < end) {
    const ready = await optional(gh('/repos/' + repoPath(target), { token, timeout: Math.min(10_000, end - Date.now()) }));
    if (ready?.parent?.full_name?.toLowerCase() === repo.toLowerCase() && ready.private === false && Date.now() < end) {
      const commits = await optional(gh('/repos/' + repoPath(target) + '/commits?per_page=1', {
        token, timeout: Math.min(10_000, end - Date.now())
      }));
      if (commits?.length) return target;
    }
    await new Promise(resolve => setTimeout(resolve, Math.min(500, end - Date.now())));
  }
  throw new Problem('github', 502, 'The fork is still being prepared, please try again shortly.');
}

export function json(data: unknown) {
  return JSON.stringify(data, null, 2) + '\n';
}
function content(value: string) {
  return base64(new TextEncoder().encode(value));
}

const pins = (lesson: any) => {
  const used = courses.needs([lesson]);
  return used.length ? Object.fromEntries(used.map(repo => [repo, '0'.repeat(40)])) : undefined;
};

export async function propose(gh: GitHub, repo: string, info: any, session: Session, input: any, web: string) {
  fields(input, 'sha', 'lesson', 'step', 'value', 'title', 'body');
  const { title, body } = titleBody(input);
  const { lesson, step, value } = input;
  const ref = sha(input.sha);
  check(courses.slug(lesson) && lesson !== 'catalog');
  const base = '/repos/' + repoPath(repo);
  const file = '/contents/examples/' + encode(lesson) + '.json';
  const { token } = session;
  const original = await gh(base + file + '?ref=' + ref);
  const blob = sha(original.sha);
  const item = original.encoding === 'none'
    ? await gh('/' + repoPath(repo) + '/' + ref + '/examples/' + encode(lesson) + '.json', { raw: true })
    : valid(() => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(decode(original.content))));
  const data = valid(() => {
    fields(item, ...lessonFields);
    if (step === 'held') item.held = value;
    else {
      check(Array.isArray(item.steps) && Number.isInteger(step) && step >= 0 && step < item.steps.length);
      item.steps[step] = value;
    }
    courses.pack({
      // The lesson keeps its pin in the catalog. Any commit will do to check its shape.
      courses: { edit: { title, units: ['edit'], dependencies: pins(item) } },
      units: { edit: { title, lessons: [lesson] } },
      lessons: { [lesson]: item }
    }, 'edit');
    check(new TextEncoder().encode(json(item)).length <= 2_000_000);
    return item;
  });
  return request(gh, repo, info, session, web, {
    title, body, ref, branch: lesson, changes: [{ path: 'examples/' + lesson + '.json', blob, data: json(data) }]
  });
}

interface Change { path: string; blob: string; data: string }
/** Opens a pull request with some files changed since `ref`, from a fork when the person cannot push. */
export async function request(gh: GitHub, repo: string, info: any, session: Session, web: string, { title, body, ref, branch: topic, changes }: {
  title: string; body: string; ref: string; branch: string; changes: Change[];
}) {
  const { token } = session, base = '/repos/' + repoPath(repo);
  const place = (path: string) => '/contents/' + path.split('/').map(encode).join('/');
  for (const { path, blob } of changes) {
    const latest = await optional(gh(base + place(path), { token }));
    if (latest?.sha !== blob) throw new Problem('conflict', 409);
  }
  const head = sha((await gh(base + '/commits?per_page=1', { token }))[0]?.sha);
  if (head !== ref) {
    const comparison = await gh(base + '/compare/' + ref + '...' + head + '?per_page=1');
    if (comparison.merge_base_commit?.sha !== ref) throw new Problem('conflict', 409);
  }
  const target = info.permissions?.push === true ? repo : await fork(gh, info, session);
  const path = '/repos/' + repoPath(target);
  const branch = 'leporo/' + topic + '-' + crypto.randomUUID().slice(0, 6);
  await gh(path + '/git/refs', { token, method: 'POST', body: { ref: 'refs/heads/' + branch, sha: ref } });
  for (const change of changes) {
    await gh(path + place(change.path), {
      token, method: 'PUT', body: { branch, sha: change.blob, message: title, content: content(change.data) }
    });
  }
  const pull = await gh(base + '/pulls', { token, method: 'POST', body: {
    title, body, base: info.default_branch, head: target === repo ? branch : session.login + ':' + branch
  } });
  check(Number.isSafeInteger(pull.number) && pull.number > 0);
  return { number: pull.number, url: web + '/' + repoPath(repo) + '/pull/' + pull.number };
}

export async function publish(gh: GitHub, session: Session, input: any) {
  fields(input, 'name', 'course');
  check(typeof input.name === 'string' && name.test(input.name));
  const copy: Copy = valid(() => courses.parse(JSON.stringify(input.course)));
  const notice = 'Course content is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).\n';
  const readme = '# ' + input.name + '\n\nA Leporo course published by ' + session.login + '.\n\n' + notice;
  const files: Record<string, string> = { 'README.md': readme, 'examples/LICENSE.md': notice };
  const lessons: Record<string, object> = {};
  for (const [key, { stamp, summary, ...lesson }] of Object.entries(copy.lessons)) {
    lessons[key] = { stamp, summary };
    files['examples/' + key + '.json'] = json(lesson);
  }
  files['examples/catalog.json'] = json({ courses: copy.courses, units: copy.units, lessons });
  const repo = await publishFiles(gh, session, input.name, 'leporo-course', files);
  return { repo, id: copy.course };
}

/** Creates a public repository and lists it in Community once every file is in place. */
export async function publishFiles(gh: GitHub, session: Session, title: unknown, topic: string, files: Record<string, string>) {
  check(typeof title === 'string' && name.test(title));
  const { token, login } = session;
  const repo = login + '/' + title;
  const base = '/repos/' + repoPath(repo);
  const conflict = new Problem('conflict', 409, 'Choose a repository name that is not already in use.');
  if (await optional(gh(base, { token }))) throw conflict;
  const created = await gh('/user/repos', { token, method: 'POST', body: {
    name: title, private: false, auto_init: true
  } }).catch(error => {
    if (error instanceof Problem && error.status === 422) throw conflict;
    throw error;
  });
  check(created.full_name === repo && !created.private);
  for (const [path, data] of Object.entries(files)) {
    const dest = base + '/contents/' + path.split('/').map(encode).join('/');
    const prior = path === 'README.md' ? await optional(gh(dest, { token })) : null;
    await gh(dest, { token, method: 'PUT', body: {
      message: 'Publish ' + path, content: content(data), sha: prior ? sha(prior.sha) : undefined
    } });
  }
  await gh(base + '/topics', { token, method: 'PUT', body: { names: [topic] } });
  return repo;
}
