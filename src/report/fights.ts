import type { ReadUnits, Timeline } from '../capture/api';
import { goldAtFight } from '../film/items';
import { lobbyLevel } from '../film/moments';
import { healthLost } from '../film/timeline';
import { itemsFrom } from '../learn/itemLessons';

/** A winner's finishing animation fills the screen for about this long before the health goes down. */
const FINISHER = 12;

/** When the fight was over: as the health went down, or as the animation before that hid it. */
export function lostAt(t: Timeline, index: number): number {
  const r = t.rounds[index];
  const from = r.board?.at ?? r.start;
  const drop = t.hp.findIndex(([at, v]) => at > from && at < r.end && v !== null && r.hpStart !== undefined && v < r.hpStart);
  if (drop < 0) return r.end - 4;
  const [at] = t.hp[drop], before = t.hp[drop - 1];
  return before?.[1] === null && before[0] > from + 4 && at - before[0] <= FINISHER ? before[0] : at;
}

/** The board going in, both boards meeting, the middle, and who was left. */
export function fightSeconds(t: Timeline, index: number): number[] {
  const r = t.rounds[index];
  if (!r.board) return [];
  const from = r.board.at, to = Math.max(from + 4, Math.min(lostAt(t, index), r.end - 1));
  const at = (share: number) => Math.round(from + (to - from) * share);
  return [...new Set([from, Math.min(from + 3, to - 1), at(.45), at(.75), to - 1])].filter((s) => s >= r.start && s < r.end).sort((a, b) => a - b);
}

export interface LostFight {
  index: number;
  stage: string;
  lost: number;
  left: number;
  /** The second the two boards can first be seen together. */
  at: number;
  gold?: number;
  level?: number;
  lobbyLevel?: number;
  /** Items the loose components could make. */
  could: string[];
  /** How many of your units had one star, of those whose stars were read. */
  oneStar?: { n: number; of: number };
}

/** What was true as a fight began, in words that go on from "Going in, you had". */
export const goingIn = (fight: LostFight): string[] => [
  fight.gold !== undefined && fight.gold >= 10 && `${fight.gold} gold in the bank`,
  fight.could.length > 0 && `components on the bench for ${fight.could.length === 1 ? fight.could[0] : `an item (${fight.could.slice(0, 3).join(', ')}${fight.could.length > 3 ? ' and others' : ''})`}`,
  fight.level !== undefined && fight.lobbyLevel !== undefined && fight.level !== fight.lobbyLevel && `level ${fight.level}, the lobby ${fight.lobbyLevel}`,
].filter((f) => typeof f === 'string');

/** Every lost fight, costliest first, with what was true as it began. */
export function lostFights(t: Timeline, units: ReadUnits | undefined, name: (id: string) => string): LostFight[] {
  return t.rounds.flatMap((r, index): LostFight[] => {
    const lost = healthLost(r);
    if (!r.board || !lost || lost < 0 || r.stage.startsWith('1-')) return [];
    const stars = units?.fought?.find((f) => f.at >= r.start && f.at < r.end)?.units.flatMap(([, s]) => s ?? []) ?? [];
    return [{
      index, stage: r.stage, lost, left: r.hpEnd!, at: Math.min(r.board.at + 3, r.end - 1), gold: goldAtFight(t, index)?.[1], level: r.levelEnd,
      lobbyLevel: lobbyLevel(t, index), could: itemsFrom(r.bench?.items.map(name) ?? []),
      ...(stars.length ? { oneStar: { n: stars.filter((s) => s === 1).length, of: stars.length } } : {}),
    }];
  }).sort((a, b) => b.lost - a.lost || a.index - b.index);
}

