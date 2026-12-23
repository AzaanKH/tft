import { canHold, itemCount, score, slotWorth, type Fighter, type StrengthModel } from './strength';
import { give, holdsGloves } from './matchup';
import { craftables, recipeParts } from './itemLessons';

/** Something an augment gives that the calculator can put on a board. */
export interface Gift {
  what: 'item' | 'emblem' | 'completed' | 'artifact' | 'radiant' | 'slot';
  /** The item, when the augment names it. */
  name?: string;
  /** The component a completed item is built from. */
  from?: string;
  count: number;
  /** How many you choose from. Missing: you get one at random. */
  offers?: number;
  /** It arrives a few rounds later, so an early board won't have it. */
  later?: boolean;
}
export interface Augment { id: string; name: string; text: string; image?: string; gifts: Gift[] }
/** Written by `npm run kb -- augments` from Riot's public list. It never comes from a game. */
export interface AugmentList { patch: string; version: string; augments: Augment[] }

/** What an augment does to a board, as raw scores. */
export interface Result {
  low: number; mid: number; high: number;
  /** The board with everything on it, when the augment names what it gives. */
  board?: Fighter[];
  /** Where each item went. `index` is a unit on that board; missing when nobody is better off with it. */
  placed: { item: string; index?: number }[];
}

/** The best single place for an item. A full unit can swap one out. */
export function place(board: Fighter[], item: string, model: StrengthModel): { board: Fighter[]; score: number; index?: number } {
  let best: { board: Fighter[]; score: number; index?: number } = { board, score: score(board, model) };
  board.forEach((f, index) => {
    // Thief's Gloves already on a unit stay there.
    if (!canHold(f, item, model) || holdsGloves(f)) return;
    const options = itemCount(f) < 3 ? [f] : f.items.map((_, k) => ({ ...f, items: f.items.filter((_, j) => j !== k) }));
    for (const option of options) {
      const next = board.map((x, i) => i === index ? give(option, item) : x);
      const value = score(next, model);
      if (value > best.score) best = { board: next, score: value, index };
    }
  });
  return best;
}

/** Everything a gift could turn out to be, out of the items the calculator has learned about. */
export function pool(gift: Gift, known: string[], kinds: Map<string, string>): string[] {
  const kind = (k: string) => known.filter(name => kinds.get(name) === k);
  if (gift.what === 'item') return known.filter(name => name === gift.name);
  if (gift.what === 'emblem') return known.filter(name => kinds.get(name) === 'emblem' || /_Emblem$/.test(name));
  if (gift.what === 'completed') return craftables.filter(name => known.includes(name) && (!gift.from || recipeParts(name).includes(gift.from)));
  if (gift.what === 'slot') return [];
  return kind(gift.what);
}

/** Whether there is anything here the calculator can judge. */
export const judged = (augment: Augment, known: string[], kinds: Map<string, string>) =>
  augment.gifts.some(gift => gift.what === 'slot' || pool(gift, known, kinds).length > 0);

const DRAWS = 60;

export function effect(augment: Augment, board: Fighter[], model: StrengthModel, known: string[], kinds: Map<string, string>): Result | undefined {
  if (!judged(augment, known, kinds)) return;
  const gifts = augment.gifts.filter(g => g.what !== 'slot');
  const extra = augment.gifts.filter(g => g.what === 'slot').reduce((n, g) => n + slotWorth(board, g.count, model), 0);
  const named = gifts.filter(g => g.what === 'item' && pool(g, known, kinds).length > 0);
  const drawn = gifts.filter(g => g.what !== 'item').map(gift => ({ gift, from: pool(gift, known, kinds) })).filter(g => g.from.length > 0);

  let base = board;
  const placed: Result['placed'] = [];
  for (const gift of named) for (let n = 0; n < gift.count; n++) {
    const next = place(base, gift.name!, model);
    placed.push({ item: gift.name!, index: next.index });
    base = next.board;
  }
  if (!drawn.length) {
    const total = score(base, model) + extra;
    return { low: total, mid: total, high: total, placed, ...(!extra && { board: base }) };
  }

  // Deal it out many times with the same seed, so the answer doesn't flicker while you edit.
  let seed = 11;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const worth = new Map<string, number>();
  const alone = (item: string) => {
    if (!worth.has(item)) worth.set(item, place(base, item, model).score);
    return worth.get(item)!;
  };
  const totals = Array.from({ length: DRAWS }, () => {
    let now = base;
    const got: string[] = [];
    for (const { gift, from } of drawn) for (let n = 0; n < gift.count; n++) {
      const hand = [...from];
      const seen = Array.from({ length: Math.min(gift.offers ?? 1, hand.length) }, () => hand.splice(Math.floor(random() * hand.length), 1)[0]);
      got.push(seen.reduce((a, b) => alone(b) > alone(a) ? b : a));
    }
    if (got.length === 1) return alone(got[0]) + extra;
    for (const item of got) now = place(now, item, model).board;
    return score(now, model) + extra;
  }).sort((a, b) => a - b);
  const at = (share: number) => totals[Math.round(share * (DRAWS - 1))];
  return { low: at(.1), mid: at(.5), high: at(.9), placed };
}
