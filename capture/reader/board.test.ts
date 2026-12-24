import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { boardOf, FIELD, findBars, findBoards, hexAt, readField, type Look } from './board';
import { buildTimeline } from './timeline';

const empty = () => ({ data: new Uint8Array(FIELD.w * FIELD.h), width: FIELD.w, height: FIELD.h });
/** Draws bars at screen positions. */
function field(...bars: { x: number; y: number; w?: number; h?: number }[]) {
  const image = empty();
  for (const { x, y, w = 84, h = 6 } of bars) {
    for (let row = 0; row < h; row += 1) {
      // Bars have thin dark lines in them.
      for (let i = 0; i < w; i += 1) if (i % 17 !== 16) image.data[(y - FIELD.y + row) * FIELD.w + x - FIELD.x - Math.floor(w / 2) + i] = 170;
    }
  }
  return image;
}

describe('readField', () => {
  const frames = gunzipSync(readFileSync(new URL('./fixtures/field-1440p.gray.gz', import.meta.url)));
  const size = FIELD.w * FIELD.h;
  it.each([
    ['nine units on a bright green arena', [2, 3, 4, 5, 8, 21, 23, 25, 27]],
    ['ten units, wings and all', [0, 1, 2, 3, 4, 5, 20, 23, 25, 27]],
    ['only the units nobody has hit yet in a fight', [22, 23, 25]],
  ])('sees %s', (_, hexes) => {
    const i = [9, 10, 3].indexOf(hexes.length);
    expect(readField(findBars({ ...empty(), data: frames.subarray(i * size, (i + 1) * size) }))).toEqual(hexes);
  });

  it('takes only full bars', () => {
    expect(findBars(field({ x: 1206, y: 470 }, { x: 1046, y: 470, w: 60 }, { x: 885, y: 470, w: 120 }, { x: 1365, y: 470, h: 2 }))).toHaveLength(1);
    expect(readField(findBars(empty()))).toEqual([]);
  });

  it('leaves out a frame with a unit between hexes', () => {
    expect(readField(findBars(field({ x: 1206, y: 470 }, { x: 1046, y: 470 })))).toEqual([2, 3]);
    expect(readField(findBars(field({ x: 1206, y: 470 }, { x: 1090, y: 390 })))).toBeUndefined();
  });
});

describe('hexAt', () => {
  it('tells the rows apart for short and tall units', () => {
    expect([[722, 510], [722, 380], [794, 600], [794, 540], [687, 670], [687, 600], [754, 820], [754, 700], [1816, 760]].map(([x, y]) => hexAt({ x, y })))
      .toEqual([0, 0, 7, 7, 14, 14, 21, 21, 27]);
  });
});

/** Seconds that show the same. */
const hold = (seconds: number, hexes: number[] | undefined, level?: number): Look[] => Array.from({ length: seconds }, () => ({ hexes, level }));

describe('boardOf', () => {
  it('takes the last board before the fight, not the one the round began with', () => {
    expect(boardOf([...hold(10, [1, 2, 3], 3), ...hold(3, undefined, 3), ...hold(4, [1, 2, 9], 3), ...hold(5, undefined, 3), ...hold(9, [1], 3)]))
      .toEqual({ hexes: [1, 2, 9], at: 16 });
  });
  it('is not misled by a unit that is covered just before the fight', () => {
    expect(boardOf([...hold(10, [1, 2, 3, 4], 3), ...hold(4, [1, 2, 3], 3)])?.hexes).toEqual([1, 2, 3, 4]);
  });
  it('says nothing about a board that is short, was seen for a moment, or came before a level', () => {
    expect(boardOf(hold(30, [1, 2], 3))).toBeUndefined();
    expect(boardOf([...hold(3, undefined, 2), ...hold(1, [1, 2], 2), ...hold(3, undefined, 2)])).toBeUndefined();
    expect(boardOf([...hold(12, [1, 2], 2), ...hold(12, [1, 5], 3)])).toBeUndefined();
    expect(boardOf(hold(9, [1, 2]))).toBeUndefined();
    // After the fight, leveling changes nothing.
    expect(boardOf([...hold(12, [1, 2], 2), ...hold(30, undefined, 2), ...hold(3, [1], 3)])?.hexes).toEqual([1, 2]);
  });
});

describe('findBoards', () => {
  const game = (counts: number[], stages: string[]) => findBoards(stages.map((stage, i) => ({ stage, start: i * 20, end: i * 20 + 20 })),
    counts.flatMap((n) => hold(20, Array.from({ length: n }, (_, hex) => hex), 8))).map((b) => b?.hexes.length);
  const stages = ['4-1', '4-2', '4-3', '4-5', '4-6'];
  it('leaves out a round with fewer extra units than the rounds around it', () => {
    expect(game([8, 9, 8, 8, 9], stages)).toEqual([8, 9, undefined, undefined, 9]);
    expect(game([8, 8, 9, 9, 8], stages)).toEqual([8, 8, 9, 9, undefined]);
    // A board that got smaller, and stayed so.
    expect(game([9, 9, 8, 8, 8], stages)).toEqual([9, 9, 8, 8, 8]);
  });
  it('has no board for a carousel, and says when a board can be seen', () => {
    const boards = findBoards([{ stage: '1-4', start: 0, end: 10 }, { stage: '2-4', start: 10, end: 20 }, { stage: '2-5', start: 20, end: 60 }], hold(60, [3], 1));
    expect(boards).toEqual([{ hexes: [3], at: 9 }, undefined, { hexes: [3], at: 59 }]);
  });
  it('takes no board that was last seen before a fight could start', () => {
    const looks = [...hold(12, [3, 4], 2), ...hold(30, [3], 2)];
    expect(findBoards([{ stage: '2-7', start: 0, end: 42 }], looks)).toEqual([undefined]);
    expect(findBoards([{ stage: '1-3', start: 0, end: 42 }], looks)).toEqual([{ hexes: [3, 4], at: 11 }]);
  });
});

it('puts boards on the timeline, by the last level that was on the screen', () => {
  const seconds = [{ stage: '2-1', level: 2 }, ...Array.from({ length: 30 }, () => ({ stage: '2-1', field: [4, 24] }))];
  expect(buildTimeline(seconds).rounds[0].board).toEqual({ hexes: [4, 24], at: 30 });
});
