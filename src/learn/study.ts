import type { ExplorerData } from '../explorer/data';
import { buildRows, holdersOf, itemRows, lobbies, summarize, type Board } from '../explorer/engine';

/** Board counts throughout. A duplicate copy must never count as a second board. */
export function indexBoards(boards: Board[]) {
  const byUnit = new Map<number, Board[]>();
  const byLevel = new Map<number, Board[]>();
  function add(index: Map<number, Board[]>, key: number, board: Board) {
    const group = index.get(key);
    if (group) group.push(board);
    else index.set(key, [board]);
  }
  for (const b of boards) {
    if (b.level > 0) add(byLevel, b.level, b);
    for (const u of new Set(b.units.map(([u]) => u))) add(byUnit, u, b);
  }
  return { boards, byUnit, byLevel };
}

export type Study = ReturnType<typeof indexBoards>;

export function partners(boards: Board[], core: number[]) {
  // Learn asks this hundreds of times over tens of thousands of boards, so it makes nothing per board.
  const found = new Map<number, { unit: number; n: number; last: number }>();
  boards.forEach(({ units }, i) => {
    for (const held of units) {
      const unit = held[0];
      const row = found.get(unit);
      if (!row) found.set(unit, { unit, n: 1, last: i });
      else if (row.last !== i) { row.n++; row.last = i; }
    }
  });
  return [...found.values()].filter(row => !core.includes(row.unit)).map(({ unit, n }) => ({ unit, n })).sort((a, b) => b.n - a.n);
}

export function coreStudy(study: Study, core: number[]) {
  const matches = core.slice(1).reduce((group, id) => holdersOf(group, id), study.byUnit.get(core[0]) ?? []);
  return { summary: summarize(matches), teammates: partners(matches, core) };
}

export function unitStudy(study: Study, unit: number) {
  const holders = study.byUnit.get(unit) ?? [];
  const full = holdersOf(holders, unit, true);
  const byCount = (a: { n: number }, b: { n: number }) => b.n - a.n;
  return {
    holders: summarize(holders), full: summarize(full),
    items: itemRows(full, unit, true).sort(byCount),
    builds: buildRows(full, unit).sort(byCount),
  };
}

/** The same boards with `unit` narrowed to those that also field every unit in `comp`. Level baselines stay those of all boards. */
export function inComp(study: Study, unit: number, comp: number[]): Study {
  const boards = comp.reduce((group, id) => holdersOf(group, id), study.byUnit.get(unit) ?? []);
  return { ...study, byUnit: new Map([[unit, boards]]) };
}

/** Three-item holders of `unit`, split by whether one copy holds all of `items` at once. An item listed twice has to be held twice. */
export function itemStudy(boards: Board[], unit: number, items: number[]) {
  const full = holdersOf(boards, unit, true);
  const count = (list: number[], item: number) => list.filter((i) => i === item).length;
  const holds = (b: Board) => b.units.some(([u, , held]) => u === unit && held.length === 3 && items.every((i) => count(held, i) >= count(items, i)));
  return { withItems: summarize(full.filter(holds)), without: summarize(full.filter((b) => !holds(b))) };
}

export function levelSamples(study: Study, unit: number) {
  const holders = study.byUnit.get(unit) ?? [];
  return [...study.byLevel].map(([level, group]) => ({
    level, overall: summarize(group), withUnit: summarize(holders.filter(b => b.level === level)),
  })).sort((a, b) => a.level - b.level);
}

export function shuffled<T>(values: T[]): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function duelDeck(boards: Board[]) {
  const pairs: Board[][] = [];
  for (const lobby of lobbies(boards)) {
    const usable = lobby.filter(b => b.level > 0 && b.units.length >= 5 && b.units.length <= 10);
    const options = usable.flatMap(a => usable.filter(b =>
      a.level === b.level && b.placement - a.placement >= 2).map(b => [a, b]));
    if (options.length) pairs.push(shuffled(options[Math.floor(Math.random() * options.length)]));
  }
  return shuffled(pairs);
}

export function teammateDeck(data: ExplorerData, study: Study) {
  const questions = [];
  const used = new Set<string>();
  for (const [anchor, boards] of study.byUnit) {
    if (boards.length < 60) continue;
    const mate = partners(boards, [anchor]).find(p => p.n >= 60 && data.units[p.unit].name !== data.units[anchor].name);
    if (!mate) continue;
    const core = [anchor, mate.unit];
    const key = [...core].sort().join(',');
    if (used.has(key)) continue;
    used.add(key);
    const { summary, teammates } = coreStudy(study, core);
    const [winner, ...rest] = teammates;
    if (!winner || winner.n < summary.n * 0.25) continue;
    // Keep the other choices plausible, with a visible gap and no ambiguous names.
    const names = new Set([...core, winner.unit].map(u => data.units[u].name));
    const decoys = rest.filter(p => {
      const name = data.units[p.unit].name;
      if (p.n < 5 || winner.n - p.n < summary.n * 0.1 || names.has(name)) return false;
      names.add(name);
      return true;
    }).slice(0, 7);
    if (decoys.length < 2) continue;
    const choices = shuffled([winner, ...shuffled(decoys).slice(0, 2)]);
    const baseRate = study.byUnit.get(winner.unit)!.length / study.boards.length;
    questions.push({ core, n: summary.n, choices, winner, baseRate });
  }
  return shuffled(questions);
}

export const buildKey = (items: number[]) => [...items].sort((a, b) => a - b).join(',');
export const buildItems = (key: string) => key.split(',').map(Number);

export function itemDeck(data: ExplorerData, study: Study) {
  const questions = [];
  const eligible = (id: number) => {
    const item = data.items[id];
    return item?.kind === 'other' && !/component|emblem|uniqueitem/i.test(item.id);
  };
  for (const [unit, boards] of study.byUnit) {
    if (boards.length < 60) continue;
    const { full, builds, items } = unitStudy(study, unit);
    if (full.n < 60) continue;
    const target = builds.find(row => {
      const ids = buildItems(row.key);
      return row.n >= 10 && new Set(ids).size === 3 && ids.every(eligible);
    });
    if (!target) continue;
    const ids = buildItems(target.key);
    const extras = items.map(r => Number(r.key)).filter(i => eligible(i) && !ids.includes(i)).slice(0, 7);
    if (extras.length < 3) continue;
    const choices = shuffled([...ids, ...shuffled(extras).slice(0, 3)]);
    const possible = builds.filter(row => {
      const combo = buildItems(row.key);
      return new Set(combo).size === 3 && combo.every(id => choices.includes(id));
    });
    if (possible[1]?.n === target.n) continue;
    const common = items.find(row => ids.includes(Number(row.key)))!;
    questions.push({ unit, n: full.n, choices, target, possible, common });
  }
  return shuffled(questions);
}
