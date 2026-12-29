import type { ExplorerData, ExportTrait, ExportUnit } from './data';

/**
 * Queries over final boards. Every figure here describes boards at the end of
 * a game: what finished where, not what caused it. The UI says so, and the
 * comparison helpers point out the obvious confounder (level) instead of
 * explaining results away.
 */

export interface Board {
  id: number;
  match: number;
  placement: number;
  level: number;
  /** Tier index of the match, -1 when unknown. */
  tier: number;
  units: ExportUnit[];
  traits: ExportTrait[];
}

export function boardsOf(data: ExplorerData): Board[] {
  return data.boards.map(([match, placement, level, units, traits], id) => ({
    id, match, placement, level, tier: data.matches[match]?.[0] ?? -1, units, traits,
  }));
}

export type Filter =
  /** `items` are all held by one copy. The same item twice means two of them. */
  | { kind: 'unit'; id: number; minStar: number; items?: number[]; exclude?: boolean }
  /** Trait active at tier `minTier` or higher. */
  | { kind: 'trait'; id: number; minTier: number; exclude?: boolean }
  /** Item held by any unit on the board. */
  | { kind: 'item'; id: number; exclude?: boolean };

export interface Scope {
  /** Lowest tier index included; -1 includes matches of unknown tier. */
  minTier: number;
  minLevel: number;
  maxLevel: number;
}

export const OPEN_SCOPE: Scope = { minTier: -1, minLevel: 0, maxLevel: 99 };

/** Takes `taken` out of `items`, or gives nothing when one is missing. */
export function without(items: number[], taken: number[]): number[] | undefined {
  const left = [...items];
  for (const item of taken) {
    const at = left.indexOf(item);
    if (at < 0) return;
    left.splice(at, 1);
  }
  return left;
}

function holds(board: Board, f: Filter): boolean {
  switch (f.kind) {
    case 'unit':
      return board.units.some(([u, star, items]) =>
        u === f.id && star >= f.minStar && (!f.items || without(items, f.items) !== undefined));
    case 'trait':
      return board.traits.some(([t, , tier]) => t === f.id && tier >= f.minTier);
    case 'item':
      return board.units.some(([, , items]) => items.includes(f.id));
  }
}

export function select(boards: Board[], filters: Filter[], scope: Scope = OPEN_SCOPE): Board[] {
  return boards.filter((b) =>
    b.tier >= scope.minTier && b.level >= scope.minLevel && b.level <= scope.maxLevel &&
    filters.every((f) => holds(b, f) !== Boolean(f.exclude)));
}

export interface Summary {
  n: number;
  avg: number;
  /** Half-width of the 95% interval around `avg`. Infinity below two boards. */
  ci: number;
  top4: number;
  win: number;
  level: number;
}

const EMPTY: Summary = { n: 0, avg: NaN, ci: Infinity, top4: NaN, win: NaN, level: NaN };

function summarizePlacements(placements: number[], levels: number[]): Summary {
  const n = placements.length;
  if (!n) return EMPTY;
  let sum = 0, sq = 0, top4 = 0, win = 0, level = 0;
  for (let i = 0; i < n; i++) {
    const p = placements[i];
    sum += p; sq += p * p; top4 += p <= 4 ? 1 : 0; win += p === 1 ? 1 : 0; level += levels[i];
  }
  const avg = sum / n;
  const variance = n > 1 ? (sq - n * avg * avg) / (n - 1) : NaN;
  return { n, avg, ci: n > 1 ? 1.96 * Math.sqrt(Math.max(variance, 0) / n) : Infinity, top4: top4 / n, win: win / n, level: level / n };
}

export function summarize(boards: Board[]): Summary {
  return summarizePlacements(boards.map((b) => b.placement), boards.map((b) => b.level));
}

/**
 * The smallest gap in average placement that sample sizes this large can
 * show. Placements in TFT spread with a standard deviation near 2.3, so the
 * 95% noise on a difference of two averages is about 4.5 * sqrt(1/a + 1/b).
 */
export function detectableGap(a: number, b = a): number {
  return 1.96 * 2.3 * Math.sqrt(1 / a + 1 / b);
}

export interface Row extends Summary {
  key: string;
  /** Share of the selected boards (or of the unit's holders, for items on a unit). */
  share: number;
  /** avg minus the selection's own average: negative finishes better. */
  delta: number;
  /** The 95% margin of `delta`, when it is not that of `avg`. */
  noise?: number;
  /** Whether `delta` is a difference to go by, when that takes more than leaving the margin. */
  clear?: boolean;
}

function rowsFrom(groups: Map<string, Board[]>, total: number, base: Summary): Row[] {
  return [...groups].map(([key, list]) => {
    const s = summarize(list);
    return { ...s, key, share: total ? list.length / total : 0, delta: s.avg - base.avg };
  });
}

function group(boards: Board[], keysOf: (b: Board) => Iterable<string>): Map<string, Board[]> {
  const groups = new Map<string, Board[]>();
  for (const b of boards) {
    for (const key of new Set(keysOf(b))) {
      const list = groups.get(key);
      if (list) list.push(b); else groups.set(key, [b]);
    }
  }
  return groups;
}

/** Each unit on the selected boards. Key: unit index. */
export function unitRows(boards: Board[]): Row[] {
  return rowsFrom(group(boards, (b) => b.units.map(([u]) => String(u))), boards.length, summarize(boards));
}

/** Each trait at each tier reached. Key: `trait:tier`. */
export function traitRows(boards: Board[]): Row[] {
  return rowsFrom(group(boards, (b) => b.traits.map(([t, , tier]) => `${t}:${tier}`)), boards.length, summarize(boards));
}

/** Fewest units seen at each trait tier: the breakpoint, as far as the boards show it. */
export function traitBreakpoints(boards: Board[]): Map<string, number> {
  const min = new Map<string, number>();
  for (const b of boards) for (const [t, n, tier] of b.traits) {
    const key = `${t}:${tier}`;
    if (!min.has(key) || n < min.get(key)!) min.set(key, n);
  }
  return min;
}

/** Copies of `unit` on a board, optionally only those holding three items. */
function copies(b: Board, unit: number, fullOnly: boolean): ExportUnit[] {
  return b.units.filter(([u, , items]) => u === unit && (!fullOnly || items.length === 3));
}

/**
 * Boards that field `unit`: the baseline for its item rows. With `fullOnly`,
 * only boards where it holds three items. That matters: a unit with no items
 * is often on a board that died early, so against all holders any item looks
 * good. Against other fully built copies, a row compares one build choice
 * with the others.
 */
export function holdersOf(boards: Board[], unit: number, fullOnly = false): Board[] {
  return boards.filter((b) => b.units.some((u) => u[0] === unit && (!fullOnly || u[2].length === 3)));
}

/**
 * Items, either anywhere on the selected boards or on one unit. On one unit
 * the share is of the unit's holders (see holdersOf), so a row says how
 * holders of the item did against the other holders. Key: item index.
 */
export function itemRows(boards: Board[], unit?: number, fullOnly = false): Row[] {
  if (unit === undefined) {
    return rowsFrom(group(boards, (b) => b.units.flatMap(([, , items]) => items.map(String))), boards.length, summarize(boards));
  }
  const holders = holdersOf(boards, unit, fullOnly);
  return rowsFrom(
    group(holders, (b) => copies(b, unit, fullOnly).flatMap(([, , items]) => items.map(String))),
    holders.length, summarize(holders));
}

/** Units holding `item`, as a share of the boards where anyone does. Key: unit index. */
export function holderRows(boards: Board[], item: number): Row[] {
  const held = select(boards, [{ kind: 'item', id: item }]);
  return rowsFrom(group(held, (b) => b.units.flatMap(([u, , items]) => (items.includes(item) ? [String(u)] : []))), held.length, summarize(held));
}

/** Complete three-item builds on one unit, against every fully built copy. Key: sorted item indexes joined by commas. */
export function buildRows(boards: Board[], unit: number): Row[] {
  const holders = holdersOf(boards, unit, true);
  return rowsFrom(group(holders, (b) => copies(b, unit, true)
    .map(([, , items]) => [...items].sort((x, y) => x - y).join(','))), holders.length, summarize(holders));
}

export interface Comparison {
  /** B's average minus A's: negative means B finished better. */
  diff: number;
  /** 95% noise on the difference. */
  noise: number;
  verdict: 'a' | 'b' | 'unclear';
  /** B's average level minus A's. */
  levelGap: number;
}

export function compare(a: Summary, b: Summary): Comparison {
  const diff = b.avg - a.avg;
  const noise = Math.sqrt(a.ci ** 2 + b.ci ** 2);
  const verdict = !(Math.abs(diff) > noise) ? 'unclear' : diff < 0 ? 'b' : 'a';
  return { diff, noise, verdict, levelGap: b.level - a.level };
}

// ---------- Rank the lobby ----------

/** Complete lobbies (eight boards), each sorted by placement. */
export function lobbies(boards: Board[]): Board[][] {
  const byMatch = new Map<number, Board[]>();
  for (const b of boards) {
    const list = byMatch.get(b.match);
    if (list) list.push(b); else byMatch.set(b.match, [b]);
  }
  return [...byMatch.values()].filter((l) => l.length === 8).map((l) => l.sort((x, y) => x.placement - y.placement));
}

/** Pairs of boards put in the right order. `order` lists board ids from guessed 1st to guessed 8th. */
export function pairsRight(order: number[], boards: Board[]): { right: number; total: number } {
  const place = new Map(boards.map((b) => [b.id, b.placement]));
  let right = 0, total = 0;
  for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) {
    total += 1;
    if (place.get(order[i])! < place.get(order[j])!) right += 1;
  }
  return { right, total };
}

/**
 * Board features shown as evidence after a ranking. Each one is a count read
 * off the board; its meaning comes from how all boards with that count
 * finished, never from a written explanation.
 */
export interface Signal {
  id: string;
  label: (value: number) => string;
  value: (b: Board) => number;
}

export function signalsFor(data: ExplorerData): Signal[] {
  const cost = (u: number) => data.units[u]?.cost ?? 0;
  const cap = (n: number, max: number) => Math.min(n, max);
  return [
    { id: 'level', label: (v) => `Level ${v}`, value: (b) => b.level },
    {
      id: 'five2',
      label: (v) => v === 0 ? 'No 5-cost at 2 stars' : `${v === 3 ? '3+' : v} five-cost${v === 1 ? '' : 's'} at 2 stars or more`,
      value: (b) => cap(b.units.filter(([u, star]) => cost(u) === 5 && star >= 2).length, 3),
    },
    {
      id: 'three',
      label: (v) => v === 0 ? 'No 3-star units' : `${v === 3 ? '3+' : v} three-star unit${v === 1 ? '' : 's'}`,
      value: (b) => cap(b.units.filter(([, star]) => star >= 3).length, 3),
    },
    {
      id: 'unlock',
      label: (v) => v ? 'Fielded an unlockable unit' : 'No unlockable unit',
      // Data Dragon lists unlockable units at cost 7; regular shop units cost 1 to 5.
      value: (b) => b.units.some(([u]) => cost(u) > 5) ? 1 : 0,
    },
  ];
}

export type SignalTable = Map<string, Map<number, { n: number; avg: number }>>;

/** How every board with each signal value finished. */
export function signalTable(signals: Signal[], boards: Board[]): SignalTable {
  const table: SignalTable = new Map();
  for (const s of signals) {
    const acc = new Map<number, { n: number; sum: number }>();
    for (const b of boards) {
      const v = s.value(b);
      const cur = acc.get(v) ?? { n: 0, sum: 0 };
      cur.n += 1; cur.sum += b.placement;
      acc.set(v, cur);
    }
    table.set(s.id, new Map([...acc].map(([v, { n, sum }]) => [v, { n, avg: sum / n }])));
  }
  return table;
}
