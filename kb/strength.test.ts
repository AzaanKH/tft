import { beforeAll, describe, expect, it } from 'vitest';
import type { ExplorerData, ExportBoard, ExportUnit } from '../src/explorer/data';
import { checksFor, reasons, score, sure, traitCounts, winChance, type Fighter, type StrengthModel } from '../src/learn/strength';
import { learnStrength, learnTraits } from './strength';

/** Games where the answer is known: Ace wins, Dud loses, everyone else is filler. Fixed seed, so every run is the same. */
function games(): ExplorerData {
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const names = ['Ace', 'Dud', 'Kit', 'Lou', 'Max', 'Ned', 'Oz', 'Pip', 'Quin', 'Ray', 'Drifter', 'Sid'];
  // Band: Kit, Lou, Max and the emblem. Crew counts star levels: Ned, Oz. The Drifter is in the Band most games, not all.
  const band = [2, 3, 4], crew = [5, 6];
  const boards = Array.from({ length: 260 }, (_, match) => match).flatMap(match => Array.from({ length: 8 }, (_, k): ExportBoard => {
    const pool = [2, 3, 4, 5, 6, 7, 8, 9, 11].sort(() => random() - .5).slice(0, 7);
    if (random() < .08) pool[6] = 10;
    if (k < 4) {
      if (random() < (k < 2 ? .8 : .2)) pool[0] = 0;
      if (random() < (k < 2 ? .2 : .8)) pool[1] = 1;
    }
    const units = pool.map((u): ExportUnit => [u, random() < .5 ? 2 : 1, random() < .3 ? [random() < .5 ? 0 : 1] : []]);
    const inBand = units.filter(([u, , items]) => band.includes(u) || items.includes(1)).length
      + units.filter(([u, , items]) => band.includes(u) && items.includes(1)).length + (random() < .85 && pool.includes(10) ? 1 : 0);
    const inCrew = units.filter(([u]) => crew.includes(u)).reduce((n, [, stars]) => n + stars, 0);
    return [match, k + 1, 8, units, [...(inBand >= 2 ? [[0, inBand, inBand >= 3 ? 2 : 1] as [number, number, number]] : []), ...(inCrew ? [[1, inCrew, 1] as [number, number, number]] : [])]];
  }));
  return {
    patch: 'test', generatedAt: 0, imageBase: '', tiers: [], matches: [], boards,
    units: names.map(name => ({ id: name, name, cost: 1 })),
    items: [{ id: 'Sword', name: 'Sword', kind: 'other' }, { id: 'Band_Emblem', name: 'Band Emblem', kind: 'emblem' }],
    traits: [{ id: 'Band', name: 'Band' }, { id: 'Crew', name: 'Crew' }],
  };
}
const data = games();
const board = (...units: string[]): Fighter[] => units.map(unit => ({ unit, cost: 1, stars: 1, items: [] }));
const filler = ['Pip', 'Quin', 'Ray', 'Sid', 'Kit', 'Ned'];

describe('learnTraits', () => {
  const [bandRule, crewRule] = learnTraits(data);
  it('finds who has a trait, its emblem and its steps from active counts alone', () => {
    expect(bandRule).toEqual({ name: 'Band', units: ['Kit', 'Lou', 'Max'], emblem: 'Band Emblem', steps: [2, 3] });
  });
  it('spots a trait that counts star levels', () => {
    expect(crewRule).toMatchObject({ name: 'Crew', units: ['Ned', 'Oz'], byStars: true });
    const oz = { ...board('Oz')[0], stars: 3 };
    expect(traitCounts([oz], [crewRule])[0].count).toBe(3);
  });
  it('leaves out a champion who is not always in it', () => expect(bandRule.units).not.toContain('Drifter'));
});

describe('learnStrength', () => {
  let model: StrengthModel;
  beforeAll(() => { model = learnStrength(data, 2, 5); });

  it('learns which unit wins and which one loses', () => {
    expect(winChance(board('Ace', ...filler), board('Dud', ...filler), model)).toBeGreaterThan(.85);
  });
  it('is even on equal boards, and the two sides add up to one', () => {
    const [a, b] = [board('Ace', ...filler), board('Oz', ...filler)];
    expect(winChance(a, a, model)).toBe(.5);
    expect(winChance(a, b, model) + winChance(b, a, model)).toBeCloseTo(1);
  });
  it('is scored on games it did not learn from', () => {
    const pairs = model.checks.reduce((n, c) => n + c.pairs, 0);
    expect(pairs).toBe(260 * 6);
    for (const c of model.checks.filter(c => c.pairs > 150)) expect(Math.abs(c.said - c.was)).toBeLessThan(.12);
    // Games are random within the top two, so nothing can call 1st against 2nd.
    expect(model.close).toBeLessThan(sure);
  });
  it('keeps score apart for boards it did not learn from', () => {
    const { both, one } = model.lower!;
    const pairs = (list: typeof both) => list.reduce((n, c) => n + c.pairs, 0);
    expect([pairs(both), pairs(one)]).toEqual([260 * 6, 260 * 16]);
    expect([checksFor(model, [1, 2]), checksFor(model, [undefined, 3]), checksFor(model, [6, 5]), checksFor(model, [6, 1])]).toEqual([model.checks, model.checks, both, one]);
  });
  it('never lets a star, an item or an emblem make a board weaker', () => {
    const base = board('Ace', ...filler), start = score(base, model);
    base.forEach((f, i) => {
      for (const better of [{ ...f, stars: 2 }, { ...f, items: ['Sword'] }, { ...f, items: ['Band Emblem'] }])
        expect(score(base.map((x, k) => k === i ? better : x), model)).toBeGreaterThanOrEqual(start);
    });
  });
  it('gives reasons that add up to the whole gap, without what both boards share', () => {
    const a = board('Ace', ...filler).map((f, i) => i < 2 ? { ...f, items: ['Sword'], stars: 2 } : f);
    const b = [...board('Dud', ...filler), ...board('Lou')];
    const list = reasons(a, b, model);
    const gap = list.reduce((n, r) => n + (r.side ? -r.value : r.value), 0);
    expect(gap).toBeCloseTo((score(a, model) - score(b, model)) * model.scale);
    expect(list.filter(r => r.kind === 'unit').map(r => [a, b][r.side][+r.name].unit).sort()).toEqual(['Ace', 'Dud', 'Lou', 'Pip', 'Pip']);
    expect(list.map(r => r.kind)).toEqual(expect.arrayContaining(['size', 'items', 'trait']));
  });
  it('needs enough games', () => expect(() => learnStrength({ ...data, boards: data.boards.slice(0, 80) })).toThrow('200'));
});
