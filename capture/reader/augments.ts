import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { AUGMENT_ROUNDS, type ReadAugments, type SeenAugment, type Timeline } from '../../src/capture/api';
import type { AugmentList } from '../../src/learn/augments';
import { ffmpegPath } from '../ffmpeg';
import type { Box } from './glyphs';
import { SCREEN } from './hud';
import { averages, likeness } from './items';
import { decodePng, type Picture } from './png';

/**
 * Your augments hang above your side of the board as a row of square pictures, from the moment you take them to the end
 * of the game. So nothing has to be seen of the choice itself, and a picture that something covers shows again later.
 */
export const ROW: Box = { x: 460, y: 270, w: 480, h: 120 };
const CELL = 50.5;
/** The plain ground behind a picture, the same in Riot's files. */
const GROUND = 29;
/** The video's compression moves the colours a little, and single pixels further. */
const OFF = 11;
const SPECK = 3;

/** An augment's picture. Some share one: "Champ Delivery" and its + and ++. */
export interface AugmentArt { names: string[]; cells: Float32Array }
export interface Art { patch: string; augments: AugmentArt[] }

const CELLS = 22;
/** What is compared of a cell, and the same part of Riot's picture: the game draws that one 57 pixels wide and cuts off its edges. */
const INNER = 44;
const DRAWN = 57;

/** Lengths taken out, so that `likeness` is 1 for the same picture. The ground counts as nothing. */
function shape(picture: Picture, x: number, y: number, size: number): Float32Array {
  const values = averages(picture, x, y, size, size, CELLS, CELLS).map((v) => v - GROUND);
  const length = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0)) || 1;
  return values.map((v) => v / length);
}

/** The augment pictures of the newest patch `npm run kb -- export` has fetched. */
export function loadAugments(dir: string): Art | undefined {
  try {
    const { patches: [patch] } = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8')) as { patches: string[] };
    const { augments } = JSON.parse(readFileSync(path.join(dir, `augments-${path.basename(patch)}.json`), 'utf8')) as AugmentList;
    const shared = new Map<string, AugmentArt>();
    for (const { name, image } of augments) {
      try {
        const file = image && readFileSync(path.join(dir, 'img', image));
        const key = file ? file.toString('base64') : '';
        const known = shared.get(key);
        if (known) { if (!known.names.includes(name)) known.names.push(name); continue; }
        const picture = file ? decodePng(file) : undefined;
        if (!picture) continue;
        const scale = picture.width / DRAWN;
        shared.set(key, { names: [name], cells: shape(picture, ((DRAWN - INNER) / 2) * scale, ((DRAWN - INNER) / 2) * scale, INNER * scale) });
      } catch { /* one picture less */ }
    }
    return shared.size ? { patch, augments: [...shared.values()] } : undefined;
  } catch { return undefined; }
}

/** Where the row is: two level lines of plain ground, one cell apart and a whole number of cells long. */
export function findRow({ width, height, rgb }: Picture): { x: number; y: number; count: number } | undefined {
  const plain = (x: number, y: number) => { const i = (y * width + x) * 3; return [0, 1, 2].every((c) => Math.abs(rgb[i + c] - GROUND) <= OFF); };
  const lines = Array.from({ length: height }, (_, y) => {
    const found: { x: number; w: number }[] = [];
    for (let x = 0, from = -1, last = -1; x <= width; x += 1) {
      if (x < width && plain(x, y)) { if (from < 0) from = x; last = x; continue; }
      if (from < 0 || (x < width && x - last <= SPECK)) continue;
      if (last + 1 - from >= CELL - 5) found.push({ x: from, w: last + 1 - from });
      from = -1;
    }
    return found;
  });
  for (let y = 0; y < height; y += 1) {
    for (const { x, w } of lines[y]) {
      const count = Math.round(w / CELL);
      if (Math.abs(w - count * CELL) > 4) continue;
      if ([49, 48, 47, 50].some((down) => lines[y + down]?.some((l) => Math.abs(l.x - x) <= 2 && Math.abs(l.w - w) <= 3))) return { x, y, count };
    }
  }
  return undefined;
}

/** Every picture that nothing covered came to 0.89 or more in 28 real games, and a covered one to 0.45. */
const SURE = 0.8;
/** The likest two different pictures were 0.05 apart. */
const LEAD = 0.02;

/** What one look at the row shows, left to right: the names that go with each picture, or undefined where it cannot be told. */
export function readRow(picture: Picture, art: AugmentArt[]): (string[] | undefined)[] | undefined {
  const row = findRow(picture);
  return row && Array.from({ length: row.count }, (_, i) => {
    const best = art.map(() => 0);
    for (const dy of [-1, 0, 1, 2]) for (const dx of [-1, 0, 1, 2]) {
      const seen = shape(picture, row.x + i * CELL + (CELL - INNER) / 2 + dx, row.y + (CELL - INNER) / 2 - dy, INNER);
      art.forEach((a, k) => { best[k] = Math.max(best[k], likeness(seen, a.cells)); });
    }
    const [first, second] = best.map((score, k) => ({ score, k })).sort((a, b) => b.score - a.score);
    return first && first.score >= SURE && first.score - (second?.score ?? 0) >= LEAD ? art[first.k].names : undefined;
  });
}

type Look = (second: number) => Promise<Picture | undefined>;
/** Looks at this many rounds after each choice, until one shows everything. */
const TRIES = 5;

/** Your augments in the order you got them, with the round of the choice, or the one they were first seen in if it was none of the three. */
export async function seeAugments({ rounds }: Pick<Timeline, 'rounds'>, art: AugmentArt[], look: Look): Promise<SeenAugment[]> {
  const shown = rounds.flatMap(({ stage, board }) => (board && stage >= AUGMENT_ROUNDS[0] ? [{ stage, at: board.at }] : []));
  const seen: SeenAugment[] = [];
  const late = shown.filter(({ stage }) => stage >= '5');
  // A few more can come from elsewhere later on, so stage 5 and the last rounds are looked at too.
  const spans = [...AUGMENT_ROUNDS.map((from, i) => shown.filter(({ stage }) => stage >= from && stage < (AUGMENT_ROUNDS[i + 1] ?? '5'))), late, [...late].reverse()];
  for (const [i, span] of spans.entries()) {
    for (const { stage, at } of span.slice(0, TRIES)) {
      // A moment before the fight: your own board is on screen then, and nothing stands in front of the row yet.
      const picture = await look(Math.max(0, at - 2));
      const row = picture && readRow(picture, art);
      // Nothing ever leaves the row. Fewer than before means that this is somebody else's.
      if (!row || row.length < seen.length || row.some((names, k) => names && seen[k]?.names.length && names[0] !== seen[k].names[0])) continue;
      row.forEach((names, k) => {
        if (!seen[k]) seen[k] = { round: AUGMENT_ROUNDS[Math.min(k, i)] ?? stage, names: names ?? [] };
        else if (names) seen[k].names = names;
      });
      if (row.every(Boolean)) break;
    }
  }
  return seen;
}

function cut(video: string, second: number, signal: AbortSignal): Promise<Picture | undefined> {
  const { x, y, w, h } = ROW;
  return new Promise((resolve) => {
    const child = spawn(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-threads', '2', '-ss', String(second), '-i', video, '-frames:v', '1',
      '-vf', `scale=${SCREEN.width}:${SCREEN.height}:flags=bicubic,crop=${w}:${h}:${x}:${y}`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { windowsHide: true, signal });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (d: Buffer) => chunks.push(d));
    child.stderr.resume();
    child.on('error', () => resolve(undefined));
    child.on('close', () => { const rgb = Buffer.concat(chunks); resolve(rgb.length === w * h * 3 ? { width: w, height: h, rgb } : undefined); });
  });
}

/** Reads your augments from a few moments of a finished game. */
export async function readAugments(video: string, timeline: Timeline, art: Art, signal: AbortSignal): Promise<ReadAugments> {
  const seen = await seeAugments(timeline, art.augments, async (second) => { signal.throwIfAborted(); return cut(video, second, signal); });
  signal.throwIfAborted();
  return { art: art.patch, seen };
}
