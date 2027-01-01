/* The way in. A burrow cut through the earth below the cover widens with the scroll until only the map is left. */
(() => {
  const scene = document.querySelector('#graph'), stage = scene.querySelector('.stage');
  const canvas = stage.querySelector('.burrow'), context = canvas.getContext('2d');
  const enter = document.querySelector('.enter'), words = stage.querySelectorAll('.captions, .names');
  const { max, min, round, sin } = Math;
  const { INK, fit, live, reduced } = Hare;
  const mix = (a, b, t) => a + (b - a) * t, clamp = t => max(0, min(1, t));
  let W = 0, H = 0, hidden = null;

  // The walls get lighter towards the map.
  const shades = ['#383838', '#6b6b6b', '#a6a6a6', '#dedede'];
  const stones = Array.from({ length: 90 }, (_, i) => ({
    x: (i * .618034 % 1 - .5) * 1.3, y: i * .7548777 % 1, w: 1 + i % 3, h: 1 + (i % 5 === 0), tone: i % 4 ? '#383838' : '#5c5c5c'
  }));

  const request = live(stage, () => {
    const { way: p, den, seen } = Hare.descent();
    const gone = p > (reduced.matches ? .9 : .97);
    if (gone !== hidden) canvas.style.visibility = (hidden = gone) ? 'hidden' : '';
    // The words of each place stay in it.
    enter.style.opacity = reduced.matches ? '' : clamp(1.2 - p * 14);
    for (const layer of words) layer.style.opacity = reduced.matches ? Number(gone) : clamp(p * 5 - 3.6);
    if (gone) return;
    const pixel = innerWidth < 700 ? 3 : 4;
    [W, H] = fit(canvas, pixel);
    context.clearRect(0, 0, W, H);

    const grow = reduced.matches ? 0 : clamp(p / .9) ** 1.6;
    const reach = [min(150, innerWidth * .42) / pixel, den * .37 / pixel], full = [W * 1.25, H * 1.25];
    const [a, b] = reach.map((from, i) => from * (full[i] / from) ** grow);
    const middle = W / 2, cy = (reduced.matches ? den : seen) * mix(.55, .5, p) / pixel;
    const mouth = (innerWidth < 700 ? 28 : 42) / pixel * (1 + grow * 14);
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
    if (!air) return;
    context.save();
    context.globalCompositeOperation = 'destination-over';
    context.globalAlpha = air;
    context.translate(round(middle), den * .55 / pixel);
    context.scale(1, .34);
    const glow = context.createRadialGradient(0, 0, 0, 0, 0, 84 / pixel);
    glow.addColorStop(.6, '#fff');
    glow.addColorStop(1, '#fff0');
    context.fillStyle = glow;
    context.fillRect(-W, -H * 3, W * 2, H * 6);
    context.restore();
  }, () => false);
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);

  /* The link jumps straight to the map. With motion, a hare goes first and the page follows it down. */
  enter.addEventListener('click', event => {
    if (reduced.matches || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    document.dispatchEvent(new Event('leporo:dive'));
    const from = scrollY, distance = scene.getBoundingClientRect().top, started = performance.now(), stop = new AbortController();
    for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(name, () => stop.abort(), { passive: true, signal: stop.signal });
    requestAnimationFrame(function travel(now) {
      if (stop.signal.aborted) return;
      const t = clamp((now - started - 380) / 1700), eased = t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      if (t === 1) {
        stop.abort();
        // Save the cover as the Back destination before painting the final frame.
        scrollTo({ top: from, behavior: 'instant' });
        history.pushState(null, '', '#graph');
      }
      scrollTo({ top: from + distance * eased, behavior: 'instant' });
      if (t < 1) return requestAnimationFrame(travel);
      stage.querySelector('#atlas').focus({ preventScroll: true });
    });
  });
})();
