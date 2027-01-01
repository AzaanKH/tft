import { useEffect, useState } from 'react';
import type { RecordingMeta, Timeline } from '../capture/api';
import type { Played } from './habits';

async function open(id: string): Promise<Played | undefined> {
  try {
    const response = await fetch(`/api/recordings/${id}/timeline`);
    const timeline = await response.json() as Timeline;
    return response.ok && timeline.rounds?.length ? { id, timeline } : undefined;
  } catch { return undefined; }
}

/** The rounds of these games, in their order, without the ones that could not be opened. */
export function usePlayed(games: RecordingMeta[]) {
  const [played, setPlayed] = useState<Played[]>();
  const [tries, setTries] = useState(0);
  const key = games.map((g) => `${g.id} ${g.read?.status === 'done' && g.read.version}`).join();
  useEffect(() => {
    let live = true;
    void Promise.all(games.map((g) => open(g.id))).then((found) => { if (live) setPlayed(found.filter((g) => g !== undefined)); });
    return () => { live = false; };
  }, [key, tries]);
  return { played, retry: () => setTries(tries + 1) };
}
