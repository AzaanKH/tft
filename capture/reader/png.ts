import { inflateSync } from 'node:zlib';

export interface Picture { width: number; height: number; rgb: Uint8Array }

/** Bytes per pixel by colour type: true colour, a palette, and true colour with alpha, which is dropped. */
const STEP: Record<number, number> = { 2: 3, 3: 1, 6: 4 };

/** Reads the kinds of PNG that Data Dragon's icons are: 8 bits, not interlaced. Undefined for any other file. */
export function decodePng(file: Buffer): Picture | undefined {
  if (file.length < 33 || file.readUInt32BE(0) !== 0x89504e47) return undefined;
  const [width, height, type] = [file.readUInt32BE(16), file.readUInt32BE(20), file[25]];
  const step = STEP[type];
  if (file[24] !== 8 || file[28] !== 0 || !step) return undefined;
  let palette: Buffer | undefined;
  const parts: Buffer[] = [];
  for (let at = 8; at + 8 <= file.length;) {
    const size = file.readUInt32BE(at);
    const name = file.toString('latin1', at + 4, at + 8);
    const data = file.subarray(at + 8, at + 8 + size);
    if (name === 'PLTE') palette = data;
    if (name === 'IDAT') parts.push(data);
    at += size + 12;
  }
  const line = width * step;
  const packed = inflateSync(Buffer.concat(parts));
  if (packed.length < (line + 1) * height || (type === 3 && !palette)) return undefined;
  const raw = new Uint8Array(line * height);
  for (let y = 0; y < height; y += 1) {
    const filter = packed[y * (line + 1)];
    for (let x = 0; x < line; x += 1) {
      const i = y * line + x;
      const left = x >= step ? raw[i - step] : 0;
      const up = y ? raw[i - line] : 0;
      const corner = x >= step && y ? raw[i - line - step] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      raw[i] = packed[y * (line + 1) + 1 + x] + guess;
    }
  }
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i += 1) {
    for (let c = 0; c < 3; c += 1) rgb[i * 3 + c] = type === 3 ? palette![raw[i] * 3 + c] : raw[i * step + c];
  }
  return { width, height, rgb };
}
