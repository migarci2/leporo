/* The walkthrough: trail, route, projection, applications and review. */
(() => {
  const { abs, atan2, cos, exp, floor, max, min, PI, round, sin } = Math;
  const { INK, fit, live, reduced } = Hare;
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const clamp = (value, low, high) => max(low, min(high, value));
  const number = value => String(round(value * 10) / 10 || 0).replace('-', '−');
  const select = (buttons, index) => buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));

  /* Straight lines without smoothing. `dash` alternates drawn and empty pixels. */
  function line(context, x0, y0, x1, y1, color = INK, thick = 1, dash = 0) {
    context.fillStyle = color;
    const count = max(abs(round(x1) - round(x0)), abs(round(y1) - round(y0)), 1);
    for (let i = 0; i <= count; i++) {
      if (dash && floor(i / dash) % 2) continue;
      context.fillRect(round(x0 + (x1 - x0) * i / count), round(y0 + (y1 - y0) * i / count), thick, thick);
    }
  }
  function square(context, x, y, size, color = INK) {
    context.fillStyle = color;
    context.fillRect(round(x) - (size >> 1), round(y) - (size >> 1), size, size);
  }

  /* Trail: the hare runs as far as you have read. */
  (() => {
    const nav = $('.trail'), canvas = nav.querySelector('canvas'), context = canvas.getContext('2d');
    const links = [...nav.querySelectorAll('a')];
    const sections = links.map(link => $(link.hash));
    const hare = new Hare({ x: -40, y: 40, scale: 2, speed: 130, hops: .04 });
    let current = -1, goal = -40, stops = [], placed = false;
    function read() {
      const edge = nav.offsetHeight + innerHeight * .3;
      const tops = sections.map(section => section.getBoundingClientRect().top);
      nav.classList.toggle('shown', tops[0] < 8);
      const next = max(0, tops.findLastIndex(top => top <= edge));
      if (next !== current) {
        current = next;
        links.forEach((link, i) => i === current ? link.setAttribute('aria-current', 'step') : link.removeAttribute('aria-current'));
      }
      stops = links.map(link => link.offsetLeft + link.offsetWidth / 2);
      // The hare is busy with the map until the first question comes into view.
      if (!current) goal = -40;
      else {
        const end = current < 4 ? tops[current + 1] : sections[4].getBoundingClientRect().bottom;
        const part = clamp((edge - tops[current]) / (end - tops[current]), 0, 1);
        const next = stops[current + 1] ?? stops[4];
        goal = stops[current] + (next - stops[current]) * clamp(part * 1.25 - .25, 0, 1);
      }
      request?.();
    }
    const request = live(nav, (now, ms) => {
      const [W, H] = fit(canvas, 1);
      if (!placed || reduced.matches) { hare.x = goal; hare.target = null; placed = true; }
      else if (hare.running) hare.target = goal;
      else if (abs(goal - hare.x) > 5) hare.go(goal);
      hare.step(ms);
      context.clearRect(0, 0, W, H);
      line(context, stops[0], 43, stops[4], 43, '#c9c9c9', 2, 4);
      if (hare.x > stops[0]) line(context, stops[0], 43, min(hare.x, stops[4]), 43, INK, 2);
      stops.forEach((x, i) => { square(context, x, 44, 10); if (i !== current && hare.x < x - 6) square(context, x, 44, 6, '#fff'); });
      hare.draw(context);
    });
    addEventListener('scroll', read, { passive: true });
    addEventListener('resize', read);
    read();
  })();

  /* Harness: one answer decides which stone comes next. */
  const goals = $$('.goals button');
  const setGoal = (() => {
    const canvas = $('.route canvas'), context = canvas.getContext('2d');
    const checks = $$('.check button'), labels = $$('.route li');
    const feedback = $('#route-feedback'), next = $('#next-step');
    const hare = new Hare({ scale: 1.5, hops: .08 });
    let answer = -1, goal = 0, stone = 0, spots = [], placed = false, press = [0, 0, 0];
    const titles = ['Least squares', 'PCA'];
    const replies = [
      () => 'Correct. At the closest point, nothing of r is left along x. You can skip projection and go straight to ' + ['least squares', 'PCA'][goal] + '.',
      () => 'Not quite. yᵀr equals ‖r‖², which is zero only when y is already on the line. Projection comes first.',
      () => 'Not quite. r is zero only when y is already on the line. Projection comes first.',
      () => 'No problem. Projection comes first, with one worked example.'
    ];
    function update(jump) {
      labels[2].textContent = titles[goal];
      stone = answer < 0 ? 0 : answer ? 1 : 2;
      labels.forEach((label, i) => {
        label.classList.toggle('on', i === stone || (answer > 0 && i === 2));
        label.classList.toggle('off', answer === 0 && i === 1);
      });
      if (answer >= 0) {
        feedback.textContent = replies[answer]();
        next.href = answer ? '#focus' : '#reuse';
        next.firstChild.textContent = answer ? 'Work through projection ' : 'Go to ' + ['least squares ', 'PCA '][goal];
      }
      if (jump && spots.length) {
        const far = abs(spots[stone] - hare.x);
        if (far > 2) hare.leap(spots[stone], 47, far > spots[1] ? 16 : 11, far > spots[1] ? 760 : 520);
        else hare.hop(5);
      }
      request();
    }
    hare.onstop = () => { press[stone] = 1; };
    const request = live(canvas, (now, ms) => {
      const [W, H] = fit(canvas, 2, 2);
      spots = [W / 6, W / 2, W * 5 / 6];
      if (!hare.arc) hare.x = spots[stone];
      hare.y = hare.arc ? hare.y : 47;
      hare.step(ms);
      context.clearRect(0, 0, W, H);
      line(context, spots[0], 56, spots[1], 56, answer > 0 ? INK : '#c9c9c9', 1, answer > 0 ? 0 : 3);
      line(context, spots[1], 56, spots[2], 56, answer > 0 ? INK : '#c9c9c9', 1, answer > 0 ? 0 : 3);
      if (!answer) {
        const width = spots[2] - spots[0];
        for (let i = 0; i <= width; i += 1) if (floor(i / 3) % 2 === 0) {
          const t = i / width;
          square(context, spots[0] + i, 46 - 16 * 4 * t * (1 - t), 1, '#8a8a8a');
        }
      }
      spots.forEach((x, i) => {
        press[i] *= exp(-ms / 90);
        const down = round(press[i] * 2) * (ms ? 1 : 0), solid = i === stone || i === 0 || (answer > 0 && i === 1);
        // A flat stone, drawn like the cubes on the map.
        for (let j = 0; j < 6; j++) {
          context.fillStyle = solid ? '#9a9a9a' : '#ececec';
          context.fillRect(round(x) - 20 + abs(j - 3) * 2 - 2, 45 + j + down, 40 - abs(j - 3) * 4 + 4, 1);
        }
        context.fillStyle = solid ? INK : '#c4c4c4';
        context.fillRect(round(x) - 22, 48 + down, 44, 1);
        for (let j = 0; j < 4; j++) context.fillRect(round(x) - 22 + j * 2, 49 + j + down, 44 - j * 4, 10 - j + 3);
      });
      hare.draw(context);
    });
    checks.forEach((button, i) => button.onclick = () => { answer = i; select(checks, i); update(true); });
    return i => { goal = i; select(goals, i); update(answer === 0); };
  })();

  /* A 148 × 112 plane, scaled by whole device pixels. */
  const WIDE = 148, TALL = 112;
  function plane(canvas, marks) {
    const context = canvas.getContext('2d');
    Object.assign(canvas, { width: WIDE, height: TALL });
    const labels = Object.fromEntries(marks.map(name => {
      const label = document.createElement('span');
      label.textContent = name;
      label.hidden = true;
      canvas.after(label);
      return [name, label];
    }));
    let pixel = 2;
    return {
      context,
      size() {
        const ratio = devicePixelRatio || 1, room = canvas.parentElement.parentElement.clientWidth;
        pixel = max(1, floor(min(3, room / WIDE) * ratio)) / ratio;
        canvas.style.width = WIDE * pixel + 'px';
        canvas.style.height = TALL * pixel + 'px';
      },
      grid(X, Y, unit) {
        context.clearRect(0, 0, WIDE, TALL);
        const [x0, y0] = [X(0), Y(0)];
        for (let x = x0 % unit; x < WIDE; x += unit) for (let y = y0 % unit; y < TALL; y += unit) square(context, x, y, 1, '#bdbdbd');
        line(context, 0, y0, WIDE, y0, '#dedede');
        line(context, x0, 0, x0, TALL, '#dedede');
      },
      label(name, x, y) {
        labels[name].hidden = x === undefined;
        labels[name].style.transform = `translate(${round(x * pixel)}px, ${round(y * pixel)}px) translate(-50%, -50%)`;
      },
      locate(event) {
        const box = canvas.getBoundingClientRect();
        return [(event.clientX - box.left) / pixel, (event.clientY - box.top) / pixel];
      }
    };
  }

  /* Projection onto a fixed line. The hare stands next to p. */
  function projectionPlot(canvas, start, area) {
    const unit = 20, X = x => 14 + x * unit, Y = y => 98 - y * unit;
    const view = plane(canvas, ['x', 'y', 'p']), { context } = view;
    const beside = 11, hare = new Hare({ hops: .03, speed: 88 });
    const slope = x => Y((x - X(0)) / unit / 2);
    hare.ground = slope;
    hare.x = X(start * 2) + beside;
    return {
      hare, view,
      to(b) { hare.go(X(b * 2) + beside); },
      shown: () => (hare.x - beside - X(0)) / unit / 2,
      at([x, y]) { return ((x - X(0)) * 2 + (Y(0) - y)) / unit / 5; },
      paint(ms) {
        view.size();
        const b = this.shown(), px = X(b * 2), py = Y(b), best = abs(b - 2) < .02;
        if (!hare.running) {
          hare.flip = b > 1.2;
          hare.gaze = b < 2.7 ? 'up' : 'sit';
        }
        hare.step(ms);
        view.grid(X, Y, unit);
        if (area) {
          // The squared error is the area of this square.
          const rx = 3 - 2 * b, ry = 4 - b;
          context.fillStyle = '#ededed';
          context.beginPath();
          for (const [x, y] of [[2 * b, b], [3, 4], [3 - ry, 4 + rx], [2 * b - ry, b + rx]]) context.lineTo(X(x), Y(y));
          context.fill();
        }
        line(context, X(-1), Y(-.5), X(8), Y(4), '#8a8a8a');
        line(context, X(0), Y(0), X(3), Y(4), INK);
        line(context, X(0), Y(0) , X(2), Y(1), INK, 2);
        line(context, X(2) - 5, Y(1) - 1, X(2), Y(1), INK, 2);
        line(context, X(2) - 3, Y(1) + 4, X(2), Y(1), INK, 2);
        line(context, px, py, X(3), Y(4), INK, 1, 3);
        if (best) {
          line(context, px - 7, py + 3, px - 10, py - 3);
          line(context, px - 10, py - 3, px - 3, py - 7);
        }
        square(context, X(3), Y(4), 5);
        square(context, px, py, 5);
        view.label('y', X(3) - 1, Y(4) - 9);
        if (abs(px - X(2)) > 13) view.label('x', X(2) + 5, Y(1) + 9);
        else view.label('x');
        view.label('p', px - 1, py + 10);
        hare.draw(context);
      }
    };
  }
  function drag(canvas, view, move) {
    let held = false;
    canvas.addEventListener('pointerdown', event => { held = true; canvas.setPointerCapture(event.pointerId); move(view.locate(event)); });
    canvas.addEventListener('pointermove', event => { if (held) move(view.locate(event)); });
    for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, () => { held = false; });
  }
  function write(list, rows) {
    [...list.children].forEach((row, i) => {
      row.children[0].textContent = rows[i][0];
      row.children[1].textContent = rows[i][1];
      row.classList.toggle('best', Boolean(rows[i][2]));
    });
  }

  /* Focus */
  (() => {
    const canvas = $('#projection'), slider = $('#coefficient'), steps = $$('.working li'), more = $('#demonstrate');
    const plot = projectionPlot(canvas, .6);
    const request = live(canvas, (now, ms) => plot.paint(ms));
    function set(b) {
      b = clamp(round(b * 10) / 10, 0, 3);
      slider.value = b;
      slider.setAttribute('aria-valuetext', 'b = ' + number(b) + ', squared distance ' + number(25 - 20 * b + 5 * b * b));
      plot.to(b);
      write($('#projection-values'), [
        ['p = bx', '(' + number(2 * b) + ', ' + number(b) + ')'],
        ['‖y − p‖²', number(25 - 20 * b + 5 * b * b), b === 2],
        ['xᵀr', number(10 - 5 * b), b === 2]
      ]);
      request();
    }
    slider.oninput = () => set(slider.valueAsNumber);
    drag(canvas, plot.view, point => set(plot.at(point)));
    more.onclick = () => {
      const next = steps.find(step => step.hidden);
      if (next) next.hidden = false;
      else steps.forEach(step => { step.hidden = true; });
      const left = steps.filter(step => step.hidden).length;
      more.textContent = left === 3 ? 'Show the first step' : left ? 'Show the next step' : 'Hide the steps';
      if (next) set(2);
    };
    set(.6);
  })();

  /* Reuse */
  (() => {
    const canvas = $('#application-plot'), slider = $('#parameter');
    const buttons = $$('.applications button'), link = $('#related'), note = $('#application');
    const fixed = projectionPlot(canvas, 1, true);
    const values = [1, 0];
    const best = atan2(1, 2);
    const cloud = [[3, 4], [5, 0], [-3, -4], [-5, 0]];
    const sitter = new Hare({ hops: .03 });
    let mode = 0, angle = 0, tour = null;
    const radians = degrees => degrees === 27 ? best : degrees * PI / 180;
    const variance = turn => 17 * cos(turn) ** 2 + 12 * cos(turn) * sin(turn) + 8 * sin(turn) ** 2;

    function paintCloud(ms) {
      const unit = 12, X = x => 74 + x * unit, Y = y => 56 - y * unit;
      const { view } = fixed, { context } = view;
      view.size();
      angle += (radians(values[1]) - angle) * (ms ? 1 - exp(-ms / 110) : 1);
      const ux = cos(angle), uy = sin(angle), optimal = abs(angle - best) < .004;
      view.grid(X, Y, unit);
      line(context, X(-9 * ux), Y(-9 * uy), X(9 * ux), Y(9 * uy), INK, 2);
      for (const [x, y] of cloud) {
        const t = x * ux + y * uy;
        line(context, X(t * ux), Y(t * uy), X(x), Y(y), INK, 1, 3);
        square(context, X(t * ux), Y(t * uy), 7);
        square(context, X(t * ux), Y(t * uy), 3, '#fff');
        square(context, X(x), Y(y), 5);
      }
      for (const name of ['x', 'y', 'p']) view.label(name);
      sitter.x = X(0);
      sitter.y = Y(0) - 1;
      if (!sitter.script.length) { sitter.flip = angle < 0; sitter.gaze = abs(angle) > .9 ? 'up' : 'sit'; }
      sitter.step(ms);
      sitter.draw(context);
    }
    const request = live(canvas, (now, ms) => {
      if (tour && ms) {
        tour.time += ms;
        if (tour.time > 700) { set(mode ? 27 : 2); if (mode) sitter.hop(3); tour = null; }
      }
      mode ? paintCloud(ms) : fixed.paint(ms);
    });
    function set(value) {
      values[mode] = value;
      slider.value = value;
      if (mode) {
        const kept = variance(radians(value)), found = value === 27;
        slider.setAttribute('aria-valuetext', (found ? '26.6' : value) + ' degrees, ' + round(kept * 4) + '% of the variance');
        write($('#application-values'), [
          ['Direction u', (found ? '26.6' : number(value)) + '°', found],
          ['Variance kept', round(kept * 4) + '%', found],
          ['Mean squared error', number(25 - kept), found]
        ]);
      } else {
        const b = value, error = 25 - 20 * b + 5 * b * b;
        fixed.to(b);
        slider.setAttribute('aria-valuetext', 'b = ' + number(b) + ', squared error ' + number(error));
        write($('#application-values'), [
          ['Coefficient b', number(b), b === 2], ['Prediction bx', '(' + number(2 * b) + ', ' + number(b) + ')'], ['‖y − bx‖²', number(error), b === 2]
        ]);
      }
      request();
    }
    function choose(next, event) {
      mode = next;
      setGoal(mode);
      select(buttons, mode);
      Object.assign(slider, mode ? { min: -90, max: 90, step: 1 } : { min: 0, max: 3, step: .1 });
      slider.setAttribute('aria-label', mode ? 'Angle of the direction u in degrees' : 'Coefficient b');
      $('#unknown').textContent = mode ? 'u' : 'b';
      note.textContent = mode
        ? 'The four points are centered. Turn the line to minimize their mean squared distance to it, dividing by n = 4. The best u is parallel to (2, 1).'
        : 'The line through x is given. Move along it to minimize ‖y − bx‖², the area of the grey square.';
      link.href = 'lesson.html?lesson=' + goals[mode].dataset.goal + '&from=reuse';
      link.firstChild.textContent = (mode ? 'PCA' : 'Least squares') + ' lesson ';
      canvas.style.cursor = '';
      if (event) values[mode] = mode ? -20 : 1;
      if (mode) angle = radians(values[1]);
      set(values[mode]);
      // Show the search once. Any input from the reader takes over.
      tour = reduced.matches ? null : { time: 0 };
      if (reduced.matches && event) set(mode ? 27 : 2);
    }
    for (const group of [goals, buttons]) group.forEach((button, i) => button.onclick = event => choose(i, event));
    slider.oninput = () => { tour = null; set(slider.valueAsNumber); };
    drag(canvas, fixed.view, ([x, y]) => {
      tour = null;
      if (!mode) return set(clamp(round(fixed.at([x, y]) * 10) / 10, 0, 3));
      let degrees = atan2(56 - y, x - 74) * 180 / PI;
      if (degrees > 90) degrees -= 180;
      if (degrees < -90) degrees += 180;
      set(round(degrees));
    });
    // Keep the selected example when returning from the reader in this tab.
    let initial = 0;
    try {
      if (['#focus', '#reuse'].includes(location.hash) && sessionStorage.getItem('leporo.goal') === 'pca') initial = 1;
    } catch { /* Storage is optional. */ }
    for (const lesson of $$('#focus a, #related')) lesson.addEventListener('click', () => {
      try { sessionStorage.setItem('leporo.goal', goals[mode].dataset.goal); } catch { /* Storage is optional. */ }
    });
    choose(initial);
  })();

  /* Review: memory fades, an answer brings it back. */
  (() => {
    const canvas = $('.timeline canvas'), context = canvas.getContext('2d');
    const days = $$('.days button'), answers = $$('.choices button');
    const question = $('#review-question'), feedback = $('#review-feedback');
    const hare = new Hare({ scale: 1.5, hops: .06, speed: 92 });
    const dates = [0, 3, 8], strength = [3.4, 7.5, 16];
    const results = [null, null, null];
    let day = 0, W = 240, placed = false, level = 0;
    const reviews = [
      ['Project y = (4, 3) onto the line through x = (1, 2). What is b?', ['2', '5', '10'], 0,
        'xᵀy = 4 + 6 = 10 and xᵀx = 5, so b = 2.', 'Next question on day 3.'],
      ['A least squares fit leaves r = (4, −2). Which x did it use?', ['(2, 1)', '(1, 2)', '(4, −2)'], 1,
        'Only (1, 2) is perpendicular to r, since 4 − 4 = 0.', 'Next question on day 8.'],
      ['PCA finds eigenvalues 12 and 4. How much variance does the first component keep?', ['25%', '67%', '75%'], 2,
        '12 / (12 + 4) = 75%.', 'The next gap would be longer still.']
    ];
    const X = date => W * (.1 + .09 * date);
    function recall(x) {
      const date = (x / W - .1) / .09;
      let i = dates.findLastIndex(start => start <= date + .02);
      if (i < 0) return 0;
      const hold = strength[i] * (results[i] === false ? .4 : 1);
      return exp(-(date - dates[i]) / hold);
    }
    const request = live(canvas, (now, ms) => {
      const [width, H] = fit(canvas, 2, 2);
      if (width !== W || !placed) { W = width; hare.x = X(dates[day]); hare.target = null; placed = true; }
      const top = 34, bottom = H - 5, Y = value => bottom - (bottom - top) * value;
      const wanted = Y(recall(hare.x));
      level = ms && level ? level + (wanted - level) * (1 - exp(-ms / 55)) : wanted;
      hare.y = level;
      if (!hare.running && !hare.script.length) hare.flip = false;
      hare.step(ms);
      context.clearRect(0, 0, W, H);
      line(context, X(0), bottom, W, bottom, '#c9c9c9', 1, 2);
      let last = Y(1);
      for (let x = round(X(0)); x < W; x++) {
        const value = Y(recall(x)), reached = x <= hare.x + 1;
        context.fillStyle = '#f3f3f3';
        context.fillRect(x, round(value), 1, bottom - round(value));
        context.fillStyle = reached ? INK : '#adadad';
        const from = min(last, value), to = max(last, value);
        if (value < last - 2) { for (let y = round(from); y < to; y += 4) context.fillRect(x, y, 1, 2); }
        else context.fillRect(x, round(from), 1, max(1, round(to) - round(from) + 1));
        last = value;
      }
      dates.forEach((date, i) => {
        const x = X(date);
        square(context, x, bottom, 7);
        if (i !== day && results[i] !== true) square(context, x, bottom, 3, '#fff');
      });
      hare.draw(context);
    });
    function show(next) {
      day = next;
      select(days, day);
      select(answers, -1);
      question.textContent = reviews[day][0];
      answers.forEach((answer, i) => { answer.textContent = reviews[day][1][i]; });
      feedback.textContent = '';
      if (placed) hare.go(X(dates[day]));
      request();
    }
    hare.onstop = () => { hare.hop(2); };
    days.forEach((button, i) => button.onclick = () => { if (i !== day) show(i); });
    answers.forEach((button, i) => button.onclick = () => {
      const correct = i === reviews[day][2];
      select(answers, i);
      results[day] = correct;
      feedback.textContent = (correct ? 'Correct. ' : 'Not quite. ') + reviews[day][3] + ' ' + (correct ? reviews[day][4] : 'You would see a new one tomorrow.');
      if (correct) hare.hop(3);
      else hare.play([['startle', 260], ['sit', 160], ['blink', 110], ['sit', 120], ['blink', 110]]);
      request();
    });
  })();

  /* Community: everyone comes running. */
  (() => {
    const canvas = $('.crowd canvas'), context = canvas.getContext('2d');
    const cast = [[4, '#ec6352'], [3, '#4187e8'], [3, '#e9bb29'], [3, '#d75bad'], [3, '#1ca77d'], [4, '#9756cd'], [2, '#ea6781'],
      [3, '#e88b24'], [3, '#5c63dd'], [4, '#1ca77d'], [3, '#e88b24'], [3, '#5c63dd'], [2, '#26a1b0'], [2, '#26a1b0'], [3, '#9756cd'],
      [3, '#ec6352'], [2, '#ec6352'], [3, '#e9bb29'], [2, '#ba673b']];
    let hares = [], W = 0, arrived = false, pointer = null;
    function gather(width) {
      W = width;
      // Fill outwards from the middle and stop at the edges.
      const row = [];
      let left = 0, right = 0;
      cast.forEach(([scale, color], i) => {
        const size = 15 * scale + 4, before = i % 2;
        const x = i ? before ? left - size / 2 : right + size / 2 : 0;
        if (!i) { left = -size / 2; right = size / 2; }
        else if (before) left -= size;
        else right += size;
        if (abs(x) + size / 2 < W / 2) row.push({ x: x + W / 2, scale, color });
      });
      hares = row.map(({ x, scale, color }) => {
        const flip = x < W / 2 ? false : true;
        const start = arrived || reduced.matches ? x : flip ? W + 40 + (x - W / 2) * .9 : -40 - (W / 2 - x) * .9;
        return new Hare({ x: start, y: 144, scale, color, home: x, flip, face: flip, speed: 74 + Math.random() * 26, hops: .16 });
      });
    }
    const request = live(canvas, (now, ms) => {
      const [width, H] = fit(canvas, 1);
      if (width !== W) gather(width);
      context.clearRect(0, 0, W, H);
      if (!arrived) { arrived = true; for (const hare of hares) hare.go(hare.home); }
      for (const hare of hares) {
        if (!hare.running && !hare.script.length) hare.flip = pointer ? pointer.x < hare.x : hare.face;
        hare.step(ms);
      }
      for (const hare of [...hares].sort((a, b) => b.scale - a.scale)) hare.draw(context);
    });
    canvas.addEventListener('pointermove', event => {
      pointer = { x: event.offsetX };
      for (const hare of hares) if (!hare.script.length && !hare.running && abs(hare.x - pointer.x) < 8 * hare.scale) hare.hop(22 / hare.scale);
    });
    canvas.addEventListener('pointerleave', () => { pointer = null; });
    canvas.addEventListener('click', event => {
      for (const hare of hares) setTimeout(() => hare.hop(30 / hare.scale), abs(hare.x - event.offsetX) * 1.6);
    });
  })();
})();
