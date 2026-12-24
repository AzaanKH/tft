import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { still } from '../capture/ffmpeg';
import { nameUnits } from '../capture/names';
import { RecordingStore } from '../capture/store';
import type { ExplorerData } from '../src/explorer/data';
import type { Games } from './games';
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
const store = new RecordingStore(fileURLToPath(new URL('../recordings', import.meta.url)));
const games: Games = {
  list: () => store.list(),
  timeline: (id) => store.timeline(id),
  units: async (id) => {
    const [read, timeline] = [store.units(id), store.timeline(id)];
    return read && timeline && nameUnits(id, read, timeline.rounds, store.named());
  },
  // A game can be reviewed without them. The app says so when they cannot be read.
  lessons: () => { try { return store.lessons(); } catch { return []; } },
  frame: (recording, second) => still(store.pathOf(recording.file), second, `[0:v]scale=${FRAME_WIDTH}:-2[out]`),
};

try {
  const snapshot = loadSnapshot();
  // Serves the stateless 2026-07-28 protocol, and the older handshake to clients that still open with it.
  serveStdio(() => makeCoach(snapshot, games));
} catch (error) {
  console.error('Hexline coach could not start. Check the snapshot with npm run kb -- export.', error);
  process.exitCode = 1;
}
