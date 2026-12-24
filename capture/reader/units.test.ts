import { describe, expect, it } from 'vitest';
import { BENCH, difference, follow, PICTURE, prepare, type Look, type Picture } from './units';

type Colour = [number, number, number];
const [grass, sand, sea]: Colour[] = [[30, 150, 80], [190, 130, 60], [40, 120, 200]];
/** A unit as a block of two colours, head and body, on a floor. `lean` moves it sideways, like a pose does. */
function unit(head: Colour, body: Colour, floor: Colour = grass, lean = 0): Picture {
  const rgb = new Uint8Array(PICTURE * PICTURE * 3);
  for (let y = 0; y < PICTURE; y += 1) {
    for (let x = 0; x < PICTURE; x += 1) rgb.set(x >= 7 + lean && x < 17 + lean && y > 3 && y < 21 ? (y < 10 ? head : body) : floor, (y * PICTURE + x) * 3);
  }
  return prepare(rgb);
}
const red = (floor?: Colour, lean?: number) => unit([250, 220, 190], [210, 20, 30], floor, lean);
const blue = (floor?: Colour, lean?: number) => unit([20, 20, 30], [60, 60, 240], floor, lean);
const gold = (floor?: Colour, lean?: number) => unit([240, 240, 250], [250, 210, 20], floor, lean);

/** The same second again and again. Places are hexes, or BENCH and up. */
const looks = (...parts: [seconds: number, units: [place: number, picture: Picture][]][]): Look[] => {
  let at = 0;
  return parts.flatMap(([seconds, units]) => Array.from({ length: seconds }, () => ({ at: at++, units: units.map(([place, picture]) => ({ place, picture, x: 0, y: 0 })) })));
};
/** Where each unit stood, without repeats. */
const paths = async (all: Look[]) => (await follow(all)).map((u) => u.seen.map((s) => s.place).filter((p, i, list) => p !== list[i - 1]));

describe('difference', () => {
  it('sees past the floor and a small move, but not past another unit', () => {
    expect(difference(red(), red(sand, 1))).toBeLessThan(0.3);
    expect(difference(red(), blue())).toBeGreaterThan(0.72);
  });
  it('knows when something covers the unit', () => {
    expect(prepare(new Uint8Array(PICTURE * PICTURE * 3).fill(12)).filled).toBe(0);
    expect(red().filled).toBeGreaterThan(0.5);
  });
});

describe('follow', () => {
  it('keeps a unit that moves to another hex, also when two trade places', async () => {
    expect(await paths(looks([5, [[3, red()], [21, blue()]]], [5, [[9, red()], [21, blue()]]], [5, [[21, red()], [9, blue()]]]))).toEqual([[3, 9, 21], [21, 9]]);
  });
  it('keeps a unit that comes from the bench, where it is seen from the front', async () => {
    expect(await paths(looks([5, [[3, red()], [BENCH, gold()]]], [5, [[3, red()], [12, blue()]]]))).toEqual([[3], [BENCH, 12]]);
  });
  it('keeps everyone when the arena changes', async () => {
    const dim = (p: Picture) => prepare(Uint8Array.from(p.rgb, (v, i) => (i % 3 === 2 ? 255 - v : v / 2)));
    expect(await paths(looks([5, [[3, red()], [9, gold()], [21, blue()]]], [5, [[3, dim(red(sea))], [9, dim(gold(sea))], [21, dim(blue(sea))]]]))).toEqual([[3], [9], [21]]);
  });
  it('sees that a unit was replaced around a fight in another arena', async () => {
    const dim = (p: Picture) => prepare(Uint8Array.from(p.rgb, (v, i) => (i % 3 === 2 ? 255 - v : v / 2)));
    const away: [number, Picture][] = [[3, dim(red(sea))], [9, dim(gold(sea))], [21, dim(blue(sea))]];
    const lean = [[3, red(grass, 3)], [9, gold(grass, 3)], [21, blue(grass, 3)]] as [number, Picture][];
    expect(await paths(looks([5, [[3, red()], [9, gold()], [21, blue()]]], [3, away], [5, lean]))).toEqual([[3], [9], [21]]);
    expect(await paths(looks([5, [[3, red()], [9, gold()], [21, red(sand)]]], [3, away], [5, lean]))).toEqual([[3], [9], [21], [21]]);
  });
  it('keeps a unit that looks different once the fight has begun, when the bench loses its bars', async () => {
    const [ready, bench] = [[[3, red()], [21, blue()]] as [number, Picture][], [[BENCH, gold()], [BENCH + 1, red()]] as [number, Picture][]];
    expect(await paths(looks([5, [...ready, ...bench]], [2, ready], [2, [[3, gold()], [21, blue()]]]))).toEqual([[3], [21]]);
    expect(await paths(looks([15, [...ready, ...bench]], [15, [[3, gold()], [21, blue()], ...bench]]))).toEqual([[3], [21], [3]]);
  });
  it('does not take a new unit on the same hex for the old one', async () => {
    expect(await paths(looks([20, [[3, red()], [21, blue()]]], [20, [[3, gold()], [21, blue()]]]))).toEqual([[3], [21], [3]]);
  });
  it('gives way to other work now and then', async () => {
    let rests = 0;
    await follow(looks([40, [[3, red()]]]), async () => { rests += 1; });
    expect(rests).toBe(20);
  });
});
