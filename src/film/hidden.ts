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
export function cutAt(timeline: Timeline, index: number, pause?: number): Cut {
  const { rounds, gold, hp, level = [], lobby } = timeline;
  const { stage, start, levelStart } = rounds[index];
  const before: RoundReading | undefined = rounds[index - 1];
  const goldAtStart = valueAt(gold, start);
  const spent = goldAtStart !== undefined && gold.some(([t, v]) => t > start && t <= start + LOOK && v !== null && v < goldAtStart);
  const second = pause ?? (spent ? start : start + LOOK);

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

/** Keep the opening shop for comparison, then let units land and loot reach
 * the bench. Never cross a known reroll, purchase, level or bank drop. */
export function decisionWindow(t: Timeline, index: number) {
  const r = t.rounds[index];
  const fallback = cutAt(t, index).second;
  const end = Math.min(r.board?.at ?? r.start + 50, r.end - 1);
  const shops = (t.shops ?? []).filter(s => s.at >= r.start - .5 && s.at < end && s.cards.some(Boolean));
  const purchase = (t.shops ?? []).flatMap(s => s.bought.map(([, at]) => at)).filter(at => at >= r.start);
  const levels = t.level ?? [];
  const initialLevel = valueAt(levels, r.start) ?? levels.find(([at, v]) => at > r.start && at < end && v != null)?.[1];
  const level = levels.find(([at, v]) => at > r.start && v != null && initialLevel != null && initialLevel < v);
  let deadline = Math.min(end, shops[1]?.at ?? end, level?.[0] ?? end, ...purchase);
  let previous = valueAt(t.gold, r.start);
  let firstBank: number | undefined, opening: number | undefined, pause: number | undefined;
  for (let at = r.start; at < deadline; at++) {
    const gold = valueAt(t.gold, at);
    if (gold === undefined) continue;
    if (previous !== undefined && gold < previous) { deadline = at; break; }
    previous = gold;
    if (at < fallback) continue;
    firstBank ??= at;
    if (!shops[0] || at < shops[0].at) continue;
    opening ??= at;
    if (at > opening + 5) break;
    pause = at;
  }
  const start = opening ?? firstBank ?? Math.min(fallback, Math.max(r.start, Math.ceil(deadline) - 1));
  // A fast click can leave less than a second between the portal and the purchase.
  const safe = Math.min(start + (start === r.start ? .8 : .5), deadline - .2, ...purchase.map(at => at - .3));
  // Shop readings have tenth-second precision. A shop can appear and be
  // bought from between two consecutive whole-second gold readings.
  const fractionalShop = opening == null && firstBank != null && shops[0]?.at <= safe && shops[0].at >= firstBank;
  const late = (opening != null && opening === pause) || fractionalShop;
  const settled = late ? Math.max(start, Math.floor(safe * 10 + 1e-6) / 10) : pause ?? start;
  return { opening: start, pause: settled };
}

export const decisionAt = (t: Timeline, index: number) => decisionWindow(t, index).pause;

/** The augment panel can disappear just before the shop becomes readable. */
export function augmentAt(round: RoundReading, opening: number, second: number) {
  if (!['2-1', '3-2', '4-2'].includes(round.stage) || opening - round.start < 3 || opening > second) return;
  return opening - 1;
}

export function decisionFrames(t: Timeline, index: number, second: number) {
  const { opening } = decisionWindow(t, index);
  const augment = augmentAt(t.rounds[index], opening, second);
  const previous = t.rounds.slice(0, index).findLast(r => r.board && r.board.at < t.rounds[index].start);
  const prior = previous?.board?.at;
  return [...new Set([...(prior != null && second - opening < 2 ? [prior] : []),
    ...(augment == null ? [] : [augment]), ...(opening < second ? [opening] : []), second])];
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
