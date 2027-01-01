(() => {
  const contents = document.querySelector('#contents');
  const wide = matchMedia('(min-width: 72rem) and (min-height: 33rem)');
  const links = [...contents.querySelectorAll('a')];
  const sections = links.map(link => document.querySelector(link.hash));
  let current;

  function mark() {
    const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
    const index = end ? links.length - 1 : sections.findLastIndex(section => section.getBoundingClientRect().top <= innerHeight * .3);
    if (current === index) return;
    links[current]?.removeAttribute('aria-current');
    links[index]?.setAttribute('aria-current', 'location');
    current = index;
  }
  contents.open = wide.matches;
  wide.onchange = () => { contents.open = wide.matches; };
  contents.addEventListener('click', event => {
    if (!wide.matches && event.target.closest('a')) contents.open = false;
  });
  addEventListener('scroll', mark, { passive: true });
  addEventListener('resize', mark);
  document.fonts.ready.then(mark);

  const plot = document.querySelector('.plot');
  const canvas = plot.querySelector('canvas'), context = canvas.getContext('2d');
  const buttons = [...document.querySelectorAll('figcaption button')];
  const start = 80, span = 400, ground = 147, height = 80;
  const hare = new Hare({ x: start, y: ground, scale: 3, hops: 0 });
  let gravity = 1, target = 1;
  function y(t) {
    const straight = 1 - Math.abs(2 * t - 1);
    return ground - height * (straight + (4 * t * (1 - t) - straight) * gravity);
  }

  const paint = Hare.live(plot, (now, ms) => {
    // Let the reader switch paths mid-flight without moving the hare off its curve.
    const change = Hare.reduced.matches ? 1 : ms / 170;
    gravity += Math.max(-change, Math.min(change, target - gravity));
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = Hare.INK;
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      context.fillRect(Math.round(start + span * t) - 4, Math.round(y(t)) - 4, 8, 8);
    }
    if (Hare.reduced.matches && hare.arc) {
      hare.go(hare.arc.to[0]);
      hare.y = ground;
    }
    if (hare.running) hare.step(ms);
    if (hare.running) hare.y = y((hare.x - start) / span);
    else {
      hare.flip = hare.x > start;
      hare.pose = 'sit';
      hare.shade = 1700 - now;
    }
    hare.draw(context);
    plot.classList.add('live');
  }, () => !Hare.reduced.matches && (hare.running || gravity !== target));
  buttons.forEach((button, index) => {
    button.onclick = () => {
      target = index;
      for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
      if (!Hare.reduced.matches && !hare.running) hare.leap(hare.x === start ? start + span : start, ground, height, 1050);
      paint();
    };
  });
  document.querySelector('figcaption').hidden = false;
})();
