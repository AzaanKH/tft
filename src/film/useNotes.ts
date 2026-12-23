import { useCallback, useEffect, useReducer, useState } from 'react';
import { areNotes, type RoundNotes } from '../capture/api';

const SAVE_MS = 600;

/** The notes of a recording on their way to the service. */
interface Queue {
  /** Everything written since Hexline was opened. Newer than what the service has, or the same. */
  written: RoundNotes;
  /** When each was written. The service keeps the latest one, in whatever order they arrive. */
  at: Record<string, number>;
  waiting: Set<string>;
  /** Tried without success, and tried again with the next save. */
  failed: Set<string>;
  /** What the service said about the last one that failed. */
  why?: string;
  sending: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

/** One queue per recording. They outlive the page, or a save begun on an earlier visit could finish after a later one's. */
export const queues = new Map<string, Queue>();

/** The page that shows notes, if one does. A save that fails for another recording matters to it too. */
let onChange: (() => void) | undefined;

function queueFor(recording: string): Queue {
  const queue = queues.get(recording) ?? { written: {}, at: {}, waiting: new Set(), failed: new Set(), sending: false };
  queues.set(recording, queue);
  return queue;
}

/** Sends the newest text of a round. */
async function post(recording: string, queue: Queue, round: string) {
  queue.waiting.delete(round);
  const at = queue.at[round];
  let why: string | undefined;
  try {
    const response = await fetch(`/api/recordings/${recording}/notes`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ round, text: queue.written[round], at }), keepalive: true,
    });
    // A 404 means the recording has been deleted, and its notes with it.
    if (!response.ok && response.status !== 404) {
      why = ((await response.json()) as { error?: string } | null)?.error;
      throw new Error(why);
    }
    // Two can be under way when the page was closing, and only the newest says whether the note is safe.
    if (queue.at[round] === at) queue.failed.delete(round);
  } catch {
    queue.why = why;
    if (queue.at[round] === at) queue.failed.add(round);
  }
  onChange?.();
}

/** One request at a time, which keeps typing from piling them up. */
async function save(recording: string, queue: Queue) {
  clearTimeout(queue.timer);
  // The save under way takes along whatever is waiting.
  if (queue.sending) return;
  queue.sending = true;
  for (const round of queue.failed) queue.waiting.add(round);
  for (let round; (round = [...queue.waiting][0]);) await post(recording, queue, round);
  queue.sending = false;
}

// There is no later turn for what waits, on whichever page the player is by then, so it goes out beside the save under way.
window.addEventListener('pagehide', () => {
  for (const [recording, queue] of queues) for (const round of new Set([...queue.waiting, ...queue.failed])) void post(recording, queue, round);
});

/** What the player wrote about the rounds of a recording before seeing how they went. Saved shortly after they stop typing. */
export function useNotes(recording: string) {
  const [saved, setSaved] = useState<RoundNotes>();
  const [unread, setUnread] = useState<{ why?: string }>();
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const queue = queueFor(recording);

  const read = useCallback(async () => {
    setUnread(undefined);
    let why: string | undefined;
    try {
      const response = await fetch(`/api/recordings/${recording}/notes`);
      const found: unknown = await response.json();
      if (!response.ok) why = (found as { error?: string } | null)?.error;
      if (!response.ok) throw new Error(why);
      if (!areNotes(found)) throw new Error('These are not notes.');
      setSaved(found);
    } catch { setUnread({ why }); }
  }, [recording]);

  useEffect(() => {
    void read();
    onChange = redraw;
    void save(recording, queue);
    return () => {
      onChange = undefined;
      void save(recording, queue);
    };
  }, [recording, queue, read]);

  const failing = [...queues.values()].find((q) => q.failed.size);
  return {
    notes: { ...saved, ...queue.written },
    /** Until the saved notes are here, a round may have one that writing would replace. */
    missing: (round: string) => (saved || round in queue.written ? undefined : unread ? 'failed' as const : 'reading' as const),
    /** The saved notes could not be read, so only what was written since is here. Says why if the service did. */
    unread: saved ? undefined : unread,
    read: () => void read(),
    write(round: string, text: string) {
      queue.written = { ...queue.written, [round]: text };
      queue.at[round] = Math.max(Date.now(), (queue.at[round] ?? 0) + 1);
      queue.waiting.add(round);
      clearTimeout(queue.timer);
      queue.timer = setTimeout(() => void save(recording, queue), SAVE_MS);
      redraw();
    },
    save: () => void save(recording, queue),
    /** A note of any game is not saved. Says why if the service did. */
    unsaved: failing && { why: failing.why },
    saveAll: () => { for (const [id, q] of queues) if (q.failed.size) void save(id, q); },
  };
}
