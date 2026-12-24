import { describe, expect, it } from 'vitest';
import { cutsOf, NOBODY, unmask, whoFits, type Lineup, type Placed } from './fought';

const unit = (stars: number, ...rounds: number[]): Placed => ({ rounds: rounds.map((r) => [r, 3]), held: rounds.map(() => ({ stars, items: [] })) });
const list = (round: number, ...units: (string | [string, number])[]): Lineup => ({ round, count: units.length, units: units.map((u) => (typeof u === 'string' ? { name: u } : { name: u[0], stars: u[1] })) });
const names = (can: ReturnType<typeof whoFits>) => can.map((c) => c && [...c].sort());

describe('whoFits', () => {
  it('tells units apart by the rounds they were there and by their stars', () => {
    const lists = [list(0, ['Annie', 1], ['Sett', 2]), list(1, ['Annie', 1], ['Jinx', 1]), list(2, ['Jinx', 1], ['Vi', 1])];
    expect(names(whoFits([unit(1, 0, 1), unit(2, 0), unit(1, 1, 2), unit(1, 2)], lists))).toEqual([['Annie'], ['Sett'], ['Jinx'], ['Vi']]);
  });

  it('leaves two who were always there together open, until one of them is known', () => {
    const units = [unit(1, 0, 1), unit(1, 0, 1)];
    const lists = [list(0, 'Annie', 'Vi'), list(1, 'Annie', 'Vi')];
    expect(names(whoFits(units, lists))).toEqual([['Annie', 'Vi'], ['Annie', 'Vi']]);
    expect(names(whoFits(units, lists, [{ name: 'Vi' }]))).toEqual([['Vi'], ['Annie']]);
    expect(names(whoFits(units, lists, [{ never: new Set(['Vi']) }]))).toEqual([['Annie'], ['Vi']]);
  });

  it('lets a unit be nobody it knows when the list shows fewer than there were', () => {
    const lists = [{ ...list(0, ['Annie', 1], ['Sett', 2]), count: 3 }];
    // The one that is missing can be a second Sett too. The one with two stars has to be the first.
    expect(names(whoFits([unit(1, 0), unit(1, 0), unit(2, 0)], lists))).toEqual([[NOBODY, 'Annie', 'Sett'], [NOBODY, 'Annie', 'Sett'], ['Sett']]);
  });

  it('says nothing about a board that does not add up, and nothing follows from it', () => {
    // The second one cannot have been followed right: nobody has two stars in both.
    const lists = [list(0, ['Annie', 1], ['Sett', 2]), list(1, ['Annie', 1], ['Vi', 2])];
    expect(names(whoFits([unit(1, 0, 1), unit(2, 0, 1)], lists))).toEqual([undefined, undefined]);
  });

  it('leaves out a list with more units than were seen on the board', () => {
    expect(names(whoFits([unit(1, 0)], [{ ...list(0, 'Annie', 'Vi'), count: 1 }]))).toEqual([['', 'Annie', 'Vi']]);
  });
});

describe('cutsOf', () => {
  it('cuts where a unit looks too different, loses stars, or is in no list with those before', () => {
    const lists = [list(0, 'Annie', 'Vi'), list(1, 'Annie', 'Jinx'), list(2, 'Vi', 'Jinx')];
    expect(cutsOf(unit(1, 0, 1, 2), [], [0, 0.8, 0.5], 0.75)).toEqual([1]);
    expect(cutsOf({ rounds: [[0, 1], [1, 1]], held: [{ stars: 2, items: [] }, { stars: 1, items: [] }] }, [])).toEqual([1]);
    expect(cutsOf(unit(1, 0, 1, 2), lists)).toEqual([2]);
    // A star that was not read is no reason, and neither is a list that is not complete.
    expect(cutsOf({ rounds: [[0, 1], [1, 1]], held: [{ stars: 2, items: [] }, { items: [] }] }, [])).toEqual([]);
    expect(cutsOf(unit(1, 0, 1, 2), [lists[0], lists[1], { ...lists[2], count: 3 }])).toEqual([]);
  });
});

describe('unmask', () => {
  const final = (count: number, ...units: string[]): Lineup => ({ round: 9, count, final: true, units: units.map((name) => ({ name, stars: 1, items: [] })) });
  it('finds out from Riot who is behind an unknown picture', () => {
    const all = unmask([list(0, 'Seraphine', 'Jax'), list(1, '#1', 'Jax'), final(2, 'Jax', 'Seraphine')]);
    expect(all[1].units.map((u) => u.name)).toEqual(['Seraphine', 'Jax']);
  });
  it('leaves Riot’s board out when it can be one of several, and keeps it when a summoned unit is missing there', () => {
    expect(unmask([list(1, '#1', 'Jax'), final(3, 'Jax', 'Vi', 'Seraphine')])).toEqual([list(1, '#1', 'Jax')]);
    const summoned = [list(1, '#1', 'Jax'), final(3, 'Jax', 'Vi')];
    expect(unmask(summoned)).toEqual(summoned);
  });
});
