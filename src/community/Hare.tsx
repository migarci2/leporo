import { personLink } from './route';

const colors = ['#e9bb29', '#5c63dd', '#77ab3b', '#9756cd', '#4187e8', '#d75bad', '#26a1b0', '#e88b24', '#1ca77d', '#ec6352', '#ba673b'];
const poses = ['sit', 'up', 'groom'];

export function hash(text: string) {
  let value = 2166136261;
  for (const char of text.toLowerCase()) value = Math.imul(value ^ char.codePointAt(0)!, 16777619);
  value = Math.imul(value ^ value >>> 15, 2246822507);
  return (value ^ value >>> 13) >>> 0;
}

/** Everyone is a hare. The login always gives the same one. */
export function Hare({ login, size = 1 }: { login: string; size?: number }) {
  const seed = hash(login);
  return <svg class="hare" viewBox="0 0 16 16" width={16 * size} height={16 * size} fill={colors[seed % colors.length]} aria-hidden="true">
    <use href={'#hare-' + poses[(seed >>> 8) % 3]} /></svg>;
}

/** The people behind something, standing on the same ground. */
export const Standing = ({ people }: { people: string[] }) => <ul class="standing">{[...new Set(people)].slice(0, 8).map(login =>
  <li key={login}><a href={personLink(login)} aria-label={login} title={login}><Hare login={login} size={2} /></a></li>)}</ul>;

const crowd: [number, string, number, number, number][] = [
  [1, '#e9bb29', 14, 28, 4], [0, '#5c63dd', 82, 39, 3], [1, '#77ab3b', 186, 18, -4], [0, '#9756cd', 190, 31, 3],
  [2, '#4187e8', 230, 13, 4], [1, '#e9bb29', 298, 28, 3], [0, '#d75bad', 402, 12, -4], [1, '#26a1b0', 454, 29, -3],
  [0, '#e88b24', 446, 15, 4], [2, '#77ab3b', 562, 34, -3], [1, '#9756cd', 618, 23, -4], [0, '#e9bb29', 670, 44, -3],
  [0, '#1ca77d', -2, 79, 3], [0, '#ec6352', 44, 63, 4], [2, '#26a1b0', 106, 79, 3], [1, '#e88b24', 152, 63, 4],
  [0, '#5c63dd', 262, 79, -3], [0, '#ea6781', 260, 63, 4], [0, '#ec6352', 322, 79, 3], [0, '#4187e8', 432, 63, -4],
  [2, '#e9bb29', 478, 79, -3], [1, '#9756cd', 476, 63, 4], [0, '#1ca77d', 586, 79, -3], [0, '#ea6781', 648, 63, -4],
  [0, '#4187e8', 694, 79, -3]
];

export function hop() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('#crowd use').forEach((hare, i) => {
    hare.getAnimations().forEach(animation => animation.cancel());
    hare.animate([{ translate: '0 0' }, { translate: '0 -9px' }, { translate: '0 0' }],
      { duration: 230, delay: (i < 12 ? i : i - 10) * 24, easing: 'ease-in-out' });
  });
}

export function Crowd() {
  return <svg id="crowd" viewBox="0 0 692 129" width="692" height="129" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    {crowd.map(([pose, fill, x, y, scale], i) =>
      <use key={i} href={'#hare-' + poses[pose]} fill={fill} transform={`translate(${x} ${y}) scale(${scale} ${Math.abs(scale)})`} />)}
  </svg>;
}
