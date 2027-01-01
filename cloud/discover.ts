import { catalog, lessonIds } from './courses.ts';
import { about } from './experiences.ts';
import { check, encode, official, optional, Problem, repoPath, sha, type GitHub } from './github.ts';

export const person = (user: any) => ({ login: typeof user?.login === 'string' ? user.login : 'ghost' });
export const newest = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
export const starred = async (gh: GitHub, repo: string, token?: string) =>
  !!token && !!await optional(gh('/user/starred/' + repoPath(repo), { token }));

export async function list(gh: GitHub, path: string) {
  const rows: any[] = [];
  for (let page = 1; ; page++) {
    const data = await gh(path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + page);
    check(Array.isArray(data));
    rows.push(...data);
    if (data.length < 100) return rows;
  }
}

export async function head(gh: GitHub, repo: string) {
  return sha((await gh('/repos/' + repoPath(repo) + '/commits?per_page=1'))[0]?.sha);
}

export async function metadata(gh: GitHub, info: any) {
  const repo = repoPath(info.full_name);
  const [commit, pulls] = await Promise.all([
    head(gh, repo), info.open_issues_count === 0 ? [] : list(gh, '/repos/' + repo + '/pulls?state=open')
  ]);
  return {
    repo, sha: commit, owner: person(info.owner), stars: info.stargazers_count, forks: info.forks_count,
    pulls: pulls.length, updatedAt: info.updated_at, forkOf: info.parent && repoPath(info.parent.full_name)
  };
}

type Topic = 'leporo-course' | 'leporo-experience';
async function cards(gh: GitHub, item: any, topic: Topic): Promise<any[]> {
  try {
    const repo = repoPath(item.full_name);
    const info = item.fork ? await gh('/repos/' + repo) : item;
    if (info.private !== false || (repo !== official && !info.topics?.includes(topic))) return [];
    const meta = await metadata(gh, info);
    if (topic === 'leporo-experience') {
      const { title, summary, stamp } = await about(gh, repo, meta.sha);
      return [{ ...meta, title, summary, stamp }];
    }
    const index = await catalog(gh, repo, meta.sha);
    return Object.entries(index.courses).map(([id, course]) => ({
      ...meta, id, ...course, units: course.units.length, lessons: lessonIds(index, id).length
    }));
  } catch (error) {
    if (error instanceof Problem && error.code === 'limited') throw error;
    return [];
  }
}

async function discover(gh: GitHub, recent = false, topic: Topic = 'leporo-course') {
  const q = encode('topic:' + topic + ' is:public fork:true');
  const [search, home] = await Promise.all([
    gh('/search/repositories?q=' + q + '&sort=' + (recent ? 'updated' : 'stars') + '&per_page=30'),
    topic === 'leporo-course' ? optional(gh('/repos/' + official)) : null
  ]);
  const repos = [home, ...search.items.filter((item: any) => item?.full_name !== official)].filter(Boolean).slice(0, 30);
  const courses = (await Promise.all(repos.map(item => cards(gh, item, topic)))).flat();
  return courses.sort((a, b) => recent ? b.updatedAt.localeCompare(a.updatedAt) : b.stars - a.stars);
}

export async function experiences(gh: GitHub, params: URLSearchParams) {
  const sort = params.get('sort') ?? 'popular';
  check(['popular', 'recent'].includes(sort));
  return { experiences: await discover(gh, sort === 'recent', 'leporo-experience') };
}

export async function search(gh: GitHub, params: URLSearchParams) {
  const sort = params.get('sort') ?? 'popular';
  const query = (params.get('q') ?? '').trim().toLowerCase();
  check(['popular', 'recent'].includes(sort) && query.length <= 256);
  const all = await discover(gh, sort === 'recent');
  const courses = all.filter(c => [c.repo, c.id, c.title, c.summary].join(' ').toLowerCase().includes(query));
  return { courses };
}

function event(repo: string, item: any) {
  if (item.actor?.type === 'Bot' || !item.actor?.login || /\[bot\]$/i.test(item.actor.login)) return;
  const data = item.payload;
  const entry = { repo, actor: person(item.actor), at: item.created_at };
  switch (item.type) {
    case 'PullRequestEvent': {
      const pr = data.pull_request;
      const merged = data.action === 'merged' || (data.action === 'closed' && (pr?.merged || pr?.merged_at));
      if (!merged && data.action !== 'opened') return;
      return { ...entry, kind: merged ? 'pull-merged' : 'pull-opened', number: data.number ?? pr?.number, title: pr?.title };
    }
    case 'IssuesEvent':
    case 'IssueCommentEvent':
      if (!data.issue?.pull_request && ['opened', 'created'].includes(data.action)) {
        return { ...entry, kind: 'discussion', number: data.issue?.number, title: data.issue?.title };
      }
      return;
    case 'PushEvent': return { ...entry, kind: 'commit', title: data.commits?.at(-1)?.message?.split('\n')[0] };
    case 'WatchEvent': return { ...entry, kind: 'star' };
    case 'ForkEvent': return { ...entry, kind: 'fork' };
  }
}

export async function activity(gh: GitHub, following: boolean, token?: string) {
  if (following && !token) throw new Problem('signin', 401);
  const repos = new Set((await discover(gh)).map(c => c.repo));
  const groups = await Promise.all([...repos].map(async repo => {
    if (following && !await starred(gh, repo, token)) return [];
    const items: any[] = await gh('/repos/' + repo + '/events');
    return items.map(item => event(repo, item)).filter(item => item !== undefined);
  }));
  return { activity: groups.flat().sort(newest).slice(0, 30) };
}

export async function profile(gh: GitHub, login: string) {
  const user = await gh('/users/' + encode(login));
  const [all, made] = await Promise.all([discover(gh), discover(gh, false, 'leporo-experience')]);
  const repos = new Set([...all, ...made].map(c => c.repo));
  const groups = await Promise.all([...repos].map(async repo => {
    const pulls = await list(gh, '/repos/' + repo + '/pulls?state=closed');
    return pulls.filter(p => p.merged_at && p.user?.login === user.login).map(p => ({
      kind: 'pull-merged', repo, actor: person(user), at: p.merged_at, title: p.title, number: p.number
    }));
  }));
  return {
    person: person(user), name: user.name ?? undefined, bio: user.bio ?? undefined,
    courses: all.filter(c => c.owner.login === user.login), experiences: made.filter(c => c.owner.login === user.login), merged: groups.flat().sort(newest)
  };
}
