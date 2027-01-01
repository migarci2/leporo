import { fields, list, text } from './schema.js';
import { run } from './run.js';
import languages from './languages.json' with { type: 'json' };

export { languages };
const scalar = x => typeof x === 'boolean' || (Number.isInteger(x) && Math.abs(x) <= 1_000_000)
  || (typeof x === 'string' && !/[\0\ud800-\udfff]/u.test(x) && [...x].length <= 256);
const value = x => Array.isArray(x) ? x.length <= 64 && x.every(scalar) : scalar(x);
const validStep = step => fields(step, ['type', 'title', 'body', 'cases', 'solution', 'hint', 'media'])
  && step.type === 'code' && text(step.title) && list(step.solution, text)
  && (step.hint === undefined || text(step.hint))
  && list(step.cases, c => fields(c, ['input', 'expected']) && value(c.input) && value(c.expected))
  && step.cases.length <= 12;
const maxLength = 16384;
const source = s => typeof s === 'string' && s.length <= maxLength;
const display = x => Array.isArray(x) ? '[' + x.map(v => JSON.stringify(v)).join(', ') + ']' : JSON.stringify(x);
const validLanguages = ids => list(ids, id => text(id) && Object.hasOwn(languages, id)) && new Set(ids).size === ids.length;

export const code = {
  id: 'code',
  name: 'Code',
  fields: ['languages'],
  validStep,
  validLanguages,
  validate({steps, held, languages: ids}) {
    return validLanguages(ids)
      && steps.length <= 24 && validStep(held)
      && steps.every(s => validStep(s) && JSON.stringify(s.body) !== JSON.stringify(held.body));
  },
  graded: () => true,
  canOpen: () => true,
  validAnswer(step, answer, lesson) {
    return fields(answer, ['language', 'source', 'passed', 'output']) && lesson.languages.includes(answer.language)
      && source(answer.source) && typeof answer.passed === 'boolean'
      && (step.id && answer.passed ? JSON.stringify(answer.output) === JSON.stringify(step.cases[0].expected)
        : answer.output === undefined);
  },
  validDraft(_, draft, lesson) {
    return fields(draft, ['language', 'sources']) && lesson.languages.includes(draft.language)
      && fields(draft.sources, lesson.languages) && Object.values(draft.sources).every(source);
  },
  correct: (_, answer) => answer.passed,
  output: (_, answer) => answer.output,
  heading: step => step.title,
  start: previous => previous ? {language: previous.language, sources: {}} : null,
  render: renderCode
};

function renderCode({card, head, prose, lesson, step, active, open, answer, draft, check, choose, submit, advance, ui}) {
  const {make, rich, command, paragraphs, showReasoning} = ui;
  card.classList.add('lab');
  const instructions = make('div', 'instructions');
  instructions.append(head, prose);
  const example = step.cases[0];
  const sample = make('div', 'sample');
  sample.append(make('span', '', 'Input'), make('code', '', display(example.input)),
    make('span', '', 'Expected'), make('code', '', display(example.expected)));
  instructions.append(sample);
  if (!check && step.hint) {
    const hint = make('details', 'hint');
    hint.append(make('summary', 'plain', 'Show hint'), rich(make('p'), step.hint));
    instructions.append(hint);
  }

  const work = make('div', 'workbench'), editor = make('div', 'editor');
  const toolbar = make('div', 'toolbar'), filename = make('span'), picker = make('select');
  const field = make('textarea'), numbers = make('div', 'lines'), panel = make('div', 'source');
  const feedback = make('div', 'feedback'), solution = make('div', 'prose solution');
  let language = answer?.language ?? draft?.language ?? lesson.languages[0];
  const sources = {...draft?.sources};
  picker.setAttribute('aria-label', 'Programming language');
  for (const id of lesson.languages) picker.append(new Option(languages[id].name, id));
  picker.value = language;
  picker.disabled = lesson.languages.length === 1;
  field.setAttribute('aria-label', 'Your code');
  field.spellcheck = false;
  field.autocapitalize = 'off';
  field.autocomplete = 'off';
  field.setAttribute('autocorrect', 'off');
  field.maxLength = maxLength;
  field.wrap = 'off';
  field.rows = 7;
  numbers.setAttribute('aria-hidden', 'true');
  feedback.setAttribute('role', 'status');
  solution.hidden = true;
  toolbar.append(filename, picker);
  panel.append(numbers, field);
  editor.append(toolbar, panel);
  work.append(editor, feedback);
  card.append(instructions, work, solution);

  function numberLines() {
    numbers.textContent = field.value.split('\n').map((_, i) => i + 1).join('\n');
    numbers.scrollTop = field.scrollTop;
  }
  function load() {
    filename.textContent = languages[language].file;
    field.value = answer?.source ?? sources[language] ?? languages[language].starter;
    numberLines();
  }
  load();

  function settle(result) {
    picker.replaceWith(make('span', '', languages[language].name));
    field.readOnly = true;
    field.oninput = field.onkeydown = null;
    if (!feedback.childElementCount) feedback.append(make('p', 'verdict ' + (result.passed ? 'right' : 'wrong'),
      result.passed ? 'All cases passed.' : 'Review the solution.'));
    solution.hidden = false;
    paragraphs(solution, step.solution);
    work.querySelector('.actions')?.remove();
    if (active) return command(card, 'Continue', 'Enter', advance);
  }
  field.onscroll = () => { numbers.scrollTop = field.scrollTop; };
  if (open) { settle(answer); return; }

  const action = check ? 'Check code' : 'Run code';
  const go = command(work, action, 'Ctrl / ⌘ + Enter', execute);
  go.setAttribute('aria-keyshortcuts', 'Control+Enter Meta+Enter');
  const skip = make('button', 'plain', check ? 'I don’t know' : 'Show solution');
  skip.hidden = !check;
  go.parentElement.append(skip);
  const note = make('p', 'note', check
    ? 'Your first result sets the next review. You can fix errors before it runs.'
    : 'Runs ' + step.cases.length + (step.cases.length === 1 ? ' case' : ' cases') + ' in this browser.');
  work.append(note);
  let running;
  function changed() {
    sources[language] = field.value;
    choose({language, sources});
    go.disabled = !field.value.trim();
    feedback.replaceChildren();
  }
  picker.onchange = () => {
    language = picker.value;
    load();
    changed();
    field.focus();
  };
  field.oninput = () => { numberLines(); changed(); };
  go.disabled = !field.value.trim();
  field.onkeydown = event => {
    if (event.key !== 'Enter' || event.isComposing || event.repeat || running) return;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      go.click();
    }
  };
  function finish(passed, firstResult) {
    const result = {language, source: field.value, passed};
    if (passed && step.id) result.output = JSON.parse(firstResult);
    submit(result);
    note.remove();
    const next = settle(result);
    showReasoning(feedback, next);
  }
  skip.onclick = () => {
    feedback.replaceChildren();
    finish(false);
  };

  async function execute() {
    if (running) { running.abort(); return; }
    running = new AbortController();
    picker.disabled = field.readOnly = skip.disabled = true;
    go.textContent = 'Stop';
    feedback.replaceChildren(make('p', 'note', 'Running…'));
    let result;
    try {
      result = await run(language, field.value, step.cases.map(c => c.input), running.signal);
    } catch (error) {
      feedback.replaceChildren(make('pre', 'verdict wrong', error.message));
      if (!check) skip.hidden = false;
      return;
    } finally {
      running = null;
      go.textContent = action;
      picker.disabled = lesson.languages.length === 1;
      field.readOnly = skip.disabled = false;
    }
    if (!card.isConnected) return;
    const cases = make('ol', 'results');
    let passed = 0;
    step.cases.forEach(({input, expected}, i) => {
      const row = make('li'), actual = result.results[i];
      const ok = actual === JSON.stringify(expected);
      if (ok) passed++;
      row.append(make('strong', ok ? 'right' : 'wrong', ok ? 'Pass' : 'Fail'),
        make('code', '', display(input) + ' → ' + (ok ? display(expected) : actual)));
      if (!ok) row.append(make('small', '', 'Expected ' + display(expected)));
      cases.append(row);
    });
    const all = passed === step.cases.length;
    feedback.replaceChildren(make('p', 'verdict ' + (all ? 'right' : 'wrong'), passed + ' of ' + step.cases.length + ' cases passed.'), cases);
    if (result.log) feedback.append(make('pre', 'console', result.log));
    if (all || check) finish(all, result.results[0]);
    else {
      skip.hidden = false;
      showReasoning(feedback, go);
    }
  }
  return () => running?.abort();
}
