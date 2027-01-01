import { svg } from '../icons.ts';
import { fields, list, text } from './schema.js';

const common = ['type', 'body', 'table', 'method', 'media'];
const stepFields = {
  text: [...common, 'title'], example: [...common, 'title', 'solution'],
  question: [...common, 'options', 'answer', 'solution']
};
const types = ['text', 'example', 'question', 'question'];
const choice = (step, value) => Number.isInteger(value) && value >= 0 && value < step.options?.length;
const validStep = (step, type) => fields(step, stepFields[type]) && step.type === type
  && (step.table === undefined || list(step.table, row => list(row, text) && row.length === step.table[0].length))
  && (step.method === undefined || list(step.method, text))
  && (type === 'text' || list(step.solution, text))
  && (type === 'question' ? list(step.options, text) && step.options.length === 4
    && new Set(step.options.map(option => option.trim())).size === 4 && choice(step, step.answer) : text(step.title));

export const standard = {
  id: 'standard',
  name: 'Standard lesson',
  fields: [],
  validStep: step => types.includes(step.type) && validStep(step, step.type),
  validate({steps, held, reviews = []}) {
    return steps.length === 12 && steps.every((step, i) => validStep(step, types[i % 4]))
      && list(steps[0].method, text) && [held, ...reviews].every(step => validStep(step, 'question'));
  },
  graded: step => step.type === 'question',
  canOpen: step => step.type !== 'text',
  validAnswer: (step, answer) => answer === -1 || choice(step, answer),
  validDraft: (step, draft) => step.type === 'example'
    ? Number.isInteger(draft) && draft > 0 && draft < step.solution.length : choice(step, draft),
  correct: (step, answer) => answer === step.answer,
  heading: step => step.type === 'question' ? 'Question' : step.type === 'example' ? 'Example' : step.title,
  render({card, prose, step, active, open, check, answer, draft, choose, submit, advance, ui}) {
    const {make, command, paragraphs, rich, showReasoning} = ui;
    if (step.table) {
      const table = make('table');
      step.table.forEach((row, i) => {
        const tr = make('tr');
        for (const cell of row) {
          const el = rich(make(i ? 'td' : 'th'), cell);
          if (!i) el.scope = 'col';
          tr.append(el);
        }
        table.append(tr);
      });
      prose.append(table);
    }
    if (step.method) {
      const ol = make('ol');
      for (const line of step.method) ol.append(rich(make('li'), line));
      prose.append(ol);
    }
    if (step.type === 'text') {
      if (active) command(card, 'Continue', 'Enter', advance);
      return;
    }
    if (step.type === 'example') {
      const solution = make('div', 'prose solution');
      solution.setAttribute('aria-live', 'polite');
      card.append(solution);
      if (open) {
        paragraphs(solution, step.solution);
        if (active) command(card, 'Continue', 'Enter', advance);
      } else {
        let shown = draft ?? 0;
        solution.hidden = !shown;
        if (shown) paragraphs(solution, step.solution.slice(0, shown));
        const show = command(card, shown ? 'Next step' : 'Show solution', 'Enter',
          () => reveal(shown ? shown + 1 : step.solution.length));
        const single = make('button', 'plain', 'One step at a time');
        if (!shown && step.solution.length > 1) show.parentElement.append(single);
        single.onclick = () => reveal(1);
        function reveal(end) {
          single.remove();
          solution.hidden = false;
          paragraphs(solution, step.solution.slice(shown, end));
          const part = shown ? solution.lastElementChild : solution;
          shown = end;
          if (shown === step.solution.length) {
            submit();
            show.textContent = 'Continue';
            show.onclick = advance;
          } else {
            choose(shown);
            show.textContent = 'Next step';
          }
          showReasoning(part, show);
        }
      }
      return;
    }

    const choices = make('div', 'answers'), feedback = make('div', 'feedback prose');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', 'Answer choices');
    feedback.setAttribute('aria-live', 'polite');
    card.append(choices, feedback);
    let go, skip;
    step.options.forEach((value, k) => {
      const b = make('button', 'option');
      b.append(make('span', 'number', String(k + 1)), rich(make('span'), value));
      b.setAttribute('aria-pressed', String(draft === k));
      b.onclick = () => {
        if (choices.hidden) showChoices();
        draft = k;
        choose(k);
        go.disabled = false;
        [...choices.children].forEach((option, j) => option.setAttribute('aria-pressed', String(j === k)));
      };
      choices.append(b);
    });
    function settle(chosen) {
      const correct = standard.correct(step, chosen);
      choices.hidden = false;
      skip?.remove();
      [...choices.children].forEach((b, k) => {
        b.disabled = true;
        b.setAttribute('aria-pressed', String(k === chosen));
        if (k === step.answer || k === chosen) {
          b.classList.add(k === step.answer ? 'right' : 'wrong');
          b.append(make('b'));
          b.lastChild.innerHTML = svg(k === step.answer ? 'check' : 'close');
        }
      });
      feedback.append(make('div', 'verdict ' + (correct ? 'right' : 'wrong'),
        correct ? 'Correct' : (chosen === -1 ? 'Skipped.' : 'Not quite.') + ' The answer is ' + step.options[step.answer] + '.'));
      paragraphs(feedback, step.solution);
    }
    if (open) {
      settle(answer);
      if (active) command(card, 'Continue', 'Enter', advance);
      return;
    }
    function finish(chosen) {
      if (chosen === null) return;
      submit(chosen);
      settle(chosen);
      go.disabled = false;
      go.textContent = 'Continue';
      go.nextElementSibling.textContent = 'Enter';
      go.onclick = advance;
      showReasoning(feedback, go);
    }
    function showChoices() {
      choices.hidden = false;
      go.textContent = 'Check answer';
      go.nextElementSibling.textContent = '1–4 · Enter';
      go.disabled = draft === null;
      go.onclick = () => finish(draft);
    }
    choices.hidden = check && draft === null;
    go = command(card, 'Show choices', 'Enter', () => {
      showChoices();
      choices.firstElementChild.focus();
    });
    if (!choices.hidden) showChoices();
    if (check) {
      skip = make('button', 'plain', 'I don’t know');
      skip.onclick = () => finish(-1);
      go.parentElement.append(skip);
    }
  },
  keydown(event, card) {
    if (!/^[1-4]$/.test(event.key)) return;
    const b = card.querySelectorAll('.option')[Number(event.key) - 1];
    if (b && !b.disabled) {
      b.click();
      b.focus({preventScroll: true});
      b.scrollIntoView({block: 'nearest'});
    }
  }
};
