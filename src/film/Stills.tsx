import { createContext, useEffect, useState } from 'react';
import { request } from './useChat';
import { clock } from './timeline';

/** Whether the game on the page was kept without its video. */
export const VideoGone = createContext(false);

const WAIT_MS = 120;

/** The last picture kept before a moment, for a game whose video is gone. The one before stays until the next has come. */
export function Stills({ id, second }: { id: string; second: number }) {
  const [shown, set] = useState<{ picture: string; second: number } | null>();
  useEffect(() => {
    let live = true;
    // Dragging through a game would ask for every moment on the way.
    const timer = setTimeout(() => {
      request<{ picture: string; second: number }>(`recordings/${id}/picture/${Math.max(0, second).toFixed(1)}`).then((p) => { if (live) set(p); }, () => { if (live) set(null); });
    }, WAIT_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [id, second]);
  // A picture of a moment that is hidden by now must not stay.
  const safe = shown && shown.second <= second + .1 ? shown : undefined;
  return <>
    {safe && <img src={safe.picture} alt={`The screen at ${clock(safe.second)}`} />}
    {shown === null ? <span>No picture of this moment.</span> : safe && Math.abs(safe.second - second) >= 2 && <small>Picture from {clock(safe.second)}</small>}
  </>;
}
