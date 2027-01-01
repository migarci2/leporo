/* The walkthrough: an example week, prerequisites, transfer and review. */
(() => {
  const { abs, floor, max, min, PI, round, sin } = Math;
  const { INK, fit, live, reduced } = Hare;
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const clamp = value => max(0, min(1, value));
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

  // The lower scenes use the pixels of the cover on a wide screen.
  const big = () => innerWidth < 700 ? 2 : 4;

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
      // The hare operates the printer before joining the trail.
      if (!current) goal = -40;
      else {
        const end = current < 4 ? tops[current + 1] : sections[4].getBoundingClientRect().bottom;
        const part = clamp((edge - tops[current]) / (end - tops[current]));
        const next = stops[current + 1] ?? stops[4];
        goal = stops[current] + (next - stops[current]) * clamp(part * 1.25 - .25);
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

  // A local voice is optional. The written pronunciation also works offline.
  if (window.speechSynthesis && window.SpeechSynthesisUtterance) {
    const speech = window.speechSynthesis;
    const buttons = $$('.pronunciation').map(label => {
      const term = label.previousElementSibling;
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', 'Hear pronunciation in US English');
      button.setAttribute('aria-describedby', term.id);
      button.innerHTML = '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 7h3l5-4v14l-5-4H2zM13 7q3 3 0 6M16 4q5 6 0 12"/></svg>';
      button.onclick = () => {
        speech.cancel();
        const word = new SpeechSynthesisUtterance(term.textContent);
        word.lang = voice.lang;
        word.voice = voice;
        word.rate = .88;
        word.onstart = () => button.classList.add('speaking');
        word.onend = word.onerror = () => button.classList.remove('speaking');
        speech.speak(word);
      };
      label.append(button);
      return button;
    });
    let voice;
    function voices() {
      voice = speech.getVoices().find(v => v.localService && /^en[-_]US\b/i.test(v.lang));
      for (const button of buttons) button.hidden = !voice;
    }
    speech.addEventListener('voiceschanged', voices);
    voices();
  }

  /* One illustrative week. Tuesday’s result also drives the last figure. */
  let missed = false, day = 0;
  const lever = $('#print-plan'), ticket = $('#ticket'), screen = lever.querySelector('span');
  const [learn, studyTime, review, reviewTime, , examTime] = ticket.querySelectorAll('dd');
  const reason = ticket.querySelector('p');
  const [curve, fall, jump, keys, timing] = JUMP_PATH;
  const plans = [
    ['Monday', fall, 15, curve, reason.textContent],
    ['Tuesday', jump, 10, fall, 'Launch the hare up and forward. Gravity bends its path.'],
    ['Wednesday', keys, 15, curve, 'Mark the takeoff, peak and landing on the curve.'],
    ['Thursday', timing, 10, jump, 'The hare rises less between frames as it nears the peak.'],
    ['Friday', 'No new topic', 0, timing, 'Warm up, then animate a jump across a wider gap in the exam.']
  ];
  const retry = ['Wednesday', keys, 10, jump, 'Sketch the arc again before placing the three keyframes.'];

  function showPlan() {
    const [name, topic, minutes, due, why] = day === 2 && missed ? retry : plans[day];
    const exam = day === plans.length - 1;
    ticket.querySelector('b').textContent = name;
    ticket.querySelector('span').textContent = exam ? '5 min + exam' : '20 min';
    learn.textContent = topic;
    studyTime.textContent = minutes ? minutes + ' min' : '—';
    review.textContent = due;
    reviewTime.textContent = (exam ? 5 : 20 - minutes) + ' min';
    examTime.textContent = exam ? 'Today 10:00' : 'Fri 10:00';
    reason.textContent = why;
  }

  /* The lever, the hare’s nose and the feed rollers share a clock. */
  (() => {
    const canvas = lever.querySelector('canvas'), context = canvas.getContext('2d');
    const stage = $('#harness'), hare = new Hare({ x: 40, y: 23, hops: 0 });
    let started, retract = false;
    Hare.perch = () => {
      const box = canvas.getBoundingClientRect(), size = box.width / canvas.width;
      return { hare, size, x: box.left + hare.x * size, y: box.bottom - stage.getBoundingClientRect().top };
    };
    const request = live(stage, (now, ms) => {
      const { way } = Hare.descent(now);
      const lead = Hare.lead(way);
      if (lead && way < 1) hare.shade = lead.shade;
      else if (lead) lead.shade = hare.shade;
      if (started === undefined && way >= .95 && lever.getBoundingClientRect().bottom > 0) started = now;
      const t = reduced.matches ? 1000 : started === undefined ? 0 : now - started;
      // The nose reaches the knob before the arm pivots, then the spring follows it back.
      const push = clamp((t - 150) / 170) * clamp((560 - t) / 150);
      const handle = round(52 + 10 * push);
      const y = round(22 - Math.sqrt(116 - (handle - 56) ** 2));
      context.clearRect(0, 0, canvas.width, canvas.height);
      line(context, 56, 22, handle, y, INK, 2);
      context.fillRect(52, 21, 9, 2);
      context.fillRect(53, 20, 7, 1);
      context.fillRect(handle - 3, y - 2, 7, 5);
      context.fillRect(handle - 2, y - 3, 5, 7);
      context.fillStyle = '#fff';
      context.fillRect(handle - 1, y - 1, 2, 1);
      if (t < 600) {
        const back = clamp((t - 360) / 165);
        hare.x = 40 + round((1 - back) * (2 * clamp((t - 70) / 80) + 10 * push));
        hare.lift = 2 * sin(back * PI);
        hare.pose = t < 80 ? 'crouch' : t < 360 ? 'rise2' : t < 525 ? 'gather' : 'land';
        hare.script.length = 0;
      } else {
        hare.x = 40;
        hare.step(ms);
      }
      if (way === 1 || reduced.matches) hare.draw(context);

      if (retract && t >= 215) { showPlan(); retract = false; }
      const feed = retract ? 1 - t / 215 : clamp((t - 265) / 455);
      ticket.style.transform = feed === 1 ? '' : 'translateY(' + round((feed - 1) * 104) + '%)';
      const next = day === plans.length - 1 ? 'Start over' : 'Print ' + plans[day + 1][0];
      const text = t === 0 ? 'Print ' + plans[day][0] : t < 720 ? 'Printing…' : next;
      if (screen.textContent !== text) screen.textContent = text;
    });
    lever.disabled = false;
    lever.onclick = () => {
      if (started !== undefined || reduced.matches) day = (day + 1) % plans.length;
      retract = !reduced.matches && started !== undefined;
      if (!retract) showPlan();
      started = performance.now();
      request();
    };
    $('.reprint').onclick = () => {
      day = 2;
      showPlan();
      retract = false;
      started = undefined;
      request();
    };
  })();

  /* The three stops on the path from the graph. */
  (() => {
    const canvas = $('.route canvas'), context = canvas.getContext('2d');
    const hare = new Hare({ y: 33, scale: 1.6 });
    for (const name of [curve, fall, jump]) {
      const stop = document.createElement('li');
      stop.textContent = name;
      $('.route ol').append(stop);
    }
    live(canvas, (now, ms) => {
      const [w, h] = fit(canvas, big(), 2);
      const x = w / 2;
      context.clearRect(0, 0, w, h);
      line(context, w / 6, 40, x, 40, INK, 2);
      line(context, x, 40, w * 5 / 6, 40, '#aaa', 2, 4);
      for (const pos of [w / 6, x, w * 5 / 6]) square(context, pos, 41, 12, pos > x ? '#909090' : INK);
      square(context, w * 5 / 6, 41, 8, '#fff');
      line(context, w / 6 - 4, 40, w / 6 - 2, 42, '#fff', 2);
      line(context, w / 6 - 2, 42, w / 6 + 2, 38, '#fff', 2);
      hare.x = x;
      hare.step(ms);
      hare.draw(context);
    });
  })();

  /* The graph and the sprite trace the same leap, frame by frame. */
  (() => {
    const canvas = $('.jump canvas'), context = canvas.getContext('2d');
    const hare = new Hare({ hops: 0 });
    let width, rest = 450;
    live(canvas, (now, ms) => {
      const [w, h] = fit(canvas, big(), 2);
      context.clearRect(0, 0, w, h);
      const half = round(w / 2), left = half + 17, right = w - 14, ground = h - 6, height = ground - 20;
      if (reduced.matches) {
        Object.assign(hare, { x: (left + right) / 2, y: ground - height, pose: 'run2', arc: null });
        width = 0;
      } else {
        if (width !== w) {
          width = w;
          Object.assign(hare, { x: left, y: ground, flip: false, arc: null });
        }
        if (!hare.running && (rest -= ms) <= 0) {
          hare.leap(hare.x === left ? right : left, ground, height, 1080);
          rest = 950;
        }
        hare.step(ms);
      }
      line(context, 6, 9, 6, ground + 3, '#aaa');
      line(context, 3, ground, half - 13, ground, '#aaa');
      line(context, half - 5, 29, half + 4, 29, INK, 2);
      for (const side of [-1, 1]) line(context, half, 29 + side * 4, half + 4, 29, INK, 2);
      for (let i = 0; i <= 48; i++) {
        const t = i / 48, y = ground - height * 4 * t * (1 - t);
        square(context, 6 + (half - 23) * t, y, 2, '#999');
        if (i % 4 === 0) square(context, left + (right - left) * t, y, 2, '#bbb');
      }
      const x = 6 + (half - 23) * (hare.x - left) / (right - left);
      line(context, x, ground, x, hare.y, '#aaa', 1, 3);
      square(context, x, hare.y, 6);
      context.fillStyle = INK;
      context.fillRect(half + 9, ground, left - half, h);
      context.fillRect(right - 9, ground, w, h);
      hare.draw(context);
    });
  })();

  /* Shorten the gap if Tuesday’s attempt was missed. */
  (() => {
    const canvas = $('.timeline canvas'), context = canvas.getContext('2d');
    const results = $$('#review .options button'), days = $$('.timeline li');
    const hare = new Hare({ scale: 1.6, y: 35, speed: 115 });
    const feedback = $('#review-feedback'), success = feedback.textContent;
    let width;
    const request = live(canvas, (now, ms) => {
      const [w, h] = fit(canvas, big(), 2);
      const x = i => w * (i + .5) / days.length, due = missed ? 2 : 3;
      if (width !== w || reduced.matches) { hare.x = x(due); hare.target = null; width = w; }
      context.clearRect(0, 0, w, h);
      line(context, x(0), 40, x(4), 40, '#aaa', 2, 4);
      line(context, x(1), 40, x(due), 40, INK, 2);
      for (let i = 0; i < days.length; i++) {
        square(context, x(i), 41, 10);
        if (i !== 1 && i !== due) square(context, x(i), 41, 6, '#fff');
      }
      line(context, x(4), 16, x(4), 36, INK, 2);
      for (let i = 0; i < 11; i++) line(context, x(4) + i, 16 + i / 2, x(4) + i, 26 - i / 2);
      hare.step(ms);
      hare.draw(context);
    });
    function update() {
      select(results, Number(missed));
      const due = missed ? 2 : 3;
      days.forEach((label, i) => label.classList.toggle('due', i === due));
      feedback.textContent = missed ? 'Jump arcs come back tomorrow. The harness moves five minutes from keyframes to review on Wednesday’s ticket.' : success;
      if (day === 2) showPlan();
      if (width) hare.go(width * (due + .5) / days.length);
      request();
    }
    results.forEach((button, i) => button.onclick = () => { missed = !!i; update(); });
    update();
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
