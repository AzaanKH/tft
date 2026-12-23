import type { Timeline } from '../capture/api';
import { healthLost } from './timeline';

/**
 * Places in a game worth a second look, as plain facts from the video. None of
 * them is a mistake by itself: holding gold or staying a level behind can be
 * the plan. They only say where to start asking.
 */
export interface Moments {
  /** The rounds that cost the most health, worst first. `second` is when it was taken. */
  biggestLosses: { round: string; second: number; healthLost: number; healthAfter: number }[];
  /** Stretches at a lower level than the middle opponent still alive. */
  behindOnLevel: { from: string; to: string; second: number; yourLevel: number; lobbyLevel: number }[];
  /** Rounds that cost health and ended with this much gold unspent. */
  goldKeptWhileLosing: { round: string; second: number; goldLeft: number; healthLost: number }[];
  /** Rounds in which gold dropped the most: at least this much was spent, because income between two looks hides some. `second` is when it started. */
  biggestSpends: { round: string; second: number; goldSpent: number; goldLeft?: number; levelBefore?: number; levelAfter?: number }[];
}

const TOP = 3;
const MUCH_GOLD = 50;
const BIG_SPEND = 20;

/** The middle value; the lower of two middles, so "behind" is never decided by a half level. */
export function median(values: number[]): number | undefined {
  return [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];
}

const OPPONENTS = 7;

/** The middle level of the opponents still alive after a round. Unknown when anyone's could not be read. */
export function lobbyLevel({ lobby = [] }: Timeline, index: number): number | undefined {
  const alive = lobby.map((p) => p.rounds[index]).filter((r) => (r.hp ?? 1) > 0);
  if (lobby.length < OPPONENTS || alive.some((r) => r.hp === undefined || r.level === undefined)) return undefined;
  return median(alive.map((r) => r.level!));
}

export function findMoments(timeline: Timeline): Moments {
  const { rounds, gold, hp } = timeline;

  const losses = rounds.flatMap((r) => {
    const lost = healthLost(r);
    if (!lost || lost < 0) return [];
    const drop = hp.find(([t, v]) => t >= r.start && t < r.end && v !== null && v < r.hpStart!);
    return [{ round: r.stage, second: drop?.[0] ?? r.start, healthLost: lost, healthAfter: r.hpEnd!, goldLeft: r.goldEnd }];
  });

  const behindOnLevel: Moments['behindOnLevel'] = [];
  let open = false;
  rounds.forEach((r, i) => {
    const [yours, theirs] = [r.levelEnd, lobbyLevel(timeline, i)];
    if (yours === undefined || theirs === undefined) return;
    const last = behindOnLevel.at(-1);
    if (yours >= theirs) open = false;
    else if (open && last && last.yourLevel === yours && last.lobbyLevel === theirs) last.to = r.stage;
    else {
      behindOnLevel.push({ from: r.stage, to: r.stage, second: r.start, yourLevel: yours, lobbyLevel: theirs });
      open = true;
    }
  });

  const spends = rounds.flatMap((r) => {
    let spent = 0;
    let second: number | undefined;
    const known = gold.filter(([t, v]) => t < r.end && v !== null) as [number, number][];
    // From the last value before the round: gold is only listed when it changes.
    const seen = known.slice(Math.max(0, known.findLastIndex(([t]) => t < r.start)));
    for (let i = 1; i < seen.length; i += 1) {
      const paid = seen[i - 1][1] - seen[i][1];
      if (paid <= 0) continue;
      spent += paid;
      second ??= seen[i][0];
    }
    return spent < BIG_SPEND ? [] : [{ round: r.stage, second: second!, goldSpent: spent, goldLeft: r.goldEnd, levelBefore: r.levelStart, levelAfter: r.levelEnd }];
  });

  return {
    biggestLosses: losses.map(({ goldLeft: _, ...loss }) => loss).sort((a, b) => b.healthLost - a.healthLost).slice(0, TOP),
    behindOnLevel,
    goldKeptWhileLosing: losses.flatMap(({ round, second, healthLost: lost, goldLeft }) =>
      (goldLeft !== undefined && goldLeft >= MUCH_GOLD ? [{ round, second, goldLeft, healthLost: lost }] : [])),
    biggestSpends: spends.sort((a, b) => b.goldSpent - a.goldSpent).slice(0, TOP),
  };
}
