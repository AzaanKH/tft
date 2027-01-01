import { useEffect, useState } from 'react';
import { request } from '../film/useChat';

/** The screen at a second of a game. Undefined while it is being cut, null when there is none. */
export function usePicture(recording: string, second: number): string | null | undefined {
  const [found, set] = useState<{ key: string; picture: string | null }>();
  const key = `${recording} ${second}`;
  useEffect(() => {
    let live = true;
    request<{ picture?: string }>(`recordings/${recording}/picture/${second}`).then(({ picture }) => picture ?? null, () => null)
      .then((picture) => { if (live) set({ key, picture }); });
    return () => { live = false; };
  }, [key]);
  return found?.key === key ? found.picture : undefined;
}
