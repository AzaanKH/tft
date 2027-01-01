import type { FightChange, QuickAnswers, RecordingMeta, RosterUnit, Timeline } from '../capture/api';
import type { LostFight } from './fights';

export const unreviewed = (games: RecordingMeta[]) => games.filter((g) => g.read?.status === 'done' && !g.reviewed);

const MANY = 3;
const partOf = ({ stage }: LostFight) => (stage[0] <= '3' ? 0 : stage[0] === '4' ? 1 : 2);

/**
 * The fights worth a second look, in the order they were played. A later loss always costs more health, so the costliest
 * alone would leave the early game out: one comes from up to stage 3, one from stage 4 and one from after, and the
 * costliest others fill up. The knock-out is only there when nothing else is, as little could still be done by then.
 */
export function pickFights(costliestFirst: LostFight[]): LostFight[] {
  const fights = [...costliestFirst.filter((f) => f.left > 0), ...costliestFirst.filter((f) => f.left <= 0)];
  const alive = fights.filter((f) => f.left > 0);
  const firsts = [0, 1, 2].flatMap((part) => alive.find((f) => partOf(f) === part) ?? []);
  return [...new Set([...firsts, ...fights])].slice(0, MANY).sort((a, b) => a.index - b.index);
}

/** How many of your units had one star going into a round, of those whose stars could be read. */
export function oneStars(units: RosterUnit[] | undefined, stage: string): { n: number; of: number } | undefined {
  const stars = (units ?? []).flatMap((u) => u.rounds.flatMap(([round], i) => (round === stage && u.held?.[i]?.stars ? [u.held[i].stars!] : [])));
  return stars.length ? { n: stars.filter((s) => s === 1).length, of: stars.length } : undefined;
}

/** Champions bought exactly twice by then. Sold copies are not known, so this says what was bought, not what was there. */
export function boughtTwice({ shops = [] }: Timeline, until: number): string[] {
  const copies = new Map<string, number>();
  for (const { cards, bought } of shops) for (const [card, at] of bought ?? []) {
    const name = cards[card];
    if (at <= until && name) copies.set(name, (copies.get(name) ?? 0) + 1);
  }
  return [...copies].filter(([, n]) => n === 2).map(([name]) => name);
}

const ENOUGH_TO_ROLL = 30;
/** Gold in the bank and mostly one-star units in stage 3: worth weighing, and not a mistake by itself, as saving for level 8 is a plan too. */
export const couldHaveRolled = (fight: LostFight, stars?: { n: number; of: number }) =>
  fight.stage[0] === '3' && (fight.gold ?? 0) >= ENOUGH_TO_ROLL && Boolean(stars && stars.n * 2 >= stars.of);

export const CHANGE: Record<FightChange, string> = {
  roll: 'Roll more, or earlier', less: 'Roll less, or later', level: 'Level up', items: 'Build other items',
  units: 'Play other units', place: 'Move my units', none: 'Nothing, I’d play it the same',
};

const RULE: Record<Exclude<FightChange, 'none'>, (stage: string) => string> = {
  roll: (s) => `When I keep losing in stage ${s}, I think about rolling earlier.`,
  less: (s) => `In stage ${s}, I stop rolling once I have what I rolled for.`,
  level: (s) => `In stage ${s}, I compare my level with the lobby before each fight.`,
  items: (s) => `In stage ${s}, I check what my components can make before each fight.`,
  units: (s) => `In stage ${s}, I check whether another unit on my bench is stronger right now.`,
  place: (s) => `In stage ${s}, I look at my positioning before each fight.`,
};
const MAX_RULES = 3;

/** Starting points for a lesson, from what the player said they would change. */
export function rulesFrom(answers: QuickAnswers, fights: LostFight[]): string[] {
  return [...new Set(fights.flatMap(({ stage }) => (answers[stage]?.changes ?? []).flatMap((c) => (c === 'none' ? [] : [RULE[c](stage[0])]))))].slice(0, MAX_RULES);
}
