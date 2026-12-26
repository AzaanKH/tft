import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createGameFinder } from '../process';
import { loadItems } from './items';
import { loadChampions } from './panel';
import { frameFilter, readTimeline } from './read';
import { SCREEN } from './hud';

const USAGE = `Usage: npm run read -- <video> [<video> ...] [--out data/reads] [--fresh]

  Reads recordings the way the app does, to try out changes to the reader. Results go to --out, never to recordings/.
  The first read of a video keeps its decoded frames in data/frames, about 1 GB for a game, and later reads start from
  those. They are made again when the video or the parts cut from it change, or with --fresh.`;

/** The frames of this video, cut the way the reader cuts them now. Anything that changes them changes the name. */
export function framesName(video: string, { size, mtimeMs }: { size: number; mtimeMs: number }): string {
  const key = createHash('sha256').update(JSON.stringify([frameFilter(SCREEN), size, mtimeMs])).digest('hex').slice(0, 12);
  return `${path.parse(video).name}.${key}.mkv`;
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string', default: path.join('data', 'reads') }, fresh: { type: 'boolean', default: false } },
  });
  if (!positionals.length) { console.log(USAGE); return; }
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
    const { units, noUnits, ...timeline } = await readTimeline(video, () => {}, new AbortController().signal, items, champions, path.join(kept, frames));
    writeFileSync(path.join(values.out, `${name}.timeline.json`), JSON.stringify(timeline));
    if (units) writeFileSync(path.join(values.out, `${name}.units.json`), JSON.stringify(units));
    console.log(`${name}: ${timeline.rounds.length} rounds, ${units?.units.length ?? 0} units, ${((performance.now() - started) / 1000).toFixed(1)}s${noUnits ? `. ${noUnits}` : ''}`);
  }
}

if (process.argv[1] && /reader[\\/]cli\.ts$/.test(process.argv[1])) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
