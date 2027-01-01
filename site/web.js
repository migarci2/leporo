const slider = document.querySelector('#position');
const output = document.querySelector('output');
const walker = document.querySelector('#walker');
const route = document.querySelector('#route');
const drop = document.querySelector('#drop');
const nearest = document.querySelector('#nearest');

function move() {
  const x = slider.valueAsNumber;
  const clamped = Math.max(0, Math.min(8, x));
  const distance = Math.hypot(x - clamped, 3);
  const point = clamped === 0 ? 'A' : clamped === 8 ? 'B' : 'straight below';
  const start = 160 + 32 * x, end = 160 + 32 * clamped;
  const facing = x > 4 ? -1 : 1;
  walker.setAttribute('transform', `translate(${start - facing * 24} 12) scale(${facing} 1)`);
  route.setAttribute('d', `M${start} 60L${end} 156`);
  drop.setAttribute('d', x === clamped ? '' : `M${start} 60V156`);
  nearest.setAttribute('x', end - 7);
  slider.setAttribute('aria-valuetext', x + ' metres');
  output.value = `At x = ${x} m, the nearest point is ${point}, ${Number(distance.toFixed(2))} m away.`;
}

slider.hidden = slider.labels[0].hidden = false;
slider.addEventListener('input', move);
move();

const publish = document.querySelector('#publish');
document.querySelector('[href="#publish"]').onclick = () => { publish.open = true; };
if (location.hash === '#publish') publish.open = true;
const copy = document.querySelector('#copy');
const snippet = publish.querySelector('textarea');
const feedback = publish.querySelector('[role=status]');
copy.hidden = false;
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(snippet.value);
    feedback.textContent = 'HTML copied.';
  } catch {
    snippet.focus();
    snippet.select();
    feedback.textContent = 'Copy the selected HTML manually.';
  }
};
