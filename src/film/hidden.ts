import type { Change, RoundReading, Timeline } from '../capture/api';

/** Seconds of a round that show how it starts: the board has landed and the shop is open. Players act from the next second on. */
const LOOK = 1;

/** A game up to the round the player is asked about. */
export interface Cut {
  /** The last moment of the video that may be shown. */
  second: number;
  /** The rounds so far, the last one only as it started. */
  visible: Timeline;
  /** The rounds whose outcome may be shown. */
  seen: Timeline;
}

const valueAt = (changes: Change[], second: number) => changes.findLast(([t]) => t <= second)?.[1] ?? undefined;

/** Leaves out how round `index` went and everything after it, so that nothing drawn from the result can give it away. */
export function cutAt(timeline: Timeline, index: number): Cut {
  const { rounds, gold, hp, level = [], lobby } = timeline;
  const { stage, start, levelStart } = rounds[index];
  const before: RoundReading | undefined = rounds[index - 1];
  const goldAtStart = valueAt(gold, start);
  const spent = goldAtStart !== undefined && gold.some(([t, v]) => t > start && t <= start + LOOK && v !== null && v < goldAtStart);
  const second = spent ? start : start + LOOK;

  // A reading's own start values are the first ones seen, which can be from after the fight. These were on screen by the cut.
  const asked: RoundReading = {
    stage, start, end: second, goldStart: valueAt(gold, second),
    hpStart: valueAt(hp, second) ?? before?.hpEnd,
    // Levels only rise, so one first seen later and still the same as before was the same at the cut too.
    levelStart: valueAt(level, second) ?? (levelStart === before?.levelEnd ? levelStart : undefined),
  };
  const seen: Timeline = {
    ...timeline,
    rounds: rounds.slice(0, index),
    gold: gold.filter(([t]) => t <= second),
    hp: hp.filter(([t]) => t <= second),
    level: level.filter(([t]) => t <= second),
    ...(timeline.shops ? { shops: timeline.shops.flatMap((shop) => (shop.at > second ? [] : [{ ...shop, bought: shop.bought.filter(([, at]) => at <= second) }])) } : {}),
    ...(lobby ? { lobby: lobby.map((p) => ({ ...p, rounds: p.rounds.slice(0, index) })) } : {}),
  };
  return { second, seen, visible: { ...seen, rounds: [...seen.rounds, asked] } };
}

const LAST_STAGE = 7;
const order = (stage: string) => { const [a, b] = stage.split('-').map(Number); return a * 10 + b; };

/** The rounds any game could have after this one. Listing this game's own would tell how long the player lasted. */
export function laterRounds(stage: string): string[] {
  const first = Number(stage.split('-')[0]);
  const names: string[] = [];
  for (let s = first; s <= Math.max(LAST_STAGE, first + 1); s += 1) {
    for (let r = 1; r <= (s === 1 ? 4 : 7); r += 1) names.push(`${s}-${r}`);
  }
  return names.filter((name) => order(name) > order(stage));
}

/** Where a round picked from `laterRounds` is in this game: itself, the next one that was read, or the last one. */
export function findRound(rounds: RoundReading[], stage: string): number {
  const index = rounds.findIndex((r) => order(r.stage) >= order(stage));
  return index < 0 ? rounds.length - 1 : index;
}

/** The first words of a review about a round, with what the player wrote about it if anything. */
export const openingFor = (stage: string, note?: string) =>
  `Let's go over round ${stage}. ${note?.trim() ? `My own reasoning, written before I revealed it: “${note.trim()}” ` : ''}`;
