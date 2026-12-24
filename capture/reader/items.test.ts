import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadItems, readHeld, STRIP_BOX, type ItemArt, type Strip } from './items';
import { decodePng } from './png';

type Paint = (x: number, y: number) => [number, number, number];
/** A PNG whose lines use the filter kinds in turn, as real ones do. */
function png(size: number, paint: Paint, alpha = true): Buffer {
  const step = alpha ? 4 : 3;
  const pixels = Array.from({ length: size }, (_, y) => Uint8Array.from(Array.from({ length: size }, (_, x) => [...paint(x / size, y / size), ...(alpha ? [255] : [])]).flat()));
  const lines = pixels.map((line, y) => {
    const filter = y % 5;
    return Uint8Array.from([filter, ...line.map((v, i) => {
      const [a, b, c] = [line[i - step] ?? 0, pixels[y - 1]?.[i] ?? 0, i >= step ? pixels[y - 1]?.[i - step] ?? 0 : 0];
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      return v - [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
    })]);
  });
  const chunk = (name: string, data: Uint8Array) => { const head = Buffer.alloc(8); head.writeUInt32BE(data.length); head.write(name, 4); return Buffer.concat([head, data, Buffer.alloc(4)]); };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(lines))), chunk('IEND', Buffer.alloc(0))]);
}

const sword: Paint = (x, y) => (Math.abs(x - y) < 0.2 ? [230, 230, 240] : [120, 30, 30]);
const tear: Paint = (x, y) => (Math.hypot(x - 0.5, y - 0.6) < 0.3 ? [60, 160, 240] : [20, 30, 60]);
const vest: Paint = (x, y) => (y > 0.35 && x > 0.2 && x < 0.8 ? [170, 130, 80] : [30, 60, 40]);

describe('decodePng', () => {
  it('undoes every filter, with and without alpha', () => {
    for (const alpha of [true, false]) {
      const { width, height, rgb } = decodePng(png(20, tear, alpha))!;
      expect([width, height]).toEqual([20, 20]);
      expect([...rgb]).toEqual(Array.from({ length: 400 }, (_, i) => tear((i % 20) / 20, Math.floor(i / 20) / 20)).flat());
    }
  });
  it('leaves other files alone', () => {
    expect(decodePng(Buffer.from('not a picture at all, but long enough'))).toBeUndefined();
    const interlaced = png(20, tear);
    interlaced[28] = 1;
    expect(decodePng(interlaced)).toBeUndefined();
  });
});

describe('what a unit holds', () => {
  let dir: string;
  let art: ItemArt[];
  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'hexline-items-'));
    mkdirSync(path.join(dir, 'img'));
    for (const [name, paint] of Object.entries({ sword, tear, vest })) writeFileSync(path.join(dir, 'img', `${name}.png`), png(64, paint));
    writeFileSync(path.join(dir, 'index.json'), '{"patches":["19.2"]}');
    writeFileSync(path.join(dir, '19.2.json'), JSON.stringify({ items: [...['sword', 'tear', 'vest'].map((id) => ({ id, image: `${id}.png` })), { id: 'gone', image: 'gone.png' }, { id: 'bare' }] }));
    art = loadItems(dir);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const bar = { x: 1206, y: 470 };
  /** A bar's surroundings at half size, with these icons in their places, one of them partly covered. `frames` are the places with a dark edge; without any, it is a floor that looks much like the icons. */
  function strip(items: (Paint | undefined)[], covered?: number, frames: boolean | number[] = true): Strip {
    const [width, height] = [STRIP_BOX.w / 2, STRIP_BOX.h / 2];
    const [left, top] = [bar.x + STRIP_BOX.x, bar.y + STRIP_BOX.y];
    const rgb = new Uint8Array(width * height * 3);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const [sx, sy] = [left + x * 2 + 1 - bar.x, top + y * 2 + 1 - bar.y];
        const slot = Math.floor((sx + 56) / 34.3);
        const framed = Array.isArray(frames) ? frames.includes(slot) : frames;
        const [u, v] = [(sx + 56 - slot * 34.3) / 33, (sy - 14.5) / 33];
        const inside = u >= 0 && u < 1 && v >= 0 && v < 1;
        const frame = framed && (slot === covered || items[slot]) && u >= 0 && u < 1 && v > -0.1 && v < 0.04;
        // The ground has a pattern of its own.
        const colour = frame ? ([10, 12, 14] as const) : inside && slot === covered && u > 0.7 ? ([200, 190, 90] as const) : inside && items[slot] ? items[slot]!(u, v).map((c) => (frames ? c : 110 + c * 0.25 + v * 90)) : ([30 + (x % 7) * 3, 150, 80] as const);
        rgb.set(colour, (y * width + x) * 3);
      }
    }
    return { width, height, rgb, left, top };
  }

  it('knows the icons there are pictures of', () => { expect(art.map((a) => a.id)).toEqual(['sword', 'tear', 'vest']); });
  it('reads items in order, and an empty place as empty', () => {
    expect(readHeld([{ strip: strip([sword, tear, sword]), bar }], art)).toEqual({ items: ['sword', 'tear', 'sword'] });
    expect(readHeld([{ strip: strip([vest]), bar }], art)).toEqual({ items: ['vest'] });
    expect(readHeld([{ strip: strip([]), bar }], art)).toEqual({ items: [] });
  });
  it('is not fooled by a floor that looks like an item but has no frame', () => {
    expect(readHeld([{ strip: strip([tear, tear], undefined, false), bar }], art)).toEqual({ items: [] });
  });
  it('is not fooled by a dark floor either', () => {
    const dark = strip([tear], undefined, false);
    // As dark as a frame all over, with a hint of the item in it.
    dark.rgb = dark.rgb.map((v) => 20 + v * 0.12);
    expect(readHeld([{ strip: dark, bar }], art)).toEqual({ items: [] });
  });
  it('knows that there is an item left of an item, even without a frame', () => {
    expect(readHeld([{ strip: strip([sword, tear, vest], undefined, [0, 2]), bar }], art)).toEqual({ items: ['sword', 'tear', 'vest'] });
  });
  it('says when something is in the way, unless an older look can tell', () => {
    expect(readHeld([{ strip: strip([sword, tear], 1), bar }], art)).toEqual({ items: ['sword'], unsure: true });
    expect(readHeld([{ strip: strip([sword, tear], 1), bar }, { strip: strip([sword, tear]), bar }], art)).toEqual({ items: ['sword', 'tear'] });
  });
  it('goes by the newest look, and by an older one only where that says nothing', () => {
    // The sword was still a vest a second ago.
    expect(readHeld([{ strip: strip([sword]), bar }, { strip: strip([vest, tear]), bar }], art).items).toEqual(['sword']);
  });
  it('reads nothing without pictures of items', () => {
    expect(loadItems(path.join(dir, 'nowhere'))).toEqual([]);
    expect(readHeld([{ strip: strip([sword]), bar }], []).items).toEqual([]);
  });
});
