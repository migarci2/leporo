import { useEffect, useRef } from 'preact/hooks';
import type { Media } from './app/model';

/** The player of the reader, for previews. It doesn’t remember where you stopped. */
export function Video({ media }: { media: Media }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const player = LeporoCourses.videoPlayer(media);
    host.current!.replaceChildren(player);
    return () => player.remove();
  }, [media]);
  return <div ref={host} />;
}
