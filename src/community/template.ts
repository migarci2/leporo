/* What a new experience starts from. It is complete, so the preview works before anyone changes a line. */
import type { Shared } from '../app/model.ts';

export const about: Shared = {
  format: 'leporo-experience/1',
  title: 'Number line',
  summary: 'Place a value on a line.',
  stamp: 'mathematics',
  steps: [{
    type: 'activity', title: 'Three quarters',
    body: ['Move the hare to `3/4` of the line.'],
    data: { target: 0.75, parts: 4 },
    solution: ['Split the line into four equal parts and count three.']
  }],
  held: {
    type: 'activity', title: 'Two fifths',
    body: ['Move the hare to `2/5` of the line.'],
    data: { target: 0.4, parts: 5 },
    solution: ['Split the line into five equal parts and count two.']
  }
};

export const html = `<style>
  #line { position: relative; height: 72px; margin: 0 24px; border-bottom: 4px solid }
  #line i { position: absolute; bottom: -12px; width: 4px; height: 20px; margin-left: -2px; background: #b5b5b5 }
  #hare { position: absolute; bottom: 0; width: 48px; margin-left: -24px }
  input { margin: 20px 0 12px }
</style>

<div id="line">
  <svg id="hare" viewBox="0 0 16 16" fill="#5c63dd" shape-rendering="crispEdges" aria-hidden="true">
    <path d="M9 0h1v1H9ZM8 1h1v1H8ZM10 1h1v1H10ZM8 2h1v1H8ZM10 2h1v1H10ZM8 3h1v1H8ZM11 3h2v1H11ZM9 4h5v1H9ZM9 5h3v1H9ZM13 5h2v1H13ZM8 6h7v1H8ZM5 7h9v1H5ZM3 8h10v1H3ZM2 9h11v1H2ZM1 10h12v1H1ZM1 11h12v1H1ZM1 12h11v1H1ZM1 13h11v1H1ZM2 14h6v1H2ZM10 14h2v1H10ZM3 15h10v1H3Z"/>
  </svg>
</div>
<input type="range" min="0" max="1" step="0.01" aria-label="Position of the hare">
<button>Check</button>

<script>
leporo.start(({ data, check, draft }) => {
  const line = document.querySelector('#line'), input = document.querySelector('input');
  const move = () => { document.querySelector('#hare').style.left = input.value * 100 + '%' };
  // The marks help in practice. The independent check goes without them.
  for (let i = 0; i <= data.parts; i++) {
    if (check && i > 0 && i < data.parts) continue;
    const mark = document.createElement('i');
    mark.style.left = i / data.parts * 100 + '%';
    line.append(mark);
  }
  input.value = draft ?? 0;
  input.oninput = () => { move(); leporo.save(Number(input.value)) };
  document.querySelector('button').onclick = () => {
    const value = Number(input.value);
    leporo.finish(Math.abs(value - data.target) < 0.03, value);
  };
  move();
});
</script>
`;
