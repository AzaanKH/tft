import { createHash } from 'node:crypto';
import path from 'node:path';
import { clientFromEnv } from '../kb/riotClient';
import { createApps } from './apps';
import { createChats } from './chat';
import { referenceFrom } from './guideEvidence';
import { claim } from './claim';
import { duration, ffmpegVersion, filmstrip, meanLuma, probeEncoder, remuxToMp4, startRecording, still, thumbnail, unitPicture } from './ffmpeg';
import { findMatch, otherBoards } from './link';
import { createGameFinder } from './process';
import { loadAugments, readAugments, type Art } from './reader/augments';
import { loadItems, type ItemArt } from './reader/items';
import { loadChampions, type ChampionArt } from './reader/panel';
import { readTimeline } from './reader/read';
import { STILL } from './stills';
import { importFiles } from './importFiles';
import { eraseGame, type Capture } from './routes';
import { CaptureService, type Linker } from './service';
import { RecordingStore } from './store';

/**
 * The capture service wired to the real ffmpeg, process list and Riot API.
 * Paths are absolute from `root` (the project folder), because the desktop
 * app can start at Windows sign-in with some other working directory.
 * Fails when another Hexline has the recordings folder.
 */
export async function createCapture(root: string, recordingsDir = path.join(root, 'recordings')): Promise<Capture> {
  await claim(recordingsDir);
  try {
    process.loadEnvFile(path.join(root, '.env'));
  } catch { /* linking reports the missing key */ }

  let linker: Linker | undefined;
  let linkerProblem: string | undefined;
  try {
    const client = clientFromEnv();
    linker = {
      async account(riotId) {
        const [gameName, tagLine] = riotId.split('#');
        const account = await client.account(gameName, tagLine);
        return { puuid: account.puuid, riotId: `${account.gameName}#${account.tagLine}` };
      },
      find: (puuid, recording) => findMatch(client, puuid, recording),
      lobby: async (matchId, placement) => otherBoards((await client.match(matchId)).info, placement),
    };
  } catch (error) {
    linkerProblem = error instanceof Error ? error.message : String(error);
  }

  /** Loaded when they are first needed. */
  let items: ItemArt[] | undefined;
  let champions: ChampionArt[] | undefined;
  let augments: Art | null | undefined;
  const augmentArt = () => (augments === undefined ? augments = loadAugments(data) ?? null : augments) ?? undefined;
  const data = path.join(root, 'public', 'data');
  const usual = path.resolve(recordingsDir) === path.join(root, 'recordings');
  // Two capture libraries could have different games with the same timestamp, so each had its own reviews.
  const guided = path.join(root, 'data', 'guided', ...(usual ? [] : [createHash('sha256').update(path.resolve(recordingsDir)).digest('hex')]));
  importFiles(recordingsDir, guided, { file: path.join(root, 'data', 'capture-settings.json'), shared: !usual });
  const store = new RecordingStore(recordingsDir);
  store.check();
  const service = new CaptureService(store, {
    findGame: createGameFinder(),
    record: startRecording,
    remux: remuxToMp4,
    duration,
    thumbnail,
    filmstrip,
    meanLuma,
    probeEncoder: () => probeEncoder(),
    ffmpegVersion,
    readTimeline: (video, onProgress, signal) => readTimeline(video, onProgress, signal, items ??= loadItems(data), champions ??= loadChampions(data)),
    augments: {
      art: () => augmentArt()?.patch,
      read: async (video, timeline, signal) => { const art = augmentArt(); return art && readAugments(video, timeline, art, signal); },
    },
    championOf: (id) => (champions ??= loadChampions(data)).find((c) => c.id === id)?.name,
    unitPicture,
    still: (video, second, signal) => still(video, second, STILL, signal),
    linker,
    linkerProblem,
  });
  const apps = createApps(root);
  const chats = createChats({ store, coach: apps.server, gameRunning: () => service.state().gameRunning,
    reference: referenceFrom(data) });
  service.erase = (id) => eraseGame({ service, chats }, id);
  return { service, store, apps, chats };
}
