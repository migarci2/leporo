import type { Shared } from '../src/app/model.ts';
import type { Session } from './auth.ts';
import { fields, json, publishFiles, request, titleBody } from './courses.ts';
import { check, encode, Problem, repoPath, sha, type GitHub } from './github.ts';
import courses from './validator.ts';

const invalid = new Problem('invalid', 422, 'Check the example lesson and the page, then try again.');

/** experience.json. It says what a repository shares, without any of its code. */
export async function about(gh: GitHub, repo: string, commit: string): Promise<Shared> {
  const item = await gh('/' + repoPath(repo) + '/' + sha(commit) + '/experience.json', { raw: true });
  if (!courses.shared(item, repo)) throw invalid;
  return item;
}

/** The page travels inside JSON, so this site never serves it as a document of its own. */
export async function load(gh: GitHub, repo: string, head: string, commit = head) {
  const [item, html, comparison] = await Promise.all([
    about(gh, repo, commit),
    gh('/' + repoPath(repo) + '/' + sha(commit) + '/experience.html', { raw: true, text: true }) as Promise<string>,
    commit === head ? null : gh('/repos/' + repoPath(repo) + '/compare/' + head + '...' + commit + '?per_page=1').catch(() => null)
  ]);
  if (html.length > courses.maxPage) throw invalid;
  // GitHub also serves the commits of a fork under the address of its parent. Say when the owner never accepted one.
  return { repo, sha: commit, about: item, html, accepted: commit === head || comparison?.merge_base_commit?.sha === commit };
}

function files(repo: string, input: any) {
  if (!courses.shared(input.about, repo) || typeof input.html !== 'string' || !input.html.trim() || input.html.length > courses.maxPage) {
    throw invalid;
  }
  return { 'experience.json': json(input.about), 'experience.html': input.html };
}

export async function publish(gh: GitHub, session: Session, input: any) {
  fields(input, 'name', 'about', 'html');
  const repo = session.login + '/' + input.name;
  const code = files(repoPath(repo), input), { title, summary } = input.about as Shared;
  const license = 'MIT License\n\nCopyright (c) ' + new Date().getFullYear() + ' ' + session.login + '\n\n' + mit;
  await publishFiles(gh, session, input.name, 'leporo-experience', {
    'README.md': '# ' + title + '\n\n' + (summary ? summary + '\n\n' : '') + 'A [Leporo](https://github.com/migarci2/leporo) experience. Any course can use it.\n',
    LICENSE: license, ...code
  });
  return { repo };
}

export async function propose(gh: GitHub, repo: string, info: any, session: Session, input: any, web: string) {
  fields(input, 'sha', 'about', 'html', 'title', 'body');
  const text = titleBody(input), ref = sha(input.sha), edits = files(repo, input);
  const base = '/repos/' + repoPath(repo) + '/contents/';
  const changes: Parameters<typeof request>[5]['changes'] = [];
  for (const [path, data] of Object.entries(edits)) {
    const before = await gh('/' + repoPath(repo) + '/' + ref + '/' + path, { raw: true, text: true });
    if (before !== data) changes.push({ path, data, blob: sha((await gh(base + encode(path) + '?ref=' + ref)).sha) });
  }
  check(changes.length);
  return request(gh, repo, info, session, web, { ...text, ref, branch: 'experience', changes });
}

const mit = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
