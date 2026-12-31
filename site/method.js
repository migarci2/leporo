(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const rows = [...document.querySelectorAll('.stamp-row')];
  const fractions = document.querySelectorAll('.quarters button');
  const branches = document.querySelector('.branches');
  const subjects = branches.querySelectorAll('button');
  const days = document.querySelectorAll('.days button');
  const traveler = document.querySelector('.traveler');
  const answers = document.querySelectorAll('.choices button');
  const feedback = document.querySelector('#review-feedback');
  const count = document.querySelector('#stamp-count');
  const play = document.querySelector('#demonstrate');
  let timers = [];
  let parts = 3;
  let subject = 0;
  let day = 0;

  function select(buttons, index) {
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  }

  function animate(node, frames, options, event) {
    if (reduced.matches || event.detail === 0) return;
    node.getAnimations().forEach(animation => animation.cancel());
    node.animate(frames, options);
  }

  function application() {
    const fraction = fractions[parts - 1].textContent;
    const examples = [
      ['scaling-recipes', 'Scaling a recipe', 'A full batch takes 24 g. For ' + fraction + ' of a batch, use ' + parts * 6 + ' g.'],
      ['spanish-portions', 'Reading fractions in Spanish', ['“Un cuarto de taza”', '“Media taza”', '“Tres cuartos de taza”'][parts - 1] + ' means ' + fraction + ' of a cup.'],
      ['splitting-lists', 'Splitting a list into equal parts', 'For the first ' + fraction + ' of 24 items, take items[0:' + parts * 6 + '].']
    ];
    const [slug, title, caption] = examples[subject];
    document.querySelector('.root-fraction').textContent = fraction;
    document.querySelector('#application').textContent = caption;
    const link = document.querySelector('#related');
    link.href = 'lesson.html?lesson=' + slug;
    link.firstChild.textContent = title + ' ';
  }

  function paintRows(number, caption, event) {
    rows.forEach((row, i) => {
      const wasBlank = row.classList.contains('blank');
      row.classList.toggle('blank', i >= number);
      if (wasBlank !== (i >= number)) {
        [...row.querySelectorAll('use')].forEach((stamp, j) => {
          animate(stamp, [
            { transform: 'translateY(-5px)', opacity: .15 },
            { transform: 'translateY(0)', opacity: 1 }
          ], { duration: 180, delay: i * 45 + j * 24, easing: 'ease-out', fill: 'backwards' }, event);
        });
      }
    });
    count.textContent = caption;
  }

  function cancelSteps() {
    timers.forEach(clearTimeout);
    timers = [];
  }

  function demonstrate(event) {
    cancelSteps();
    const solution = '24 ÷ 4 = 6. Then ' + parts + ' × 6 = ' + parts * 6 + ' stamps.';
    if (reduced.matches || event.detail === 0) return paintRows(parts, solution, event);
    paintRows(0, 'Divide 24 stamps into 4 equal rows.', event);
    timers.push(setTimeout(() => paintRows(1, 'One quarter is 24 ÷ 4 = 6 stamps.', event), 1150));
    timers.push(setTimeout(() => paintRows(parts, solution, event), 2450));
  }

  fractions.forEach((button, i) => button.onclick = event => {
    cancelSteps();
    parts = i + 1;
    select(fractions, i);
    paintRows(parts, parts + (parts === 1 ? ' row' : ' rows') + ' × 6 stamps = ' + parts * 6 + ' stamps', event);
    application();
  });
  play.onclick = demonstrate;
  document.querySelector('a[href="#method"]').addEventListener('click', event => {
    if (!reduced.matches && event.detail) demonstrate(event);
  });
  subjects.forEach((button, i) => button.onclick = event => {
    subject = i;
    select(subjects, i);
    branches.dataset.selected = i;
    application();
    const x = 60 + i * 120;
    animate(document.querySelector('#signal'), [
      { transform: 'translate(180px, 0)', opacity: 1 },
      { transform: 'translate(180px, 22px)', offset: .24 },
      { transform: 'translate(' + x + 'px, 22px)', offset: i === 1 ? .24 : .72 },
      { transform: 'translate(' + x + 'px, 56px)', opacity: 1 }
    ], { duration: i === 1 ? 250 : 410, easing: 'linear' }, event);
    animate(button.querySelector('svg'), [
      { transform: 'translateY(-6px)' }, { transform: 'translateY(0)' }
    ], { duration: 190, delay: i === 1 ? 250 : 410, easing: 'ease-out' }, event);
    animate(document.querySelector('.example'), [{ opacity: .25 }, { opacity: 1 }], 190, event);
  });

  const reviews = [
    ['How many stamps are ¾ of a sheet of 16?', ['4', '8', '12'], 2, 'One row is 16 ÷ 4 = 4 stamps. Three rows make 12.'],
    ['A recipe for four uses 80 g of flour. How much for three?', ['60 g', '20 g', '40 g'], 0, 'One serving takes 20 g. Three servings take 60 g.'],
    ['A list holds 32 items. How many are in its first ¾?', ['8', '24', '28'], 1, 'A quarter of 32 is 8. The first three quarters contain 24 items.']
  ];
  days.forEach((button, i) => button.onclick = event => {
    if (i === day) return;
    traveler.style.transitionDuration = event.detail ? '' : '0s';
    traveler.classList.toggle('backward', i < day);
    traveler.style.transform = 'translateX(' + i * 100 + '%)';
    animate(traveler.querySelector('img'), [
      { transform: 'translateX(0)' }, { transform: 'translateX(calc(-100% * 13 / 14))' }
    ], { duration: 480, easing: 'steps(13, end)' }, event);
    day = i;
    select(days, day);
    select(answers, -1);
    document.querySelector('#review-question').textContent = reviews[day][0];
    answers.forEach((answer, j) => { answer.textContent = reviews[day][1][j]; });
    feedback.textContent = '';
  });
  answers.forEach((button, i) => button.onclick = () => {
    select(answers, i);
    feedback.textContent = (i === reviews[day][2] ? 'Correct. ' : 'Not quite. ') + reviews[day][3];
  });
})();
