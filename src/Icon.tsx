import { path, type IconName } from './icons';

export type { IconName };
export const Icon = ({ name }: { name: IconName }) =>
  <svg class={'icon i-' + name} viewBox="0 0 9 9" width="18" height="18" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d={path(name)} /></svg>;
/** The picture of a course, or the hare when it has none. Two or three screen pixels a dot. */
export const Stamp = ({ name }: { name?: string }) => name
  ? <img class="stamp" src={'brand/art/' + name + '.svg'} width="52" height="64" alt="" />
  : <img class="stamp" src="brand/hare.svg" width="48" height="48" alt="" />;
