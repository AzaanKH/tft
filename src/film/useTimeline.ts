import { useEffect, useState } from 'react';
import type { RecordingMeta, Timeline } from '../capture/api';

/** What was read from a recording's video, once it has been read. */
export function useTimeline({ id, read }: RecordingMeta) {
  const [timeline, setTimeline] = useState<Timeline>();
  const [error, setError] = useState<string>();
  const done = read?.status === 'done';
  useEffect(() => {
    if (!done) return;
    let live = true;
    fetch(`/api/recordings/${id}/timeline`)
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        if (live) setTimeline(body as Timeline);
      })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [id, done]);
  return { timeline, error };
}
