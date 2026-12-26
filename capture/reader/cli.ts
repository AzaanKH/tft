import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { settle } from '../names';
import { createGameFinder } from '../process';
import { loadItems } from './items';
import { loadChampions } from './panel';
import { readArgs, readTimeline } from './read';
import { SCREEN } from './hud';

const USAGE = `Usage: npm run read -- <video> [<video> ...] [--out data/reads] [--fresh]

  Reads recordings the way the app does, to try out changes to the reader. Results go to --out, never to recordings/.
  The first read of a video keeps its decoded frames in data/frames, about 1 GB for a game, and later reads start from
  those. They are made again when the video or what ffmpeg is asked for changes, or with --fresh.`;

/** Smaller videos are scaled up first, in steps of their own. */
const SIZES = [SCREEN, { width: 1920, height: 1080 }];

/** The frames of this video, made the way the reader makes them now. Anything that changes them changes the name. */
export function framesName(video: string, { size, mtimeMs }: { size: number; mtimeMs: number }): string {
  const key = createHash('sha256').update(JSON.stringify([SIZES.map((s) => readArgs('', { ...s, seconds: 0 }, 'kept')), size, mtimeMs])).digest('hex').slice(0, 12);
  return `${path.parse(video).name}.${key}.mkv`;
}

/** Writes what the app would save for this video, without the stamp (`of`) its store ties the two files together with. Units from an earlier read go when this one has none. */
export async function saveRead(out: string, name: string, { units, noUnits: _, ...timeline }: Awaited<ReturnType<typeof readTimeline>>): Promise<void> {
  writeFileSync(path.join(out, `${name}.timeline.json`), JSON.stringify(timeline));
  const file = path.join(out, `${name}.units.json`);
  if (units) writeFileSync(file, JSON.stringify(await settle(units, timeline.rounds)));
  else rmSync(file, { force: true });
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string', default: path.join('data', 'reads') }, fresh: { type: 'boolean', default: false } },
  });
  if (!positionals.length) { console.log(USAGE); return; }
  // The app keeps its own results next to the videos, under the same names.
  if (positionals.some((video) => path.relative(path.dirname(video), values.out) === '')) throw new Error('--out cannot be the folder the videos are in.');
  const kept = path.join('data', 'frames');
  mkdirSync(kept, { recursive: true });
  mkdirSync(values.out, { recursive: true });
  const [items, champions] = [loadItems(path.join('public', 'data')), loadChampions(path.join('public', 'data'))];
  const findGame = createGameFinder();
  for (const video of positionals) {
    if (await findGame() !== undefined) throw new Error('TFT is running. Reading a video would slow the game down.');
    const { name } = path.parse(video);
    const frames = framesName(video, statSync(video));
    // Frames of this video that no longer fit, so that each video keeps one set.
    for (const file of readdirSync(kept)) {
      const old = file.startsWith(`${name}.`) && /^[0-9a-f]{12}\.mkv$/.test(file.slice(name.length + 1));
      const unfinished = file.startsWith(`${name}.`) && file.endsWith('.part');
      if (unfinished || (old && (values.fresh || file !== frames))) {
        try { rmSync(path.join(kept, file)); } catch { /* another read is using it */ }
      }
    }
    const started = performance.now();
    const read = await readTimeline(video, () => {}, new AbortController().signal, items, champions, path.join(kept, frames));
    await saveRead(values.out, name, read);
    console.log(`${name}: ${read.rounds.length} rounds, ${read.units?.units.length ?? 0} units, ${((performance.now() - started) / 1000).toFixed(1)}s${read.noUnits ? `. ${read.noUnits}` : ''}`);
  }
}

if (process.argv[1] && /reader[\\/]cli\.ts$/.test(process.argv[1])) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
