import { describe, expect, it } from 'vitest';
import { cutItems, ITEM_BENCH, partsOf, readItemBench } from './itemBench';
import { averages, CELLS, FRAME, level } from './items';

type Paint = (x: number, y: number) => [number, number, number];
const sword: Paint = (x, y) => (Math.abs(x - y) < 0.2 ? [230, 230, 240] : [120, 30, 30]);
const tear: Paint = (x, y) => (Math.hypot(x - 0.5, y - 0.6) < 0.3 ? [60, 160, 240] : [20, 30, 60]);
const vest: Paint = (x, y) => (y > 0.35 && x > 0.2 && x < 0.8 ? [170, 130, 80] : [30, 60, 40]);
/** The same picture as the sword but for its lower right corner, like an item and its radiant version. */
const radiant: Paint = (x, y) => (x > 0.55 && y > 0.55 ? [250, 220, 90] : sword(x, y));
/** Something there is no art for. */
const consumable: Paint = (x, y) => [128 + 90 * Math.sin(x * 9), 128 + 90 * Math.cos(y * 11), 90];
const white: Paint = () => [235, 230, 225];

const SIZE = 64;
const art = partsOf(Object.entries({ sword, tear, vest, radiant }).map(([id, paint]) => {
  const rgb = Uint8Array.from(Array.from({ length: SIZE * SIZE }, (_, i) => paint((i % SIZE) / SIZE, Math.floor(i / SIZE) / SIZE)).flat());
  const inner = SIZE * (1 - 2 * FRAME);
  return { id, cells: level(averages({ width: SIZE, height: SIZE, rgb }, SIZE * FRAME, SIZE * FRAME, inner, inner, CELLS, CELLS)) };
}));

/** The column at half size with these things in its places. `over` hides a part of a place, in the place's own measure. */
function look(places: (Paint | undefined)[], over?: { place: number; hides: (x: number, y: number) => boolean }) {
  const [width, height] = [ITEM_BENCH.w / 2, ITEM_BENCH.h / 2];
  const rgb = new Uint8Array(width * height * 3).fill(24);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [sx, sy] = [ITEM_BENCH.x + x * 2 + 1 - 18, ITEM_BENCH.y + y * 2 + 1 - 352];
      const place = Math.floor(sy / 72);
      const [u, v] = [sx / 52, (sy - place * 72) / 52];
      if (place < 0 || place > 9 || u < 0 || u >= 1 || v < 0 || v >= 1) continue;
      rgb.set(over?.place === place && over.hides(u, v) ? white(u, v) : places[place]?.(u, v) ?? [0, 0, 0], (y * width + x) * 3);
    }
  }
  return cutItems({ width, height, rgb });
}
const face = (place: number) => ({ place, hides: (x: number, y: number) => Math.hypot(x - 0.85, y - 0.75) < 0.42 });

describe('the item bench', () => {
  it('reads the items in order and does not count the removers', () => {
    expect(readItemBench([look([consumable, sword, tear, undefined, vest, tear])], art)).toEqual({ items: ['sword', 'tear', 'vest', 'tear'] });
    expect(readItemBench([look([consumable])], art)).toEqual({ items: [] });
    // Before the removers come, the first place is like the others.
    expect(readItemBench([look([sword])], art)).toEqual({ items: ['sword'] });
    expect(readItemBench([look([])], art)).toEqual({ items: [] });
  });
  it('counts what it cannot name', () => {
    expect(readItemBench([look([consumable, sword, consumable, consumable])], art)).toEqual({ items: ['sword'], other: 2 });
  });
  it('knows an item by the part a face leaves free, and an empty place with a face over it', () => {
    expect(readItemBench([look([consumable, tear], face(1))], art)).toEqual({ items: ['tear'] });
    expect(readItemBench([look([consumable, tear], face(2))], art)).toEqual({ items: ['tear'] });
  });
  it('does not pick between two items that differ only where it is covered', () => {
    const covered = look([consumable, sword], face(1));
    expect(readItemBench([covered], art)).toEqual({ items: [], other: 1 });
    // A second earlier nothing was in the way.
    expect(readItemBench([covered, look([consumable, sword])], art)).toEqual({ items: ['sword'] });
  });
  it('does not fill in from a second in which the items lay elsewhere', () => {
    // The vest was used, and the sword moved up.
    expect(readItemBench([look([consumable, tear, sword], face(2)), look([consumable, vest, tear, sword])], art)).toEqual({ items: ['tear'], other: 1 });
  });
  it('does not take a thing that has just come for the empty place it was', () => {
    expect(readItemBench([look([consumable, tear, consumable]), look([consumable, tear])], art)).toEqual({ items: ['tear'], other: 1 });
    expect(readItemBench([look([consumable, tear, sword], face(1)), look([consumable, tear])], art)).toEqual({ items: ['tear', 'sword'] });
  });
  it('does not fill in what was swapped for something else', () => {
    expect(readItemBench([look([consumable, tear, consumable]), look([consumable, tear, vest])], art)).toEqual({ items: ['tear'], other: 1 });
  });
  it('reads nothing without art or without a look', () => {
    expect(readItemBench([look([sword])], [])).toBeUndefined();
    expect(readItemBench([], art)).toBeUndefined();
  });
});
