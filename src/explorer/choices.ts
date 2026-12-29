import type { ExplorerData, ExportUnit } from './data';
import { summarize, without, type Board, type Summary } from './engine';

/**
 * What to put on a unit, from final boards. A plain average flatters whatever sits on boards that were
 * already ahead, so every comparison here is between boards of the same level with the unit at the same star.
 * It is still a comparison of boards players chose to build, not an experiment.
 */

/** One board, seen through the copy of the unit that matters. */
interface Seen { board: Board; items: number[]; group: string }

/** How much worse (positive) or better (negative) one group of boards finished than another. */
export interface Gap {
  diff: number;
  /** Half-width of the 95% interval. Infinity when the two groups never meet at the same level and star. */
  ci: number;
}

export function matched(one: Seen[], other: Seen[]): Gap {
  const cells = new Map<string, { n: [number, number]; sum: [number, number]; sq: [number, number] }>();
  [one, other].forEach((list, side) => {
    for (const { board: { placement: p }, group } of list) {
      let cell = cells.get(group);
      if (!cell) cells.set(group, cell = { n: [0, 0], sum: [0, 0], sq: [0, 0] });
      cell.n[side] += 1; cell.sum[side] += p; cell.sq[side] += p * p;
    }
  });
  let weight = 0, total = 0, spread = 0, free = 0;
  for (const { n: [a, b], sum, sq } of cells.values()) {
    if (!a || !b) continue;
    const w = a * b / (a + b);
    weight += w;
    total += w * (sum[0] / a - sum[1] / b);
    spread += sq[0] - sum[0] ** 2 / a + sq[1] - sum[1] ** 2 / b;
    free += a + b - 2;
  }
  // The spread within the groups, shared by all of them, so a group of three boards can't claim to be certain.
  return { diff: weight ? total / weight : NaN, ci: free > 0 ? 1.96 * Math.sqrt(spread / free / weight) : Infinity };
}

/** Fewest boards, and the widest margin, that still say something about an item. */
const ENOUGH = 30;
const WIDEST = .5;
export type Verdict = 'better' | 'same' | 'worse' | 'unsure';
/** A unit has thirty items to judge, and 95% margins would call one or two of them wrong each time. This is a 99% margin. */
const SURE = 2.576 / 1.96;
export const verdictOf = (gap: Gap, n: number): Verdict =>
  n < ENOUGH || !(gap.ci <= WIDEST) ? 'unsure' : gap.diff + gap.ci * SURE < 0 ? 'better' : gap.diff - gap.ci * SURE > 0 ? 'worse' : 'same';

export interface Choice extends Summary {
  item: number;
  /** Of the copies this was counted on. */
  share: number;
  /** Against full copies with other items instead. */
  gap: Gap;
  verdict: Verdict;
}
export interface Build extends Summary { items: number[]; share: number; gap: Gap }

const isComponent = (data: ExplorerData, item: number) => data.items[item].id.includes('Component');
/** The gloves, plain and radiant. */
const glovesOf = (data: ExplorerData) => new Set(data.items.flatMap((i, at) => i.name.endsWith("Thief's Gloves") ? [at] : []));
const finished = (data: ExplorerData, items: number[], gloves: Set<number>) =>
  (items.length === 3 || items.some((i) => gloves.has(i))) && !items.some((i) => isComponent(data, i));

/** What a copy really holds. Thief's Gloves lend two items for the round, which nobody chose. */
function owned(items: number[], gloves: Set<number>) {
  const worn = items.find((i) => gloves.has(i));
  return worn === undefined ? items : [worn];
}

function best(units: ExportUnit[], unit: number): ExportUnit | undefined {
  let found: ExportUnit | undefined;
  for (const u of units) if (u[0] === unit && (!found || u[2].length > found[2].length || (u[2].length === found[2].length && u[1] > found[1]))) found = u;
  return found;
}

/** The boards where one copy of the unit has every slot filled with finished items, `held` among them. */
function full(data: ExplorerData, boards: Board[], unit: number, held: number[], minStar: number): Seen[] {
  const gloves = glovesOf(data);
  return boards.flatMap((board) => {
    const copies = board.units.filter(([u, star, items]) => u === unit && star >= minStar && finished(data, items, gloves))
      .filter(([, , items]) => without(owned(items, gloves), held));
    const copy = best(copies, unit);
    return copy ? [{ board, items: owned(copy[2], gloves), group: `${board.level}:${copy[1]}` }] : [];
  });
}

const summary = (list: Seen[]) => summarize(list.map((s) => s.board));

export interface Choices { all: Summary; items: Choice[]; builds: Build[] }

/** Every item seen next to `held` on a full copy, and every full build, most used first. */
export function itemChoices(data: ExplorerData, boards: Board[], unit: number, held: number[] = [], minStar = 1): Choices {
  const seen = full(data, boards, unit, held, minStar);
  const byItem = new Map<number, Seen[]>();
  const byBuild = new Map<string, Seen[]>();
  const add = <K,>(map: Map<K, Seen[]>, key: K, one: Seen) => { const list = map.get(key); if (list) list.push(one); else map.set(key, [one]); };
  for (const one of seen) {
    for (const item of new Set(without(one.items, held))) add(byItem, item, one);
    add(byBuild, [...one.items].sort((a, b) => a - b).join(), one);
  }
  const rest = (list: Seen[]) => { const inside = new Set(list); return seen.filter((one) => !inside.has(one)); };
  const row = (list: Seen[]) => ({ ...summary(list), share: list.length / seen.length, gap: matched(list, rest(list)) });
  const popular = <T extends Summary>(rows: T[]) => rows.sort((a, b) => b.n - a.n);
  return {
    all: summary(seen),
    items: popular([...byItem].map(([item, list]) => { const r = row(list); return { ...r, item, verdict: verdictOf(r.gap, r.n) }; })),
    // Rare builds are never shown, and there can be thousands of them.
    builds: popular([...byBuild].filter(([, list]) => list.length >= 5).map(([key, list]) => ({ ...row(list), items: key.split(',').map(Number) }))),
  };
}

/** Whether the usual build is worth waiting for. */
export interface Waiting {
  /** A different item in the last slot, against the whole build. */
  other: Gap & { n: number };
  /** The last slot left empty, against filling it with that different item. */
  empty: Gap & { n: number };
}

/** Sorts one unit's boards by how much of its usual build they finished with. */
function progress(data: ExplorerData, boards: Board[], unit: number, build: number[]) {
  const gloves = glovesOf(data);
  const sorted = { whole: [] as Seen[], other: [] as Seen[], empty: [] as Seen[] };
  for (const board of boards) {
    const copy = best(board.units, unit);
    if (!copy || copy[2].length < 2 || copy[2].some((i) => gloves.has(i)) || copy[2].some((i) => isComponent(data, i))) continue;
    const spare = [...build];
    for (const item of copy[2]) { const at = spare.indexOf(item); if (at >= 0) spare.splice(at, 1); }
    const place = !spare.length ? 'whole' : spare.length > 1 ? undefined : copy[2].length === 3 ? 'other' : 'empty';
    if (place) sorted[place].push({ board, items: copy[2], group: `${unit}:${board.level}:${copy[1]}` });
  }
  return sorted;
}

/** Counts a list of units together. One unit alone rarely has enough boards with a slot left empty. */
export function waiting(data: ExplorerData, boards: Board[], builds: { unit: number; items: number[] }[]): Waiting {
  const all = { whole: [] as Seen[], other: [] as Seen[], empty: [] as Seen[] };
  for (const { unit, items } of builds) {
    if (items.length < 3) continue;
    const found = progress(data, boards, unit, items);
    for (const key of ['whole', 'other', 'empty'] as const) for (const one of found[key]) all[key].push(one);
  }
  return {
    other: { ...matched(all.other, all.whole), n: all.other.length },
    empty: { ...matched(all.empty, all.other), n: all.empty.length },
  };
}

/**
 * The usual build: the most used item, then the most used beside it, then the most used beside those two.
 * Counting whole builds instead would favour a rare one on units whose items can be mixed freely.
 * Only items anyone can build count, not radiants, artifacts or emblems.
 */
function usual(data: ExplorerData, copies: number[][]): number[] {
  const build: number[] = [];
  let left = copies;
  while (build.length < 3) {
    const counts = new Map<number, number>();
    for (const items of left) for (const item of new Set(items)) if (data.items[item].kind === 'other') counts.set(item, (counts.get(item) ?? 0) + 1);
    if (!counts.size) break;
    const next = [...counts].reduce((a, b) => b[1] > a[1] ? b : a)[0];
    build.push(next);
    left = left.flatMap((items) => { const rest = without(items, [next]); return rest ? [rest] : []; });
  }
  return build;
}

/** Units with enough full copies on these boards, the most common first, with the usual build of each. */
export function usualBuilds(data: ExplorerData, boards: Board[], least = 400): { unit: number; items: number[]; n: number }[] {
  const gloves = glovesOf(data);
  const copies = new Map<number, number[][]>();
  for (const { units } of boards) for (const [unit, , items] of units) {
    if (!finished(data, items, gloves)) continue;
    const list = copies.get(unit);
    if (list) list.push(owned(items, gloves)); else copies.set(unit, [owned(items, gloves)]);
  }
  return [...copies].filter(([, list]) => list.length >= least).sort((a, b) => b[1].length - a[1].length)
    .map(([unit, list]) => ({ unit, items: usual(data, list), n: list.length }));
}
