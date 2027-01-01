import type { Copy, Library } from './model';

export const repository = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,99}$/;
const revision = /^[0-9a-f]{40}$/i;
const limit = 2_000_000;

function jsonReader(signal: AbortSignal) {
  let budget = limit;
  return async function get(url: string) {
    const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
    if (!response.ok || !response.body) {
      throw new Error('Could not read the public course. Check the repository, commit and course files.');
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      budget -= value.byteLength;
      if (budget < 0) {
        await reader.cancel();
        throw new Error('The course exceeds the 2 MB import limit.');
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  };
}

export async function openRepo(repo: string, ref: string | null, signal: AbortSignal) {
  if (!repository.test(repo)) throw new Error('Use a public GitHub repository such as migarci2/leporo.');
  if (ref !== null && !revision.test(ref)) throw new Error('Use a full Git commit ID.');
  const get = jsonReader(signal);
  // Resolve HEAD once. A push between two requests must not mix two revisions.
  const sha = ref ?? (await get('https://api.github.com/repos/' + repo + '/commits?per_page=1'))[0]?.sha;
  if (typeof sha !== 'string' || !revision.test(sha)) throw new Error('Could not resolve the Git commit.');
  const url = 'https://raw.githubusercontent.com/' + repo + '/' + sha + '/examples/';
  const index = await get(url + 'catalog.json') as Library;
  const ids = Object.keys(index.courses);
  if (Array.isArray(index.courses) || !ids.length || !ids.every(LeporoCourses.slug)) throw new Error('No courses found in this repository.');
  async function load(id: string): Promise<Copy> {
    if (!ids.includes(id)) throw new Error('The requested course is missing from this revision.');
    const units = index.courses[id].units;
    if (!Array.isArray(units) || !units.every(LeporoCourses.slug) || new Set(units).size !== units.length) {
      throw new Error('Invalid unit list.');
    }
    const names = new Set(units.flatMap(key => {
      const lessons = index.units[key]?.lessons;
      if (!Array.isArray(lessons) || !lessons.every(LeporoCourses.slug)) throw new Error('Invalid lesson list.');
      return lessons;
    }));
    if (names.size > 128) throw new Error('Use the CLI for courses with more than 128 lessons.');
    const lessons: Library['lessons'] = {};
    for (const name of names) {
      if (!LeporoCourses.slug(name) || !Object.hasOwn(index.lessons, name)) throw new Error('Invalid lesson ID.');
      const meta = index.lessons[name], lesson = await get(url + name + '.json');
      // Metadata belongs to the catalog. pack() checks the plugin's own fields.
      if (!meta || typeof meta !== 'object' || Array.isArray(meta) || Object.keys(meta).some(k => k !== 'stamp' && k !== 'summary') ||
          !lesson || typeof lesson !== 'object' || Array.isArray(lesson) || Object.hasOwn(lesson, 'stamp') || Object.hasOwn(lesson, 'summary')) {
        throw new Error('Unsupported lesson fields.');
      }
      lessons[name] = { ...meta, ...lesson };
    }
    return LeporoCourses.pack({ ...index, lessons }, id);
  }
  const courses = ids.map(id => {
    const title = index.courses[id].title;
    if (typeof title !== 'string' || !title.trim()) throw new Error('Missing course title.');
    return { id, title };
  });
  return { repo, sha, courses, load };
}

export interface Proposal { number: number; title: string; user: { login: string } }
export async function review(repo: string, id: string, number: string | null, signal: AbortSignal) {
  if (!repository.test(repo) || !LeporoCourses.slug(id)) throw new Error('Invalid repository or course.');
  const url = 'https://api.github.com/repos/' + repo;
  const get = jsonReader(signal);
  if (!number) {
    const list: Proposal[] = await get(url + '/pulls?state=open&sort=updated&per_page=20');
    if (!Array.isArray(list)) throw new Error('Could not read the proposal list.');
    return { list };
  }
  if (!/^[1-9][0-9]{0,9}$/.test(number)) throw new Error('Invalid pull request number.');
  const pr = await get(url + '/pulls/' + number);
  if (!revision.test(pr.base.sha) || !revision.test(pr.head.sha) || !repository.test(pr.head.repo.full_name)) {
    throw new Error('This revision is unavailable.');
  }
  // Diff against the point of divergence, so later target-branch edits stay out of the proposal.
  const comparison = await get(url + '/compare/' + pr.base.sha + '...' + pr.head.sha + '?per_page=1');
  const base = comparison.merge_base_commit.sha;
  if (!revision.test(base)) throw new Error('The common starting commit is unavailable.');
  async function snapshot(owner: string, sha: string) {
    const remote = await openRepo(owner, sha, signal);
    return remote.courses.some(course => course.id === id) ? remote.load(id) : undefined;
  }
  const [before, after] = await Promise.all([snapshot(repo, base), snapshot(pr.head.repo.full_name, pr.head.sha)]);
  return { proposal: pr as Proposal, before, after, sha: String(pr.head.sha) };
}
