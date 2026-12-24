import { describe, expect, it } from 'vitest';
import type { RoundReading } from '../../src/capture/api';
import { averages, level } from './items';
import { isOpen, PANEL, readFights, type ChampionArt } from './panel';
import type { Picture } from './png';

// Portraits of our own: blocks of colour that differ from champion to champion.
const SIZE = 37;
const art = (seed: number): Picture => {
  const rgb = new Uint8Array(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) for (let c = 0; c < 3; c += 1) rgb[(y * SIZE + x) * 3 + c] = 40 + ((Math.floor(x / 9) * 5 + Math.floor(y / 9) * 11 + c * 3 + seed * 7) * (seed * 13 + 17)) % 200;
  return { width: SIZE, height: SIZE, rgb };
};
const portraits: Record<string, Picture> = { Annie: art(1), Vi: art(2), Jinx: art(3), '?': art(4) };
const champions: ChampionArt[] = ['Annie', 'Vi', 'Jinx'].map((name) => ({ id: name, name, cells: level(averages(portraits[name], 0, 0, SIZE, SIZE * 0.75, 12, 9)) }));

const FRAMES = { 1: [70, 39, 6], 2: [47, 65, 74], 3: [137, 128, 60] } as const;
/** The panel as the game draws it, at half size. `title` stands for the player's name. */
function panel(title: number, units: [string, 1 | 2 | 3][], sign = false): Picture {
  const [width, height] = [PANEL.w, PANEL.h];
  const full = new Uint8Array(width * height * 3);
  const box = (x: number, y: number, w: number, h: number, colour: (dx: number, dy: number) => ArrayLike<number>) => {
    for (let dy = 0; dy < h; dy += 1) for (let dx = 0; dx < w; dx += 1) full.set(colour(dx, dy), ((y - PANEL.y + dy) * width + x - PANEL.x + dx) * 3);
  };
  box(PANEL.x, PANEL.y, width, height, () => [18, 31, 31]);
  box(2331, 341, 140, 24, (dx, dy) => (((dx >> 3) * title + (dy >> 3)) % 3 ? [18, 31, 31] : [200, 190, 170]));
  const row = (i: number, stars: 1 | 2 | 3, colour: (dx: number, dy: number) => ArrayLike<number>) => {
    const y = Math.round(449 + 65.2 * i);
    box(2340, y - 4, 44, 45, () => FRAMES[stars]);
    box(2342, y - 1, 40, 40, () => [18, 31, 31]);
    box(2343, y, SIZE, SIZE, colour);
  };
  units.forEach(([name, stars], i) => row(i, stars, (x, y) => portraits[name].rgb.subarray((y * SIZE + x) * 3).subarray(0, 3)));
  // The sign of a trait is white on dark.
  if (sign) row(units.length, 1, (x, y) => (Math.hypot(x - 18, y - 14) < 10 ? [250, 250, 250] : [18, 31, 31]));
  const rgb = new Uint8Array((width / 2) * (height / 2) * 3);
  for (let y = 0; y < height / 2; y += 1) for (let x = 0; x < width / 2; x += 1) for (let c = 0; c < 3; c += 1) {
    const at = (dx: number, dy: number) => full[((y * 2 + dy) * width + x * 2 + dx) * 3 + c];
    rgb[(y * (width / 2) + x) * 3 + c] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
  }
  return { width: width / 2, height: height / 2, rgb };
}
const rounds = [0, 1, 2].map((i): RoundReading => ({ stage: `2-${i + 1}`, start: i * 60, end: i * 60 + 60, board: { hexes: [3, 21], at: i * 60 + 30 } }));
const looks = (at: number, picture: Picture, seconds = 3) => Array.from({ length: seconds }, (_, i) => ({ at: at + i, picture }));

describe('the list of who fought', () => {
  it('is seen when it is open', () => {
    expect(isOpen(panel(1, [['Annie', 1], ['Vi', 2]]))).toBe(true);
    const sky = panel(1, []);
    expect(isOpen({ ...sky, rgb: sky.rgb.map((_, i) => [90, 170, 240][i % 3]) })).toBe(false);
  });

  it('gives champions and stars, and leaves out signs of traits', () => {
    expect(readFights(looks(52, panel(1, [['Annie', 3], ['Vi', 2], ['Jinx', 1]], true)), rounds, champions)).toEqual([{ at: 52, units: [['Annie', 3], ['Vi', 2], ['Jinx', 1]] }]);
  });

  it('knows a picture of nobody again', () => {
    const fights = readFights([...looks(52, panel(1, [['?', 1], ['Vi', 2]])), ...looks(112, panel(1, [['Jinx', 1], ['?', 1]]))], rounds, champions);
    expect(fights.map((f) => f.units.map(([name]) => name))).toEqual([['#1', 'Vi'], ['Jinx', '#1']]);
  });

  it('leaves out somebody else’s units, and rows that are still missing while it opens', () => {
    const mine = panel(1, [['Annie', 1], ['Vi', 1]]);
    const fights = readFights([...looks(50, panel(1, [['Annie', 1]]), 1), ...looks(51, mine), ...looks(112, panel(2, [['Jinx', 3]])), ...looks(172, mine)], rounds, champions);
    expect(fights.map((f) => [f.at, f.units.length])).toEqual([[51, 2], [172, 2]]);
  });
});
