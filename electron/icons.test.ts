import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { trayIconPng } from './icons';

/** RGBA of one pixel, decoding our own unfiltered PNG. */
function pixel(png: Buffer, size: number, x: number, y: number) {
  const idat = png.indexOf('IDAT');
  const len = png.readUInt32BE(idat - 4);
  const raw = inflateSync(png.subarray(idat + 4, idat + 4 + len));
  const at = y * (size * 4 + 1) + 1 + x * 4;
  return [...raw.subarray(at, at + 4)];
}

describe('tray icons', () => {
  it('are valid PNGs of the asked size', () => {
    const png = trayIconPng('idle', 32);
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(32);
    expect(png.readUInt32BE(20)).toBe(32);
  });

  it('are clear in the corners, a ring when idle and solid red with a white dot while recording', () => {
    const idle = trayIconPng('idle', 32);
    expect(pixel(idle, 32, 0, 0)[3]).toBe(0);
    expect(pixel(idle, 32, 16, 9)[3]).toBe(0); // inside the ring, outside the dot
    const rec = trayIconPng('recording', 32);
    expect(pixel(rec, 32, 16, 9)).toEqual([0xff, 0x4f, 0x7f, 255]);
    expect(pixel(rec, 32, 16, 16)).toEqual([255, 255, 255, 255]);
  });
});
