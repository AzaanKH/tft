import { describe, expect, it } from 'vitest';
import { itemChoices, usualBuilds, verdictOf, waiting } from './choices';
import type { ExplorerData, ExportBoard } from './data';
import { boardsOf } from './engine';

// Items: 0 Sword, 1 Bow, 2 Staff, 3 Crown, 4 Thief's Gloves, 5 a component, 6 an artifact.
const data = (boards: ExportBoard[]): ExplorerData => ({
  patch: 'test', generatedAt: 0, imageBase: '', tiers: ['gold'], matches: [[0, 0]], traits: [],
  units: [{ id: 'a', name: 'Ann', cost: 1 }, { id: 'b', name: 'Bob', cost: 1 }],
  items: ['Sword', 'Bow', 'Staff', 'Crown', "Thief's Gloves", 'Rod', 'Relic']
    .map((name, i) => ({ name, id: i === 5 ? 'TFT_Item_Component_Rod' : name, kind: i === 6 ? 'artifact' : 'other' })), boards,
});
/** `n` boards, half a place better and half a place worse than `place`. */
const some = (n: number, place: number, level: number, items: number[], star = 2, unit = 0): ExportBoard[] =>
  Array.from({ length: n }, (_, i) => [0, place + (i % 2 ? .5 : -.5), level, [[unit, star, items]], []]);
const choices = (boards: ExportBoard[], held?: number[]) => { const d = data(boards); return itemChoices(d, boardsOf(d), 0, held); };

describe('item choices', () => {
  it('does not credit an item for the level its boards reached', () => {
    // Crown is on the level 9 boards, which finish better whatever Ann holds. At the same level it makes no difference.
    const { items } = choices([...some(80, 2, 9, [0, 1, 3]), ...some(20, 2, 9, [0, 1, 2]), ...some(20, 6, 8, [0, 1, 3]), ...some(80, 6, 8, [0, 1, 2])]);
    const crown = items.find((c) => c.item === 3)!;
    expect(crown.avg).toBeCloseTo(2.8);
    expect(crown.gap.diff).toBeCloseTo(0);
    expect(crown.verdict).toBe('same');
  });

  it('finds a real difference at the same level and star', () => {
    const { items } = choices([...some(100, 3, 8, [0, 1, 3]), ...some(100, 4, 8, [0, 1, 2])]);
    expect(items.find((c) => c.item === 3)).toMatchObject({ n: 100, share: .5, verdict: 'better' });
    expect(items.find((c) => c.item === 3)!.gap.diff).toBeCloseTo(-1);
    expect(items.find((c) => c.item === 2)!.verdict).toBe('worse');
    // Everyone holds Sword, so there is nothing to compare it with.
    expect(items.find((c) => c.item === 0)!.verdict).toBe('unsure');
  });

  it('answers for what goes beside the items already on, and counts a second copy of one', () => {
    const boards = [...some(40, 4, 8, [0, 0, 1]), ...some(60, 4, 8, [0, 1, 2]), ...some(50, 4, 8, [1, 2, 3])];
    expect(choices(boards, [0]).all.n).toBe(100);
    expect(choices(boards, [0]).items.map((c) => [c.item, c.n])).toEqual([[1, 100], [2, 60], [0, 40]]);
    expect(choices(boards, [0, 0]).items.map((c) => c.item)).toEqual([1]);
  });

  it('takes Thief’s Gloves as the whole build, and leaves out unfinished items', () => {
    const { all, items } = choices([...some(30, 4, 8, [4, 0, 1]), ...some(30, 4, 8, [0, 1, 2]), ...some(30, 4, 8, [0, 1, 5]), ...some(30, 4, 8, [0, 1])]);
    expect(all.n).toBe(60);
    expect(items.find((c) => c.item === 4)!.n).toBe(30);
    expect(items.find((c) => c.item === 0)!.n).toBe(30);
  });

  it('says nothing about a handful of boards', () => {
    expect(verdictOf({ diff: -3, ci: .1 }, 5)).toBe('unsure');
    expect(verdictOf({ diff: -3, ci: Infinity }, 500)).toBe('unsure');
    // Outside a 95% margin, but not a 99% one.
    expect(verdictOf({ diff: -.22, ci: .2 }, 500)).toBe('same');
    expect(verdictOf({ diff: -.3, ci: .2 }, 500)).toBe('better');
  });
});

describe('the usual build', () => {
  it('is put together item by item, from items anyone can build', () => {
    // The most common whole build is Gloves, but nearly everyone goes for Sword.
    const d = data([...some(30, 4, 8, [4, 1, 2]), ...some(25, 4, 8, [0, 1, 2]), ...some(25, 4, 8, [0, 1, 3]), ...some(20, 4, 8, [0, 1, 6]), ...some(20, 4, 8, [0, 0, 2])]);
    expect(usualBuilds(d, boardsOf(d), 1)).toEqual([{ unit: 0, items: [0, 1, 2], n: 120 }]);
    expect(usualBuilds(d, boardsOf(d), 121)).toEqual([]);
  });

  it('prices another last item and an empty slot, unit by unit', () => {
    const d = data([
      ...some(50, 3, 8, [0, 1, 2]), ...some(50, 3.25, 8, [0, 1, 3]), ...some(50, 4.25, 8, [0, 1]),
      // Bob's boards finish far worse, which is not about the items.
      ...some(50, 6, 8, [0, 1, 2], 2, 1), ...some(10, 6.25, 8, [0, 1, 3], 2, 1),
      // Two items off the build is another build, not a build in progress.
      ...some(50, 8, 8, [0, 3, 6]),
    ]);
    const { other, empty } = waiting(d, boardsOf(d), [{ unit: 0, items: [0, 1, 2] }, { unit: 1, items: [0, 1, 2] }]);
    expect(other.n).toBe(60);
    expect(other.diff).toBeCloseTo(.25);
    expect(empty.n).toBe(50);
    expect(empty.diff).toBeCloseTo(1);
  });
});
