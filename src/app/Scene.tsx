import { useEffect, useRef } from 'preact/hooks';

declare class Hare {
  constructor(options: { x: number; y: number; hops: number });
  static live(element: Element, paint: (time: number, elapsed: number) => void): () => void;
  static reduced: MediaQueryList;
  x: number;
  shade: number;
  running: boolean;
  step(elapsed: number): void;
  draw(context: CanvasRenderingContext2D): void;
  leap(x: number, y: number, height: number, duration: number): void;
}

export function Scene() {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const target = button.current!, canvas = target.querySelector('canvas')!;
    const context = canvas.getContext('2d')!;
    const hare = new Hare({ x: 78, y: 39, hops: 0 });
    const paint = Hare.live(target, (time, elapsed) => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      hare.shade = 1700 - time;
      hare.step(elapsed);
      hare.draw(context);
    });
    target.onclick = () => {
      if (!hare.running || Hare.reduced.matches) hare.leap(hare.x > 62 ? 46 : 84, 39, 13, 620);
      paint();
    };
  }, []);
  return <button class="meadow" type="button" ref={button} aria-label="Move the hare">
    <img alt="" src="brand/art/meadow.svg" width="304" height="96" />
    <canvas aria-hidden="true" width="152" height="48" />
  </button>;
}
