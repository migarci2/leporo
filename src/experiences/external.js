/* An experience that someone published in their own repository, such as ada/orbit.
   A course names it in `dependencies` with the exact commit, so its code cannot change under a learner. */
import { fields, list, record, text } from './schema.js';
import { play, small } from './frame.js';
import { pages } from './pages.js';
import { keep, kept } from './store.js';
import tutor from './tutor.json' with { type: 'json' };
export { keep, kept, pages, play };

export const repository = /^[a-z\d][a-z\d-]{0,38}\/[a-z\d_-][a-z\d_.-]{0,99}$/i;
export const revision = /^[a-f\d]{40}$/;
export const maxPage = 1_000_000;

const clean = value => typeof value === 'string' ? !/[\0\ud800-\udfff]/u.test(value)
  : !value || typeof value !== 'object' || Object.entries(value).every(entry => entry[0] !== '__proto__' && entry.every(clean));
const validStep = step => fields(step, ['type', 'title', 'body', 'data', 'solution', 'media'])
  && step.type === 'activity' && text(step.title) && list(step.solution, text)
  && record(step.data) && clean(step.data) && small(step.data, 16384) !== undefined;

/** The experiences that the lessons of a course need, in order. */
export const needs = lessons => [...new Set(lessons.flatMap(lesson =>
  [lesson, ...lesson.steps, lesson.held, ...(lesson.reviews ?? [])].map(item => item.experience).filter(id => repository.test(id))))];

/** experience.json describes what a repository shares and carries one complete example lesson. */
export function manifest(item) {
  return fields(item, ['format', 'title', 'summary', 'stamp', 'steps', 'held']) && item.format === 'leporo-experience/1';
}

const source = (repo, sha) => 'https://raw.githubusercontent.com/' + repo + '/' + sha + '/experience.html';

export async function download(repo, sha) {
  if (!repository.test(repo) || !revision.test(sha)) throw new Error('This course doesn’t say which version to use.');
  const response = await fetch(source(repo, sha), { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' }).catch(() => null);
  if (!response?.ok || Number(response.headers.get('content-length')) > maxPage) throw new Error('Couldn’t load this activity from GitHub.');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let html = '';
  for (let part; !(part = await reader.read()).done && html.length <= maxPage;) html += decoder.decode(part.value, { stream: true });
  html += decoder.decode();
  if (!html.trim() || html.length > maxPage) { reader.cancel(); throw new Error('Couldn’t load this activity from GitHub.'); }
  await keep(repo, sha, html);
  return html;
}

// The order of the keys doesn’t make a problem new.
const prompt = ({ body, data }) => JSON.stringify([body, data], (_, value) => value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1)) : value);
const activity = (id, name = id, valid = () => true) => ({
  id,
  name,
  fields: [],
  validStep: step => validStep(step) && valid(step.data),
  validate: ({ steps, held, reviews = [] }) => steps.length <= 24 && [...steps, held, ...reviews].every(step => validStep(step) && valid(step.data)),
  prompt,
  graded: () => true,
  canOpen: () => true,
  validAnswer: (_, answer) => fields(answer, ['passed', 'value']) && typeof answer.passed === 'boolean'
    && (answer.value === undefined || small(answer.value) !== undefined),
  validDraft: (_, draft) => fields(draft, ['value']) && small(draft.value) !== undefined,
  correct: (_, answer) => answer.passed,
  heading: step => step.title,
  render
});
export const external = id => activity(id);

const { limits } = tutor;
const language = value => typeof value === 'string' && /^[a-z]{2,3}(-[a-zA-Z\d]{2,8})*$/.test(value);
export const teach = activity('teach', 'Teach the hare', data => fields(data, ['points', 'lang'])
  && list(data.points, point => text(point) && point.length <= limits.point) && data.points.length <= limits.points
  && (data.lang === undefined || language(data.lang)));
export const dictation = activity('dictation', 'Dictation', data => fields(data, ['text', 'lang'])
  && text(data.text) && data.text.length <= limits.speak && !/\p{Cc}/u.test(data.text) && /[\p{L}\p{N}]/u.test(data.text) && language(data.lang));

function render({ card, step, lesson, pin, active, open, answer, draft, check, choose, submit, advance, ui }) {
  const { make, command, paragraphs, showReasoning } = ui;
  const repo = step.experience ?? lesson.experience;
  const stage = make('div', 'stage'), feedback = make('div', 'feedback'), solution = make('div', 'prose solution');
  feedback.setAttribute('role', 'status');
  solution.hidden = true;
  card.append(stage, feedback, solution);
  const actions = make('div', 'actions'), skip = make('button', 'plain', check ? 'I don’t know' : 'Show solution');
  let run, page, last = draft?.value, done = false;
  function settle(passed) {
    done = true;
    run?.leave();
    actions.remove();
    feedback.replaceChildren(make('p', 'verdict ' + (passed ? 'right' : 'wrong'), passed ? 'Correct.' : 'Unsolved'));
    solution.hidden = false;
    paragraphs(solution, step.solution);
    if (active) return command(card, 'Continue', 'Enter', event => { run?.stop(); advance(event); });
  }
  if (open) { settle(answer.passed); return; }

  actions.append(skip);
  card.append(actions);
  const finish = result => { submit(result); showReasoning(feedback, settle(result.passed)); };
  skip.onclick = () => finish({ passed: false });
  const problem = message => { if (!done) feedback.replaceChildren(make('p', 'note', message)); };
  function start(html) {
    page = html;
    run = play(html, {
      title: step.title, task: [step.title, ...step.body].join('\n'), data: step.data, check, draft: last,
      onsave(value) { if (!done && value !== undefined) choose({ value: last = value }); },
      onerror: () => problem('This activity ran into a problem. You can still read the solution.'),
      onfinish(result) {
        if (done) return;
        if (result.passed || check) finish(result);
        else problem('Not yet. Try again.');
      }
    });
    stage.replaceChildren(run.element);
  }
  if (pages[repo]) start(pages[repo]);
  else kept(repo, pin).then(html => {
    if (!card.isConnected || done) return;
    if (html) return start(html);
    // Opening a course never runs or fetches anything from a stranger. The learner decides.
    const load = make('button', 'action', 'Load ' + repo);
    // GitHub says there when a commit was never part of the repository.
    const code = make('a', 'plain', pin.slice(0, 7));
    code.href = 'https://github.com/' + repo + '/commit/' + pin;
    code.setAttribute('aria-label', 'Code on GitHub');
    stage.append(load, code);
    load.onclick = async () => {
      load.disabled = true;
      try { const page = await download(repo, pin); if (!done) start(page); }
      catch (error) { load.disabled = false; problem(error.message); }
    };
  });
  return () => {
    if (!run) return;
    run.stop();
    run = undefined;
    if (!done) return () => start(page);
  };
}
