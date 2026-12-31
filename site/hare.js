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
    const pixel = hare.offsetWidth / 16;
    const distance = Math.min(hare.getBoundingClientRect().left / pixel + 24, 230);
    const strides = Math.max(1, Math.round((distance - 14) / 40));
    const duration = strides * 510;
    const start = performance.now();

    function tick(now) {
      const elapsed = Math.max(0, now - start);
      // Ten frames per bound, followed by the landing and the seated logo.
      const landing = Math.max(0, elapsed - duration);
      const frame = elapsed < duration ? Math.floor(elapsed / 51) % 10 : 10 + Math.floor(landing / 90);
      if (frame > 13) return finishRun();
      const left = elapsed < duration
        ? 14 + (distance - 14) * (1 - elapsed / duration)
        : 14 * Math.max(0, 1 - landing / 270) ** 2;
      hare.style.setProperty('--x', -Math.round(left) * pixel + 'px');
      hare.style.setProperty('--frame', -frame * pixel * 32 + 'px');
      animation = requestAnimationFrame(tick);
    }
    hare.classList.add('running');
    tick(start);
  }

  hare.disabled = false;
  hare.addEventListener('click', run);
  reduced.addEventListener('change', finishRun);
  window.addEventListener('resize', finishRun);
  if (!reduced.matches) run();
})();
