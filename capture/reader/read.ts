import { spawn } from 'node:child_process';
import os from 'node:os';
import type { Timeline } from '../../src/capture/api';
import { ffmpegPath, still } from '../ffmpeg';
import { BLUE_REGION, portraitBox, readHud, REGIONS, SCREEN, STRIP, type HudReading } from './hud';
import { trackPlayers, type Tracked } from './players';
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

/** One frame per second, cut down to the HUD regions and stacked into a single grayscale strip. */
export function stripFilter({ width, height }: Pick<VideoInfo, 'width' | 'height'>): string {
  const regions = Object.entries(REGIONS);
  const resize = toScreen({ width, height });
  return [
    `[0:v]fps=1${resize},split=${regions.length}${regions.map((_, i) => `[in${i}]`).join('')}`,
    ...regions.map(([name, r], i) => `[in${i}]crop=${r.w}:${r.h}:${r.x}:${r.y},${name === BLUE_REGION ? 'format=gbrp,extractplanes=b' : 'format=gray'},pad=${STRIP.width}:${r.h}[out${i}]`),
    `${regions.map((_, i) => `[out${i}]`).join('')}vstack=inputs=${regions.length}[strip]`,
  ].join(';');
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
 */
export async function readTimeline(video: string, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<Timeline> {
  const info = await videoInfo(video);
  if (!info) throw new Error('ffmpeg could not open this video.');
  if (Math.abs(info.width / info.height - SCREEN.width / SCREEN.height) > 0.01) {
    throw new Error(`This recording is ${info.width}×${info.height}. The reader only knows where things are on 16:9 screens.`);
  }
  signal.throwIfAborted();

  const lobby = showsLobby(info);
  const readings: HudReading[] = [];
  await new Promise<void>((resolve, reject) => {
    // Frames nothing else depends on can be skipped: the HUD changes far slower than 30 times a second.
    const child = spawn(ffmpegPath(), [
      '-hide_banner', '-loglevel', 'error', '-skip_frame', 'noref', '-i', video,
      '-filter_complex', stripFilter(info), '-map', '[strip]', '-f', 'rawvideo', '-',
    ], { windowsHide: true, signal });
    try {
      if (child.pid) os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
    } catch { /* it still works at normal priority */ }

    const frame = new Uint8Array(STRIP.width * STRIP.height);
    let filled = 0;
    child.stdout.on('data', (chunk: Buffer) => {
      for (let at = 0; at < chunk.length;) {
        const take = Math.min(frame.length - filled, chunk.length - at);
        frame.set(chunk.subarray(at, at + take), filled);
        filled += take;
        at += take;
        if (filled < frame.length) continue;
        filled = 0;
        const { others, ...own } = readHud({ data: frame, ...STRIP });
        readings.push(lobby ? { ...own, others } : own);
        if (readings.length % 10 === 0) onProgress(Math.min(1, readings.length / info.seconds));
      }
    });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg stopped: ${stderr.trim().split(/\r?\n/).at(-1) || code}`))));
  });

  const tracked = trackPlayers(readings);
  const timeline = buildTimeline(readings, tracked);
  if (!timeline.rounds.length) throw new Error('No TFT round counter was found in this video.');
  if (tracked.clearest) timeline.portraits = await portraits(video, info, tracked.clearest, signal);
  signal.throwIfAborted();
  return timeline;
}
