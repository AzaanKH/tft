import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { still } from '../capture/ffmpeg';
import { nameRecording } from '../capture/names';
import { createGameFinder } from '../capture/process';
import { pictureAt } from '../capture/stills';
import { RecordingStore } from '../capture/store';
import { timelineWithStars } from '../capture/stars';
import type { ExplorerData } from '../src/explorer/data';
import type { Games } from './games';
import { guidedServer } from './guided';
import { makeCoach } from './tools';

// Pin one export for the lifetime of this process. Recordings are read from disk as asked. No live client, Riot key or network listener.
const base = new URL('../public/data/', import.meta.url);
function loadSnapshot(): ExplorerData {
  const index = JSON.parse(readFileSync(new URL('index.json', base), 'utf8'));
  const patch = index.patches?.[0];
  if (typeof patch !== 'string' || !/^[0-9]+(?:\.[0-9]+)+[a-z]?$/.test(patch)) throw new Error('Invalid patch index');
  const data = JSON.parse(readFileSync(new URL(`${patch}.json`, base), 'utf8'));
  if (data.patch !== patch || !data.boards?.length || !Number.isSafeInteger(data.generatedAt)) throw new Error('Invalid snapshot');
  return data;
}

/** Wide enough to read items and the shop, and about the largest picture models take without shrinking it. */
const FRAME_WIDTH = 1568;
let snapshot: ExplorerData;
const guided = process.argv[2] === '--guided';
const store = new RecordingStore(guided ? process.argv[3] : fileURLToPath(new URL('../recordings', import.meta.url)));
const games: Games = {
  list: () => store.list(),
  timeline: (id) => timelineWithStars(store, id),
  units: (id) => nameRecording(store, id, (unit) => snapshot.units.find((u) => u.id === unit)?.name),
  // A game can be reviewed without them. The app says so when they cannot be read.
  lessons: () => { try { return store.lessons(); } catch { return []; } },
  corrections: () => { try { return store.corrections(); } catch { return []; } },
  facts: (id) => { try { return store.facts(id); } catch { return {}; } },
  shown: (recording, second) => pictureAt(store, recording, second)?.shown,
  frame: async (recording, second, enlargeBench) => {
    const from = pictureAt(store, recording, second);
    return from && still(from.file, from.at, enlargeBench
    ? `[0:v]split[full][bench];[full]scale=${FRAME_WIDTH}:-2[view];[bench]crop=iw*0.68:ih*0.20:iw*0.16:ih*0.61,scale=${FRAME_WIDTH}:-2[detail];[view][detail]vstack[out]`
    : `[0:v]scale=${FRAME_WIDTH}:-2[out]`);
  },
};

const findGame = createGameFinder();
/** Asks twice, as the first look at a TFT that has just been found does not read its log yet. */
const playing = async () => (await findGame() ?? await findGame()) !== undefined;

try {
  if (guided) {
    const [, , , , id, seconds, receipt] = process.argv;
    serveStdio(() => guidedServer(games, playing, id, seconds, receipt));
  } else {
    snapshot = loadSnapshot();
    // Serves the stateless 2026-07-28 protocol, and the older handshake to clients that still open with it.
    serveStdio(() => makeCoach(snapshot, games, playing));
  }
} catch (error) {
  console.error('Hexline coach could not start. Check the snapshot with npm run kb -- export.', error);
  process.exitCode = 1;
}
