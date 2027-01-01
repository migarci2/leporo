import { fields, text } from './schema.js';

export const video = {
  id: 'video',
  name: 'Video',
  validStep: step => fields(step, ['type', 'title', 'body', 'media']) && step.type === 'video' &&
    text(step.title) && step.media?.length === 1 && step.media[0].type === 'video',
  graded: () => false,
  canOpen: () => false,
  heading: step => step.title,
  render({card, active, advance, ui}) {
    if (active) ui.command(card, 'Continue', 'Enter', advance);
  }
};

const paths = {
  play: 'M5 2h2v1h2v1h2v1h2v1h2v1h2v1h2v4h-2v1h-2v1h-2v1h-2v1H9v1H7v1H5z',
  pause: 'M4 3h4v14H4zM12 3h4v14h-4z',
  replay: 'M8 2h6v2h2v2h2v8h-2v2h-2v2H6v-2H4v-3h2v2h8v-2h2V7h-2V5H8v2h2v2H2V1h2v4h2V3h2z',
  volume: 'M1 7h4V5h2V3h3v14H7v-2H5v-2H1zM12 7h2v6h-2zM15 4h2v2h-2zM17 6h2v8h-2zM15 14h2v2h-2z',
  mute: 'M1 7h4V5h2V3h3v14H7v-2H5v-2H1zM12 7h2v2h-2zM14 9h2v2h-2zM16 7h2v2h-2zM12 11h2v2h-2zM16 11h2v2h-2z',
  expand: 'M2 2h6v2H4v4H2zM12 2h6v6h-2V4h-4zM2 12h2v4h4v2H2zM16 12h2v6h-6v-2h4z',
  shrink: 'M6 2h2v6H2V6h4zM12 2h2v4h4v2h-6zM2 12h6v6H6v-4H2zM12 12h6v2h-4v4h-2z',
  back: 'M2 9h2V7h2V5h2V3h2v6h2V7h2V5h2V3h2v14h-2v-2h-2v-2h-2v-2h-2v6H8v-2H6v-2H4v-2H2z'
};

function el(tag, name, content) {
  const node = document.createElement(tag);
  if (name) node.className = name;
  if (content) node.textContent = content;
  return node;
}
function icon(button, name, label) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  button.replaceChildren(svg);
  button.setAttribute('aria-label', label);
  button.title = button.ariaKeyShortcuts ? label + ' (' + button.ariaKeyShortcuts + ')' : label;
}
function control(name, label, action, shortcut) {
  const button = el('button');
  button.type = 'button';
  if (shortcut) button.setAttribute('aria-keyshortcuts', shortcut);
  icon(button, name, label);
  button.onclick = action;
  return button;
}
function range(label, step) {
  const input = el('input');
  input.type = 'range';
  input.min = input.value = '0';
  input.max = '1';
  input.step = step;
  input.setAttribute('aria-label', label);
  return input;
}
function fill(slider, value) {
  slider.value = value;
  slider.style.setProperty('--played', (100 * value / slider.max) + '%');
}
function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const pad = n => String(n).padStart(2, '0');
  return (s >= 3600 ? Math.floor(s / 3600) + ':' + pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + pad(s % 60);
}

// Both the reader and author previews use one player. Only the reader supplies a save callback.
export function videoPlayer(item, {position, onPosition} = {}) {
  const figure = el('figure', 'media lp-player');
  const stage = el('div', 'lp-stage'), screen = el('div', 'lp-screen'), film = el('video');
  const transcript = el('details', 'lp-transcript');
  const status = el('span', 'lp-status');
  status.setAttribute('role', 'status');
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', item.caption || 'Video player');
  film.setAttribute('aria-label', item.caption || 'Lesson video');
  film.playsInline = true;
  film.preload = 'metadata';
  const remote = item.src.startsWith('https://');
  const load = el('button', 'lp-load', remote ? 'Load video from ' + item.src.slice(8).split(/[/?#]/)[0] : 'Try again');
  load.type = 'button';
  load.hidden = !remote;
  stage.hidden = remote;
  if (remote) film.crossOrigin = 'anonymous';
  figure.append(load, stage);
  if (item.caption) figure.append(el('figcaption', 'lp-caption', item.caption));
  transcript.append(el('summary', 'plain', 'Video transcript'), el('p', '', item.transcript));
  figure.append(transcript);

  const controls = el('div', 'lp-controls');
  const cover = control('play', 'Play video', () => { play.focus({preventScroll: true}); toggle(); });
  cover.className = 'lp-cover';
  cover.tabIndex = -1;
  const play = control('play', 'Play', toggle, 'K');
  const back = control('back', 'Back 5 seconds', () => jump(-5), 'ArrowLeft');
  const forward = control('back', 'Forward 5 seconds', () => jump(5), 'ArrowRight');
  back.className = 'lp-jump';
  forward.className = 'lp-jump lp-forward';
  const sound = control('volume', 'Mute', mute, 'M');
  const full = control('expand', 'Enter fullscreen', fullscreen, 'F');
  const gain = range('Volume', '0.05'), seek = range('Seek', '0.01');
  const track = el('div', 'lp-track'), hint = el('span', 'lp-preview');
  const elapsed = el('span', 'lp-time', '0:00'), length = el('span', 'lp-time', '–:––');
  hint.hidden = true;
  hint.setAttribute('aria-hidden', 'true');
  seek.disabled = back.disabled = forward.disabled = true;
  track.append(elapsed, seek, length, hint);
  const rate = el('select', 'lp-speed');
  rate.setAttribute('aria-label', 'Playback speed');
  rate.title = 'Playback speed';
  for (const n of [.5, .75, 1, 1.25, 1.5, 1.75, 2]) rate.add(new Option(n + '×', String(n)));
  rate.value = '1';
  rate.onchange = () => { film.playbackRate = Number(rate.value); };
  controls.append(play, back, forward, track, sound, gain, rate, full);
  screen.append(film, cover, status);
  stage.append(screen, controls);

  let timer, last = Number.isFinite(position) && position > 0 ? position : 0;
  let previousVolume = 1;
  function show() {
    stage.classList.remove('idle');
    clearTimeout(timer);
    if (!film.paused && document.fullscreenElement === stage) {
      timer = setTimeout(() => stage.classList.add('idle'), 2400);
    }
  }
  stage.onpointermove = show;
  stage.addEventListener('focusin', show);
  screen.onclick = event => {
    if (event.target !== film) return;
    if (stage.classList.contains('idle')) show();
    else { play.focus({preventScroll: true}); toggle(); }
  };
  async function toggle() {
    if (!film.paused) { film.pause(); return; }
    if (film.ended) film.currentTime = 0;
    try { await film.play(); }
    catch (error) {
      if (error.name !== 'AbortError' && !film.error) status.textContent = 'Could not play. Try again or read the transcript.';
    }
  }
  function sync() {
    const stopped = film.paused || film.ended;
    icon(play, film.ended ? 'replay' : stopped ? 'play' : 'pause', film.ended ? 'Replay' : stopped ? 'Play' : 'Pause');
    cover.hidden = !(film.ended || stopped && film.currentTime === 0);
    if (!cover.hidden) icon(cover, film.ended ? 'replay' : 'play', film.ended ? 'Replay video' : 'Play video');
    show();
  }
  film.onplay = () => {
    for (const other of document.querySelectorAll('.lp-player video')) if (other !== film) other.pause();
    sync();
  };
  film.onplaying = film.oncanplay = () => { status.textContent = ''; };
  film.onwaiting = () => { if (!film.paused) status.textContent = 'Loading…'; };
  film.onpause = film.onended = () => {
    status.textContent = '';
    sync();
    save(true);
  };
  function save(exact) {
    const now = film.ended ? 0 : Math.round(film.currentTime * 10) / 10;
    if (now !== last && (exact || Math.abs(now - last) >= 1)) {
      last = now;
      onPosition?.(now);
    }
  }
  function time() {
    const current = film.currentTime;
    elapsed.textContent = clock(current);
    if (!seek.disabled) {
      fill(seek, current);
      seek.setAttribute('aria-valuetext', clock(current) + ' of ' + clock(film.duration));
    }
  }
  film.ontimeupdate = () => { time(); if (!film.paused) save(false); };
  film.onseeked = () => { time(); save(true); if (film.paused) sync(); };
  film.ondurationchange = () => {
    if (!(Number.isFinite(film.duration) && film.duration > 0)) return;
    length.textContent = clock(film.duration);
    seek.max = film.duration;
    seek.disabled = back.disabled = forward.disabled = false;
    time();
  };
  film.onloadedmetadata = () => {
    if (film.videoHeight) figure.style.setProperty('--ratio', film.videoWidth / film.videoHeight);
    if (last > 0 && last < film.duration) film.currentTime = last;
    sync();
  };
  function jump(seconds) {
    if (!seek.disabled) film.currentTime = Math.max(0, Math.min(film.duration, film.currentTime + seconds));
  }
  seek.oninput = () => { film.currentTime = seek.valueAsNumber; time(); };
  seek.onpointermove = e => {
    if (seek.disabled) return;
    const rect = seek.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    hint.textContent = clock(x / rect.width * film.duration);
    hint.style.left = (seek.offsetLeft + x) + 'px';
    hint.hidden = false;
  };
  seek.onpointerleave = seek.onpointercancel = seek.onchange = () => { hint.hidden = true; };
  function mute() {
    if (!film.volume) film.volume = previousVolume;
    film.muted = !film.muted && gain.valueAsNumber > 0;
  }
  function volume() {
    if (film.volume > 0) previousVolume = film.volume;
    const level = film.muted ? 0 : film.volume;
    fill(gain, level);
    gain.setAttribute('aria-valuetext', Math.round(level * 100) + '%');
    icon(sound, level ? 'volume' : 'mute', level ? 'Mute' : 'Unmute');
  }
  gain.oninput = () => { film.volume = gain.valueAsNumber; film.muted = false; volume(); };
  film.onvolumechange = volume;
  volume();

  full.hidden = !(document.fullscreenEnabled && stage.requestFullscreen || film.webkitEnterFullscreen);
  stage.onfullscreenchange = () => {
    const expanded = document.fullscreenElement === stage;
    icon(full, expanded ? 'shrink' : 'expand', expanded ? 'Exit fullscreen' : 'Enter fullscreen');
    show();
  };
  async function fullscreen() {
    try {
      if (document.fullscreenElement === stage) await document.exitFullscreen();
      else if (document.fullscreenEnabled && stage.requestFullscreen) await stage.requestFullscreen();
      else film.webkitEnterFullscreen();
    } catch { status.textContent = 'Fullscreen unavailable.'; }
  }
  stage.onkeydown = event => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.target === rate) return;
    const key = event.key.toLowerCase();
    if (event.target === gain && key.startsWith('arrow')) return;
    if (key === 'arrowright' || key === 'arrowleft') jump(key === 'arrowright' ? 5 : -5);
    else if (event.repeat) return;
    else if (key === 'k' || (key === ' ' && event.target.tagName !== 'BUTTON')) toggle();
    else if (key === 'm') mute();
    else if (key === 'f' && !full.hidden) fullscreen();
    else return;
    event.preventDefault();
    show();
  };

  function start() {
    load.hidden = true;
    stage.hidden = false;
    status.textContent = '';
    film.src = item.src;
  }
  load.onclick = () => { start(); play.focus(); };
  film.onerror = () => {
    if (document.fullscreenElement === stage) document.exitFullscreen().catch(() => {});
    stage.hidden = true;
    load.hidden = false;
    load.textContent = 'Video unavailable. Try again or read the transcript below.';
  };
  if (!remote) start();
  return figure;
}
