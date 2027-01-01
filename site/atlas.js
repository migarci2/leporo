/* The knowledge map: a small software renderer that draws a 3D graph in large grey pixels. */
(() => {
  const { abs, acos, atan2, cos, exp, floor, hypot, max, min, PI, round, sin, sqrt } = Math;
  const scene = document.querySelector('#graph');
  const stage = scene.querySelector('.stage');
  const canvas = scene.querySelector('#atlas');
  const context = canvas.getContext('2d');
  const names = scene.querySelector('.names');
  const lens = scene.querySelector('.lens');
  const concept = scene.querySelector('#concept');
  const { reduced } = Hare;
  const clamp = (value, low = 0, high = 1) => max(low, min(high, value));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);

  /* Build the graph. A name shared by several fields becomes one node with several links. */
  let seed = 17;
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  const nodes = [], edges = [], byName = new Map();
  function node(name, kind) {
    if (!byName.has(name)) {
      const item = { name, kind, x: 0, y: 0, z: 0, links: [], parents: [], phase: random() * 6.3 };
      byName.set(name, item);
      nodes.push(item);
    }
    return byName.get(name);
  }
  function link(a, b, kind) {
    if (a === b || a.links.includes(b)) return;
    a.links.push(b);
    b.links.push(a);
    edges.push([a, b, kind]);
  }
  const domains = [], topics = [];
  for (const line of KNOWLEDGE.trim().split('\n')) {
    if (line[0] === '#') domains.push(node(line.slice(2), 0));
    else {
      const [name, list] = line.split(': ');
      const field = node(name, 1);
      field.parents.push(domains.at(-1));
      topics.push([field, list.split(', ')]);
    }
  }
  // Chambers follow a tightening spiral, like looking down into a burrow.
  domains.forEach((domain, i) => {
    const t = i / (domains.length - 1), turn = -2.5 + t * 4.1 * PI, wide = 1.12 - .62 * t;
    Object.assign(domain, { x: cos(turn) * wide, y: sin(turn) * wide * .84, z: -.75 + 3.1 * t, room: .46 - .1 * t });
  });
  function around(item, center, distance, flat = 1) {
    const height = random() * 2 - 1, turn = random() * 2 * PI, level = sqrt(1 - height * height);
    item.x = center.x + cos(turn) * level * distance;
    item.y = center.y + sin(turn) * level * distance * flat;
    item.z = center.z + height * distance;
  }
  for (const [field] of topics) {
    around(field, field.parents[0], field.parents[0].room * (.62 + random() * .4));
    link(field, field.parents[0], 0);
  }
  for (const [field, list] of topics) {
    for (const name of list) {
      const topic = node(name, 2);
      if (topic.kind === 2) topic.parents.push(field);
      link(topic, field, topic.links.length ? 2 : 1);
    }
  }
  for (const topic of nodes) {
    if (topic.kind < 2) continue;
    // Shared topics drift towards the middle and form tunnels between the chambers.
    const [first] = topic.parents, count = topic.parents.length;
    const pull = count > 1 ? .42 : 0;
    const mean = axis => mix(first[axis], topic.parents.reduce((sum, field) => sum + field[axis], 0) / count, pull);
    around(topic, { x: mean('x'), y: mean('y'), z: mean('z') }, .08 + random() * .24);
  }
  for (const name of ['Inner products', 'Principal component analysis', 'Least squares'])
    link(byName.get('Orthogonal projection'), byName.get(name), 2);

  for (const name of ['Psychophysics', 'Melodic contour', 'Mandarin tones'])
    link(byName.get('Pitch'), byName.get(name), 2);

  const path = JUMP_PATH.map(name => byName.get(name));
  const [curve, fall, jump, keys, timing, animation] = path;
  for (let i = 1; i < path.length; i++) link(path[i - 1], path[i], 2);
  const related = [byName.get('Geometry'), fall, byName.get('Gravity'), jump, byName.get('Optics'), animation];
  for (const item of related) link(curve, item, 2);
  link(fall, byName.get('Gravity'), 2);
  link(keys, animation, 2);
  link(animation, byName.get('Keyframe animation'), 2);

  let compact = false;
  /* Six neighbours at most, or three when the magnifier is small. A topic with few links borrows the most connected ones of its field. */
  function neighbours(item) {
    if (item === curve) return compact ? [fall, jump, animation] : related;
    const route = path.includes(item) ? item.links.filter(other => path.includes(other)) : [];
    const rank = list => [...list].sort((a, b) => b.links.length - a.links.length);
    const direct = item.kind === 2 ? item.links : rank(item.links);
    const more = item.parents.length ? rank(item.parents[0].links) : [];
    return [...new Set([...route, ...direct, ...more])].filter(other => other !== item).slice(0, compact ? 3 : 6);
  }

  /* Drawing surface: one byte per large pixel, from ink to paper. */
  let W = 0, H = 0, pixel = 2, grey, image, colors;
  const tones = new Uint32Array(256).map((_, i) => 0xff000000 | i << 16 | i << 8 | i);
  function rect(x, y, w, h, tone) {
    x = round(x); y = round(y);
    const right = min(W, x + w), bottom = min(H, y + h);
    for (let j = max(0, y); j < bottom; j++) for (let i = max(0, x); i < right; i++) grey[j * W + i] = tone;
  }
  /* Lines subtract light, so crossings build up into shade. */
  function line(x0, y0, x1, y1, ink, inside) {
    const dx = x1 - x0, dy = y1 - y0;
    const count = max(abs(dx), abs(dy)) | 0;
    if (count > 4 * (W + H) || !count) return;
    for (let i = 0; i <= count; i++) {
      const x = round(x0 + dx * i / count), y = round(y0 + dy * i / count);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      if (inside && hypot(x - inside.x, y - inside.y) > inside.r) continue;
      const at = y * W + x;
      grey[at] = max(23, grey[at] - ink);
    }
  }
  function cube(x, y, size, light) {
    // Three faces with two pixels across for each pixel down.
    x = round(x); y = round(y); size = max(2, round(size));
    const half = size >> 1;
    for (let i = -size; i < size; i++) {
      const slope = floor((i < 0 ? size + i : size - 1 - i) / 2);
      rect(x + i, y - half - slope, 1, slope * 2 + 1, mix(150, 236, light));
      rect(x + i, y - half + slope + 1, 1, size, mix(i < 0 ? 74 : 23, i < 0 ? 205 : 186, light));
    }
  }
  const chord = (r, j) => sqrt(max(0, r * r - j * j)) | 0;
  function ring(x, y, r, tone, thick) {
    const reach = floor(r);
    for (let j = -reach; j <= reach; j++) {
      const outer = chord(r, j), inner = abs(j) < r - thick ? chord(r - thick, j) : -1;
      rect(x - outer, y + j, outer - inner, 1, tone);
      rect(x + inner + 1, y + j, outer - inner, 1, tone);
    }
  }
  function disc(x, y, r) {
    for (let j = -floor(r); j <= r; j++) {
      const half = chord(r, j);
      rect(x - half, y + j, half * 2 + 1, 1, 255);
    }
  }

  /* Camera. Every value follows its goal, so any gesture can interrupt the last one. */
  const camera = { x: 0, y: 0, z: 1.1, depth: 0, open: 0, grow: 1, yaw: 0, pitch: 0, zoom: 0 };
  const turn = { yaw: 0, pitch: 0 };
  let focus = curve, picked = false, group = neighbours(curve), dive = 0, opening = false;
  let hover = null, pointer = null, drag = null, userZoom = 0, wide = true;
  let layout = { lens: { x: 0, y: 0, r: 0 }, anchor: { x: 0, y: 0 }, top: 0, ground: 0 };
  const hare = new Hare({ gaze: 'up', hops: .06, scale: 3 });
  let touched = performance.now();

  const domainNames = domains.map(domain => {
    const label = document.createElement('span');
    label.textContent = domain.name;
    names.append(label);
    return { domain, label, width: 0 };
  });
  const tip = document.createElement('b');
  names.append(tip);

  let lensNames = [];
  function writeLens() {
    lens.replaceChildren();
    lensNames = [focus, ...group].map((item, i) => {
      const label = document.createElement(i ? 'button' : 'b');
      if (i) {
        label.type = 'button';
        label.onclick = event => pick(item, event.detail === 0);
        if (focus === curve && !compact && i % 2) label.className = 'quiet';
      }
      if (i === (compact ? 1 : 2) || (!i && compact)) label.classList.add('above');
      label.textContent = item.name;
      lens.append(label);
      return label;
    });
  }

  const listing = list => list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' and ' + list.at(-1);
  const [conceptTitle, pronunciation, conceptText] = concept.children;
  const glossary = new Map([
    [curve.name, [pronunciation.textContent, conceptText.textContent]],
    [fall.name, ['/ˈfriː.fɔːl/', 'Once the hare leaves the ground, gravity pulls it down. In this model, we ignore air resistance.']],
    [jump.name, ['/dʒʌmp ɑːrks/', 'Combine free fall with steady forward motion. The hare follows a parabola from takeoff to landing.']],
    [animation.name, ['/ˌæn.əˈmeɪ.ʃən/', 'Each frame shows the hare a little farther along the curve. Play the frames in order to see the jump.']],
    [keys.name, ['/ˈkiː.freɪmz/', 'Choose the frames that define the jump. On Wednesday, mark where the hare takes off, peaks and lands.']],
    [timing.name, ['/freɪm ˈtaɪ.mɪŋ/', 'Decide how long the jump lasts. On Thursday, space the frames so the hare slows near the top.']],
    ['Geometry', ['/dʒiˈɑː.mə.tri/', 'You can already plot a parabola and find its highest point. That tells you where the hare will stop rising.']],
    ['Gravity', ['/ˈɡræv.ə.t̬i/', 'Gravity changes the hare’s vertical velocity throughout the jump, even at the very top.']],
    ['Optics', ['/ˈɑːp.tɪks/', 'A parabolic telescope mirror reflects light rays parallel to its axis toward a single point.']],
    ['Pitch', ['/pɪtʃ/']],
    ['Acoustics', ['/əˈkuː.stɪks/']],
    ['Musical acoustics', ['/ˈmjuː.zɪ.kəl əˈkuː.stɪks/']],
    ['Psychophysics', ['/ˌsaɪ.koʊˈfɪz.ɪks/']],
    ['Phonetics', ['/foʊˈnet̬.ɪks/']],
    ['Melodic contour', ['/məˈlɑː.dɪk ˈkɑːn.tʊr/']],
    ['Mandarin tones', ['/ˈmæn.dɚ.ɪn toʊnz/']]
  ]);
  function describe(item) {
    const fields = item.parents.map(parent => parent.name);
    if (item.kind === 2) return fields.length > 1
      ? 'One idea, used in ' + listing(fields.slice(0, 4)) + (fields.length > 4 ? ' and more.' : '.')
      : 'Part of ' + fields[0] + ', in ' + item.parents[0].parents[0].name + '.';
    const inside = item.links.filter(other => other.kind > item.kind).length;
    return item.kind ? 'A field of ' + fields[0] + ' with ' + inside + ' concepts on this map.'
      : inside + ' fields on this map. Pick one to go further in.';
  }

  function pick(item, keepFocus) {
    if (item === focus && picked) return;
    focus = item;
    picked = true;
    group = neighbours(item);
    camera.grow = reduced.matches ? 1 : 0;
    hover = null;
    const inside = lens.contains(document.activeElement);
    writeLens();
    // The chosen button is gone, so keep the focus where Escape still works.
    if (keepFocus) lens.querySelector('button')?.focus({ preventScroll: true });
    else if (inside) canvas.focus({ preventScroll: true });
    hare.hop(5);
    sync();
  }
  function release() {
    if (!picked) return false;
    picked = false;
    userZoom = 0;
    hover = null;
    focus = curve;
    group = neighbours(curve);
    writeLens();
    sync();
    return true;
  }
  function sync() {
    const open = opening || picked;
    if (conceptTitle.textContent !== focus.name) {
      const [ipa, example] = glossary.get(focus.name) || [];
      conceptTitle.textContent = focus.name;
      conceptText.textContent = example || describe(focus);
      pronunciation.firstElementChild.textContent = ipa || '';
    }
    if (stage.classList.contains('open') !== open) {
      stage.classList.toggle('open', open);
      hare.play([['startle', 150], ['up', 340], ['upblink', 90], ['up', 200]]);
    }
    lens.inert = !open;
    stale = true;
    request();
  }

  let stale = true;
  function measure() {
    if (!stale) return;
    stale = false;
    const box = stage.getBoundingClientRect(), ratio = devicePixelRatio || 1;
    pixel = max(1, round((box.width < 700 ? 1.5 : max(2, min(box.width / 720, box.height / 367))) * ratio)) / ratio;
    const size = Hare.fit(canvas, pixel);
    if (size[0] !== W || size[1] !== H || !image) {
      [W, H] = size;
      image = context.createImageData(W, H);
      colors = new Uint32Array(image.data.buffer);
      grey = new Uint8Array(W * H);
    }
    const captions = scene.querySelector('.captions').getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(opening || picked ? concept : concept.previousElementSibling);
    const copy = range.getBoundingClientRect();
    const top = (captions.bottom - box.top) / pixel, bottom = H - round(clamp(box.height * .05, 22, 44) / pixel);
    wide = box.width >= 860 && box.height >= 560;
    const beside = box.width >= 540 && box.height < 560;
    layout = beside
      ? { lens: { x: W * .76, y: H * .5, r: min(H * .45, W * .21) }, anchor: { x: W * .5, y: H * .42 }, top: 0 }
      : wide
      ? { lens: { x: W * .69, y: mix(top, H, .46), r: min((H - top) * .42, W * .19, 124) }, anchor: { x: W * .29, y: mix(top, H, .42) }, top }
      : { lens: { x: W * .5, y: 0, r: min(W * .47, (bottom - top - 22) * .5, 124) }, anchor: { x: W * .22, y: 0 }, top };
    if (!wide && !beside) {
      layout.lens.y = bottom - layout.lens.r - 6;
      layout.anchor.y = top + max(8, (layout.lens.y - layout.lens.r - top) * .4);
    }
    const smallLens = layout.lens.r * pixel < 176;
    if (compact !== smallLens) {
      const selected = lens.contains(document.activeElement) && document.activeElement.textContent;
      compact = smallLens;
      group = neighbours(focus);
      writeLens();
      if (selected) (lensNames.find(label => label.textContent === selected) || lensNames[1]).focus({ preventScroll: true });
    }
    layout.center = { x: W * (beside ? .68 : .5), y: beside ? H * .5 : mix(top, bottom, .5) };
    layout.home = beside || wide ? 'middle' : 'left';
    layout.copy = { left: (copy.left - box.left) / pixel, right: (copy.right - box.left) / pixel, top: (copy.top - box.top) / pixel, bottom: (copy.bottom - box.top) / pixel };
    layout.ground = bottom;
    layout.strip = round(min(W - 32 / pixel, (layout.home === 'left' ? 304 : 190) / pixel) / 2);
    for (const entry of domainNames) entry.width = entry.label.offsetWidth / pixel;
  }

  function place(element, x, y, visible) {
    element.style.transform = `translate(${(x * pixel).toFixed(1)}px, ${(y * pixel).toFixed(1)}px) translate(-50%, 0)`;
    element.style.opacity = visible ? 1 : 0;
  }

  /* Keep the copy readable by fading the drawing behind it. */
  function clearBehind() {
    const { left, right, top, bottom } = layout.copy, soft = 24, wider = 3;
    for (let y = max(0, floor(top - soft)); y < min(H, bottom + soft); y++) {
      for (let x = max(0, floor(left - soft * wider)); x < min(W, right + soft * wider); x++) {
        const outside = hypot(max(left - x, 0, x - right) / wider, max(top - y, 0, y - bottom));
        const at = y * W + x;
        if (outside < soft) grey[at] = mix(grey[at], 255, 1 - ease(outside / soft));
      }
    }
  }

  let paintedLens = null;
  function paint(now, ms) {
    // A single frame supplies the view down the tunnel before the map scrolls into view.
    if (!stale && ms && scene.getBoundingClientRect().top > innerHeight) return;
    measure();
    if (!W || !H) return;
    const still = reduced.matches, follow = rate => still ? 1 : 1 - exp(-ms / rate);
    const time = still ? 0 : now / 1000;
    const open = opening || picked;
    const goal = clamp(max(dive, picked ? .8 : 0) + userZoom);
    camera.depth = mix(camera.depth, goal, follow(260));
    camera.open = mix(camera.open, open ? 1 : 0, follow(open ? 210 : 130));
    camera.grow = mix(camera.grow, 1, follow(170));
    camera.yaw = mix(camera.yaw, turn.yaw, follow(110));
    camera.pitch = mix(camera.pitch, turn.pitch, follow(110));
    const near = ease(clamp(camera.depth));
    for (const axis of ['x', 'y', 'z']) camera[axis] = mix(camera[axis], focus[axis], follow(330));
    const center = {
      x: mix(0, camera.x, near), y: mix(0, camera.y, near), z: mix(.55, camera.z, near)
    };
    const yaw = camera.yaw + sin(time * .21) * .16 + (pointer && !drag ? (pointer.x / W - .5) * -.14 : 0);
    const pitch = camera.pitch + sin(time * .17 + 1) * .06 + (pointer && !drag ? (pointer.y / H - .5) * .08 : 0);
    const cy = cos(yaw), sy = sin(yaw), cx = cos(pitch), sx = sin(pitch);
    const distance = mix(2.15, .62, near);
    const screen = {
      x: mix(layout.center.x, layout.anchor.x, near * clamp(camera.open * 1.2)),
      y: mix(layout.center.y, layout.anchor.y, near * clamp(camera.open * 1.2))
    };
    const spreadX = max(W * .5, H * .55), spreadY = min(H * .62, W * .95);

    for (const item of nodes) {
      const wave = sin(time * .9 + item.phase) * .006;
      const x = item.x - center.x, y = item.y - center.y + wave, z = item.z - center.z;
      const x1 = x * cy - z * sy, z1 = z * cy + x * sy;
      const y1 = y * cx - z1 * sx, z2 = z1 * cx + y * sx + distance;
      item.depth = z2;
      const scale = z2 > .12 ? 1.18 / z2 : 0;
      item.scale = scale;
      item.sx = screen.x + x1 * spreadX * scale;
      item.sy = screen.y + y1 * spreadY * scale;
      item.fog = clamp((z2 - .35) / 3.6);
    }

    grey.fill(255);
    for (const [a, b, kind] of edges) {
      if (!a.scale || !b.scale) continue;
      if (max(a.sx, b.sx) < 0 || min(a.sx, b.sx) > W || max(a.sy, b.sy) < 0 || min(a.sy, b.sy) > H) continue;
      const lit = hover && (a === hover || b === hover);
      const fade = 1 - min(1, (a.fog + b.fog) / 2);
      line(a.sx, a.sy, b.sx, b.sy, lit ? 190 : round([96, 62, 15][kind] * fade * sqrt(fade) + 4));
    }
    // Signals travel along a few links at a time.
    if (!still) for (let i = 0; i < 26; i++) {
      const clock = time * .42 + i * .383, turnNumber = floor(clock), t = ease(clock - turnNumber);
      const [a, b] = edges[(turnNumber * 7919 + i * 104729) % edges.length];
      if (a.scale && b.scale) rect(mix(a.sx, b.sx, t) - 1, mix(a.sy, b.sy, t) - 1, 2, 2, 23);
    }
    const order = [...nodes].sort((a, b) => b.depth - a.depth);
    for (const item of order) {
      if (!item.scale || item.sx < -20 || item.sx > W + 20 || item.sy < -20 || item.sy > H + 20) continue;
      const size = item.scale * [7.4, 3, 1.75][item.kind] * (item === hover ? 1.6 : 1);
      const light = item === hover ? 0 : item.fog * .8;
      if (size >= 4) cube(item.sx, item.sy + size / 2, size * .8, light);
      else rect(item.sx - size / 2, item.sy - size / 2, max(1, round(size)), max(1, round(size)), mix(23, 190, light));
    }
    // A strip of ground for the hare. Its ends crumble into loose pixels.
    for (let i = -layout.strip; i <= layout.strip; i++) {
      const end = layout.strip - abs(i), x = round(W / 2) + i;
      const loose = (i * i * 37 + i * 11 + 500) % 101;
      if (loose < end * 8) rect(x, layout.ground, 1, 1, 23);
      if (end > 5 && loose < 9) rect(x, layout.ground + 2 + loose % 3, 1, 1, 23);
    }
    clearBehind();

    /* The magnifier: one point, two lines and the graph inside it. */
    const shown = camera.open;
    if (shown > .02) {
      const anchor = { x: focus.sx, y: focus.sy };
      const size = shown > .99 ? 1 : ease(clamp(shown)), r = layout.lens.r * size;
      const x = mix(anchor.x, layout.lens.x, size), y = mix(anchor.y, layout.lens.y, size);
      const apart = hypot(anchor.x - x, anchor.y - y), small = 6;
      if (apart > r + small) {
        const base = atan2(anchor.y - y, anchor.x - x), spread = acos(clamp((r - small) / apart, -1, 1));
        for (const side of [-1, 1]) {
          const angle = base + side * spread;
          line(anchor.x + cos(angle) * small, anchor.y + sin(angle) * small, x + cos(angle) * r, y + sin(angle) * r, 232);
        }
        ring(round(anchor.x), round(anchor.y), small, 23, 1.2);
      }
      disc(round(x), round(y), r);
      ring(round(x), round(y), r, 23, 1.7);
      const inner = { x, y, r: r - 2 };
      const spots = [focus, ...group].map((item, i) => {
        if (!i) return { x, y: y - r * .05, z: 0, item };
        // Keep click targets still once the lens has opened.
        const angle = ((group.length === 3 ? -90 : -150) + (i - 1) * 360 / group.length) * PI / 180;
        const reach = r * .62 * (camera.grow > .99 ? 1 : camera.grow);
        return { x: x + cos(angle) * reach * 1.04, y: y - r * .05 + sin(angle) * reach, item };
      });
      const main = focus === curve && !compact ? [1, 3, 5] : null;
      for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) {
        if (!spots[i].item.links.includes(spots[j].item)) continue;
        const strong = !i && (!main || main.includes(j - 1));
        line(spots[i].x, spots[i].y, spots[j].x, spots[j].y, strong ? 232 : 60, inner);
        if (strong) line(spots[i].x + 1, spots[i].y, spots[j].x + 1, spots[j].y, 232, inner);
      }
      if (!still) spots.slice(1).forEach((spot, i) => {
        if (main && !main.includes(i)) return;
        const t = (time * .55 + i * .37) % 1.6;
        const backwards = focus === curve;
        if (t < 1) rect(mix(spot.x, spots[0].x, backwards ? 1 - t : t) - 1, mix(spot.y, spots[0].y, backwards ? 1 - t : t) - 1, 4, 4, 23);
      });
      const cubeSize = max(4, r / 16);
      spots.forEach((spot, i) => {
        const quiet = main && i && !main.includes(i - 1);
        const label = lensNames[i], active = label.matches(':hover, :focus-visible');
        cube(spot.x, spot.y + cubeSize / 2, cubeSize * (i ? .85 : 1.35) * (active ? 1.25 : 1) * min(1, size + .1), quiet && !active ? .6 : 0);
        const offset = label.classList.contains('above')
          ? -cubeSize * 1.4 - label.offsetHeight / pixel
          : cubeSize * (i ? 1.35 : 1.9);
        place(label, compact ? mix(x, spot.x, .85) : spot.x, spot.y + offset, size > .9 && camera.grow > .5);
      });
      paintedLens = { x, y, r };
    } else {
      paintedLens = null;
      for (const label of lensNames) label.style.opacity = 0;
    }

    for (let i = 0; i < grey.length; i++) colors[i] = tones[grey[i]];
    context.putImageData(image, 0, 0);

    /* Subject names: nearest first, skipping any that would collide. */
    const taken = [];
    const visible = 1 - clamp(shown * 3);
    for (const { domain, label, width } of [...domainNames].sort((a, b) => a.domain.depth - b.domain.depth)) {
      const box = { x: domain.sx - width / 2, y: domain.sy + domain.scale * 5, w: width, h: 16 };
      const fits = domain.scale && domain !== hover && visible > .5 && box.x > 3 && box.x + box.w < W - 3 && (box.y > layout.copy.bottom + 2 || box.x > layout.copy.right + 4 || box.x + box.w < layout.copy.left - 4) && box.y < layout.ground - 22
        && !(abs(domain.sx - hare.x) < width / 2 + 34 && box.y > layout.ground - 66)
        && !taken.some(other => box.x < other.x + other.w + 5 && other.x < box.x + box.w + 5 && box.y < other.y + other.h && other.y < box.y + box.h);
      if (fits) taken.push(box);
      place(label, domain.sx, box.y, fits);
      label.style.color = domain.fog > .55 ? '#767676' : '';
    }
    if (hover) tip.textContent = hover.name;
    place(tip, clamp(hover?.sx ?? 0, tip.offsetWidth / 2 / pixel, W - tip.offsetWidth / 2 / pixel), (hover?.sy ?? 0) + 7, hover);

    /* The hare sits on the ground and watches. */
    const middle = round(W / 2);
    // On narrow screens leave room for three lines of text below the lower nodes.
    const room = layout.lens.r * .65 - 50 / pixel;
    const watch = layout.home === 'left' ? shown : 0;
    hare.scale = mix(3, clamp(room / 18, 1, 3), watch);
    const home = mix(middle, middle - layout.strip + 8 * hare.scale, watch);
    hare.y = layout.ground;
    if (!hare.placed || still) { hare.x = home; hare.placed = true; }
    else if (abs(hare.x - home) > 3 && !hare.running) hare.go(home);
    if (!hare.running && !hare.script.length) {
      const target = shown > .5 ? layout.lens.x : pointer ? pointer.x : hare.x + 1;
      if (abs(target - hare.x) > 16) hare.flip = target < hare.x;
      hare.gaze = pointer && pointer.y > layout.ground ? 'sit' : 'up';
    }
    // It dozes off when nobody explores for a while.
    if (!still && !hare.running && !hare.script.length) {
      if (now - touched > 24000 && !hare.napping) hare.nap(60000);
      else if (now - touched < 400) hare.wake();
    }
    hare.step(ms);
    hare.draw(context);
  }
  for (const name of ['pointermove', 'pointerdown', 'keydown']) stage.addEventListener(name, () => { touched = performance.now(); });
  addEventListener('scroll', () => {
    touched = performance.now();
    if (reduced.matches) request();
  }, { passive: true });

  /* Pointer, touch and keyboard. */
  scene.querySelector('#trace').onclick = () => {
    if (scene.getBoundingClientRect().top > 0) scene.scrollIntoView();
    pick(curve);
    concept.querySelector('.next').focus({ preventScroll: true });
  };
  function locate(event) {
    const box = canvas.getBoundingClientRect();
    return { x: (event.clientX - box.left) / pixel, y: (event.clientY - box.top) / pixel };
  }
  function nearest(point, reach) {
    if (paintedLens && hypot(point.x - paintedLens.x, point.y - paintedLens.y) < paintedLens.r) return null;
    let best = null, score = reach;
    for (const item of nodes) {
      if (!item.scale) continue;
      const distance = hypot(item.sx - point.x, item.sy - point.y) + item.fog * 4 - (2 - item.kind) * 2;
      if (distance < score) { score = distance; best = item; }
    }
    return best;
  }
  function onHare(point) {
    return abs(point.x - hare.x) < 9 * hare.scale && point.y > layout.ground - 18 * hare.scale && point.y < layout.ground;
  }
  canvas.addEventListener('pointermove', event => {
    pointer = locate(event);
    if (drag) {
      const dx = pointer.x - drag.x, dy = pointer.y - drag.y;
      if (hypot(dx, dy) > 4) drag.moved = true;
      if (drag.moved) {
        turn.yaw = drag.yaw - dx / W * 2.4;
        turn.pitch = clamp(drag.pitch + dy / H * 1.4, -.7, .7);
        hover = null;
      }
    } else if (event.pointerType === 'mouse') hover = onHare(pointer) ? null : nearest(pointer, 11);
    canvas.style.cursor = drag?.moved ? 'grabbing' : hover || onHare(pointer) ? 'pointer' : 'grab';
    request();
  });
  canvas.addEventListener('pointerdown', event => {
    const point = locate(event);
    drag = { ...point, yaw: turn.yaw, pitch: turn.pitch, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  function drop(event) {
    if (event.type === 'pointerup' && drag && !drag.moved) {
      const point = locate(event);
      if (onHare(point)) hare.hop(9);
      else {
        const item = nearest(point, event.pointerType === 'mouse' ? 11 : 18);
        if (item) pick(item);
        else release();
      }
    }
    drag = null;
    if (event.pointerType !== 'mouse') pointer = hover = null;
    request();
  }
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('pointerleave', () => { pointer = hover = null; request(); });
  canvas.addEventListener('keydown', event => {
    const action = {
      ArrowLeft: () => { turn.yaw += .22; }, ArrowRight: () => { turn.yaw -= .22; },
      ArrowUp: () => { turn.pitch = clamp(turn.pitch - .14, -.7, .7); }, ArrowDown: () => { turn.pitch = clamp(turn.pitch + .14, -.7, .7); },
      '+': () => { userZoom = clamp(userZoom + .15, -1, 1); }, '=': () => { userZoom = clamp(userZoom + .15, -1, 1); },
      '-': () => { userZoom = clamp(userZoom - .15, -1, 1); },
      // Without a pointer, the way in is the concept of the example. Its connections are buttons.
      Enter: () => {
        if (!opening && !picked) pick(curve);
        lens.querySelector('button').focus({ preventScroll: true });
      }
    }[event.key];
    if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    action();
    request();
  });
  stage.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (lens.contains(document.activeElement) || concept.contains(document.activeElement)) canvas.focus({ preventScroll: true });
    turn.yaw = turn.pitch = userZoom = 0;
    if (!release()) request();
  });

  function scroll() {
    const room = scene.offsetHeight - stage.offsetHeight;
    const top = scene.getBoundingClientRect().top;
    const t = room > 20 ? clamp(-top / room) : 0;
    const next = t > .4;
    // With reduced motion the view switches once instead of travelling.
    dive = reduced.matches ? Number(next) : clamp((t - .06) / .5);
    if (next !== opening) { opening = next; sync(); }
    if (picked && t === 0 && (camera.scrolled || top >= innerHeight)) release();
    camera.scrolled = t > 0;
  }
  addEventListener('scroll', scroll, { passive: true });
  addEventListener('resize', scroll);

  writeLens();
  const request = Hare.live(scene.parentElement, paint);
  new ResizeObserver(() => { stale = true; request(); }).observe(stage);
  document.fonts.ready.then(() => { stale = true; request(); });
  lens.inert = true;
  scroll();
})();
