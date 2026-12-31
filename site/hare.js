(() => {
  const hare = document.querySelector('#hare');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let animation;

  function finishRun() {
    cancelAnimationFrame(animation);
    hare.classList.remove('running');
  }

  function run() {
    finishRun();
    try { sessionStorage.setItem('leporo.intro', 'seen'); } catch { /* Playback also works without storage. */ }
    const pixel = hare.offsetWidth / 26;
    const distance = Math.min(hare.getBoundingClientRect().left / pixel + 39, 370);
    const strides = Math.max(1, Math.round((distance - 22) / 60));
    const duration = strides * 580;
    const start = performance.now();

    function tick(now) {
      const elapsed = Math.max(0, now - start);
      // Ten frames per bound, followed by the landing and the seated logo.
      const landing = Math.max(0, elapsed - duration);
      const frame = elapsed < duration ? Math.floor(elapsed / 58) % 10 : 10 + Math.floor(landing / 90);
      if (frame > 13) return finishRun();
      const left = elapsed < duration
        ? 22 + (distance - 22) * (1 - elapsed / duration)
        : 22 * Math.max(0, 1 - landing / 270) ** 2;
      hare.style.setProperty('--x', -Math.round(left) * pixel + 'px');
      hare.style.setProperty('--frame', -frame * pixel * 52 + 'px');
      animation = requestAnimationFrame(tick);
    }
    hare.classList.add('running');
    tick(start);
  }

  const frames = new Image();
  function play(automatic) {
    if (frames.naturalWidth) return run();
    frames.onload = () => {
      // Avoid pulling the seated hare off screen if the artwork arrived late.
      const waiting = getComputedStyle(hare.firstElementChild).visibility === 'hidden';
      hare.disabled = false;
      if (!automatic || (waiting && !reduced.matches)) run();
    };
    frames.src = document.querySelector('#frames').href;
  }

  hare.addEventListener('click', () => play(false));
  reduced.addEventListener('change', finishRun);
  window.addEventListener('resize', finishRun);
  let seen = false;
  try { seen = sessionStorage.getItem('leporo.intro') === 'seen'; } catch { /* Storage is optional. */ }
  if (seen || reduced.matches || location.hash === '#method') hare.disabled = false;
  else play(true);
})();
