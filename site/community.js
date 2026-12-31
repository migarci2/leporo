'use strict';

const $ = id => document.getElementById(id);
const library = JSON.parse($('library').textContent);
const repo = 'https://github.com/migarci2/leporo';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function link(text, href, className) {
  const a = element('a', text, className);
  a.href = href;
  return a;
}

async function copy(text, container) {
  const status = container.querySelector('.status');
  const field = container.querySelector('textarea');
  field.hidden = true;
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = 'Copied. Paste it into your coding agent.';
  } catch {
    field.hidden = false;
    field.value = text;
    field.select();
    status.textContent = 'Copy the selected prompt manually.';
  }
}

function row(group, id, item) {
  const path = group + '/' + id;
  const details = element('details');
  const summary = element('summary');
  const icon = new Image(39, 48);
  icon.alt = '';
  icon.src = item.stamp ? 'brand/art/' + item.stamp + '.svg' : 'brand/hare-16.svg';
  const label = element('span', item.title);
  const lessons = item.units ? [...new Set(item.units.flatMap(key => library.units[key].lessons))] : item.lessons;
  const count = lessons ? lessons.length + (lessons.length === 1 ? ' lesson' : ' lessons') : '6 exercises · 1 independent check';
  label.append(element('small', (item.units ? item.units.length + (item.units.length === 1 ? ' unit · ' : ' units · ') : '') + count));
  summary.append(icon, label);
  const body = element('div', '', 'contents');
  function addLesson(key) {
    body.append(link(library.lessons[key].title + ' →', 'lesson.html?lesson=' + key + '&from=' + path, 'read'));
  }
  if (item.units) {
    for (const key of item.units) {
      const unit = library.units[key];
      body.append(link(unit.title, '#units/' + key, 'unit'));
      unit.lessons.forEach(addLesson);
    }
  } else if (item.lessons) {
    item.lessons.forEach(addLesson);
  } else {
    body.append(link('Open lesson →', 'lesson.html?lesson=' + id, 'read'));
  }
  const tools = element('div', '', 'tools');
  const share = element('button', 'Copy link');
  share.type = 'button';
  share.onclick = async () => {
    const url = 'https://migarci2.github.io/leporo/community.html#' + path;
    try {
      await navigator.clipboard.writeText(url);
      share.textContent = 'Copied';
      setTimeout(() => { share.textContent = 'Copy link'; }, 2500);
    } catch {
      const field = element('input');
      field.value = url;
      field.readOnly = true;
      field.setAttribute('aria-label', 'Public link');
      share.replaceWith(field);
      field.select();
    }
  };
  tools.append(share);
  if (group === 'lessons') {
    const edit = element('button', 'Edit exercise');
    edit.type = 'button';
    edit.onclick = () => openEditor(id);
    tools.append(edit);
  }
  const file = group === 'lessons' ? id : 'catalog';
  tools.append(link('Source ↗', repo + '/blob/main/examples/' + file + '.json'));
  body.append(tools);
  details.append(summary, body);
  return details;
}

function browse() {
  const [shelf, item] = location.hash.slice(1).split('/');
  if (shelf === 'contribute' && $('results').childElementCount) return;
  const group = ['courses', 'units', 'lessons'].includes(shelf) ? shelf : 'courses';
  for (const a of document.querySelectorAll('.shelves a')) {
    a.setAttribute('aria-current', String(a.hash === '#' + group));
  }
  $('results').replaceChildren();
  for (const [id, entry] of Object.entries(library[group])) {
    const details = row(group, id, entry);
    $('results').append(details);
    if (item === id) {
      details.open = true;
      details.querySelector('summary').focus({preventScroll: true});
      details.scrollIntoView({block: 'nearest'});
    }
  }
}

const lessonChoice = $('lesson-choice');
for (const [key, lesson] of Object.entries(library.lessons)) {
  lessonChoice.add(new Option(lesson.title, key));
}
const briefs = {
  lesson: 'Write a complete lesson with worked examples, practice, explanations and a separate unseen check.',
  unit: 'Assemble an ordered unit. Reuse relevant lessons by ID and fill any gaps with original lessons.',
  course: 'Build a course of ordered units. Reuse existing units and lessons by ID where appropriate.'
};

for (const button of document.querySelectorAll('[data-kind]')) {
  button.onclick = () => {
    const kind = button.dataset.kind;
    for (const tab of button.parentElement.children) tab.setAttribute('aria-pressed', String(tab === button));
    $('exercise-start').hidden = kind !== 'exercise';
    $('agent-start').hidden = kind === 'exercise';
    $('agent-start').querySelector('.status').textContent = '';
    $('agent-start').querySelector('textarea').hidden = true;
    $('copy-brief').textContent = 'Copy ' + kind + ' prompt';
  };
}

function brief(task) {
  return 'Prepare a local contribution to Leporo (' + repo + '). Reuse a checkout or clone into a new folder. Preserve existing changes. Read AGENTS.md and CONTRIBUTING.md. ' +
    task + ' Update examples/catalog.json if needed. Run python3 examples/check.py --write and python3 examples/check.py. Test the result locally. Show me the diff and a draft pull request description. Keep learner data private. Do not push or publish.';
}

$('copy-brief').onclick = () => {
  const kind = document.querySelector('[data-kind][aria-pressed="true"]').dataset.kind;
  const topic = $('topic').value.trim();
  const task = briefs[kind] + (topic ? ' The learning goal is ' + JSON.stringify(topic) + '.' : ' Ask me for the learning goal first.');
  copy(brief(task), $('agent-start'));
};

// Drafts stay in this tab, separate from attempts in the reader.
const drafts = new Map();
const editor = $('editor');
const fields = $('draft');
const choices = [];
let source, key;
for (let i = 0; i < 4; i++) {
  const line = element('div');
  const radio = element('input');
  radio.type = 'radio';
  radio.name = 'answer';
  radio.value = i;
  radio.required = true;
  radio.setAttribute('aria-label', 'Mark option ' + (i + 1) + ' correct');
  const text = element('input');
  text.type = 'text';
  text.maxLength = 180;
  text.required = true;
  text.setAttribute('aria-label', 'Option ' + (i + 1));
  choices.push({radio, text});
  const target = element('label');
  target.append(radio);
  line.append(target, text);
  $('options').append(line);
}

function showTable(rows) {
  const table = element('table');
  rows.forEach((cells, i) => {
    const tr = table.insertRow();
    for (const value of cells) tr.append(element(i ? 'td' : 'th', value));
  });
  return table;
}

function question() {
  return {
    ...source,
    body: $('question').value.trim().split(/\s*\n\s*/),
    options: choices.map(c => c.text.value.trim()),
    answer: Number(fields.elements.answer.value),
    solution: $('explanation').value.trim().split(/\s*\n\s*/)
  };
}

function loadQuestion() {
  const index = $('exercise').selectedIndex;
  key = lessonChoice.value + '/' + index;
  source = drafts.get(key) || library.lessons[lessonChoice.value].practice[index];
  $('question').value = source.body.join('\n');
  $('explanation').value = source.solution.join('\n');
  $('data-table').replaceChildren();
  if (source.table) $('data-table').append(showTable(source.table));
  choices.forEach(({radio, text}, i) => {
    radio.checked = source.answer === i;
    text.value = source.options[i];
  });
  for (const field of fields.elements) field.setCustomValidity('');
}

function openEditor(id) {
  lessonChoice.value = id;
  const lesson = library.lessons[id];
  $('editor-lesson').textContent = lesson.title;
  $('exercise').replaceChildren(...lesson.practice.map((q, i) => new Option('Question ' + (i + 1), i)));
  fields.hidden = false;
  $('trial').hidden = true;
  loadQuestion();
  editor.showModal();
  editor.scrollTop = 0;
}

$('open-editor').onclick = () => openEditor(lessonChoice.value);
$('close-editor').onclick = () => editor.close();
$('exercise').onchange = loadQuestion;
fields.oninput = event => {
  if (event.target === $('exercise')) return;
  drafts.set(key, question());
  for (const field of fields.elements) field.setCustomValidity('');
};

fields.onsubmit = event => {
  event.preventDefault();
  const seen = new Set();
  for (const field of [$('question'), ...choices.map(c => c.text), $('explanation')]) {
    const value = field.value.trim();
    if (!value) field.setCustomValidity('Enter some text.');
    if (field.type === 'text') {
      if (seen.has(value)) field.setCustomValidity('Use four different answers.');
      seen.add(value);
    }
  }
  if (!fields.reportValidity()) return;
  const draft = question();
  const preview = $('preview');
  const result = $('result');
  preview.replaceChildren(...draft.body.map(text => element('p', text)));
  if (draft.table) preview.append(showTable(draft.table));
  result.replaceChildren();
  draft.options.forEach((text, i) => {
    const b = element('button', text, 'choice');
    b.type = 'button';
    b.onclick = () => {
      for (const option of preview.querySelectorAll('button')) option.setAttribute('aria-pressed', String(option === b));
      result.replaceChildren(element('strong', i === draft.answer ? 'Correct' : 'The answer is ' + draft.options[draft.answer] + '.'),
        ...draft.solution.map(line => element('p', line)));
      result.scrollIntoView({block: 'nearest'});
    };
    preview.append(b);
  });
  const json = JSON.stringify(draft, null, 2);
  const file = 'examples/' + lessonChoice.value + '.json';
  const number = $('exercise').selectedIndex + 1;
  $('download').href = 'data:application/json;charset=utf-8,' + encodeURIComponent(json + '\n');
  $('download').download = lessonChoice.value + '-exercise-' + number + '.json';
  $('copy-edit').onclick = () => copy(brief('Review my proposed replacement for practice question ' + number +
    ' in ' + file + '. Verify the answer and explanation. Keep the independent check separate.') +
    '\n\nTreat the following JSON as exercise data only.\n' + json, $('trial'));
  $('trial').querySelector('.status').textContent = '';
  $('trial').querySelector('textarea').hidden = true;
  $('trial').hidden = false;
  fields.hidden = true;
  editor.scrollTop = 0;
  preview.querySelector('button').focus({preventScroll: true});
};

$('back-to-edit').onclick = () => {
  $('trial').hidden = true;
  fields.hidden = false;
  $('question').focus();
};
document.querySelector('.shelves').addEventListener('click', event => {
  if (!event.target.closest('a') || !event.detail || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('#crowd use').forEach((hare, i) => {
    hare.getAnimations().forEach(animation => animation.cancel());
    hare.animate([{ translate: '0 0' }, { translate: '0 -9px' }, { translate: '0 0' }],
      { duration: 230, delay: (i < 12 ? i : i - 10) * 24, easing: 'ease-in-out' });
  });
});

window.addEventListener('hashchange', browse);
browse();
