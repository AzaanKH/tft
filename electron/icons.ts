import { deflateSync } from 'node:zlib';

/** Tray states, each a hexagon like the Hexline mark. */
export type IconState = 'idle' | 'recording' | 'busy' | 'off';

const COLORS: Record<IconState, [number, number, number]> = {
  idle: [0xb7, 0xa6, 0xff],      // violet: watching for a game
  recording: [0xff, 0x4f, 0x7f], // red: recording
  busy: [0xff, 0x9d, 0x6c],      // peach: saving
  off: [0x9a, 0xa0, 0xb8],       // grey: paused or not ready
};

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** A square RGBA PNG; `paint(x, y)` gives each pixel's [r, g, b, a]. */
function png(size: number, paint: (x: number, y: number) => [number, number, number, number]): Buffer {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = paint(x, y);
      raw.set([r, g, b, a], y * (size * 4 + 1) + 1 + x * 4);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Pointy-top regular hexagon of circumradius r around the origin. */
const inHex = (x: number, y: number, r: number) => {
  const ax = Math.abs(x), ay = Math.abs(y);
  return ax <= r * Math.sqrt(3) / 2 && ay <= r - ax / Math.sqrt(3);
};

/**
 * The tray icon for a state at a pixel size: a hexagon ring with a centre dot,
 * filled solid while recording so it reads at 16 px. Supersampled 4×4 for smooth edges.
 */
export function trayIconPng(state: IconState, size: number): Buffer {
  const [r, g, b] = COLORS[state];
  const R = size * 0.47;
  const ring = Math.max(1.6, size * 0.13);
  const dot = size * 0.13;
  const S = 4;
  return png(size, (px, py) => {
    let body = 0, hole = 0;
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const x = px + (sx + 0.5) / S - size / 2;
      const y = py + (sy + 0.5) / S - size / 2;
      const inside = inHex(x, y, R);
      const inDot = x * x + y * y <= dot * dot;
      if (state === 'recording') {
        if (inside && !inDot) body++;
        else if (inDot) hole++;
      } else if (inside && (!inHex(x, y, R - ring) || inDot)) body++;
    }
    const n = S * S;
    // While recording the centre dot is white on the red hexagon.
    if (hole) {
      const a = (body + hole) / n;
      const w = hole / (body + hole);
      return [Math.round(r + (255 - r) * w), Math.round(g + (255 - g) * w), Math.round(b + (255 - b) * w), Math.round(a * 255)];
    }
    return [r, g, b, Math.round((body / n) * 255)];
  });
}
