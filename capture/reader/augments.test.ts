import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { findRow, loadAugments, readRow, seeAugments, type Art } from './augments';
import type { Picture } from './png';

const GROUND = 29;
/** A made-up icon per number: bright blocks on the plain ground, clear of the edge. `u` and `v` go from 0 to 1. */
const icon = (n: number) => (u: number, v: number) => {
  const [x, y] = [Math.floor((u - 0.2) / 0.15), Math.floor((v - 0.2) / 0.15)];
  return x >= 0 && x < 4 && y >= 0 && y < 4 && (n * 2654435761 >>> (y * 4 + x)) & 1 ? 220 : GROUND;
};

function png(pixel: (u: number, v: number) => number, size = 256): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) rows.fill(pixel((x + 0.5) / size, (y + 0.5) / size), y * (size * 3 + 1) + 1 + x * 3, y * (size * 3 + 1) + 4 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** The row as the game draws it: each picture 57 wide with its edges cut off, over the green of an arena. */
function screen(icons: number[], { covered, specks = false }: { covered?: number; specks?: boolean } = {}): Picture {
  const [width, height, left, top] = [480, 120, 146, 34];
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const cell = Math.floor((x - left) / 50.5);
    const inside = y >= top && y < top + 50 && x >= left && cell < icons.length;
    const value = inside ? icon(icons[cell])(((x - left) % 50.5 + 3.25) / 57, (y - top + 3.5) / 57) : 0;
    rgb.set(inside ? [value, value, value] : [20, 150, 110], (y * width + x) * 3);
    if (inside && cell === covered && y > top + 8 && y < top + 42) rgb.set([200, 20, 20], (y * width + x) * 3);
    if (inside && specks && x % 23 === 0) rgb.set([value, Math.min(255, value + 25), value], (y * width + x) * 3);
  }
  return { width, height, rgb };
}

let dir: string, art: Art;
beforeAll(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'hexline-augments-'));
  mkdirSync(path.join(dir, 'img'));
  const list = [['One', 1], ['Two', 2], ['Two+', 2], ['Three', 3], ['Four', 4], ['Five', 5]] as const;
  for (const [name, n] of list) writeFileSync(path.join(dir, 'img', `${name}.png`), png(icon(n)));
  writeFileSync(path.join(dir, 'index.json'), JSON.stringify({ patches: ['19.2', '19.1'] }));
  writeFileSync(path.join(dir, 'augments-19.2.json'), JSON.stringify({ augments: [...list.map(([name]) => ({ id: name, name, image: `${name}.png` })), { id: 'x', name: 'Lost', image: 'missing.png' }] }));
  art = loadAugments(dir)!;
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it('keeps augments with the same picture together', () => {
  expect(art.patch).toBe('19.2');
  expect(art.augments.map((a) => a.names)).toEqual([['One'], ['Two', 'Two+'], ['Three'], ['Four'], ['Five']]);
  expect(loadAugments(path.join(dir, 'nowhere'))).toBeUndefined();
});

it('finds the row through the specks of video compression', () => {
  expect(findRow(screen([1, 2, 3]))).toMatchObject({ x: 146, count: 3 });
  expect(findRow(screen([1, 2, 3], { specks: true }))).toMatchObject({ count: 3 });
  expect(findRow(screen([]))).toBeUndefined();
});

it('names each picture, and none that is covered or unknown', () => {
  expect(readRow(screen([1, 2, 3], { specks: true }), art.augments)).toEqual([['One'], ['Two', 'Two+'], ['Three']]);
  expect(readRow(screen([1, 2], { covered: 1 }), art.augments)).toEqual([['One'], undefined]);
  expect(readRow(screen([1, 77]), art.augments)).toEqual([['One'], undefined]);
});

const game = (stages: string[]) => ({ rounds: stages.map((stage, i) => ({ stage, start: i * 60, end: i * 60 + 60, board: { at: i * 60 + 30, hexes: [] } })) });
const see = (shown: Record<string, Picture>) => {
  const stages = Object.keys(shown);
  return seeAugments(game(stages), art.augments, async (second) => shown[stages[Math.floor(second / 60)]]);
};

it('gives each augment the round it was taken in, also when it was first seen later', async () => {
  expect(await see({ '1-4': screen([5]), '2-1': screen([]), '2-2': screen([1]), '3-2': screen([1, 2], { covered: 1 }), '3-3': screen([1, 2]), '4-5': screen([1, 2, 3]), '5-1': screen([1, 2, 3, 4]) })).toEqual([
    { round: '2-1', names: ['One'] }, { round: '3-2', names: ['Two', 'Two+'] }, { round: '4-2', names: ['Three'] }, { round: '5-1', names: ['Four'] },
  ]);
  // A choice that gave a second one, and nothing seen before stage 5.
  expect((await see({ '2-1': screen([1]), '3-2': screen([1, 2, 3]), '4-2': screen([1, 2, 3, 4]) })).map((a) => a.round)).toEqual(['2-1', '3-2', '3-2', '4-2']);
  expect((await see({ '5-1': screen([1, 2, 3]) })).map((a) => a.round)).toEqual(['2-1', '3-2', '4-2']);
});

it('keeps an unknown picture as one, and leaves out the row of somebody else', async () => {
  expect(await see({ '2-1': screen([1]), '3-2': screen([1, 77]), '4-2': screen([4, 5, 3]), '4-3': screen([1]) })).toEqual([{ round: '2-1', names: ['One'] }, { round: '3-2', names: [] }]);
});

it('stops looking once everything of a choice is known', async () => {
  const look = vi.fn(async () => screen([1]));
  await seeAugments(game(['2-1', '2-2', '2-3', '2-5']), art.augments, look);
  expect(look).toHaveBeenCalledTimes(1);
});
