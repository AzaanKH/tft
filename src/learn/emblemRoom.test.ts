import { describe, expect, it } from 'vitest';
import type { ExplorerData, ExportBoard, ExportUnit } from '../explorer/data';
import { boardsOf } from '../explorer/engine';
import { allThree, roomChart, roomFor, shortBy } from './emblemRoom';

const traits = [{ name: 'Rock', units: ['R1', 'R2', 'R3'], steps: [2, 4] }, { name: 'Jazz', units: ['J1', 'J2'], steps: [2, 3] }, { name: 'Pop', units: ['P1', 'P2', 'P3'], steps: [3] }];
const names = ['Archer', 'Mage', 'R1', 'R2', 'R3', 'J1', 'J2', 'P1', 'P2', 'P3'];
const id = (name: string) => names.indexOf(name);
const [ROCK, JAZZ, POP] = [1, 2, 3];
/** `n` boards of a carry and its team, with what someone wears and the traits that are active. */
const some = (n: number, lead: string, team: string[], worn: number[] = [], active: [number, number, number][] = [], place = 4): ExportBoard[] => Array.from({ length: n }, (_, i) =>
  [0, place + i % 2, 8, [[id(lead), 2, [0, 0]], ...team.map((t, k): ExportUnit => [id(t), 1, k ? [] : worn])], active]);
const make = (...boards: ExportBoard[][]): ExplorerData => ({
  patch: 'test', generatedAt: 0, imageBase: '', tiers: ['gold'], matches: [[0, 0]], boards: boards.flat(),
  traits: traits.map(({ name }) => ({ id: name, name })), units: names.map((name) => ({ id: name, name, cost: 1 })),
  items: [{ id: 'd', name: 'Deathblade', kind: 'other' }, ...traits.map(({ name }) => ({ id: name, name: `${name} Emblem`, kind: 'emblem' }))],
});
const room = (data: ExplorerData, held: number[], most?: number) => roomFor(data, boardsOf(data), traits, held, most);

describe('room for an emblem', () => {
  it('counts the champions missing before it finishes a step', () => {
    const rule = traits[0];
    expect([0, 1, 2, 3].map((n) => shortBy(rule, n))).toEqual([{ missing: 1, step: 2 }, { missing: 0, step: 2 }, { missing: 1, step: 4 }, { missing: 0, step: 4 }]);
    // Past the last step there is nothing left to raise.
    expect(shortBy(rule, 4)).toEqual({ missing: 4 });
    // The second copy has to raise something too: from two it takes both to reach four.
    expect(shortBy(rule, 2, 2)).toEqual({ missing: 0, step: 4 });
  });

  it('counts stars two at a time for a trait that adds them up', () => {
    const stars = { name: 'K/DA', units: [], steps: [3, 7], byStars: true };
    expect([0, 1, 2, 3, 5].map((n) => shortBy(stars, n).missing)).toEqual([1, 0, 0, 1, 0]);
  });

  // Emblems are listed by name: Jazz, Pop, Rock.
  it('puts the comp that is the fewest champions short first, and says who is missing', () => {
    const data = make(some(200, 'Archer', ['R1', 'J1', 'P1']), some(200, 'Mage', ['R1', 'R2']));
    const [first, second] = room(data, [ROCK, JAZZ, POP]);
    expect([first.lead, first.all, first.of]).toEqual([id('Archer'), 0, 200]);
    expect(first.parts.map((p) => [p.missing, p.step, p.add])).toEqual([[0, 2, []], [1, 3, [id('P2'), id('P3')]], [0, 2, []]]);
    expect(second.parts.map((p) => p.missing)).toEqual([1, 2, 1]);
  });

  it('reads natural counts, so an emblem already on the board does not take its own room', () => {
    const data = make(some(200, 'Archer', ['J1', 'R1'], [ROCK], [[0, 2, 1]]));
    expect(room(data, [ROCK, JAZZ])[0]).toMatchObject({ all: 200, parts: [{ missing: 0, on: [] }, { missing: 0, step: 2, on: [id('J1')] }] });
  });

  it('shows the team from the boards with the most room', () => {
    const data = make(some(300, 'Archer', ['R1', 'R2', 'R3']), some(50, 'Archer', ['R1', 'J1', 'P1', 'P2']));
    expect(room(data, [ROCK, JAZZ, POP])[0]).toMatchObject({ all: 50, of: 350, parts: [{ missing: 0 }, { missing: 0 }, { missing: 0 }] });
  });

  it('counts on the team it shows, even where most boards had fewer', () => {
    // Each Rock champion is on most boards, but no board has all three.
    const data = make(some(80, 'Archer', ['R1', 'R2']), some(80, 'Archer', ['R1', 'R3']), some(80, 'Archer', ['R2', 'R3']));
    const [found] = room(data, [ROCK]);
    expect(found.team).toHaveLength(4);
    expect(found).toMatchObject({ traits: [{ trait: 0, units: 2 }], parts: [{ missing: 0, step: 4 }] });
  });

  it('lists one team once, whoever carries it, and leaves out rare comps', () => {
    const team = ['R1', 'J1', 'P1', 'P2'];
    const data = make(some(200, 'Archer', [...team, 'Mage']), some(200, 'Mage', [...team, 'Archer']), some(50, 'R3', team));
    expect(room(data, [ROCK, JAZZ]).map((r) => [r.lead, r.also])).toEqual([[id('Archer'), [id('Mage')]]]);
  });
});

it('charts the emblems each comp has room for on most boards', () => {
  const data = make(some(150, 'Archer', ['R1', 'J1']), some(100, 'Archer', ['R1', 'P1', 'P2']), some(200, 'Mage', ['R1']));
  // Jazz fits 150 of 250 boards and Pop 100. The other comp has room for just one.
  expect(roomChart(data, boardsOf(data), traits).map((c) => [c.lead, c.emblems.map((e) => [e.emblem.item, e.share])])).toEqual([[id('Archer'), [[ROCK, 1], [JAZZ, .6]]]]);
});

it('compares getting use of three emblems with two, among boards that wore three', () => {
  const worn = [ROCK, JAZZ, POP], two: [number, number, number][] = [[0, 2, 1], [1, 2, 1]];
  const data = make(some(1, 'Archer', ['R1', 'R2'], [], [...two, [2, 3, 1]]), some(40, 'Archer', ['P1', 'R1', 'J1'], worn, [...two, [2, 3, 1]], 2), some(40, 'Archer', ['P1', 'R1', 'J1'], worn, two, 5));
  expect(allThree(data, boardsOf(data))).toMatchObject({ n: 40, diff: -3 });
});
