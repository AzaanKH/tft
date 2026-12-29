import { describe, expect, it } from 'vitest';
import type { ExplorerData, ExportBoard } from '../explorer/data';
import { boardsOf } from '../explorer/engine';
import { augmentPicks } from './augmentPicks';
import { addTo, isReady, leads, moveIn, paths, readyComp, removeFrom } from './comps';
import { close, fits, planFor, specialsFor } from './compPlan';
import { destination, type Path } from './openings';

const names = ['Lead', 'Tank', 'Mage', 'Extra', 'Other'];
/** `n` boards with these champions. Lead and Tank hold three items. */
const some = (n: number, units: number[]): ExportBoard[] => Array.from({ length: n }, (_, i) =>
  [0, i % 8 + 1, 8, units.map((u) => [u, 2, u === 0 ? [0, 1, 2] : u === 1 ? [3, 3, 4] : []]), [[0, units.length, 1]]]);
const make = (boards: ExportBoard[]): ExplorerData => ({
  patch: 'test', generatedAt: 0, imageBase: '', tiers: ['gold'], matches: [[0, 0]], boards,
  traits: [{ id: 'rock', name: 'Rock' }], units: names.map((name, i) => ({ id: name, name, cost: i + 1 })),
  items: ['Sword', 'Bow', 'Staff', 'Vest', 'Cloak'].map((name) => ({ id: name, name, kind: 'other' })),
});

describe('a comp’s boards', () => {
  const boards = boardsOf(make([...some(20, [0, 1, 2]), ...some(50, [0, 1]), ...some(300, [1, 2, 4])]));
  it('keeps as many champions as leaves enough boards, and always the lead', () => {
    expect(close(boards, [0, 1, 2], 0, [20])).toMatchObject({ shared: 3, boards: { length: 20 } });
    expect(close(boards, [0, 1, 2], 0, [60])).toMatchObject({ shared: 2, boards: { length: 70 } });
    // Three hundred boards share two champions, but none of them is this comp.
    expect(close(boards, [0, 1, 2], 0, [100])).toBeUndefined();
    expect(close(boards, [0, 1, 2], 0, [100, 20])).toMatchObject({ shared: 3 });
  });
});

describe('the plan', () => {
  const data = make([...some(60, [0, 1, 3]), ...some(60, [0, 1])]);
  const plan = planFor(data, boardsOf(data), ['Lead', 'Tank'], 'Lead', [100], 50)!;
  it('says who holds what, and what is often added', () => {
    expect(plan).toMatchObject({ n: 120, shared: 2, of: 2 });
    expect(plan.holders.map((h) => [h.unit, h.build, h.anywhere])).toEqual([[0, [0, 1, 2], false], [1, [3, 3, 4], false]]);
    expect(plan.partners).toEqual([{ unit: 3, share: .5 }]);
  });
  it('counts every board with a champion when too few of the comp’s have it full', () => {
    expect(planFor(data, boardsOf(data), ['Lead', 'Tank'], 'Lead', [100], 500)!.holders.every((h) => h.anywhere)).toBe(true);
  });
  it('has nothing to say about a comp nobody plays, or one without a known lead', () => {
    expect(planFor(data, boardsOf(data), ['Mage'], 'Mage')).toBeUndefined();
    expect(planFor(data, boardsOf(data), ['Lead'], 'Nobody')).toBeUndefined();
  });
  it('lists radiants and artifacts for whoever holds items, from every board with them', () => {
    const rare = make([...some(60, [0, 1]), ...some(12, [0, 2]), ...some(3, [0, 3])]);
    rare.items.push({ id: 'r', name: 'Radiant Bow', kind: 'radiant' }, { id: 'a', name: 'Dawncore', kind: 'artifact' });
    rare.boards.slice(60, 72).forEach((b) => { b[3] = [[0, 2, [0, 1, 5]]]; });
    rare.boards.slice(72).forEach((b) => { b[3] = [[0, 2, [0, 1, 6]]]; });
    const { holders } = planFor(rare, boardsOf(rare), ['Lead', 'Tank'], 'Lead', [50], 50)!;
    // Three boards with an artifact are no habit.
    expect(specialsFor(rare, boardsOf(rare), holders)).toMatchObject([{ unit: 0, radiant: [{ item: 5, n: 12 }], artifact: [] }]);
  });
  it('finds augments by what they hand out', () => {
    const give = (name: string, ...gifts: string[]) => ({ id: name, name, text: '', gifts: gifts.map((g) => ({ what: 'item' as const, name: g, count: 1 })) });
    const list = [give('Bow Gift', 'Bow'), give('Bow Gift+', 'Bow'), give('Rock Crown', 'Rock Emblem', 'Sword'), give('Jazz Crown', 'Jazz Emblem'), give('Gold')];
    // A trait two champions make is no reason to take its emblem.
    expect(fits(data, plan, list).map((f) => [f.augment.name, f.why])).toEqual([['Bow Gift', 'Bow for Lead'], ['Rock Crown', 'Sword for Lead']]);
    const leaning = { ...plan, traits: [{ trait: 0, units: 3, share: 1 }] };
    expect(fits(data, leaning, list).map((f) => f.why)).toEqual(['Rock Emblem, Sword for Lead', 'Bow for Lead']);
  });
});

describe('ready comps', () => {
  it('each field the champion they are built around', () => {
    for (const path of paths) expect(destination(path).board.map((p) => p.name)).toContain(leads[path]);
  });
  it('name augments by the game’s ids, once each', () => {
    for (const [path, { picks }] of Object.entries(augmentPicks)) {
      expect(paths).toContain(path as Path);
      expect(picks.length).toBeGreaterThan(5);
      expect(picks.every((id) => /^DA_\w+$/.test(id)) && new Set(picks).size === picks.length).toBe(true);
    }
  });
  it('can be changed without losing track of who stands where', () => {
    const start = readyComp('kayle');
    const [a, b] = start.board;
    const swapped = moveIn(start, a.name, b.hex);
    expect(swapped.board.slice(0, 2)).toEqual([{ name: a.name, hex: b.hex }, { name: b.name, hex: a.hex }]);
    expect(isReady(swapped)).toBe(true);
    const added = addTo(start, 'Zeri');
    expect(isReady(added)).toBe(false);
    expect(new Set(added.board.map((p) => p.hex)).size).toBe(added.board.length);
    expect(addTo(added, 'Zeri')).toBe(added);
    expect(removeFrom(start, 'Kayle').lead).toBe(a.name);
    expect(addTo({ board: [] }, 'Zeri').lead).toBe('Zeri');
  });
});
