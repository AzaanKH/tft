import type { RoundReading } from '../capture/api';

/** An item that lay on the bench going into several fights in a row. `from` and `to` are places in `Waits.rounds`. */
export interface Wait { id: string; from: number; to: number; fights: number }
export interface Waits {
  /** The rounds whose bench was read, from 2-1 on: before that there are only a few items and nobody to fight. */
  rounds: RoundReading[];
  /** In how many of them a component lay there. */
  withComponent: number;
  /** Two fights or more, the longest first. */
  waits: Wait[];
}

export const isComponent = (id: string) => id.includes('_Component_');
/** Only one champion can hold these, so they lie there whenever that one is not on the board. */
const isBound = (id: string) => id.endsWith('_UniqueItem');

/** What you left on your item bench. Two of the same item cannot be told apart: a wait says that there always was one. */
export function waitsOf(all: RoundReading[]): Waits | undefined {
  const rounds = all.filter((r) => r.bench && !r.stage.startsWith('1-'));
  if (!rounds.length) return undefined;
  const waits: Wait[] = [];
  for (const id of new Set(rounds.flatMap((r) => r.bench!.items))) {
    if (isBound(id)) continue;
    const counts = rounds.map((r) => r.bench!.items.filter((item) => item === id).length);
    for (let copy = 1; copy <= Math.max(...counts); copy += 1) {
      for (let i = 0; i < counts.length; i += 1) {
        if (counts[i] < copy) continue;
        const from = i;
        while (counts[i + 1] >= copy) i += 1;
        if (i > from) waits.push({ id, from, to: i, fights: i - from + 1 });
      }
    }
  }
  return {
    rounds, withComponent: rounds.filter((r) => r.bench!.items.some(isComponent)).length,
    waits: waits.sort((a, b) => b.fights - a.fights || a.from - b.from),
  };
}
