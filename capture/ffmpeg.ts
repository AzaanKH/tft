import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { READ_LATE, type Encoder, type Filmstrip } from '../src/capture/api';

export { ENCODER_LABEL, type Encoder } from '../src/capture/api';

/** Hardware encoders first; libx264 is the CPU fallback. */
export const ENCODERS: readonly Encoder[] = ['h264_nvenc', 'h264_amf', 'h264_qsv', 'libx264'];

export const ffmpegPath = () => process.env.FFMPEG_PATH || 'ffmpeg';

/**
 * Encoder options. ddagrab produces frames on the GPU (D3D11): NVENC and AMF
 * take them directly, the others need them copied to system memory first.
 */
function encoderArgs(encoder: Encoder): string[] {
  switch (encoder) {
    case 'h264_nvenc': return ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '23'];
    case 'h264_amf': return ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', '22', '-qp_p', '24'];
    case 'h264_qsv': return ['-vf', 'hwdownload,format=bgra,format=nv12', '-c:v', 'h264_qsv', '-global_quality', '23'];
    case 'libx264': return ['-vf', 'hwdownload,format=bgra', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p'];
  }
}

export interface RecordOptions {
  encoder: Encoder;
  output: string;
  /** Monitor index for Desktop Duplication: 0 is the primary display. */
  monitor?: number;
  framerate?: number;
  /** Stop after this many seconds (test clips). */
  seconds?: number;
}

/**
 * Records a monitor with Desktop Duplication (ddagrab). TFT runs fullscreen or
 * borderless, so the monitor is the game. Output is Matroska: unlike MP4 it
 * stays playable if ffmpeg is killed mid-game, and it is remuxed to MP4 after.
 */
export function recordArgs({ encoder, output, monitor = 0, framerate = 30, seconds }: RecordOptions): string[] {
  return [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', `ddagrab=output_idx=${monitor}:framerate=${framerate}`,
    ...encoderArgs(encoder),
    ...(seconds ? ['-t', String(seconds)] : []),
    output,
  ];
}

function run(args: string[], timeoutMs = 30_000): Promise<{ code: number | null; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(ffmpegPath(), args, { windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d; });
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, stderr: String(e) }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stderr }); });
  });
}

export async function ffmpegVersion(): Promise<string | undefined> {
  return new Promise((resolve) => {
    const child = spawn(ffmpegPath(), ['-hide_banner', '-version'], { windowsHide: true });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('error', () => resolve(undefined));
    child.on('close', (code) => resolve(code === 0 ? out.match(/ffmpeg version (\S+)/)?.[1] : undefined));
  });
}

/**
 * The first encoder that can actually record this desktop: listing an encoder
 * only means ffmpeg was built with it, not that this machine has the GPU.
 */
export async function probeEncoder(candidates: readonly Encoder[] = ENCODERS): Promise<Encoder | undefined> {
  for (const encoder of candidates) {
    const args = recordArgs({ encoder, output: 'unused' }).slice(0, -1);
    const { code } = await run([...args, '-t', '0.5', '-f', 'null', '-'], 15_000);
    if (code === 0) return encoder;
  }
  return undefined;
}

export interface Recording {
  /** Resolves when ffmpeg exits, with its exit code and any error text. */
  done: Promise<{ code: number | null; stderr: string }>;
  /** Asks ffmpeg to finish the file cleanly, killing it if it does not within 10 seconds. */
  stop(): Promise<void>;
}

export function startRecording(options: RecordOptions): Recording {
  const child = spawn(ffmpegPath(), recordArgs(options), { windowsHide: true });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const done = new Promise<{ code: number | null; stderr: string }>((resolve) => {
    child.on('error', (e) => resolve({ code: -1, stderr: String(e) }));
    child.on('close', (code) => resolve({ code, stderr }));
  });
  return {
    done,
    async stop() {
      if (child.exitCode !== null) return;
      child.stdin.write('q');
      const timer = setTimeout(() => child.kill(), 10_000);
      await done;
      clearTimeout(timer);
    },
  };
}

/** Matroska to MP4 without re-encoding, with the index up front so the browser can seek at once. */
export async function remuxToMp4(input: string, output: string): Promise<boolean> {
  const { code } = await run(['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-c', 'copy', '-movflags', '+faststart', output], 300_000);
  if (code !== 0 || !existsSync(output)) return false;
  try { rmSync(input, { force: true }); } catch { /* something has it open; it goes when the recording is deleted */ }
  return true;
}

/** Length in seconds. Unknown for a Matroska file that was cut off. */
export async function duration(video: string): Promise<number | undefined> {
  // Without an output, ffmpeg describes the file and stops.
  const { stderr } = await run(['-hide_banner', '-i', video], 30_000);
  const [, h, m, s] = stderr.match(/Duration: (\d+):(\d+):([\d.]+)/) ?? [];
  return s === undefined ? undefined : Number(h) * 3600 + Number(m) * 60 + Number(s);
}

/** One picture from a video as a JPEG. `graph` is an ffmpeg filter graph from [0:v] to [out]. Undefined when there is no frame there. */
export function still(input: string, atSeconds: number, graph: string, signal?: AbortSignal): Promise<Buffer | undefined> {
  return new Promise((resolve) => {
    const child = spawn(ffmpegPath(), [
      // A kept picture has no time to seek in: ffmpeg returns nothing even for second 0.
      '-hide_banner', '-loglevel', 'error', ...(atSeconds > 0 ? ['-ss', String(atSeconds)] : []), '-i', input,
      '-filter_complex', graph, '-map', '[out]', '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '3', '-f', 'image2pipe', '-',
    ], { windowsHide: true, signal });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (d: Buffer) => chunks.push(d));
    child.stderr.resume();
    child.on('error', () => resolve(undefined));
    child.on('close', (code) => resolve(code === 0 && chunks.length ? Buffer.concat(chunks) : undefined));
  });
}

/** One of your units with a little of what is around it, given where its health bar is on a 2560×1440 screen. */
export function unitPicture(input: string, { at, x, y }: { at: number; x: number; y: number }, signal?: AbortSignal): Promise<Buffer | undefined> {
  const [w, h] = [220, 220];
  const [left, top] = [Math.min(2560 - w, Math.max(0, x - w / 2)), Math.min(1440 - h, Math.max(0, y - 16))].map((v) => 2 * Math.round(v / 2));
  return still(input, at + READ_LATE, `[0:v]scale=2560:1440:flags=bicubic,crop=${w}:${h}:${left}:${top}[out]`, signal);
}

const FRAME_SECONDS = 90;

/**
 * One frame from the middle of every FRAME_SECONDS, found by seeking instead of decoding the entire recording. Not a set
 * number per recording: while the rest of a game is hidden, the share shown so far would tell how long it is.
 */
export async function filmstrip(input: string, seconds: number, signal: AbortSignal): Promise<Filmstrip | undefined> {
  const count = Math.max(1, Math.round(seconds / FRAME_SECONDS));
  const frames: string[] = [];
  for (let i = 0; i < count; i++) {
    if (signal.aborted) return;
    const jpeg = await still(input, Math.min((i + 0.5) * FRAME_SECONDS, seconds / 2 + i * FRAME_SECONDS), '[0:v]scale=192:-2[out]', signal);
    if (!jpeg) return;
    frames.push(`data:image/jpeg;base64,${jpeg.toString('base64')}`);
  }
  return { every: FRAME_SECONDS, frames };
}

export async function thumbnail(input: string, atSeconds: number, output: string): Promise<boolean> {
  const { code } = await run(['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(Math.max(0, atSeconds)), '-i', input,
    '-frames:v', '1', '-vf', 'scale=480:-2', output]);
  return code === 0 && existsSync(output);
}

/**
 * Average brightness (0–255) of a still image. Desktop Duplication returns
 * black frames for some exclusive-fullscreen games and protected content, so
 * a near-zero value means the capture saw nothing.
 */
export async function meanLuma(image: string): Promise<number | undefined> {
  const { stderr } = await run(['-hide_banner', '-loglevel', 'info', '-i', image,
    '-vf', 'signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-f', 'null', '-']);
  const value = Number(stderr.match(/lavfi\.signalstats\.YAVG=([\d.]+)/)?.[1]);
  return Number.isFinite(value) ? value : undefined;
}
