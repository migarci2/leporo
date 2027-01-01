/* Every hare on the page shares one animated sprite. */
const Hare = (() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const INK = '#171717', ACCENT = '#ec6352';
  const { abs, floor, max, min, random, round, sign } = Math;
  const layer = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
  const load = source => {
    const image = new Image();
    const ready = new Promise(resolve => { image.onload = resolve; });
    image.src = source;
    return [image, ready];
  };

  /* Outline a strip in white so that it stays readable over the map and its neighbours. */
  function outline(strip) {
    const halo = layer(strip.width, strip.height), white = halo.getContext('2d');
    white.drawImage(strip, 0, 0);
    white.globalCompositeOperation = 'source-in';
    white.fillStyle = '#fff';
    white.fillRect(0, 0, halo.width, halo.height);
    const result = layer(strip.width, strip.height), final = result.getContext('2d');
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1]]) final.drawImage(halo, dx, dy);
    final.drawImage(strip, 0, 0);
    return result;
  }

  /*
   * The hares adapt the Bunny sprite by its author, used under a licence that allows modified copies
   * inside a finished project. It is not covered by Leporo's licences. Do not extract or redistribute it.
   * Tones in the strip: 1 body, 2 shade, 3 paws, 4 inner ear, 5 eye.
   */
  const sprite = (() => {
    const [art, ready] = load('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAogAAAAZCAAAAACXh4CpAAAEfElEQVR42u1Z7WHjOgxD824ED4EhOoRH6BgaQWNkBA3xhsAQHuJ+2I4/RMqyLtemPetH2gamLIIgRanAtxvENS4WX4DB+8XhD2Tx9qMS9t+TaLvHITMl+T2EyM/TDQNLFLLB6mfqsOBxkQtFhK3wyE/P5PX7b08RRxsfbbpRjC2E8RMT7DOHy+EBu4oR99y/ZocbBMCwWuLtbxeV1glDaZ+4e961FMvGBHuJkRe2Go2OpsDH81KO5xOCIcalKN6eJI7Q1F+4Vm7ZI3tsGfzzYvmdh1PYjjQ6K09zIAJJgvToI5/fQUatMuC/Hdi9v6sbTLtB/wM2VoDaJkQH3NMKY9d13QACA7thYXDGBtOqahlt0KuMoUMCBodehw2A78NKh3iPkthBdkDYjXT4VPhMucgwrOP1VkyUDLp/2FgZqp1wfpSgsDHjflfJ9xTlViOoimU0QK90bNZZjAAhpu23vWBbcMs8vUdOCmD9vtuZDszdEw8ga0LmmyyXSwSRZxVgWXFzNiv41Qa9wOhbdQhlOpyfpT8ds0NGFVM2wnW83lCZFAAJeY75kD0hl8wSKsveWO+o3VwLlL+HK6dt2KyjIwIb2pP5lZBd2NbM+zVqNI4mX9qVPS5/MzFM3d0RiRVllsC0+LccklucF7MTkDUhl59pT6slKc7aGD+Vv12eELneTuSsQs52Dz/B5pPfxxdCs++q3ny3OkwelICN3BYeKSBE1ZBYo6gF+LVHROYLJPw6eQQZE65ajrWdCJECIdMlzZ0g0cccoumvpmSVryd5eVK0epH2sNDcilZ5fThnaVQ9BIralj31E5HU47RbDGWdorha/S+zLNffclZAshchc7OZfDUKW5p+TT0BhGVTGaGDRo5evNS4T04tSfo6iE0afUTFdi31Y2C2chtlO5nePypJPFSUCPZTIN8st+R7/Axo6TgIxrzfy9pABMEJUMAD6p3aRgg0mH/0qVnw+ZBgYWubdaovhign1U1o2rEl//Rj1YKACPRIvYxrCacJWPVf8rShR0G5Pa306ZSVREDGsY0p32EDkqvD+IBSQnbnKgFIkmVfPIiI7vLpu3cIkWyw8qks3DK7kMzrlx0v9+13EWHkWLvoHJ3mRhUyBOuACyHOhehm0C8/MgUI1Varg0Wuj4SQp2v05o8bxJZr8pOhFA4W0m78J8RYaTOIJD1oLFMnrcx3rVyQryfHw1RsOJTyy7iF6B1rKncvIoBEI4K77fz25IawClrdDuwW2PfBYC/WN/BZ5vX9zD3tOCZlmtOm+/ScIku9p99g8qzVwbtODR3pME1PqVq+Donrd8boLSUXoh5XATQtngnBXXaMMcQ/4DkZM4atIvfHxGAgUs8kkQUVjh/pPIQmqxzSNBXNGJPpuLVwYZ1qtBwS/csl5bO9ZYkno44+HQLCqUJXXxFjoVhGt4ZG+2nThCAIKPWZY58JjSgdekki2kZMB3tKPA8FxOAKIPo7yt+QwDW+x2D/ksu6XZH5x8Zr6vAS4j9YEi8KrvEKI1wUXOMa3vgNVJZNb0wWY5wAAAAASUVORK5CYII=');
    const names = ['sit', 'rise', 'rise2', 'sit2', 'run0', 'run1', 'run2', 'run3', 'run4', 'run5', 'run6',
      'nap0', 'nap1', 'nap2', 'nap3', 'nap4', 'up', 'crouch', 'jump', 'fall', 'land', 'gather', 'groom', 'startle', 'blink', 'upblink',
      'fallIn', 'fallOut'];
    const sheets = {};
    function sheet(color) {
      if (sheets[color]) return sheets[color];
      const plain = layer(24 * 27, 25), source = plain.getContext('2d', { willReadFrequently: true });
      source.drawImage(art, 0, 0);
      const pixels = source.getImageData(0, 0, plain.width, 25).data;
      // Flat coats, like the lettering: only the inner ear and the eye stand out.
      const [body, ear, eye] = color === INK ? [INK, ACCENT, '#fff'] : color === 'glow' ? [ACCENT, INK, '#fff'] : [color, '#fff', INK];
      const tones = [null, body, body, body, ear, eye];
      const strip = layer(names.length * 29, 27), target = strip.getContext('2d');
      names.forEach((name, i) => {
        const shut = name === 'blink' ? 0 : name === 'upblink' ? 16 : -1;
        const kick = name === 'fallIn' ? -1 : name === 'fallOut' ? 1 : 0;
        const from = kick ? names.indexOf('fall') : shut < 0 ? i : shut;
        for (let y = 0; y < 25; y++) for (let x = 0; x < 27; x++) {
          const tone = round(pixels[(y * plain.width + from * 27 + x) * 4] / 40);
          if (!tone) continue;
          target.fillStyle = tones[tone === 5 && shut >= 0 ? 1 : tone];
          // In free fall the front paw paddles while the hind foot and ear tip flutter.
          const dx = y >= 16 && x < 18 ? kick : 0;
          const dy = x < 8 ? -kick : x >= 24 ? kick : 0;
          target.fillRect(i * 29 + 1 + x + dx, 1 + y + dy, 1, 1);
        }
      });
      return sheets[color] = outline(strip);
    }
    return {
      ready, sheet, cell: [29, 27], foot: [16, 21], speed: 76,
      index: pose => names.indexOf(pose),
      run: travelled => 'run' + floor(travelled / 5) % 7,
      loops: {
        fall: [['fall', 120], ['fallIn', 130], ['fall', 190], ['fallOut', 110]],
        sit: [['sit', 250], ['rise', 100], ['rise2', 250], ['sit2', 100]],
        nap: [['nap0', 330], ['nap1', 100], ['nap2', 180], ['nap3', 100], ['nap4', 100]]
      },
      stop: [['gather', 90], ['sit', 120]],
      hop: height => [['crouch', 110], ['jump', 70, height * .6], ['jump', 90, height], ['run2', 60, height],
        ['fall', 90, height * .7], ['land', 60, height * .15], ['gather', 90]],
      leap: t => t < .07 ? 'crouch' : t < .44 ? 'jump' : t < .6 ? 'run2' : t < .93 ? 'fall' : 'land',
      habits: still => [
        [['blink', 110], [still, 130], ['blink', 90]],
        [['groom', 130], ['sit', 110], ['groom', 130], ['sit', 110], ['groom', 130], ['sit', 110], ['groom', 200]],
        [['up', 700], ['upblink', 100], ['up', 500]],
        [['up', 380], ['crouch', 260], ['up', 320]]
      ]
    };
  })();
  const { ready } = sprite;

  /* A band of colour runs through each ink hare from tail to nose and leaves it in ink again. */
  const PERIOD = 3400, SWEEP = 1100, BAND = 9;
  const veil = layer(...sprite.cell), thread = veil.getContext('2d');
  const masks = [];
  function mask(front) {
    if (masks[front]) return masks[front];
    const [width, height] = sprite.cell, result = layer(width, height), context = result.getContext('2d');
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      // The edges lean forward and break into loose pixels.
      const loose = (x + y) % 2 * 2;
      const depth = front - x - (height - y) * .5 - loose;
      if (depth > 0 && depth < BAND) context.fillRect(x, y, 1, 1);
    }
    return masks[front] = result;
  }

  class Hare {
    constructor(options) {
      Object.assign(this, {
        x: 0, y: 0, scale: 1, flip: false, color: INK, shade: 0, speed: sprite.speed, target: null, clock: random() * 700,
        pose: 'sit', gaze: 'sit', hops: .05, lift: 0, travelled: 0, ground: null, arc: null, script: [], wait: random() * 1800
      }, options);
    }

    get running() { return this.target !== null || this.arc !== null; }
    /* Send the colour through now. */
    tint() {
      const time = (performance.now() + this.shade) % PERIOD;
      if (time > SWEEP) this.shade -= time;
    }
    get napping() { return this.asleep > 0; }

    /* Queue short poses as [name, milliseconds, lift]. */
    play(steps) {
      if (this.running) return;
      this.asleep = 0;
      this.script = steps.map(step => [...step]);
    }
    hop(height = 7) { this.play(sprite.hop(height)); }
    nap(length) { if (!this.running && !reduced.matches) { this.script = []; this.asleep = length; } }
    wake() {
      if (!this.napping) return;
      this.asleep = 0;
      this.play([['startle', 160], ['sit', 120], ['up', 420]]);
    }

    go(target, always) {
      if (abs(target - this.x) < 1 || (reduced.matches && !always)) {
        this.x = target;
        this.target = this.arc = null;
        return;
      }
      this.target = target;
      this.arc = null;
      this.script = [];
      this.asleep = this.lift = 0;
    }

    /* One long jump between two points. */
    leap(x, y, height, ms = 520) {
      if (reduced.matches) { Object.assign(this, { x, y, flip: x < this.x, arc: null }); return; }
      if (abs(x - this.x) > 1) this.flip = x < this.x;
      this.script = [];
      this.target = null;
      this.asleep = this.lift = 0;
      this.arc = { from: [this.x, this.y], to: [x, y], height, ms, time: 0 };
    }

    land() {
      this.script = sprite.stop.map(step => [...step]);
      this.onstop?.();
    }

    /* The current frame of a looping pose. A pose without a loop is a still. */
    still(name) {
      const loop = sprite.loops[name];
      if (!loop) return name;
      let at = this.clock % loop.reduce((sum, [, length]) => sum + length, 0);
      return (reduced.matches ? loop[0] : loop.find(([, length]) => (at -= length) < 0))[0];
    }

    step(ms) {
      this.clock += ms;
      if (this.arc) {
        const { from, to, height, ms: length } = this.arc;
        const t = min(1, (this.arc.time += ms) / length);
        this.x = from[0] + (to[0] - from[0]) * t;
        this.y = from[1] + (to[1] - from[1]) * t - height * 4 * t * (1 - t);
        this.pose = sprite.leap(t);
        if (t < 1) return;
        this.arc = null;
        return this.land();
      }
      if (this.target !== null) {
        const gap = this.target - this.x, reach = this.speed * this.scale;
        const move = sign(gap) * min(abs(gap), max(reach * .24, min(reach, abs(gap) * 5)) * ms / 1000);
        this.flip = gap < 0;
        this.x += move;
        this.travelled += abs(move) / this.scale;
        this.pose = sprite.run(this.travelled);
        if (abs(this.target - this.x) >= .5) return;
        this.x = this.target;
        this.target = null;
        this.travelled = 0;
        return this.land();
      }
      if (this.script.length) {
        const [pose, , lift = 0] = this.script[0];
        this.pose = pose;
        this.lift = lift;
        if ((this.script[0][1] -= ms) <= 0) this.script.shift();
        if (!this.script.length) this.lift = 0;
        return;
      }
      if (this.napping) {
        this.pose = this.still('nap');
        this.asleep = max(0, this.asleep - ms);
        return;
      }
      this.pose = this.still(this.gaze);
      if ((this.wait -= ms) > 0) return;
      this.wait = 700 + random() * 2600;
      if (random() < this.hops) return this.hop(3 + random() * 4);
      const habits = sprite.habits(this.gaze);
      this.play(habits[floor(random() ** 1.4 * habits.length)]);
    }

    /* Coordinates mark the ground below the centre of the hare. */
    draw(context) {
      const [width, height] = sprite.cell, [footX, footY] = sprite.foot;
      const y = this.ground ? this.ground(this.x) : this.y;
      context.save();
      context.imageSmoothingEnabled = false;
      context.translate(round(this.x), round(y) - round((this.running ? 0 : this.lift) * this.scale));
      context.scale(this.flip ? -this.scale : this.scale, this.scale);
      const from = sprite.index(this.pose) * width, place = [-footX, -footY, width, height];
      context.drawImage(sprite.sheet(this.color), from, 0, width, height, ...place);
      const time = (performance.now() + this.shade) % PERIOD;
      if (this.color === INK && time < SWEEP && !reduced.matches) {
        thread.globalCompositeOperation = 'copy';
        thread.drawImage(sprite.sheet('glow'), from, 0, width, height, 0, 0, width, height);
        thread.globalCompositeOperation = 'destination-in';
        thread.drawImage(mask(floor(time / SWEEP * (width + height * .5 + 2 + BAND))), 0, 0);
        context.drawImage(veil, ...place);
      }
      context.restore();
    }
  }

  /* Size a canvas to its box in large pixels. */
  function fit(canvas, pixel, detail = 1) {
    // With `detail`, the figures keep their large pixels and a hare can use half steps of them.
    const width = max(1, round(canvas.clientWidth / pixel)), height = max(1, round(canvas.clientHeight / pixel));
    if (canvas.width !== width * detail || canvas.height !== height * detail) {
      Object.assign(canvas, { width: width * detail, height: height * detail });
      if (detail > 1) canvas.getContext('2d').scale(detail, detail);
    }
    return [width, height];
  }

  /* Animate only while the element is on screen. Reduced motion paints on request. */
  function live(element, paint, moving = () => !reduced.matches) {
    let frame = 0, last = 0, visible = false;
    const tick = now => {
      frame = 0;
      const ms = moving() ? min(50, now - last) : 0;
      last = now;
      paint(now, ms);
      if (visible && moving()) frame = requestAnimationFrame(tick);
    };
    const request = () => { if (visible && !frame) frame = requestAnimationFrame(tick); };
    ready.then(() => {
      new IntersectionObserver(entries => {
        visible = entries.at(-1).isIntersecting;
        if (visible) request();
        else { cancelAnimationFrame(frame); frame = 0; }
      }, { rootMargin: '60px' }).observe(element);
      new ResizeObserver(request).observe(element);
      reduced.addEventListener('change', request);
    });
    return request;
  }

  // The camera can scroll between two canvas callbacks. Give every layer the same position for a frame.
  let frame, descentState;
  function descent(now) {
    if (now !== undefined && frame === now) return descentState;
    const { top } = document.querySelector('#harness').getBoundingClientRect();
    const den = document.querySelector('#home').getBoundingClientRect().bottom - top;
    const room = max(1, innerHeight - den);
    // Half a pixel from either end counts as having arrived.
    const state = { den, seen: innerHeight - top, way: top > room - .5 ? 0 : top < .5 ? 1 : 1 - top / room };
    if (now !== undefined) { frame = now; descentState = state; }
    return state;
  }

  return Object.assign(Hare, { INK, descent, gallop: sprite.run, fit, live, ready, reduced });
})();

/* The hare on the cover runs in, sits on the mark and keeps an eye on the pointer. */
(() => {
  const button = document.querySelector('#hare');
  if (!button) return;
  const canvas = button.querySelector('canvas');
  const context = canvas.getContext('2d');
  const cover = document.querySelector('#home');
  const hare = new Hare({ hops: .12, speed: 92 });
  let W = 0, H = 0, act = '', noticed = 0;

  function remember() {
    try { sessionStorage.setItem('leporo.intro', 'seen'); } catch { /* Playback also works without storage. */ }
  }
  function enter() {
    act = 'enter';
    hare.x = -16;
    hare.go(W / 2, true);
    remember();
  }
  hare.onstop = () => {
    if (act === 'leave') enter();
    else { act = ''; button.classList.remove('running'); }
  };

  function paint(now, ms) {
    const [width, height] = Hare.fit(canvas, button.offsetWidth / 16);
    if (width !== W) {
      if (act) { if (act === 'enter') hare.target = width / 2; }
      else hare.x = width / 2;
      [W, H] = [width, height];
    }
    if (act === 'start') enter();
    hare.y = H;
    if (!act && noticed && now - noticed > 4000) { noticed = 0; hare.gaze = 'sit'; hare.flip = false; }
    hare.step(ms);
    context.clearRect(0, 0, W, H);
    hare.draw(context);
    button.classList.add('alive');
  }
  const request = Hare.live(button, paint, () => !Hare.reduced.matches || act);

  function run(leaving) {
    if (act) return;
    button.classList.add('running');
    if (leaving) { act = 'leave'; hare.go(W + 16, true); }
    else act = 'start';
    request();
  }

  cover.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || act || Hare.reduced.matches) return;
    const box = button.getBoundingClientRect();
    const x = event.clientX - box.left - box.width / 2, y = event.clientY - box.top;
    const left = x < -box.width * .3 || (hare.flip && x < box.width * .3);
    if (left !== hare.flip) { hare.flip = left; hare.hop(1); }
    hare.gaze = y < box.height * .3 ? 'up' : 'sit';
    noticed = performance.now();
  });
  button.addEventListener('pointerenter', () => { if (!act) { hare.tint(); hare.play([['up', 420], ['upblink', 90], ['up', 260]]); } });
  button.addEventListener('click', () => run(true));
  document.addEventListener('leporo:copied', () => { if (!act) { hare.tint(); hare.hop(4); } });

  let seen = false;
  try { seen = sessionStorage.getItem('leporo.intro') === 'seen'; } catch { /* Storage is optional. */ }
  // Keep the seated hare if the reader arrives in the middle of the page or the artwork loads late.
  const late = setTimeout(() => { seen = true; }, 1500);
  if (!seen && !Hare.reduced.matches && !location.hash) button.classList.add('running');
  else seen = true;
  Hare.ready.then(() => {
    clearTimeout(late);
    button.disabled = false;
    if (!seen) run(false);
    else button.classList.remove('running');
  });
})();

/* Three more hares live on the ground line. Below it, the page opens into the harness, and one of them leads the way. */
(() => {
  const ground = document.querySelector('.ground');
  if (!ground) return;
  const canvas = ground.querySelector('canvas');
  const context = canvas.getContext('2d');
  const { abs, max, min, random, round } = Math;
  const hares = [.2, .7, .86].map((place, i) => new Hare({ place, scale: 1.5, hops: .1, shade: 2500 - i * 700, rest: 2600 + i * 2300 }));
  const HOLE = 21, EDGE = HOLE + 20, DEEP = 12;
  // Short screens and the open prompt leave no room for hares on the ground. A small one comes in from the side.
  const short = matchMedia('(max-height: 620px)'), prompt = document.querySelector('#agent');
  let W = 0, H = 0, floor = 0, pointer = null, lead = null;

  function measure() {
    const [width, height] = Hare.fit(canvas, innerWidth < 700 ? 4 / 3 : 2, 2);
    if (width === W && height === H) return;
    [W, H] = [width, height];
    floor = H - DEEP;
    for (const hare of hares) Object.assign(hare, { x: hare.place * W, y: floor, target: null, arc: null, near: false, seen: hare !== hares[0] });
  }

  /*
   * The hare nearest to the burrow leaves the ground when the reader starts down and returns to the same spot.
   * Until then it is the only one that is drawn elsewhere. Lengths are in CSS pixels from the top of the harness.
   */
  Hare.lead = way => {
    if (!way || Hare.reduced.matches) return lead = null;
    if (!lead) {
      measure();
      [lead] = hares.filter(hare => !hare.arc).sort((a, b) => abs(a.x - W / 2) - abs(b.x - W / 2));
      Object.assign(lead, { target: null, script: [], asleep: 0, lift: 0, near: false });
    }
    return lead;
  };

  Hare.takeoff = hare => {
    const unit = canvas.clientWidth / W, middle = round(W / 2);
    // The room between the words of the cover and the ground limits the jump.
    const headroom = document.querySelector('#harness').getBoundingClientRect().top - prompt.getBoundingClientRect().bottom;
    if (short.matches || prompt.open) return { headroom, x: -30, size: 1.5, edge: (middle - EDGE + 4) * unit };
    return { headroom, x: round(hare.x) * unit, size: hare.scale * unit, edge: (middle + (hare.x < middle ? -EDGE : EDGE)) * unit };
  };

  /* Decide the next errand: nap, wander or jump over the burrow. */
  function errand(hare) {
    const middle = round(W / 2), room = max(0, W / 2 - HOLE - 30);
    const side = hare.x < middle ? -1 : 1, spot = middle + side * (HOLE + 26 + random() * room);
    // Two hares never share a place.
    const free = x => hares.every(other => other === hare || abs((other.arc?.to[0] ?? other.target ?? other.x) - x) > 26);
    if (hare.near) {
      hare.near = false;
      if (!lead && free(middle - side * EDGE)) hare.leap(middle - side * EDGE, floor, 14, 620);
    } else if ((random() < .34 || !hare.seen) && !lead && free(middle + side * EDGE)) {
      hare.near = hare.seen = true;
      hare.go(middle + side * EDGE);
    } else if (random() < .3) hare.nap(hare.rest = 5500 + random() * 4000);
    else if (free(spot)) hare.go(spot);
    if (hare.napping) return;
    hare.rest = hare.near ? 700 : 2200 + random() * 5200;
  }

  Hare.live(ground, (now, ms) => {
    measure();
    Hare.lead(Hare.descent(now).way);
    context.clearRect(0, 0, W, H);
    context.fillStyle = Hare.INK;
    const middle = round(W / 2);
    context.fillRect(0, floor, middle - HOLE, 1);
    context.fillRect(middle + HOLE, floor, W, 1);
    // Loose earth on both sides of the burrow.
    [3, 4, 4, 5, 4, 4, 3, 3, 3, 2, 2, 2, 1, 1, 1, 1].forEach((high, i) => {
      for (const x of [middle - HOLE - i - 1, middle + HOLE + i]) context.fillRect(x, floor - high, 1, high);
    });
    for (const hare of hares) {
      if (hare === lead) continue;
      if (!hare.running && !hare.script.length) {
        if (pointer && abs(pointer.x - hare.x) < 26 && pointer.y > H - 60) {
          hare.go(min(W - 20, max(20, hare.x + (pointer.x < hare.x ? 1 : -1) * 70)));
          if (abs(hare.target - W / 2) < EDGE) hare.go(W / 2 + (hare.x < W / 2 ? -1 : 1) * EDGE);
        } else if ((hare.rest -= ms) < 0 && ms) errand(hare);
      }
      hare.step(ms);
      hare.draw(context);
    }
  });
  document.querySelector('#home').addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || !W || Hare.reduced.matches) return;
    const box = canvas.getBoundingClientRect(), pixel = box.width / W;
    pointer = { x: (event.clientX - box.left) / pixel, y: (event.clientY - box.top) / pixel };
  });
  document.querySelector('#home').addEventListener('pointerleave', () => { pointer = null; });
})();
