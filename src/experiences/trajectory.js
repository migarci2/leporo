import { svg } from '../icons.ts';
import { fields, list, text } from './schema.js';

const gravity = 9.81;
const radians = angle => angle * Math.PI / 180;
const between = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
const angle = value => between(value, 5, 85);
const range = (step, a) => step.speed ** 2 * Math.sin(radians(2 * a)) / gravity;
const hit = (step, a) => Math.abs(range(step, a) - step.target) <= step.tolerance;

export const trajectory = {
  id: 'trajectory',
  name: '3D simulation',
  validStep(step) {
    if (!fields(step, ['type', 'title', 'body', 'media', 'solution', 'speed', 'angle', 'target', 'tolerance'])
        || step.type !== 'trajectory' || !text(step.title) || !list(step.solution, text)
        || !between(step.speed, 5, 40) || !angle(step.angle)
        || !between(step.target, 1, 160) || !between(step.tolerance, 1, 10)) return false;
    for (let a = 5; a <= 85; a++) if (hit(step, a)) return true;
    return false;
  },
  graded: () => true,
  canOpen: () => true,
  accepts: source => source.experience === 'trajectory'
    || source.experience === 'code' && angle(source.cases[0].expected),
  validDraft: (step, draft) => fields(draft, ['angle', 'side', 'last']) && angle(draft.angle)
    && typeof draft.side === 'boolean' && (draft.last === undefined || angle(draft.last) && !hit(step, draft.last)),
  validAnswer: (_, answer) => fields(answer, ['angle']) && (answer.angle === null || angle(answer.angle)),
  correct: (step, answer) => angle(answer?.angle) && hit(step, answer.angle),
  output: (_, answer) => answer?.angle ?? undefined,
  heading: step => step.title,
  render
};

function render({card, step, active, open, answer, draft, input, check, choose, submit, advance, ui}) {
  const {make, command, paragraphs, showReasoning} = ui;
  let aim = answer?.angle ?? draft?.angle ?? (angle(input) ? input : step.angle);
  let side = draft?.side ?? false, last = answer?.angle ?? (check ? undefined : draft?.last);
  let resize;
  const feedback = make('div', 'feedback');
  feedback.setAttribute('role', 'status');
  card.classList.add('trajectory');
  const field = make('div', 'flight');
  const header = make('div', 'flight-head'), camera = make('button', 'plain');
  const canvas = make('canvas');
  canvas.setAttribute('role', 'img');
  header.append(make('span', '', step.speed + ' m/s · Target ' + step.target + ' ± ' + step.tolerance + ' m'), camera);
  field.append(header, canvas);
  card.append(field, feedback);

  function result(a) {
    const ok = hit(step, a), distance = range(step, a);
    const diff = Math.abs(distance - step.target);
    // Keep near misses from rounding into the target on screen.
    const places = Math.abs(diff - step.tolerance) < .005 ? 4 : 2;
    const verdict = ok ? 'Hit' : diff.toFixed(places) + (distance < step.target ? ' m short' : ' m long');
    const line = make('p', 'verdict ' + (ok ? 'right' : 'wrong'), ' ' + verdict + ' · ' + a + '° → ' + distance.toFixed(places) + ' m');
    line.insertAdjacentHTML('afterbegin', svg(ok ? 'check' : 'close'));
    feedback.replaceChildren(line);
  }

  function settle(a) {
    if (a === null) feedback.replaceChildren(make('p', 'verdict wrong', 'No launch. Review the solution.'));
    else result(a);
    const solution = make('div', 'prose solution');
    paragraphs(solution, step.solution);
    card.append(solution);
    if (active) return command(card, 'Continue', 'Enter', event => {
      resize?.disconnect();
      field.remove();
      advance(event);
    });
  }
  if (open && (!active || answer.angle === null)) {
    field.remove();
    settle(answer.angle);
    return;
  }

  let progress = last === undefined ? 0 : 1;
  const paint = () => draw(canvas, step, aim, side, last, progress);
  resize = new ResizeObserver(paint);
  resize.observe(canvas);
  function view() {
    camera.textContent = side ? '3D view' : 'Side view';
    canvas.setAttribute('aria-label', (side ? 'Side' : '3D') + ' view. Launch at ' + aim +
      ' degrees. Target from ' + (step.target - step.tolerance) + ' to ' + (step.target + step.tolerance) + ' metres.');
    paint();
  }
  camera.onclick = () => {
    side = !side;
    view();
    if (!open) choose({angle: aim, side, last});
  };
  if (open) { view(); settle(answer.angle); return; }

  const controls = make('label', 'flight-controls'), slider = make('input'), degrees = make('strong');
  slider.type = 'range';
  slider.min = '5';
  slider.max = '85';
  slider.value = aim;
  slider.setAttribute('aria-label', 'Launch angle');
  controls.append(make('span', '', 'Launch angle'), slider, degrees);
  field.append(controls);
  const go = command(card, 'Launch', 'Enter', launch);
  go.setAttribute('aria-keyshortcuts', 'Enter');
  const skip = make('button', 'plain', check ? 'I don’t know' : 'Show solution');
  skip.hidden = !check && last === undefined;
  go.parentElement.append(skip);
  const note = make('p', 'note');
  field.append(note);
  function update() {
    degrees.textContent = aim + '°';
    slider.setAttribute('aria-valuetext', aim + ' degrees');
    note.textContent = [input === aim && 'Angle from the previous step.', check && 'Your first launch counts.'].filter(Boolean).join(' ');
    note.hidden = !note.textContent;
    view();
  }
  slider.oninput = () => {
    aim = slider.valueAsNumber;
    choose({angle: aim, side, last});
    update();
  };
  slider.onkeydown = event => {
    if (event.key === 'Enter' && !event.repeat && !event.isComposing) {
      event.preventDefault();
      go.click();
    }
  };
  if (last !== undefined) result(last);
  update();

  function finish(a, focus) {
    open = true;
    controls.remove();
    note.remove();
    go.parentElement.remove();
    if (a === null) { resize.disconnect(); field.remove(); }
    else if (aim !== a) { aim = a; view(); }
    const next = settle(a);
    if (focus) showReasoning(feedback, next);
  }
  skip.onclick = () => {
    submit({angle: last ?? null});
    finish(last ?? null, true);
  };

  let frame;
  function landed(focus) {
    frame = null;
    progress = 1;
    paint();
    if (check || hit(step, last)) return finish(last, focus);
    result(last);
    go.textContent = 'Launch';
    go.disabled = slider.disabled = skip.disabled = skip.hidden = false;
    if (focus) showReasoning(feedback, go);
  }
  function launch() {
    last = aim;
    // Commit the attempt before animating so pausing or reloading cannot undo a check.
    if (check || hit(step, last)) submit({angle: last});
    else choose({angle: aim, side, last});
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return landed(true);
    go.disabled = slider.disabled = skip.disabled = true;
    go.textContent = 'In flight…';
    feedback.replaceChildren();
    const start = performance.now();
    const duration = Math.max(650, 2000 * step.speed * Math.sin(radians(aim)) / gravity);
    function tick(now) {
      progress = Math.max(0, (now - start) / duration);
      if (progress >= 1) return landed(true);
      paint();
      frame = requestAnimationFrame(tick);
    }
    tick(start);
  }
  return () => {
    if (frame == null) return;
    cancelAnimationFrame(frame);
    landed(false);
  };
}

function draw(canvas, step, aim, side, last, progress) {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  const ratio = Math.min(window.devicePixelRatio, 2);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const ink = '#171717', paper = '#fff', muted = '#626262';
  const narrow = width < 400;
  const start = Math.min(0, step.target - step.tolerance);
  const end = Math.max(step.speed ** 2 / gravity, step.target + step.tolerance);
  const span = end - start, depth = side ? 0 : Math.max(.15 * span, step.tolerance);
  const distance = range(step, last ?? aim);
  const peak = (step.speed * Math.sin(radians(last ?? aim))) ** 2 / (2 * gravity);
  // Project world coordinates (downrange, height, crossrange) into an elevated camera.
  function project(x, y = 0, z = 0) {
    x -= start + span / 2;
    if (side) return [x, -y];
    const d = x * Math.sin(.4) - z * Math.cos(.4);
    const k = 1 / (1 + (d * Math.cos(.52) - y * Math.sin(.52)) / (2.2 * span));
    return [k * (x * Math.cos(.4) + z * Math.sin(.4)), -k * (d * Math.sin(.52) + y * Math.cos(.52))];
  }
  const left = project(start, 0, -depth)[0], right = project(end, 0, depth)[0];
  const bottom = project(start, 0, depth)[1];
  // Keep the 30° and 60° flights at the same scale for a direct comparison.
  const top = Math.min(project(range(step, 60) / 2, .375 * step.speed ** 2 / gravity)[1],
    project(distance / 2, peak)[1], project(end, 0, -depth)[1]);
  const scale = Math.min((width - 72) / (right - left), (height - 56) / (bottom - top));
  const point = (...args) => {
    const [x,y] = project(...args);
    return [width / 2 + 12 + scale * (x - (left + right) / 2), height - 31 + scale * (y - bottom)];
  };
  function line(a, b, color, size = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();
  }
  function circle(x, y, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, 2 * Math.PI);
    ctx.fill();
  }
  const interval = [1, 2, 5, 10, 20, 25, 40, 50, 80, 100].find(n => n * scale >= (narrow ? 45 : 64));
  ctx.font = '500 ' + (narrow ? 12 : 14) + 'px "DM Sans", sans-serif';
  ctx.textAlign = 'right';
  const vertical = interval * scale >= (narrow ? 64 : 100) ? interval / 2 : interval;
  for (let h = vertical; h < span; h += vertical) {
    const [x,y] = point(start, h), far = point(end, h);
    if (far[1] < 12 || x < 42) break;
    line(point(start, h - vertical), [x,y], '#e3e3e3');
    line([x,y], far, '#e3e3e3');
    ctx.fillStyle = muted;
    ctx.fillText(h + ' m', x - 6, y + 4);
  }
  ctx.textAlign = 'center';
  if (!side) {
    for (let i = -3; i <= 3; i++) {
      const z = depth * i / 3;
      line(point(start, 0, z), point(end, 0, z), '#e3e3e3');
    }
  }
  for (let n = 0; n <= end; n += interval / 2) {
    const [x, y] = point(n, 0, depth);
    if (!side) line(point(n, 0, -depth), [x, y], '#e3e3e3');
    line([x, y], [x, y + 5], muted);
    if (n % interval === 0) {
      ctx.fillStyle = muted;
      ctx.fillText(n + ' m', x, y + 22);
    }
  }
  line(point(start), point(end), '#8a8a8a', 1.5);
  const [tx, ty] = point(step.target);
  if (side) line(point(step.target - step.tolerance), point(step.target + step.tolerance), ink, 5);
  else {
    const ring = step.tolerance * scale > 22 ? '#8a8a8a' : ink;
    for (let i = 5; i > 0; i--) {
      const r = step.tolerance * i / 5;
      ctx.fillStyle = i % 2 ? ring : paper;
      ctx.beginPath();
      for (let j = 0; j < 48; j++) {
        const a = j * Math.PI / 24;
        ctx.lineTo(...point(step.target + r * Math.cos(a), 0, r * Math.sin(a)));
      }
      ctx.fill();
    }
  }
  const pole = narrow ? 27 : 42, pixel = narrow ? 3 : 4;
  line([tx, ty], [tx, ty - pole], ink, 2);
  ctx.fillStyle = ink;
  for (let row = 0; row < 3; row++) for (let col = row % 2; col < 5; col += 2)
    ctx.fillRect(Math.round(tx + col * pixel), Math.round(ty - pole + row * pixel), pixel, pixel);

  const [ox, oy] = point(0), r = narrow ? 6 : 8;
  ctx.translate(0, -r);
  if (last !== undefined) {
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    for (let i = 1; i <= 64; i++) {
      const t = progress * i / 64;
      ctx.lineTo(...point(distance * t, 4 * peak * t * (1 - t)));
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = last === aim ? ink : muted;
    ctx.setLineDash([5,4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (last === undefined || last !== aim) {
    const [dx,dy] = point(span * .2 * Math.cos(radians(aim)), span * .2 * Math.sin(radians(aim)));
    const direction = Math.atan2(dy - oy, dx - ox);
    line([ox,oy], [dx,dy], ink, 2);
    for (const sign of [-1, 1]) {
      const a = direction + sign * .55;
      line([dx,dy], [dx - 8 * Math.cos(a), dy - 8 * Math.sin(a)], ink, 2);
    }
    const labelY = Math.abs(dx - tx) < 32 ? Math.min(dy - 10, ty - pole - 6 + r) : dy - 10;
    ctx.strokeStyle = paper;
    ctx.lineWidth = 3;
    ctx.strokeText(aim + '°', dx, labelY);
    ctx.fillText(aim + '°', dx, labelY);
  }
  ctx.translate(0, r);
  const t = last === aim ? progress : 0;
  const [sx,sy] = point(distance * t);
  const [x,y] = point(distance * t, 4 * peak * t * (1 - t));
  ctx.fillStyle = '#17171740';
  ctx.beginPath();
  ctx.ellipse(sx, sy, r * 1.2, r * .34, 0, 0, 2 * Math.PI);
  ctx.fill();
  circle(x, y - r, r + 1, paper);
  circle(x, y - r, r, ink);
  circle(x - r * .3, y - 1.35 * r, r * .22, paper);
}
