import { describe as group, expect, it } from 'vitest';
import type { ExplorerData, ExportBoard, ExportUnit } from '../explorer/data';
import { boardsOf } from '../explorer/engine';
import { compsWith, describe, emblemsIn, emblemsOf } from './emblemComps';

const [SWORD, VEST, ROCK, JAZZ, BAND] = [0, 1, 2, 3, 4];
const [AD, AP, TANK, FILL] = [0, 1, 2, 3];
const names = ['Archer', 'Mage', 'Tank', 'Filler'];
/** `n` boards. Traits are [trait, champions, tier]. */
const some = (n: number, units: ExportUnit[], traits: [number, number, number][], place = 4): ExportBoard[] =>
  Array.from({ length: n }, (_, i) => [0, place + i % 2, 8, units, traits]);
const carry = (unit: number): ExportUnit => [unit, 2, [SWORD, SWORD, SWORD]];
const tank = (...items: number[]): ExportUnit => [TANK, 2, [VEST, ...items]];
const make = (...boards: ExportBoard[][]): ExplorerData => ({
  patch: 'test', generatedAt: 0, imageBase: '', tiers: ['gold'], matches: [[0, 0]], boards: boards.flat(),
  traits: ['Rock', 'Jazz', 'Hyperpop'].map((name) => ({ id: name, name })),
  units: names.map((name, i) => ({ id: name, name, cost: i + 1 })),
  items: [{ id: 'd', name: 'Deathblade', kind: 'other' }, { id: 'b', name: 'Bramble Vest', kind: 'other' }, { id: 'r', name: 'ROCK Emblem', kind: 'emblem' },
    { id: 'j', name: 'Jazz Emblem', kind: 'emblem' }, { id: 'h', name: 'DA_GlitterBomb19_Emblem', kind: 'other' }],
});
const fill: ExportUnit = [FILL, 1, []];
const rock2 = [0, 2, 1] as [number, number, number], rock4 = [0, 4, 2] as [number, number, number], jazz2 = [1, 2, 1] as [number, number, number];
/** Boards that show where the steps are. */
const steps = [...some(1, [fill, tank(), fill, fill], [rock2, jazz2]), ...some(1, [fill, tank(), fill, fill], [rock4])];

group('emblems', () => {
  it('finds each emblem’s trait, also for those that came with a file name', () => {
    expect(emblemsOf(make())).toEqual([{ item: BAND, trait: 2, name: 'Hyperpop Emblem' }, { item: JAZZ, trait: 1, name: 'Jazz Emblem' }, { item: ROCK, trait: 0, name: 'Rock Emblem' }]);
  });

  it('counts one only where its trait would have been lower without it', () => {
    const extra = [0, 3, 1] as [number, number, number];
    const data = make(steps, some(30, [carry(AD), tank(ROCK), fill, fill], [rock2]), some(30, [carry(AP), tank(ROCK), fill, fill], [extra]), some(30, [carry(AP), tank(ROCK), fill, fill], [jazz2]));
    const comps = compsWith(data, boardsOf(data), [ROCK]);
    expect(comps.map((c) => [c.lead, c.uses.length])).toEqual([[AD, 30]]);
    expect(comps[0].roles).toEqual([{ item: ROCK, trait: 0, n: 30, on: [TANK], step: 2, copies: 1 }]);
  });

  it('takes the stars of the wearer off a trait that adds up stars', () => {
    // Nine from four champions. Without the two stars it is seven, under the step of eight.
    const stars = [0, 9, 3] as [number, number, number];
    const data = make(some(1, [fill, fill, fill, fill], [[0, 8, 3]]), some(30, [carry(AD), tank(ROCK), fill, fill], [stars]));
    expect(compsWith(data, boardsOf(data), [ROCK])[0].uses).toHaveLength(30);
  });

  it('puts comps that use more of them at once first, and does not add up boards that never did', () => {
    const data = make(steps, some(25, [carry(AD), tank(ROCK, JAZZ), fill, fill], [rock2, jazz2]),
      some(60, [carry(AP), tank(ROCK), fill, fill], [rock2]), some(60, [carry(AP), tank(JAZZ), fill, fill], [jazz2]));
    const [first, second] = compsWith(data, boardsOf(data), [ROCK, JAZZ]);
    expect([first.lead, first.used, first.together.length]).toEqual([AD, 2, 25]);
    // It has a use for either, on different boards.
    expect([second.lead, second.used, second.roles.length]).toEqual([AP, 1, 2]);
  });

  it('counts a second copy only for comps that wore two', () => {
    const data = make(steps, some(30, [carry(AD), tank(ROCK), [FILL, 1, [ROCK]], fill], [rock4]), some(30, [carry(AP), tank(ROCK), fill, fill], [rock2]));
    expect(compsWith(data, boardsOf(data), [ROCK, ROCK]).map((c) => [c.lead, c.used])).toEqual([[AD, 2], [AP, 1]]);
  });

  it('leaves out a habit too rare for a popular comp', () => {
    const data = make(steps, some(25, [carry(AD), tank(ROCK), fill, fill], [rock2]), some(2000, [carry(AD), tank(), fill, fill], []));
    expect(compsWith(data, boardsOf(data), [ROCK])).toEqual([]);
  });

  it('judges a pair by the boards that wore both, not by those with either', () => {
    const data = make(steps, some(30, [carry(AD), tank(ROCK, JAZZ), fill, fill], [rock2, jazz2], 6), some(200, [carry(AD), tank(ROCK), fill, fill], [rock2], 1), some(200, [carry(AD), tank(JAZZ), fill, fill], [jazz2], 1), some(100, [carry(AD), tank(), fill, fill], [], 4));
    const boards = boardsOf(data);
    expect(describe(data, boards, compsWith(data, boards, [ROCK, JAZZ])[0])).toMatchObject({ gap: { diff: 2 }, verdict: 'worse' });
  });

  it('describes the team, and compares it with itself without the emblem', () => {
    const data = make(steps, some(60, [carry(AD), tank(ROCK), fill], [rock2], 2), some(60, [carry(AD), tank(), fill], [], 5), some(60, [carry(AP), tank(ROCK), fill], [rock2], 7));
    const boards = boardsOf(data);
    const told = describe(data, boards, compsWith(data, boards, [ROCK]).find((c) => c.lead === AD)!);
    expect(told).toMatchObject({ team: [AD, FILL, TANK], traits: [{ trait: 0, units: 2, share: 1 }], gap: { diff: -3 }, verdict: 'better' });
    expect(emblemsIn(data, boards, boards.slice(0, 40))).toMatchObject([{ item: ROCK, n: 38, on: [TANK], step: 2 }]);
  });
});
