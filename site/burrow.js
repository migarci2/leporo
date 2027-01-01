/* The way in. A burrow cut through the earth below the cover widens with the scroll until the hare reaches the printer. */
(() => {
  const stage = document.querySelector('#harness'), atlas = document.querySelector('#atlas');
  const canvas = stage.querySelector('.burrow'), context = canvas.getContext('2d');
  const enter = document.querySelector('.enter'), words = stage.querySelector('.explanation'), machine = stage.querySelector('.machine');
  const { abs, cos, max, min, PI, round, sin, sqrt } = Math;
  const { INK, fit, live, reduced } = Hare;
  const mix = (a, b, t) => a + (b - a) * t, clamp = t => max(0, min(1, t)), smooth = t => t * t * (3 - 2 * t);
  let W = 0, H = 0, hidden = null;

  // The walls get lighter towards the map.
  const shades = ['#383838', '#6b6b6b', '#a6a6a6', '#dedede'];
  const stones = Array.from({ length: 90 }, (_, i) => ({
    x: (i * .618034 % 1 - .5) * 1.3, y: i * .7548777 % 1, w: 1 + i % 3, h: 1 + (i % 5 === 0), tone: i % 4 ? '#383838' : '#5c5c5c'
  }));

  const request = live(stage, now => {
    const { way: p, den, seen } = Hare.descent(now);
    const gone = p > (reduced.matches ? .9 : .97);
    if (gone !== hidden) canvas.style.visibility = (hidden = gone) ? 'hidden' : '';
    // The words of each place stay in it.
    enter.style.opacity = reduced.matches ? '' : clamp(1.2 - p * 14);
    machine.style.opacity = reduced.matches ? '' : clamp((p - .54) / .24);
    words.style.opacity = reduced.matches ? '' : clamp((p - .92) / .065);
    if (gone) return;
    const pixel = innerWidth < 700 ? 3 : 4;
    [W, H] = fit(canvas, pixel);
    context.clearRect(0, 0, W, H);

    const grow = reduced.matches ? 0 : clamp(p / .9) ** 1.6;
    const reach = [min(150, innerWidth * .42) / pixel, den * .37 / pixel], full = [W * 1.25, H * 1.25];
    const [a, b] = reach.map((from, i) => from * (full[i] / from) ** grow);
    const middle = W / 2, cy = (reduced.matches ? den : seen) * mix(.55, .5, p) / pixel;
    // The mouth keeps the width of the gap in the ground until the hare has gone through.
    const mouth = (innerWidth < 700 ? 28 : 42) / pixel * (1 + clamp((p - .42) / .48) ** 1.6 * 14);
    const deep = reduced.matches ? round(den / pixel) + 3 : H;

    context.fillStyle = INK;
    context.fillRect(0, 0, W, deep);
    const zoom = 1 + grow * 1.6;
    for (const { x, y, w, h, tone } of stones) {
      context.fillStyle = tone;
      const row = cy + (y * H - cy) * zoom;
      if (row > 1 && row < deep - 3) context.fillRect(round(middle + x * W * zoom), round(row), w, h);
    }
    // Reduced motion shows a still layer of earth with a crumbling edge.
    if (reduced.matches) for (let x = 0; x < W; x += 2) context.clearRect(x, deep - (x * 7 % 5 < 2 ? 2 : 1) * (x / 2 % 3 ? 1 : 0), 2, 2);

    /* Half the width of one layer of the tunnel on a row. A narrow mouth opens into a round chamber. */
    const half = (y, layer) => {
      const size = 1 - layer * mix(.045, .12, grow), low = b * size, v = (y - cy) / low;
      if (v >= 1) return 0;
      const rough = 1 + (sin(y / b * 4 + layer * 1.7) + sin(y / b * 11 + layer) * .6) * .022;
      if (v > 0) return round(a * size * (1 - v ** 2.4) ** (1 / 2.4) * rough);
      const neck = clamp((y - (cy - low * 1.05)) / low), bend = neck * neck * (3 - 2 * neck);
      return round(mix(mouth * (1 - layer * .09), a * size, bend) * rough);
    };
    for (let y = 0; y < min(H, cy + b + 1); y++) {
      shades.forEach((shade, layer) => {
        const wide = half(y, layer);
        context.fillStyle = shade;
        context.fillRect(round(middle) - wide, y, wide * 2, 1);
      });
      const open = half(y, shades.length);
      context.clearRect(round(middle) - open, y, open * 2, 1);
    }

    // Clear air behind the label, only inside the opening.
    const air = reduced.matches ? 1 : clamp(1.2 - p * 14);
    const view = reduced.matches ? 1 : clamp((.76 - p) / .3);
    if (!view) return;
    context.save();
    context.globalCompositeOperation = 'destination-over';
    context.beginPath();
    context.rect(0, 0, W, deep);
    context.clip();
    context.globalAlpha = air;
    context.translate(round(middle), den * .55 / pixel);
    context.scale(1, .34);
    const glow = context.createRadialGradient(0, 0, 0, 0, 0, 84 / pixel);
    glow.addColorStop(.6, '#fff');
    glow.addColorStop(1, '#fff0');
    context.fillStyle = glow;
    context.fillRect(-W, -H * 3, W * 2, H * 6);
    context.globalAlpha = view;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.imageSmoothingEnabled = false;
    context.drawImage(atlas, atlas.width * .2, atlas.height * .31, atlas.width * .6, atlas.height * .5, 0, 0, W, H * .83);
    context.restore();
  }, () => false);
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);

  // Scroll controls the path of one hare from the ground to the printer and back.
  const lead = document.createElement('canvas'), ink = lead.getContext('2d');
  Object.assign(lead, { className: 'lead', width: 32, height: 40, hidden: true });
  lead.setAttribute('aria-hidden', 'true');
  stage.after(lead);
  const EDGE = .14, JUMP = .16, LAND = .95, REST = .98;
  let mark = 0, moved = 0, back = false, drift = 0;

  live(stage, (now, ms) => {
    const { way: p } = Hare.descent(now), hare = Hare.lead(p);
    const hidden = !hare || p === 1;
    if (lead.hidden !== hidden) lead.hidden = hidden;
    if (hidden) { mark = p; drift = 0; return; }
    if (abs(p - mark) > .004) { back = p < mark; mark = p; moved = now; }
    const from = Hare.takeoff(hare), { edge, headroom } = from, to = Hare.perch();
    const middle = stage.clientWidth / 2, left = from.x < middle, idle = now - moved > 140;
    let { x, size } = from, y = 0, wind = 0;
    drift = p > JUMP && p < LAND ? clamp(drift + (idle ? ms : -ms) / 180) : 0;

    if (p < EDGE) {
      x = mix(from.x, edge, p / EDGE);
      if (idle || abs(edge - from.x) < 1) hare.step(ms);
      else Object.assign(hare, { pose: Hare.gallop(abs(x - from.x) / size), flip: left === back, script: [], lift: 0 });
    } else if (p < LAND) {
      // A ballistic jump: it rises a little, crosses the mouth after `over` and falls to the printer.
      const rise = max(3, min(46, headroom - 14 * size));
      const t = clamp((p - JUMP) / (LAND - JUMP)), push = 2 * (rise + sqrt(rise * (rise + to.y))), over = push / (push + to.y);
      y = t * (t * (push + to.y) - push);
      // Clear the rim before turning towards the lever, especially on landscape phones.
      const rim = min(12 * size, to.y / 2), turn = smooth(clamp((y - rim) / (to.y - rim)));
      x = t < over ? mix(middle, edge, (1 - t / over) ** 2) : mix(middle, to.x, turn);
      size = mix(size, to.size, turn);
      // It stretches out flat wherever its upright body would touch the words above.
      const flat = headroom + y < 22 * size || (t > over * .4 && t < over * .65);
      const pose = p < JUMP ? 'crouch' : flat ? 'run2' : t < over * .5 ? 'jump' : 'fall';
      Object.assign(hare, { pose, flip: !left, script: [], lift: 0 });
      // Fade the drift at both ends so the paws meet the ground at the same spot in either direction.
      if (drift) {
        const sway = smooth(drift) * smooth(clamp(min(t, 1 - t) * 10));
        x += size * sway * .8 * sin(now / 310);
        y += size * sway * (1.3 * sin(now / 215) + .3 * sin(now / 94));
        if (pose === 'fall') wind = sway;
      }
    } else {
      ({ x, y, size } = to);
      if (idle || p > REST) Object.assign(hare, { pose: to.hare.pose, flip: to.hare.flip, lift: to.hare.running ? 0 : to.hare.lift });
      else Object.assign(hare, { pose: p < .965 ? 'land' : 'gather', flip: !left, lift: 0 });
    }

    // Draw it at its own size and let the canvas travel.
    const spot = { x: hare.x, y: hare.y, scale: hare.scale }, ratio = devicePixelRatio || 1;
    const snap = value => round(value * ratio) / ratio;
    ink.clearRect(0, 0, 32, 40);
    if (wind) {
      hare.clock += ms;
      if (wind > .5) hare.pose = hare.still('fall');
      ink.fillStyle = '#777';
      for (const column of [3, 12, 28]) {
        const t = (now / 630 + column / 36) % 1;
        ink.globalAlpha = .55 * wind * sin(PI * t);
        ink.fillRect(column, round(34 - t * 24), 1, column === 12 ? 2 : 3);
      }
      ink.globalAlpha = 1;
    }
    Object.assign(hare, { x: 16, y: 33, scale: 1 });
    hare.draw(ink);
    Object.assign(hare, spot);
    lead.style.transform = `translate(${snap(x - 16 * size)}px, ${snap(y - 33 * size)}px) scale(${size})`;
  });

  /* With motion, the links on the cover take the reader down at the pace of the hare. Any gesture stops the trip. */
  for (const link of document.querySelectorAll('#home a:is([href="#harness"], [href="#method"])')) link.addEventListener('click', event => {
    if (reduced.matches || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const from = scrollY, started = performance.now(), stop = new AbortController();
    for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(name, () => stop.abort(), { passive: true, signal: stop.signal });
    requestAnimationFrame(function travel(now) {
      if (stop.signal.aborted) return;
      const t = clamp((now - started) / 2300), eased = (1 - cos(PI * t)) / 2;
      // Measured on every frame, because the screen can turn on the way.
      const end = scrollY + stage.getBoundingClientRect().top;
      if (t === 1) {
        stop.abort();
        // Save the cover as the Back destination before painting the final frame.
        scrollTo({ top: from, behavior: 'instant' });
        history.pushState(null, '', link.hash);
      }
      scrollTo({ top: mix(from, end, eased), behavior: 'instant' });
      if (t < 1) return requestAnimationFrame(travel);
      // Continue from the same place as a plain link: the lever, or the start of the walk.
      const place = link === enter ? stage.querySelector('#print-plan') : document.querySelector('#method');
      if (link !== enter) place.tabIndex = -1;
      place.focus({ preventScroll: true });
      if (link !== enter) place.removeAttribute('tabindex');
    });
  });
})();
