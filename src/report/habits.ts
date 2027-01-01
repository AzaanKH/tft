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
  /** How many of your units had one star, of those whose stars could be read. */
  oneStar?: { n: number; of: number };
}

/** Gold beyond this earns no more interest. */
export const FULL_INTEREST = 50;
/** Before this level, saving up for the rolls at it is the plan. */
export const ROLLS_AT = 8;

const goldAt = ({ gold }: Timeline, second: number) => gold.findLast(([at]) => at <= second)?.[1] ?? undefined;

/** Every round from 2-1 on in which there was somebody or something to fight. */
export function fightsOf(timeline: Timeline): Fight[] {
  return timeline.rounds.flatMap((round, i): Fight[] => {
    const { stage, board, bench, oneStar } = round;
    if (stage.startsWith('1-') || isCarousel(stage)) return [];
    return [{
      stage, at: board?.at ?? round.start, lost: healthLost(round), gold: board && goldAt(timeline, board.at),
      level: round.levelEnd, lobbyLevel: lobbyLevel(timeline, i), components: bench?.items.filter(isComponent).length, oneStar,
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

export type Lens = 'health' | 'items' | 'gold' | 'level';

const isBehind = (f: Fight) => f.level !== undefined && f.lobbyLevel !== undefined && f.level < f.lobbyLevel;
/** Full interest and more, at a level where the rolls it was saved for have begun. */
export const isKept = (f: Fight) => (f.level ?? 0) >= ROLLS_AT && (f.gold ?? 0) >= FULL_INTEREST;

/** Counts something in every game, and says so when one game is most of it. */
function tally(all: Fight[][], known: (f: Fight) => boolean, is: (f: Fight) => boolean) {
  const counts = all.map((fights) => fights.filter((f) => known(f) && is(f)).length);
  const [n, most] = [counts.reduce((sum, c) => sum + c, 0), Math.max(0, ...counts)];
  return { n, of: all.flat().filter(known).length, inOne: all.length > 1 && most > 1 && most > n / 2 ? `, ${most} of them in one game` : '' };
}

function healthTitle(stages: StageLoss[]): string {
  if (!stages.length) return 'Your health could not be compared with the others';
  if (stages.every((s) => s.games.length < ENOUGH)) return `It takes ${ENOUGH} games to see which stage costs you more than the others`;
  const [more, less] = [regular(stages, costMore), regular(stages, costLess)];
  if (more) return `Stage ${more.stage} cost you more health than the others in ${costMore(more)} of ${more.games.length} games`;
  if (less) return `Stage ${less.stage} cost you less health than the others in ${costLess(less)} of ${less.games.length} games`;
  return 'No stage regularly costs you more health than the others';
}

/** What a few games have in common, in words. The page and the AI both get it from here, so that they never disagree. */
export function compareGames(played: Played[]) {
  const fights = played.map((g) => fightsOf(g.timeline));
  const stages = lossByStage(played);
  const items = tally(fights, (f) => f.components !== undefined, (f) => f.components! > 0);
  const gold = tally(fights, (f) => (f.level ?? 0) >= ROLLS_AT && f.gold !== undefined, isKept);
  const level = tally(fights, (f) => f.level !== undefined && f.lobbyLevel !== undefined, isBehind);
  const hurt = fights.flat().filter((f) => isKept(f) && (f.lost ?? 0) > 0).length;
  const titles: Record<Lens, string> = {
    health: healthTitle(stages),
    items: items.of ? `A component waited on your bench in ${items.n} of ${items.of} fights${items.inOne}` : 'Your item bench could not be read in these games',
    gold: gold.of ? `From level ${ROLLS_AT} on you kept ${FULL_INTEREST} gold or more in ${gold.n} of ${gold.of} fights${gold.inOne}` : `You did not reach level ${ROLLS_AT} in these games`,
    level: level.of ? `You were behind the lobby on level in ${level.n} of ${level.of} fights${level.inOne}` : 'Your level could not be compared with the others',
  };
  return { fights, stages, titles, waited: oftenWaited(played), kept: gold.n, hurt };
}
