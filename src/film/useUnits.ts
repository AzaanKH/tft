import { useCallback, useEffect, useRef, useState } from 'react';
import type { RosterUnit } from '../capture/api';

/** Finds a unit again: where it first stood going into a fight. */
export const unitKey = ({ rounds: [[round, hex]] }: RosterUnit) => `${round}/${hex}`;

/** What you can say about a unit: who it is, who it is not, or with an empty name nothing after all. */
export type Said = { name: string } | { not: string };

/** Where the service answers about units. With `until`, as if the video ended there. */
export const unitsAt = (recording: string, path = '', until?: number) =>
  `/api/recordings/${recording}/units${path && `/${path}`}${until === undefined ? '' : `/until/${until}`}`;

/**
 * Your units in a recording, and a way to name them. While the rest of the game is hidden, `until` is the last second that
 * is not, and nothing that comes back knows more. No units and no problem: this recording has none to name.
 */
export function useUnits(recording: string, until?: number) {
  const [found, setFound] = useState<{ units?: RosterUnit[]; until: number }>();
  const [problem, setProblem] = useState<string>();
  const [saving, setSaving] = useState(false);
  /** Answers can cross: only the last question counts. */
  const asked = useRef(0);
  const ask = useCallback(async (init?: RequestInit) => {
    const mine = asked.current += 1;
    let next: { units?: RosterUnit[]; problem?: string };
    try {
      const response = await fetch(unitsAt(recording, '', until), init);
      const body: unknown = await response.json();
      next = Array.isArray(body) ? { units: body as RosterUnit[] }
        : response.ok || response.status === 404 ? {} : { problem: (body as { error?: string } | null)?.error || 'Hexline could not be reached.' };
    } catch { next = { problem: 'Hexline could not be reached.' }; }
    if (mine === asked.current) {
      setProblem(next.problem);
      if (!next.problem) setFound({ units: next.units, until: until ?? Infinity });
    }
    return !next.problem;
  }, [recording, until]);
  useEffect(() => {
    void ask();
    return () => { asked.current += 1; };
  }, [ask]);

  /** True once it is saved. */
  const say = async (unit: RosterUnit, said: Said) => {
    const [round, hex] = unit.rounds[0];
    setSaving(true);
    try { return await ask({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ round, hex, ...said }) }); }
    finally { setSaving(false); }
  };
  // What was asked for an earlier moment can stay until the answer is here. What was asked for a later one says too much.
  const units = found && found.until <= (until ?? Infinity) ? found.units : undefined;
  return { units, say, problem, saving, again: () => void ask() };
}
