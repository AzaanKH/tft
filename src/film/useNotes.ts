import { useEffect, useReducer, useState } from 'react';
import type { RoundNotes } from '../capture/api';

const SAVE_MS = 600;

/** The notes of a recording on their way to the service. */
interface Queue {
  /** Everything written since Hexline was opened. Newer than what the service has, or the same. */
  written: RoundNotes;
  waiting: Set<string>;
  /** Tried without success, and tried again with the next save. */
  failed: Set<string>;
  sending: boolean;
  timer?: ReturnType<typeof setTimeout>;
  /** The page that shows these notes, if one does. */
  onChange?: () => void;
}

/** One queue per recording. They outlive the page, or a save begun on an earlier visit could finish after a later one's. */
export const queues = new Map<string, Queue>();

function queueFor(recording: string): Queue {
  const queue = queues.get(recording) ?? { written: {}, waiting: new Set(), failed: new Set(), sending: false };
  queues.set(recording, queue);
  return queue;
}

/** Sends the newest text of a round. */
async function post(recording: string, queue: Queue, round: string) {
  queue.waiting.delete(round);
  try {
    const response = await fetch(`/api/recordings/${recording}/notes`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ round, text: queue.written[round] }), keepalive: true,
    });
    if (!response.ok) throw new Error(String(response.status));
    queue.failed.delete(round);
  } catch {
    queue.failed.add(round);
  }
  queue.onChange?.();
}

/** One request at a time, so that an older text can never arrive after a newer one. */
async function save(recording: string, queue: Queue) {
  clearTimeout(queue.timer);
  // The save under way takes along whatever is waiting.
  if (queue.sending) return;
  queue.sending = true;
  for (const round of queue.failed) queue.waiting.add(round);
  for (let round; (round = [...queue.waiting][0]);) await post(recording, queue, round);
  queue.sending = false;
}

/** What the player wrote about the rounds of a recording before seeing how they went. Saved shortly after they stop typing. */
export function useNotes(recording: string) {
  const [saved, setSaved] = useState<RoundNotes>({});
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const queue = queueFor(recording);

  useEffect(() => {
    let live = true;
    fetch(`/api/recordings/${recording}/notes`).then(async (r) => (r.ok ? await r.json() as RoundNotes : {}))
      .then((notes) => { if (live) setSaved(notes); })
      .catch(() => { /* Writing a new one still works, and says so if it does not. */ });
    queue.onChange = redraw;
    // There is no later turn for what waits, so it goes out behind the save under way.
    const leave = () => { for (const round of new Set([...queue.waiting, ...queue.failed])) void post(recording, queue, round); };
    window.addEventListener('pagehide', leave);
    void save(recording, queue);
    return () => {
      live = false;
      queue.onChange = undefined;
      window.removeEventListener('pagehide', leave);
      void save(recording, queue);
    };
  }, [recording, queue]);

  return {
    notes: { ...saved, ...queue.written },
    /** The rounds whose note is not saved. */
    failed: queue.failed,
    write(round: string, text: string) {
      queue.written = { ...queue.written, [round]: text };
      queue.waiting.add(round);
      clearTimeout(queue.timer);
      queue.timer = setTimeout(() => void save(recording, queue), SAVE_MS);
      redraw();
    },
    save: () => void save(recording, queue),
  };
}
