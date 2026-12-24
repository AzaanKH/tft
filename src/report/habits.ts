import type { RoundReading, Timeline } from '../capture/api';
import { lobbyLevel } from '../film/moments';
import { healthLost } from '../film/timeline';
import { isCarousel } from './places';
import { isComponent, waitsOf } from './waits';

/** A game that has been read. */
export interface Played { id: string; timeline: Timeline }

/** What was true going into one fight, and what it cost. Anything that could not be read is missing. */
export interface Fight {
  stage: string;
  /** The second of the video it is about to start. */
  at: number;
  lost?: number;
  /** After everything you spent in the round. */
  gold?: number;
  level?: number;
  /** The middle level of the opponents still alive. */
  lobbyLevel?: number;
  /** How many components lay on your item bench. */
  components?: number;
}

/** Gold beyond this earns no more interest. */
export const FULL_INTEREST = 50;
/** Before this level, saving up for the rolls at it is the plan. */
export const ROLLS_AT = 8;

const goldAt = ({ gold }: Timeline, second: number) => gold.findLast(([at]) => at <= second)?.[1] ?? undefined;

/** Every round from 2-1 on in which there was somebody or something to fight. */
export function fightsOf(timeline: Timeline): Fight[] {
  return timeline.rounds.flatMap((round, i): Fight[] => {
    const { stage, board, bench } = round;
    if (stage.startsWith('1-') || isCarousel(stage)) return [];
    return [{
      stage, at: board?.at ?? round.start, lost: healthLost(round), gold: board && goldAt(timeline, board.at),
      level: round.levelEnd, lobbyLevel: lobbyLevel(timeline, i), components: bench?.items.filter(isComponent).length,
    }];
  });
}

/** Health you lost in a stage, and what the others who were still in lost on average. */
export interface StageLoss { stage: string; games: { id: string; you: number; others: number }[] }

const OPPONENTS = 7;
const left = (hp: number) => Math.max(0, hp);

/** From the end of the stage before, or the first round that was recorded. */
function lossIn({ rounds, lobby = [] }: Timeline, stage: string): { you: number; others: number } | undefined {
  const inStage = rounds.flatMap((r, i) => (r.stage.startsWith(`${stage}-`) ? [i] : []));
  if (!inStage.length || lobby.length < OPPONENTS) return undefined;
  const [from, to] = [Math.max(0, inStage[0] - 1), inStage.at(-1)!];
  if (from === to) return undefined;
  const yours = [rounds[from].hpEnd, rounds[to].hpEnd];
  // Two who look the same can be mixed up, which changes nothing about the sum.
  const [before, after] = [from, to].map((i) => lobby.flatMap((p) => p.rounds[i].hp ?? []));
  const alive = before.filter((hp) => hp > 0).length;
  if (yours.includes(undefined) || before.length < lobby.length || after.length < lobby.length || !alive) return undefined;
  const sum = (all: number[]) => all.reduce((total, hp) => total + left(hp), 0);
  return { you: left(yours[0]!) - left(yours[1]!), others: (sum(before) - sum(after)) / alive };
}

export function lossByStage(games: Played[]): StageLoss[] {
  const stages = [...new Set(games.flatMap((g) => g.timeline.rounds.map((r) => r.stage[0])))].filter((s) => s !== '1').sort();
  return stages.flatMap((stage) => {
    const found = games.flatMap(({ id, timeline }) => { const loss = lossIn(timeline, stage); return loss ? [{ id, ...loss }] : []; });
    return found.length ? [{ stage, games: found }] : [];
  });
}

/** Less than this apart is one unit more or less left standing. */
const CLEARLY = 5;
export const costMore = ({ games }: StageLoss) => games.filter((g) => g.you - g.others >= CLEARLY).length;
export const costLess = ({ games }: StageLoss) => games.filter((g) => g.others - g.you >= CLEARLY).length;

export const ENOUGH = 3;
/** In more than half of the games, and in at least three: twice can be chance. */
export const isHabit = (times: number, games: number) => times >= ENOUGH && times > games / 2;

/** The stage that regularly goes a certain way, the one that does so most often first. */
export const regular = (stages: StageLoss[], times: (stage: StageLoss) => number): StageLoss | undefined =>
  stages.filter((s) => isHabit(times(s), s.games.length)).sort((a, b) => times(b) / b.games.length - times(a) / a.games.length || times(b) - times(a))[0];

/** An item that sat out two fights in a row or more: in how many games, and how many fights in all. */
export interface OftenWaited { id: string; games: number; fights: number }

export function oftenWaited(games: Played[]): OftenWaited[] {
  const found = new Map<string, OftenWaited>();
  for (const { timeline } of games) {
    const waits = waitsOf(timeline.rounds)?.waits ?? [];
    for (const id of new Set(waits.map((w) => w.id))) {
      const item = found.get(id) ?? { id, games: 0, fights: 0 };
      found.set(id, item);
      item.games += 1;
      // Two copies can wait side by side, and that is one fight.
      const mine = waits.filter((w) => w.id === id);
      item.fights += new Set(mine.flatMap((w) => Array.from({ length: w.fights }, (_, i) => w.from + i))).size;
    }
  }
  return [...found.values()].sort((a, b) => b.games - a.games || b.fights - a.fights);
}

/** The round in which a level was first seen, if the video shows the one before. */
export function reached({ rounds }: Timeline, level: number): string | undefined {
  const i = rounds.findIndex((r) => (r.levelEnd ?? 0) >= level);
  const before = (r: RoundReading) => (r.levelStart ?? r.levelEnd ?? level) < level;
  return i > 0 || (i === 0 && before(rounds[0])) ? rounds[i].stage : undefined;
}

/** Every round of these games in order, for one line of rounds they all share. */
export const sharedRounds = (all: Fight[][]): string[] => [...new Set(all.flatMap((fights) => fights.map((f) => f.stage)))].sort();
