import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { setImmediate } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { about, html } from '../src/community/template.ts';

type Files = Record<string, string>;
type Person = { login: string, type: string };
type Commit = { sha: string, parent?: string, files: Files, author: string, message: string, at: string };
type Comment = { id: number, user: Person, body: string, created_at: string, state?: string, submitted_at?: string, commit_id?: string };
type Thread = {
  number: number, title: string, body: string, user: Person, created_at: string, updated_at: string,
  replies: Comment[], reviews: Comment[], pull?: { source: Repo, ref: string, merged?: { base: string, head: string } }
};
type Repo = {
  name: string, owner: string, parent?: Repo, ready: number, topics: string[], stars: Set<string>,
  commits: Map<string, Commit>, branches: Map<string, string>, threads: Thread[],
  events: { type: string, actor: Person, created_at: string, payload: object }[]
};

const home = 'migarci2/leporo';
const logins = ['migarci2', 'ada', 'lin', 'noor'];
const user = (login: string) => ({ login, type: 'User' });
const profile = (login: string) => ({ ...user(login), name: login === 'migarci2' ? 'Miguel' : login[0].toUpperCase() + login.slice(1), bio: 'Learning in public.' });
const hash = (value: string) => createHash('sha1').update(value).digest('hex');
const blob = (value: string) => hash('blob ' + Buffer.byteLength(value) + '\0' + value);
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
const read = (file: string) => readFileSync(new URL('../examples/' + file, import.meta.url), 'utf8');
const changed = (a: Files, b: Files) => Object.keys(b).filter(path => a[path] !== b[path]);
const main = (repo: Repo) => repo.branches.get('main')!;
const resolve = (repo: Repo, ref: string) => repo.commits.get(repo.branches.get(ref) ?? ref);

function* history(repo: Repo, sha: string): Generator<Commit> {
  let item = repo.commits.get(sha);
  while (item) {
    yield item;
    item = item.parent ? repo.commits.get(item.parent) : undefined;
  }
}

function common(repo: Repo, base: string, head: string) {
  const lineage = new Set([...history(repo, base)].map(c => c.sha));
  return [...history(repo, head)].find(c => lineage.has(c.sha));
}

function patch(repo: Repo, thread: Thread) {
  const { source, ref, merged } = thread.pull!;
  const base = merged?.base ?? main(repo), head = merged?.head ?? source.branches.get(ref)!;
  const before = common(repo, base, head)!.files;
  const current = repo.commits.get(base)!.files, proposed = repo.commits.get(head)!.files;
  const files = changed(before, proposed);
  const mergeable = files.every(path => current[path] === before[path] || current[path] === proposed[path]);
  return { source, ref, base, head, files, mergeable, proposed };
}

export async function startFakeGitHub({ port = 0, seed = false } = {}) {
  const repos = new Map<string, Repo>();
  const tokens = Object.fromEntries(logins.map(login => [login, randomBytes(24).toString('hex')]));
  const readTokens = Object.fromEntries(logins.map(login => [login, randomBytes(24).toString('hex')]));
  const codes = new Map<string, { token: string, redirect: string, challenge: string }>();
  const stats = { revalidated: 0, maxActive: 0 };
  // Gemini answers on the same port. Without a prepared answer it turns the first sentences into concepts.
  const gemini = { key: randomBytes(24).toString('hex'), calls: [] as any[], answer: undefined as undefined | { status?: number, body: unknown } };
  let active = 0, limited = 0, id = 0, clock = Date.now() - 3_600_000;
  function now() {
    return new Date(clock += 1000).toISOString();
  }
  function event(repo: Repo, login: string, type: string, payload: object, created_at = now()) {
    repo.events.unshift({ type, actor: user(login), created_at, payload });
  }
  function commit(repo: Repo, ref: string, author: string, message: string, edits: Files) {
    const parent = repo.branches.get(ref), at = now();
    const files = { ...(parent && repo.commits.get(parent)?.files), ...edits };
    const sha = hash(JSON.stringify([parent, author, message, at, edits]));
    const item = { sha, parent, author, message, at, files };
    repo.commits.set(sha, item);
    repo.branches.set(ref, sha);
    event(repo, author, 'PushEvent', { ref: 'refs/heads/' + ref, head: sha, commits: [{ sha, message }] }, at);
    return item;
  }
  function create(name: string, files: Files, parent?: Repo) {
    const owner = name.split('/')[0];
    const repo: Repo = {
      owner, name, parent, ready: 0, topics: [], stars: new Set(), threads: [], events: [],
      commits: parent?.commits ?? new Map(), branches: new Map()
    };
    repos.set(name, repo);
    if (parent) {
      repo.branches.set('main', main(parent));
      event(parent, owner, 'ForkEvent', { forkee: { full_name: name } });
    } else commit(repo, 'main', owner, 'Initial commit', files);
    return repo;
  }
  function details(repo: Repo, login?: string) {
    const updated_at = repo.events[0]?.created_at ?? repo.commits.get(main(repo))!.at;
    return {
      full_name: repo.name, name: repo.name.split('/')[1], owner: user(repo.owner), private: false,
      default_branch: 'main', topics: repo.topics, fork: !!repo.parent, parent: repo.parent && { full_name: repo.parent.name },
      updated_at, pushed_at: repo.commits.get(main(repo))!.at, license: { spdx_id: 'CC-BY-4.0' },
      open_issues_count: repo.threads.filter(t => !t.pull?.merged).length, stargazers_count: repo.stars.size,
      forks_count: [...repos.values()].filter(r => r.parent === repo).length,
      permissions: login ? { push: login === repo.owner } : undefined
    };
  }
  function view(repo: Repo, thread: Thread, issue = false) {
    const { pull, replies, reviews, ...fields } = thread;
    const merged_at = pull?.merged ? thread.updated_at : null;
    const info = { ...fields, comments: replies.length, state: merged_at ? 'closed' : 'open', labels: [] };
    if (!pull || issue) return { ...info, pull_request: pull && { merged_at } };
    const { source, ref, base, head, mergeable } = patch(repo, thread);
    return {
      ...info, draft: false, merged: !!merged_at, merged_at, mergeable, review_comments: reviews.length,
      html_url: url + '/' + repo.name + '/pull/' + thread.number,
      base: { ref: 'main', sha: base, repo: { full_name: repo.name } },
      head: { ref, sha: head, repo: { full_name: source.name } }
    };
  }
  function open(repo: Repo, login: string, title: string, body: string, pull?: Thread['pull']) {
    const created_at = now();
    const thread: Thread = {
      number: repo.threads.length + 1, title, body, user: user(login), created_at, updated_at: created_at,
      replies: [], reviews: [], pull
    };
    repo.threads.push(thread);
    const item = view(repo, thread);
    event(repo, login, pull ? 'PullRequestEvent' : 'IssuesEvent', {
      action: 'opened', number: thread.number, [pull ? 'pull_request' : 'issue']: item
    }, created_at);
    return thread;
  }
  function reply(thread: Thread, login: string, body: string) {
    const comment = { id: ++id, user: user(login), body, created_at: now() };
    thread.replies.push(comment);
    thread.updated_at = comment.created_at;
    return comment;
  }
  function merge(repo: Repo, thread: Thread) {
    const { base, head, files, proposed } = patch(repo, thread);
    const item = commit(repo, 'main', repo.owner, thread.title, Object.fromEntries(files.map(path => [path, proposed[path]])));
    thread.pull!.merged = { base, head };
    thread.updated_at = now();
    event(repo, repo.owner, 'PullRequestEvent', {
      action: 'closed', number: thread.number, pull_request: view(repo, thread)
    }, thread.updated_at);
    return { merged: true, sha: item.sha };
  }
  function star(repo: Repo, login: string) {
    if (!repo.stars.has(login)) event(repo, login, 'WatchEvent', { action: 'started' });
    repo.stars.add(login);
  }

  const catalog = JSON.parse(read('catalog.json'));
  const files: Files = { 'examples/catalog.json': read('catalog.json'), 'examples/LICENSE.md': read('LICENSE.md') };
  for (const key of Object.keys(catalog.lessons)) files['examples/' + key + '.json'] = read(key + '.json');
  const original = create(home, files);
  let url = '';
  function demo() {
    function copy(owner: string, slug: string, source: string, title: string, uses?: Repo) {
      const course = { ...catalog.courses[source], title, ...(uses && { dependencies: { [uses.name]: main(uses) } }) };
      const units = Object.fromEntries(course.units.map((key: string) => [key, catalog.units[key]]));
      const ids: string[] = course.units.flatMap((key: string) => units[key].lessons);
      const lessons = Object.fromEntries(ids.map(key => [key, catalog.lessons[key]]));
      const data: Files = { 'examples/catalog.json': json({ courses: { [slug]: course }, units, lessons }) };
      for (const key of ids) data['examples/' + key + '.json'] = files['examples/' + key + '.json'];
      if (uses) {
        const { title, stamp, steps, held } = JSON.parse(uses.commits.get(main(uses))!.files['experience.json']);
        units[course.units[0]] = { ...units[course.units[0]], lessons: [...units[course.units[0]].lessons, 'number-line'] };
        data['examples/catalog.json'] = json({ courses: { [slug]: course }, units, lessons: { ...lessons, 'number-line': { stamp } } });
        data['examples/number-line.json'] = json({ title, experience: uses.name, steps, held });
      }
      const repo = create(owner + '/' + slug, data);
      repo.topics.push('leporo-course');
      return repo;
    }
    function share(name: string, item: object, page: string) {
      const repo = create(name, { 'experience.json': json(item), 'experience.html': page });
      repo.topics.push('leporo-experience');
      return repo;
    }
    const line = share('ada/number-line', about, html);
    const orbit = share('lin/orbit', {
      format: 'leporo-experience/1', title: 'Orbit', summary: 'Launch a satellite and see where gravity takes it.', stamp: 'mathematics',
      steps: [{
        type: 'activity', title: 'Stay at the same height',
        body: ['The planet pulls with `GM = 8`. Launch the satellite from `r = 2` so that its path is a circle.'],
        data: { gm: 8, radius: 2 }, solution: ['On a circle, gravity gives exactly the turn: `v² / r = GM / r²`.', 'So `v = √(GM / r) = √(8 / 2) = 2`.']
      }],
      held: {
        type: 'activity', title: 'A heavier planet',
        body: ['Now `GM = 27` and `r = 3`. Find the speed of the circular orbit.'],
        data: { gm: 27, radius: 3 }, solution: ['`v = √(GM / r) = √(27 / 3) = 3`.']
      }
    }, readFileSync(new URL('./fixtures/orbit.html', import.meta.url), 'utf8'));
    const ada = copy('ada', 'kitchen-maths', 'kitchen-spanish', 'Kitchen maths in Spanish', line);
    const lin = copy('lin', 'list-lab', 'python-lists', 'Python list lab');
    function propose(login: string, lesson: string, title: string, question: string) {
      const source = create(login + '/leporo', {}, original);
      const ref = 'leporo/' + lesson + '-abc123', path = 'examples/' + lesson + '.json';
      const data = JSON.parse(files[path]);
      data.steps[2].body = [question];
      source.branches.set(ref, main(original));
      commit(source, ref, login, title, { [path]: json(data) });
      return open(original, login, title, 'I tried the revised question with all four answers.', { source, ref });
    }
    propose('ada', 'least-squares', 'Clarify the zero intercept', 'For the two readings (1, 6) and (2, 7), which slope minimizes the sum of squared errors if the line must pass through (0, 0)?');
    merge(original, propose('lin', 'projection', 'Identify the direction vector', 'Project y = (7, 1) onto the line through the origin with direction x = (2, 1). Which scalar b gives the closest point p = bx?'));
    reply(open(original, 'noor', 'Can a residual be negative?', 'I got a negative residual on the second reading.'), 'ada', 'Yes. A negative residual means the prediction was too high.');
    reply(open(original, 'lin', 'What if the direction changes?', 'Does doubling x change the closest point?'), 'noor', 'The line stays the same and the coefficient halves.');
    for (const login of ['ada', 'lin', 'noor']) star(original, login);
    star(ada, 'lin');
    star(ada, 'noor');
    star(lin, 'ada');
    for (const login of ['ada', 'noor', 'migarci2']) star(orbit, login);
    star(line, 'lin');
    reply(open(orbit, 'noor', 'Could it show an ellipse?', 'I like watching it miss.'), 'lin', 'Try a speed of 1.7.');
  }

  const server = createServer(async (req, res) => {
    stats.maxActive = Math.max(stats.maxActive, ++active);
    res.on('close', () => active--);
    const get = req.method === 'GET', put = req.method === 'PUT', post = req.method === 'POST';
    function send(data: unknown, status = 200, type = 'application/json') {
      const body = type === 'application/json' ? JSON.stringify(data) : String(data);
      res.setHeader('content-type', type);
      if (get && status === 200) {
        const etag = '"' + hash(body) + '"';
        res.setHeader('etag', etag);
        if (req.headers['if-none-match'] === etag) {
          stats.revalidated++;
          status = 304;
        }
      }
      res.writeHead(status).end(body);
    }
    const fail = (status = 404) => send({ message: 'GitHub request refused.' }, status);
    try {
      if (req.headers.host !== new URL(url).host && req.headers.host !== 'localhost:' + new URL(url).port) return fail(403);
      await setImmediate();
      const { pathname, searchParams: q } = new URL(req.url!, url);
      const path = decodeURIComponent(pathname);
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 4_000_000) return fail(413);
      }
      const body = !raw ? {} : req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')
        ? Object.fromEntries(new URLSearchParams(raw)) : JSON.parse(raw);
      if (post && path === '/v1beta/interactions') {
        if (req.headers['x-goog-api-key'] !== gemini.key) return send({ error: { code: 'authentication', message: gemini.key } }, 401);
        gemini.calls.push(body);
        if (gemini.answer) return send(gemini.answer.body, gemini.answer.status);
        const sentences: string[] = JSON.parse(body.input).text.match(/[^.!?。]+[.!?。]?/g).map((s: string) => s.trim()).filter(Boolean).slice(0, 3);
        const concepts = sentences.map((summary, i) => ({
          id: 'demo-concept-' + hash(summary).slice(0, 8), title: summary.split(/\s+/).slice(0, 5).join(' ').slice(0, 80).replace(/[.!?。]$/, ''),
          summary: summary.slice(0, 700), requires: i ? ['demo-concept-' + hash(sentences[i - 1]).slice(0, 8)] : []
        }));
        return send({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify({ concepts }) }] }] });
      }
      if (get && path === '/login/oauth/authorize') {
        const redirect = q.get('redirect_uri')!, target = new URL(redirect);
        const challenge = q.get('code_challenge'), state = q.get('state'), person = q.get('person');
        if (q.get('client_id') !== 'demo' || !['localhost', '127.0.0.1'].includes(target.hostname)
          || !['http:', 'https:'].includes(target.protocol) || target.pathname !== '/api/callback'
          || !challenge || !state || q.get('code_challenge_method') !== 'S256') return fail(400);
        if (!person) {
          const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
          const inputs = [...q].map(([key, value]) => `<input type="hidden" name="${escape(key)}" value="${escape(value)}">`);
          const buttons = logins.map(name => `<button name="person" value="${name}">${name}</button>`);
          return send('<!DOCTYPE html><title>Leporo demo</title><h1>Sign in as</h1><form>' +
            inputs.join('') + buttons.join(' ') + '</form>', 200, 'text/html;charset=utf-8');
        }
        if (!logins.includes(person)) return fail(400);
        const token = q.get('scope')?.split(' ').includes('public_repo') ? tokens[person] : readTokens[person];
        const code = randomBytes(16).toString('hex');
        codes.set(code, { token, redirect, challenge });
        target.searchParams.set('code', code);
        target.searchParams.set('state', state);
        return res.writeHead(302, { location: target.href }).end();
      }
      if (post && path === '/login/oauth/access_token') {
        const auth = codes.get(body.code);
        codes.delete(body.code);
        if (!auth || body.client_id !== 'demo' || body.client_secret !== 'demo' || body.redirect_uri !== auth.redirect
          || createHash('sha256').update(body.code_verifier ?? '').digest('base64url') !== auth.challenge)
          return send({ error: 'bad_verification_code' });
        return send({ access_token: auth.token, scope: Object.values(tokens).includes(auth.token) ? 'public_repo' : '', token_type: 'bearer' });
      }

      if (limited) {
        res.setHeader('retry-after', limited);
        res.setHeader('x-ratelimit-remaining', '0');
        res.setHeader('x-ratelimit-reset', Math.ceil(Date.now() / 1000) + limited);
        limited = 0;
        return send({ message: 'API rate limit exceeded.' }, 403);
      }
      const app = get && req.headers.authorization === 'Basic ' + btoa('demo:demo');
      const token = app ? undefined : req.headers.authorization?.replace(/^(bearer|token) /i, '');
      const login = logins.find(name => tokens[name] === token || readTokens[name] === token);
      const write = login && token === tokens[login];
      if (!login && (token || !get || path.startsWith('/user/'))) return fail(401);
      if (!get && !write) return fail(403);
      if (login) res.setHeader('x-oauth-scopes', write ? 'public_repo' : '');
      const page = <T>(items: T[]) => {
        const count = Number(q.get('per_page') ?? 30), start = (Number(q.get('page') ?? 1) - 1) * count;
        return items.slice(start, start + count);
      };
      if (get && path === '/user') return login ? send(profile(login)) : fail(401);
      if (get && path.startsWith('/users/')) return logins.includes(path.slice(7)) ? send(profile(path.slice(7))) : fail();
      if (get && path === '/search/repositories') {
        const items = [...repos.values()].filter(r => r.topics.some(topic => q.get('q')!.startsWith('topic:' + topic + ' '))).map(r => details(r));
        items.sort((a, b) => q.get('sort') === 'updated' ? b.updated_at.localeCompare(a.updated_at) : b.stargazers_count - a.stargazers_count);
        return send({ items: page(items), total_count: items.length });
      }
      if (post && path === '/user/repos') {
        const name = login + '/' + body.name;
        if ([...repos.keys()].some(key => key.toLowerCase() === name.toLowerCase()))
          return send({ message: 'Repository creation failed.', errors: [{ field: 'name', code: 'custom', message: 'name already exists on this account' }] }, 422);
        if (body.private || !body.auto_init) return fail(422);
        return send(details(create(name, { 'README.md': '# ' + body.name + '\n' }), login), 201);
      }
      if (path.startsWith('/user/starred/')) {
        const repo = repos.get(path.slice('/user/starred/'.length));
        if (!repo || !login) return fail();
        if (put) star(repo, login);
        else if (req.method === 'DELETE') repo.stars.delete(login);
        else if (!get || !repo.stars.has(login)) return fail();
        return send({}, 204);
      }
      const [, root, owner, name, ...parts] = path.split('/');
      const repo = repos.get(owner + '/' + name);
      if (!repo || repo.ready > Date.now()) return fail();
      if (root === 'raw' && get) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        const text = resolve(repo, parts[0])?.files[parts.slice(1).join('/')];
        return typeof text === 'string' ? send(text, 200, 'text/plain;charset=utf-8') : fail();
      }
      if (root !== 'repos') return fail();
      const route = parts.join('/'), push = login === repo.owner;
      if (get && !route) return send(details(repo, login));
      if (get && route === 'events') return send(page(repo.events));
      const commits = [...history(repo, main(repo))];
      if (get && route === 'contributors') {
        const authors = new Set(commits.map(c => c.author));
        return send([...authors].map(login => ({ ...user(login), contributions: commits.filter(c => c.author === login).length })));
      }
      const info = (c: Commit) => ({
        sha: c.sha, author: user(c.author), commit: { message: c.message, author: { name: c.author, date: c.at }, committer: { date: c.at } }
      });
      const changes = (c: Commit) => changed(c.parent ? repo.commits.get(c.parent)!.files : {}, c.files);
      if (get && route === 'commits') {
        const prefix = q.get('path');
        return send(page(commits.filter(c => !prefix || changes(c).some(name => name.startsWith(prefix))).map(info)));
      }
      if (get && parts[0] === 'commits') {
        const c = resolve(repo, parts[1]);
        return c ? send({ ...info(c), files: changes(c).map(filename => ({ filename })) }) : fail();
      }
      if (get && parts[0] === 'compare') {
        const [base, head] = parts[1].split('...');
        const c = common(repo, base, head);
        return c ? send({ merge_base_commit: info(c) }) : fail();
      }
      if (get && route === 'forks') {
        return send(page([...repos.values()].filter(r => r.parent === repo).map(r => details(r, login))));
      }
      if (post && route === 'forks') {
        if (body.name !== undefined && !/^[a-z0-9-]+$/.test(body.name)) return fail(422);
        const dest = login + '/' + (body.name ?? name);
        if (push || repos.has(dest)) return fail(422);
        const fork = create(dest, {}, repo);
        fork.ready = Date.now() + 100;
        return send(details(fork, login), 202);
      }
      if (post && route === 'git/refs') {
        if (!push) return fail(403);
        const ref = body.ref.slice('refs/heads/'.length);
        if (!body.ref.startsWith('refs/heads/') || !repo.commits.has(body.sha) || repo.branches.has(ref)) return fail(422);
        repo.branches.set(ref, body.sha);
        return send({ ref: body.ref, object: { sha: body.sha } }, 201);
      }
      if (parts[0] === 'contents') {
        const file = parts.slice(1).join('/'), ref = (get ? q.get('ref') : body.branch) ?? 'main';
        const c = resolve(repo, ref);
        if (!c) return fail();
        const value = c.files[file], sha = value === undefined ? undefined : blob(value);
        if (get) return value === undefined ? fail() : send({
          type: 'file', path: file, sha, encoding: 'base64', content: Buffer.from(value).toString('base64')
        });
        if (!put || !push) return fail(403);
        if (!repo.branches.has(ref) || body.sha !== sha) return fail(409);
        const data = Buffer.from(body.content, 'base64').toString();
        const item = commit(repo, ref, repo.owner, body.message, { [file]: data });
        return send({ content: { sha: blob(data), path: file }, commit: info(item) }, sha ? 200 : 201);
      }
      if (put && route === 'topics') {
        if (!push) return fail(403);
        repo.topics = body.names;
        return send({ names: repo.topics });
      }
      const issues = parts[0] === 'issues';
      if (!issues && parts[0] !== 'pulls') return fail();
      if (parts.length === 1) {
        if (get) {
          const state = q.get('state') ?? 'open';
          const rows = repo.threads.filter(t => issues || t.pull).map(t => {
            const item = view(repo, t, issues);
            const { comments, ...short } = item;
            return issues ? item : short;
          });
          return send(page(rows.filter(t => state === 'all' || t.state === state).reverse()));
        }
        if (post && login) {
          if (issues) return send(view(repo, open(repo, login, body.title, body.body)), 201);
          const [who, branch] = body.head.split(':');
          const source = branch ? [...repos.values()].find(r => r.owner === who && r.parent === repo) : repo;
          const ref = branch || who;
          if (!source || source.owner !== login || !source.branches.has(ref) || source.commits !== repo.commits || body.base !== 'main') return fail(422);
          return send(view(repo, open(repo, login, body.title, body.body, { source, ref })), 201);
        }
      }
      const thread = repo.threads[Number(parts[1]) - 1];
      if (!thread || (!issues && !thread.pull)) return fail();
      if (get && parts.length === 2) return send(view(repo, thread, issues));
      if (issues && parts[2] === 'comments') {
        if (get) return send(page(thread.replies));
        if (post && login) return send(reply(thread, login, body.body), 201);
      }
      if (issues) return fail();
      const { files, head, mergeable } = patch(repo, thread);
      if (get && parts[2] === 'files') return send(page(files.map(filename => ({ filename, status: 'modified' }))));
      if (parts[2] === 'reviews') {
        if (get) return send(page(thread.reviews));
        if (post && login) {
          if (head !== body.commit_id) return fail(409);
          const state = new Map([['APPROVE', 'APPROVED'], ['REQUEST_CHANGES', 'CHANGES_REQUESTED'], ['COMMENT', 'COMMENTED']]).get(body.event);
          if (!state || (state !== 'COMMENTED' && login === thread.user.login)) return fail(422);
          const submitted_at = now();
          const review = { id: ++id, user: user(login), body: body.body, state, submitted_at, created_at: submitted_at, commit_id: head };
          thread.reviews.push(review);
          thread.updated_at = submitted_at;
          return send(review, 200);
        }
      }
      if (put && parts[2] === 'merge') {
        if (!push) return fail(403);
        if (head !== body.sha || !mergeable) return fail(409);
        if (body.merge_method !== 'squash' || thread.pull!.merged) return fail(405);
        return send(merge(repo, thread));
      }
      return fail();
    } catch {
      return fail(400);
    }
  });
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not bind fake GitHub.');
  url = 'http://127.0.0.1:' + address.port;
  if (seed) demo();
  clock = Date.now() - 1000;
  const env = {
    GITHUB_API: url, GITHUB_WEB: url, GITHUB_RAW: url + '/raw',
    GITHUB_CLIENT_ID: 'demo', GITHUB_CLIENT_SECRET: 'demo', SESSION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    GEMINI_API: url, GEMINI_API_KEY: gemini.key
  };
  return {
    url, env, tokens, readTokens, stats, gemini,
    close: () => new Promise<void>(resolve => server.close(() => resolve())),
    limit(seconds: number) { limited = seconds; },
    breakCatalog(name: string) {
      const repo = repos.get(name)!;
      commit(repo, 'main', repo.owner, 'Break catalog', { 'examples/catalog.json': '{' });
    },
    /** Opens a request that pins another commit in the catalog of a course. */
    repin(login: string, name: string, dependency: string, sha: string) {
      const target = repos.get(name)!, source = create(login + '/' + name.split('/')[1], {}, target);
      const catalog = JSON.parse(target.commits.get(main(target))!.files['examples/catalog.json']);
      for (const course of Object.values<any>(catalog.courses)) course.dependencies[dependency] = sha;
      source.branches.set('pin', main(target));
      commit(source, 'pin', login, 'Use a faster version', { 'examples/catalog.json': json(catalog) });
      return open(target, login, 'Use a faster version', '', { source, ref: 'pin' }).number;
    },
    moveHead(name: string, number: number) {
      const { source, ref } = repos.get(name)!.threads[number - 1].pull!;
      commit(source, ref, source.owner, 'Update branch', { 'README.md': 'Further changes\n' });
    }
  };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { port: { type: 'string', default: '4401' }, demo: { type: 'boolean' } } });
  const { env } = await startFakeGitHub({ port: Number(values.port), seed: values.demo });
  console.log('Fake GitHub listening on ' + env.GITHUB_API + '\nStart Leporo in another terminal with');
  console.log('env -u LEPORO_GITHUB_TOKEN HOST=127.0.0.1 ' + Object.entries(env).map(([k, v]) => k + '=' + v).join(' ') + ' node cloud/serve.ts --port 4400');
}
