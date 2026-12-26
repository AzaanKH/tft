import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ReadUnits, Timeline } from '../../src/capture/api';
import { ffmpegPath, still } from '../ffmpeg';
import { FIELD_FILTER, findBars, GROUND, readField } from './board';
import type { Gray } from './glyphs';
import { BLUE_REGION, portraitBox, readHud, REGIONS, SCREEN, STRIP, type HudReading } from './hud';
import { trackPlayers, type Tracked } from './players';
import { cutItems, ITEM_BENCH, partsOf, readItemBench, type ItemsLook } from './itemBench';
import type { ItemArt } from './items';
import { isOpen, PANEL, readFights, type ChampionArt, type PanelLook } from './panel';
import { cutOut, cutStrip, findUnits, LOOKS, type Second } from './roster';
import { offersOf, readShop, SHOP } from './shop';
import { buildTimeline } from './timeline';

export interface VideoInfo {
  width: number;
  height: number;
  seconds: number;
}

/** Size and length from ffmpeg's description of a file (it prints this to stderr, then exits because there is no output). */
export function parseInfo(stderr: string): VideoInfo | undefined {
  const size = /Video:.*?\b(\d{3,5})x(\d{3,5})\b/.exec(stderr);
  const length = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  if (!size || !length) return undefined;
  return {
    width: Number(size[1]),
    height: Number(size[2]),
    seconds: Number(length[1]) * 3600 + Number(length[2]) * 60 + Number(length[3]),
  };
}

function videoInfo(video: string): Promise<VideoInfo | undefined> {
  return new Promise((resolve) => {
    const child = spawn(ffmpegPath(), ['-hide_banner', '-i', video], { windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', () => resolve(undefined));
    child.on('close', () => resolve(parseInfo(stderr)));
  });
}

/**
 * Whether the other players' numbers can be read. They are half the size of
 * yours: on a 1080p screen neighbouring digits touch and a 4 can pass for a 1,
 * so smaller recordings leave the lobby out instead of showing wrong numbers.
 */
export const showsLobby = ({ height }: Pick<VideoInfo, 'height'>) => height >= SCREEN.height;

const toScreen = ({ width, height }: Pick<VideoInfo, 'width' | 'height'>) =>
  (width === SCREEN.width && height === SCREEN.height ? '' : `,scale=${SCREEN.width}:${SCREEN.height}:flags=bicubic`);

/** Half the size is plenty for the colours of a unit. */
const HALF = { w: GROUND.w / 2, h: GROUND.h / 2 };
/** You can roll several times a second, so the shop is looked at more often than the rest. */
const SHOPS = 10;
/** Which of them goes with the rest of the second: see `READ_LATE`. */
const WITH = 4;
const ITEMS_HALF = { w: ITEM_BENCH.w / 2, h: ITEM_BENCH.h / 2 };
const PANEL_HALF = { w: PANEL.w / 2, h: PANEL.h / 2 };
/**
 * What ffmpeg sends for each second, all in grayscale: the strip of HUD regions, and to its right the health bars of your
 * board and bench, the names in the shop at ten moments, and the board and bench again in red, green and blue. Next to the blue, where
 * there is room, are the column of items and the list of who fought, also in three colours.
 */
export const FRAME = { width: STRIP.width + GROUND.w, height: Math.max(STRIP.height, GROUND.h + SHOP.h * SHOPS + HALF.h * 2) };

/** One frame per second, cut down to those parts. */
export function frameFilter({ width, height }: Pick<VideoInfo, 'width' | 'height'>): string {
  const regions = Object.entries(REGIONS);
  const resize = toScreen({ width, height });
  const { x, y, w, h } = SHOP;
  const scale = height / SCREEN.height;
  const shop = scale === 1 ? `crop=${w}:${h}:${x}:${y}` : `crop=${[w, h, x, y].map((v) => Math.round(v * scale)).join(':')},scale=${w}:${h}:flags=bicubic`;
  return [
    '[0:v]split[seconds][tenths]',
    `[seconds]fps=1${resize},split=${regions.length + 4}${regions.map((_, i) => `[in${i}]`).join('')}[inbars][incolour][initems][inpanel]`,
    ...regions.map(([name, r], i) => `[in${i}]crop=${r.w}:${r.h}:${r.x}:${r.y},${name === BLUE_REGION ? 'format=gbrp,extractplanes=b' : 'format=gray'},pad=${STRIP.width}:${r.h}[out${i}]`),
    `${regions.map((_, i) => `[out${i}]`).join('')}vstack=inputs=${regions.length},pad=${STRIP.width}:${FRAME.height}[strip]`,
    `[inbars]crop=${GROUND.w}:${GROUND.h}:${GROUND.x}:${GROUND.y},${FIELD_FILTER}[bars]`,
    // Ten strips in one picture, once a second. No filter here may drop the frame rate, or ffmpeg fills in thousands of frames.
    `[tenths]fps=${SHOPS},${shop},format=gray,tile=1x${SHOPS},pad=${GROUND.w}:${h * SHOPS}[shop]`,
    `[incolour]crop=${GROUND.w}:${GROUND.h}:${GROUND.x}:${GROUND.y},scale=${HALF.w}:${HALF.h}:flags=area,format=gbrp,extractplanes=r+g+b[r][g][b]`,
    '[r][g]hstack[rg]',
    `[initems]crop=${ITEM_BENCH.w}:${ITEM_BENCH.h}:${ITEM_BENCH.x}:${ITEM_BENCH.y},scale=${ITEMS_HALF.w}:${ITEMS_HALF.h}:flags=area,format=gbrp,extractplanes=r+g+b[ir][ig][ib]`,
    `[ir][ig][ib]hstack=inputs=3,pad=${ITEMS_HALF.w * 3}:${HALF.h}[items]`,
    `[inpanel]crop=${PANEL.w}:${PANEL.h}:${PANEL.x}:${PANEL.y},scale=${PANEL_HALF.w}:${PANEL_HALF.h}:flags=area,format=gbrp,extractplanes=r+g+b[pr][pg][pb]`,
    `[pr][pg][pb]hstack=inputs=3,pad=${PANEL_HALF.w * 3}:${HALF.h}[panel]`,
    `[b][items][panel]hstack=inputs=3,pad=${GROUND.w}:${HALF.h}[blue]`,
    `[bars][shop][rg][blue]vstack=inputs=4,pad=${GROUND.w}:${FRAME.height}[ground]`,
    '[strip][ground]hstack[frame]',
  ].join(';');
}

/**
 * What ffmpeg is asked for: every frame of `frameFilter` as raw bytes on stdout. With `save`, the same frames also go to a
 * lossless file. Reading that file back with `replayArgs` gives the same bytes without decoding the video again.
 */
export function readArgs(video: string, info: VideoInfo, save?: string): string[] {
  const filter = frameFilter(info);
  return [
    // Frames nothing else depends on can be skipped: the HUD changes far slower than 30 times a second.
    '-hide_banner', '-loglevel', 'error', '-y', '-skip_frame', 'noref', '-i', video,
    '-filter_complex', save ? `${filter};[frame]split[raw][kept]` : filter,
    '-map', save ? '[raw]' : '[frame]', '-f', 'rawvideo', '-',
    ...(save ? ['-map', '[kept]', '-c:v', 'ffv1', '-level', '3', '-slices', '12', '-f', 'matroska', save] : []),
  ];
}

export const replayArgs = (frames: string): string[] => ['-hide_banner', '-loglevel', 'error', '-i', frames, '-f', 'rawvideo', '-'];

/** Whether anything changed in the shop. Compression alone moves a pixel by less. */
function differs(a: Uint8Array, b: Uint8Array): boolean {
  let changed = 0;
  for (let i = 0; i < a.length; i += 7) if (Math.abs(a[i] - b[i]) > 24 && (changed += 1) > 20) return true;
  return false;
}

const PORTRAIT = 56;

/** Everyone's portrait side by side, cut from one frame. The app can do without them, so failing is not an error. */
async function portraits(video: string, info: VideoInfo, { second, places }: NonNullable<Tracked['clearest']>, signal: AbortSignal): Promise<string | undefined> {
  const inputs = places.map((_, i) => `[p${i}]`).join('');
  const filter = [
    `[0:v]null${toScreen(info)},split=${places.length}${inputs}`,
    ...places.map((place, i) => {
      const box = portraitBox(place, places[0]);
      return `[p${i}]crop=${box.w}:${box.h}:${box.x}:${box.y},scale=${PORTRAIT}:${PORTRAIT},setsar=1[q${i}]`;
    }),
    `${inputs.replaceAll('p', 'q')}hstack=inputs=${places.length}[out]`,
  ].join(';');
  const jpeg = await still(video, second, filter, signal);
  return jpeg && `data:image/jpeg;base64,${jpeg.toString('base64')}`;
}

/**
 * Reads a recording's HUD into a timeline. It decodes the whole video, about
 * a minute for a 28-minute 1440p game, at below-normal priority so it yields
 * to anything else running.
 *
 * `frames` names a file to keep the decoded frames in, for reading the same video again while working on the reader.
 * It is about 1 GB for a game, so the app itself never asks for one.
 */
export async function readTimeline(video: string, onProgress: (fraction: number) => void, signal: AbortSignal, art?: ItemArt[], champions: ChampionArt[] = [], frames?: string): Promise<Timeline & { units?: ReadUnits; noUnits?: string }> {
  const info = await videoInfo(video);
  if (!info) throw new Error('ffmpeg could not open this video.');
  if (Math.abs(info.width / info.height - SCREEN.width / SCREEN.height) > 0.01) {
    throw new Error(`This recording is ${info.width}×${info.height}. The reader only knows where things are on 16:9 screens.`);
  }
  signal.throwIfAborted();

  const lobby = showsLobby(info);
  const readings: HudReading[] = [];
  const seconds: Second[] = [];
  const shops: [number, (string | undefined)[]][] = [];
  let card: Uint8Array | undefined;
  const items: ItemsLook[] = [];
  const panels: PanelLook[] = [];
  const replay = frames !== undefined && existsSync(frames);
  // Written under another name, so that a read that was stopped never leaves half a game behind.
  const partial = frames !== undefined && !replay ? `${frames}.${process.pid}.part` : undefined;
  if (partial) mkdirSync(path.dirname(partial), { recursive: true });
  await new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpegPath(), replay ? replayArgs(frames) : readArgs(video, info, partial), { windowsHide: true, signal });
    try {
      if (child.pid) os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
    } catch { /* it still works at normal priority */ }

    const frame = new Uint8Array(FRAME.width * FRAME.height);
    const part = (x: number, top: number, width: number, height: number) => {
      const data = new Uint8Array(width * height);
      for (let y = 0; y < height; y += 1) data.set(frame.subarray((top + y) * FRAME.width + x, (top + y) * FRAME.width + x + width), y * width);
      return { data, width, height };
    };
    let filled = 0;
    child.stdout.on('data', (chunk: Buffer) => {
      for (let at = 0; at < chunk.length;) {
        const take = Math.min(frame.length - filled, chunk.length - at);
        frame.set(chunk.subarray(at, at + take), filled);
        filled += take;
        at += take;
        if (filled < frame.length) continue;
        filled = 0;
        const { others, ...own } = readHud(part(0, 0, STRIP.width, STRIP.height));
        const bars = findBars(part(STRIP.width, 0, GROUND.w, GROUND.h), GROUND);
        own.field = readField(bars);
        const second = readings.length;
        let shop: Second['shop'];
        // Smaller names than on a 1440p screen cannot be read.
        for (let i = 0; lobby && i < SHOPS; i += 1) {
          const strip = part(STRIP.width, GROUND.h + i * SHOP.h, SHOP.w, SHOP.h);
          if (!card || differs(strip.data, card)) {
            card = strip.data;
            shops.push([second + i / SHOPS, readShop(strip)]);
          }
          if (i === WITH) shop = shops.at(-1)![1];
        }
        const under = GROUND.h + SHOP.h * SHOPS;
        const plane = (column: number, row: number) => part(STRIP.width + column * HALF.w, under + row * HALF.h, HALF.w, HALF.h);
        const colours = bars.length ? { planes: [plane(0, 0), plane(1, 0), plane(0, 1)] as [Gray, Gray, Gray] } : undefined;
        seconds.push({
          units: bars.map((bar) => ({ ...bar, rgb: cutOut(colours!, bar), strip: cutStrip(colours!, bar) })),
          ...(shop ? { shop } : {}),
        });
        const beside = (x: number, { w, h }: typeof HALF) => {
          const planes = [0, 1, 2].map((i) => part(STRIP.width + HALF.w + x + i * w, under + HALF.h, w, h).data);
          return { width: w, height: h, rgb: new Uint8Array(w * h * 3).map((_, i) => planes[i % 3][Math.floor(i / 3)]) };
        };
        items.push(cutItems(beside(0, ITEMS_HALF)));
        const panel = beside(ITEMS_HALF.w * 3, PANEL_HALF);
        if (lobby && isOpen(panel)) panels.push({ at: second, picture: panel });
        readings.push(lobby ? { ...own, others } : own);
        if (readings.length % 10 === 0) onProgress(Math.min(1, readings.length / info.seconds));
      }
    });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg stopped: ${stderr.trim().split(/\r?\n/).at(-1) || code}`))));
  }).catch((error) => {
    if (partial) try { rmSync(partial, { force: true }); } catch { /* ffmpeg may still be closing it */ }
    throw error;
  });
  if (partial) renameSync(partial, frames!);

  const tracked = trackPlayers(readings);
  const timeline = buildTimeline(readings, tracked);
  if (!timeline.rounds.length) throw new Error('No TFT round counter was found in this video.');
  const offers = offersOf(shops);
  if (lobby) timeline.shops = offers;
  const parts = partsOf(art ?? []);
  for (const round of timeline.rounds) {
    if (!round.board) continue;
    const { at } = round.board;
    round.bench = readItemBench(items.slice(Math.max(0, at - LOOKS + 1), at + 1).reverse(), parts);
    await new Promise((resolve) => setImmediate(resolve));
  }
  if (tracked.clearest) timeline.portraits = await portraits(video, info, tracked.clearest, signal);
  // This takes seconds, and the window must not freeze meanwhile.
  try {
    const units = await findUnits(timeline.rounds, seconds, art, async () => {
      signal.throwIfAborted();
      await new Promise((resolve) => setImmediate(resolve));
    });
    const bought = offers.flatMap(({ cards, bought: taken }) => taken.map(([i, at]): [number, string] => [at, cards[i]]));
    const fought = readFights(panels, timeline.rounds, champions);
    return { ...timeline, units: { units, bought, ...(fought.length ? { fought } : {}) } };
  } catch (error) {
    signal.throwIfAborted();
    // The rounds, gold and health are worth keeping without them.
    return { ...timeline, noUnits: `Your units could not be read: ${error instanceof Error ? error.message : String(error)}` };
  }
}
