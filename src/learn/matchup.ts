import type { ExplorerData } from '../explorer/data';
import type { Board } from '../explorer/engine';
import type { BoardUnit } from '../capture/api';
import { unitLabel, unitNamed } from './challenges';
import { fighters, type Piece } from './hexes';
import { components, craftables } from './itemLessons';
import { destination, type Path } from './openings';
import { comps } from './rosters';
import { built, canHold, fewest, gloves, itemCount, score, totalItems, traitCounts, type Fighter, type Reason, type StrengthModel } from './strength';

export type Pair = [Fighter[], Fighter[]];

/** What ranked top-four boards usually do with each unit, so a new unit starts out realistic. */
export interface Habits {
  stars: Map<string, number>;
  /** Items by unit, then how many times it held each. */
  items: Map<string, Map<string, number>>;
  /** Every item seen often enough to have learned about. */
  known: string[];
  /** How many boards had a unit of this cost at this star level. */
  seen: (cost: number, stars: number) => number;
}

const rare = 30;
// Components, and items the export only knows by a file name for something you craft.
const parts = new Set([...Object.values(components), 'Spatula', 'Frying Pan']);

export function habits(data: ExplorerData): Habits {
  const levels = new Map<string, number[]>(), costs = new Map<string, number>(), items = new Map<string, Map<string, number>>(), uses = new Map<string, number>();
  for (const [, place, , units] of data.boards) if (place <= 4) for (const [u, stars, held] of units) {
    const { id, cost } = data.units[u];
    const counts = levels.get(id) ?? [];
    counts[stars] = (counts[stars] ?? 0) + 1;
    levels.set(id, counts);
    costs.set(`${cost}:${stars}`, (costs.get(`${cost}:${stars}`) ?? 0) + 1);
    const names = held.map(i => data.items[i].name);
    const mine = items.get(id) ?? new Map<string, number>();
    items.set(id, mine);
    // The game lists the two items Thief's Gloves rolled as if someone had built them.
    for (const name of names.some(n => n.endsWith(gloves)) ? names.filter(n => n.endsWith(gloves)) : names) {
      mine.set(name, (mine.get(name) ?? 0) + 1);
      uses.set(name, (uses.get(name) ?? 0) + 1);
    }
  }
  return {
    stars: new Map([...levels].map(([id, counts]) => [id, counts.reduce((best, n, stars) => n > (counts[best] ?? 0) ? stars : best, 0)])),
    items,
    known: [...uses].filter(([name, n]) => n >= rare && !parts.has(name)).sort((a, b) => b[1] - a[1]).map(([name]) => name),
    seen: (cost, stars) => costs.get(`${cost}:${stars}`) ?? 0,
  };
}

/** Whether there are enough of these to have learned what one is worth. */
export const canStar = (usual: Habits, cost: number, stars: number) => usual.seen(cost, stars) >= rare;

export function recruit(data: ExplorerData, usual: Habits, id: string, items: string[] = []): Fighter {
  return { unit: id, cost: data.units.find(u => u.id === id)!.cost, stars: usual.stars.get(id) ?? 1, items };
}

/** The guide's final board. Guides don't give star levels, so each unit gets its most common one. */
export function lineBoard(data: ExplorerData, usual: Habits, path: Path): Fighter[] {
  const { board, guide } = destination(path);
  let pieces: Pick<Piece, 'name' | 'items'>[] = fighters(board);
  // One guide places its level 6 board. Its later lineup is the one to compare, with the same items.
  if (pieces.length < fewest && guide) pieces = [...comps[guide].front, ...comps[guide].back].map(name => pieces.find(p => p.name === name) ?? { name });
  return pieces.flatMap(piece => {
    const unit = unitNamed(data, piece.name);
    return unit ? [recruit(data, usual, unit.id, piece.items ?? [])] : [];
  });
}

export const rankedBoard = (data: ExplorerData, board: Board): Fighter[] => board.units.map(([u, stars, items]) => ({
  unit: data.units[u].id, cost: data.units[u].cost, stars, items: built(items.map(i => data.items[i].name)),
}));

/** A board from one of your own games. Anything that isn't a champion here, such as a training dummy, is left out. */
export const gameBoard = (data: ExplorerData, units: BoardUnit[]): Fighter[] => units.flatMap(u => {
  const unit = data.units.find(x => x.id === u.id);
  return unit ? [{ unit: unit.id, cost: unit.cost, stars: u.star, items: built(u.items.flatMap(id => data.items.find(i => i.id === id)?.name ?? [])) }] : [];
});

/** How many units a side can have here. */
export const mostUnits = 10;

export interface Change { kind: 'star' | 'item' | 'unit'; text: string; board: Fighter[]; score: number }

/**
 * The single upgrade, item and extra unit that raise a board most. Only ones you can expect to reach: a 3★ counts when it's
 * the usual sight for that unit on top-four boards, and a new unit arrives at 2★, or 1★ if it costs 4 or 5. A board that
 * already fills its level swaps someone out, and the new unit takes over their items.
 */
export function improvements(data: ExplorerData, usual: Habits, model: StrengthModel, board: Fighter[], level = mostUnits): Change[] {
  const swap = (index: number, next: Fighter) => board.map((f, i) => i === index ? next : f);
  const options: Omit<Change, 'score'>[] = [];
  board.forEach((f, i) => {
    const name = fighterLabel(data, f.unit);
    const stars = f.stars + 1;
    if (stars <= Math.max(2, usual.stars.get(f.unit) ?? 0) && canStar(usual, f.cost, stars)) options.push({ kind: 'star', text: `${name} ${stars}★`, board: swap(i, { ...f, stars }) });
    if (itemCount(f) < 3) for (const item of craftables) if (usual.known.includes(item) && !item.endsWith(gloves) && canHold(f, item, model))
      options.push({ kind: 'item', text: `${itemLabel(item)} on ${name}`, board: swap(i, give(f, item)) });
  });
  for (const u of data.units) if (u.cost >= 1 && u.cost <= 5 && !board.some(f => f.unit === u.id)) {
    const next = { ...recruit(data, usual, u.id), stars: u.cost > 3 ? 1 : 2 };
    const name = `${fighterLabel(data, u.id)} ${next.stars}★`;
    if (board.length < level) options.push({ kind: 'unit', text: `Add ${name}`, board: [...board, next] });
    else board.forEach((f, i) => options.push({ kind: 'unit', text: `${name} for ${fighterLabel(data, f.unit)}`, board: swap(i, { ...next, items: f.items.filter(item => canHold(next, item, model)) }) }));
  }
  const best = new Map<Change['kind'], Change>();
  for (const option of options) {
    const value = score(option.board, model);
    if (value > (best.get(option.kind)?.score ?? score(board, model))) best.set(option.kind, { ...option, score: value });
  }
  return [...best.values()].sort((a, b) => b.score - a.score);
}

/** The last two standing in one ranked game, in either order. */
export function lastTwo(boards: Board[], random = Math.random): [Board, Board] | undefined {
  const first = boards.filter(b => b.placement === 1 && b.units.length >= fewest);
  while (first.length) {
    const [a] = first.splice(Math.floor(random() * first.length), 1);
    const b = boards.find(x => x.match === a.match && x.placement === 2 && x.units.length >= fewest);
    if (b) return random() < .5 ? [a, b] : [b, a];
  }
}

export const holdsGloves = (f: Fighter) => f.items.some(i => i.endsWith(gloves));
/** Thief's Gloves take every slot, so they swap out whatever was there. */
export function give(f: Fighter, item: string): Fighter {
  if (item.endsWith(gloves) || holdsGloves(f)) return { ...f, items: [item] };
  return f.items.length < 3 ? { ...f, items: [...f.items, item] } : f;
}

/** Two emblems came through with their file names. */
const emblems: Record<string, string> = { DA_Manager19_Emblem: 'Manager Emblem', DA_GlitterBomb19_Emblem: 'Hyperpop Emblem' };
export const itemLabel = (name: string) => emblems[name] ?? name;
export const fighterLabel = (data: ExplorerData, unit: string) => unitLabel(data, data.units.findIndex(u => u.id === unit));

export const letters = ['A', 'B'] as const;
/** One reason in words, and the side it helps. */
export function explain(data: ExplorerData, model: StrengthModel, boards: Pair, reason: Reason): { helps: 0 | 1; text: string } {
  const helps = reason.value > 0 ? reason.side : reason.side ? 0 : 1;
  if (reason.kind === 'size') {
    const more = Math.abs(boards[0].length - boards[1].length);
    return { helps, text: more === 1 ? 'One more unit' : `${more} more units` };
  }
  if (reason.kind === 'items') {
    const more = Math.abs(totalItems(boards[0]) - totalItems(boards[1]));
    return { helps, text: more === 1 ? 'One more item' : `${more} more items` };
  }
  if (reason.kind === 'trait') return { helps, text: `${traitCounts(boards[reason.side], model.traits).find(t => t.rule.name === reason.name)!.count} ${reason.name}` };
  const f = boards[reason.side][+reason.name];
  const held = holdsGloves(f) ? ` with ${gloves}` : f.items.length ? ` with ${f.items.length === 1 ? 'one item' : `${f.items.length} items`}` : '';
  const who = `${fighterLabel(data, f.unit)} ${f.stars}★${held}`;
  return { helps, text: helps === reason.side ? who : `${who} adds little to ${letters[reason.side]}` };
}
