import { authentication } from './auth.ts';
import { fields, fork, load, propose, publish, text, titleBody, moves } from './courses.ts';
import * as shared from './experiences.ts';
import * as gemini from './gemini.ts';
import { activity, experiences, head, list, metadata, newest, person, profile, search, starred } from './discover.ts';
import { check, encode, github, owner, Problem, readJson, repoPath, sha, type Env, type GitHub } from './github.ts';
import courses from './validator.ts';

export type { Env };
export const headers: Record<string, string> = {
  'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  'content-security-policy': "connect-src 'self' https://api.github.com https://raw.githubusercontent.com; " +
    "frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
};

function thread(item: any) {
  return {
    number: item.number, title: item.title, body: item.body ?? '', author: person(item.user),
    createdAt: item.created_at, updatedAt: item.updated_at, comments: item.comments ?? 0
  };
}

function pull(item: any) {
  return { ...thread(item), state: item.merged_at || item.merged ? 'merged' : item.state, draft: !!item.draft };
}

function topic(item: any) {
  return { ...thread(item), open: item.state === 'open', labels: item.labels.map((label: any) => label.name) };
}

function comment(item: any) {
  return { id: item.id, author: person(item.user), body: item.body ?? '', at: item.created_at };
}

function review(item: any) {
  const verdict = item.state === 'APPROVED' ? 'approved' : item.state === 'CHANGES_REQUESTED' ? 'changes' : 'comment';
  return { ...comment(item), at: item.submitted_at, review: verdict };
}

async function history(gh: GitHub, base: string, whole: boolean) {
  const entries: any[] = await gh(base + '/commits?' + (whole ? '' : 'path=examples%2F&') + 'per_page=20');
  const commits = await Promise.all(entries.slice(0, 20).map(async item => {
    const ref = sha(item.sha);
    const { files } = whole ? { files: [] } : await gh(base + '/commits/' + ref);
    const lessons = new Set<string>();
    for (const { filename, previous_filename } of files) {
      for (const file of [filename, previous_filename]) {
        const id = /^examples\/([^/]+)\.json$/.exec(file)?.[1];
        if (courses.slug(id) && id !== 'catalog') lessons.add(id);
      }
    }
    return {
      sha: ref, lessons: [...lessons], title: item.commit.message.split('\n')[0],
      at: item.commit.author.date, author: person(item.author)
    };
  }));
  return { commits };
}

function json(data: unknown, status = 200) {
  return Response.json(data, { status });
}

async function route(request: Request, env: Env) {
  const url = new URL(request.url);
  const { pathname, searchParams } = url;
  const { method } = request;
  const get = method === 'GET', post = method === 'POST';
  if (!get && (request.headers.get('origin') !== url.origin ||
      request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')) {
    throw new Problem('forbidden', 403);
  }
  const input = get ? undefined : await readJson(request);
  const gh = github(env);
  const auth = authentication(request, env, gh);
  if (get && pathname === '/api/login') return auth.redirect(false);
  if (get && pathname === '/api/callback') return auth.redirect(true);
  if (post && pathname === '/api/logout') {
    fields(input);
    return auth.logout();
  }
  if (get && pathname === '/api/me') {
    const user = await auth.session().catch(() => null);
    return json({
      person: user ? person(user) : null, name: user?.name, write: !!user?.write, local: auth.local, signin: auth.signin
    });
  }
  if (get && pathname === '/api/tutor') return json(gemini.abilities(env));
  if (get && pathname === '/api/courses') return json(await search(gh, searchParams));
  if (get && pathname === '/api/experiences') return json(await experiences(gh, searchParams));
  const profilePath = /^\/api\/people\/([^/]+)$/.exec(pathname);
  if (get && profilePath) {
    check(owner.test(profilePath[1]));
    return json(await profile(gh, profilePath[1]));
  }

  const user = await auth.session();
  const token = user?.token;
  if (get && pathname === '/api/activity') {
    const following = searchParams.get('following');
    check(!following || following === '1' || following === '0');
    return json(await activity(gh, following === '1', token));
  }
  const ability = /^\/api\/(extract|judge|speak|listen)$/.exec(pathname);
  if (post && ability) return gemini.request(env, ability[1], user?.login ?? '', input);
  if (!get) {
    if (!user) throw new Problem('signin', 401);
    if (!user.write) throw new Problem('scope', 403);
    if (post && pathname === '/api/courses') return json(await publish(gh, user, input), 201);
    if (post && pathname === '/api/experiences') return json(await shared.publish(gh, user, input), 201);
  }
  const match = /^\/api\/repos\/([^/]+\/[^/]+)(?:\/([^/]+)(?:\/([^/]+)(?:\/([^/]+))?)?)?$/.exec(pathname);
  if (!match) throw new Problem('missing', 404);
  const [, fullName, area, id, action] = match;
  const repo = repoPath(fullName);
  const base = '/repos/' + repo;
  if (get && area === 'courses' && id && !action) {
    const ref = searchParams.get('ref');
    return json(await load(gh, repo, ref === null ? await head(gh, repo) : sha(ref), id));
  }
  if (get && area === 'experience' && !id) {
    const ref = searchParams.get('ref'), latest = await head(gh, repo);
    return json(await shared.load(gh, repo, latest, ref === null ? latest : sha(ref)));
  }
  const info = await gh(base, { token });
  if (info.private !== false || info.full_name?.toLowerCase() !== repo.toLowerCase()) throw new Problem('missing', 404);
  const canMerge = !!token && info.permissions?.push === true;
  if (get && !area) {
    const [meta, star, people] = await Promise.all([
      metadata(gh, info), starred(gh, repo, token), list(gh, base + '/contributors')
    ]);
    return json({
      ...meta, topics: Math.max(0, info.open_issues_count - meta.pulls), license: info.license?.spdx_id,
      starred: star, canMerge, people: people.map(u => ({ ...person(u), commits: u.contributions }))
    });
  }
  if (!id && area === 'star' && (method === 'PUT' || method === 'DELETE')) {
    fields(input);
    await gh('/user/starred/' + repo, { token, method });
    return json({ starred: method === 'PUT', stars: (await gh(base, { token })).stargazers_count });
  }
  if (post && !id && area === 'fork') {
    fields(input);
    return json({ repo: await fork(gh, info, user!) });
  }
  if (get && !id && area === 'history') return json(await history(gh, base, searchParams.get('all') === '1'));
  if (post && !id && area === 'proposals') {
    return json(await propose(gh, repo, info, user!, input, env.GITHUB_WEB || 'https://github.com'), 201);
  }
  if (post && !id && area === 'experience') {
    return json(await shared.propose(gh, repo, info, user!, input, env.GITHUB_WEB || 'https://github.com'), 201);
  }
  if (area !== 'topics' && area !== 'pulls') throw new Problem('missing', 404);
  const issues = area === 'topics';
  const path = base + (issues ? '/issues' : '/pulls');
  if (get && !id) {
    const state = searchParams.get('state') ?? 'open';
    check(['open', 'closed'].includes(state));
    const query = '?state=' + encode(state);
    const items = await list(gh, path + query);
    if (issues) return json({ topics: items.filter(item => !item.pull_request).map(topic) });
    // GitHub omits comment counts from its pull list, but includes them on the corresponding issues.
    if (items.some(item => item.comments === undefined)) {
      const counts = new Map((await list(gh, base + '/issues' + query)).map(issue => [issue.number, issue.comments]));
      for (const item of items) item.comments = counts.get(item.number);
    }
    return json({ pulls: items.map(pull) });
  }
  if (post && issues && !id) {
    fields(input, 'title', 'body');
    return json({ topic: topic(await gh(path, { token, method, body: titleBody(input) })) }, 201);
  }
  check(id && /^[1-9]\d{0,9}$/.test(id));
  const detail = path + '/' + encode(id);
  const comments = base + '/issues/' + encode(id) + '/comments';
  const item = await gh(detail, { token: get ? undefined : token });
  if (issues && item.pull_request) throw new Problem('missing', 404);
  if (get && !action) {
    const conversation = (await list(gh, comments)).map(comment);
    if (issues) return json({ topic: topic(item), conversation });
    const target = sha(item.base.sha), tip = sha(item.head.sha);
    const [files, reviews, comparison] = await Promise.all([
      list(gh, detail + '/files'), list(gh, detail + '/reviews'),
      gh(base + '/compare/' + target + '...' + tip + '?per_page=1')
    ]);
    const from = sha(comparison.merge_base_commit.sha), source = repoPath(item.head.repo.full_name);
    return json({
      pull: { ...pull(item), files: files.map(f => f.filename) },
      base: { repo, sha: from }, head: { repo: source, sha: tip },
      // Without an answer the page can’t show what the request does, so it doesn’t offer to merge it.
      moves: files.some(f => f.filename === 'examples/catalog.json') ? await moves(gh, [repo, from], [source, tip]).catch(() => null) : [],
      conversation: conversation.concat(reviews.filter(r => r.submitted_at).map(review)).sort(newest).reverse(),
      mergeable: item.mergeable ?? null, canMerge
    });
  }
  if (post && action === 'comments') {
    fields(input, 'body');
    text(input.body);
    return json({ comment: comment(await gh(comments, { token, method, body: input })) }, 201);
  }
  if (post && !issues && action === 'reviews') {
    fields(input, 'body', 'sha', 'verdict');
    const events = new Map([['approve', 'APPROVE'], ['changes', 'REQUEST_CHANGES'], ['comment', 'COMMENT']]);
    const event = events.get(input.verdict);
    check(event);
    text(input.body, 65536, input.verdict === 'approve');
    const commit_id = sha(input.sha);
    if (commit_id !== item.head.sha) throw new Problem('conflict', 409);
    const result = await gh(detail + '/reviews', { token, method, body: { commit_id, event, body: input.body } });
    return json({ comment: review(result) }, 201);
  }
  if (post && !issues && action === 'merge') {
    fields(input, 'sha');
    if (!canMerge) throw new Problem('forbidden', 403);
    const result = await gh(detail + '/merge', { token, method: 'PUT', body: { sha: sha(input.sha), merge_method: 'squash' } });
    if (!result.merged) throw new Problem('conflict', 409);
    return json({ merged: true, sha: sha(result.sha) });
  }
  throw new Problem('missing', 404);
}

export async function handle(request: Request, env: Env): Promise<Response> {
  let response;
  try {
    response = await route(request, env);
  } catch (error) {
    const { code, message, status, retryAfter } = error instanceof Problem ? error : new Problem('github', 502);
    response = json({ error: { code, message, retryAfter } }, status);
    if (retryAfter) response.headers.set('retry-after', String(retryAfter));
  }
  for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
  return response;
}
