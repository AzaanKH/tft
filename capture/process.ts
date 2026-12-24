import { execFile } from 'node:child_process';
import { open } from 'node:fs/promises';
import path from 'node:path';

/** TFT's own client. One program for the lobby and the games, and it stays open in between. */
export const TFT_PROCESS = 'TFTClient-Win64-Shipping.exe';
/** The League game client, which is only open during a game. TFT ran in it before it had its own. */
export const LEAGUE_PROCESS = 'League of Legends.exe';

/**
 * PID of `image` in `tasklist /FO CSV /NH` output, or undefined. When nothing
 * matches, tasklist prints an INFO line instead of CSV.
 */
export function parseTasklist(csv: string, image: string): number | undefined {
  for (const line of csv.split(/\r?\n/)) {
    const cells = line.match(/"([^"]*)"/g)?.map((c) => c.slice(1, -1));
    if (cells && cells[0]?.toLowerCase() === image.toLowerCase()) {
      const pid = Number(cells[1]);
      if (Number.isInteger(pid)) return pid;
    }
  }
  return undefined;
}

/** Fails when Windows does not answer, which is not the same as the program being closed. */
function findProcess(image: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    execFile('tasklist', ['/FO', 'CSV', '/NH', '/FI', `IMAGENAME eq ${image}`], { windowsHide: true }, (error, stdout) => {
      if (error) reject(error);
      else resolve(parseTasklist(stdout, image));
    });
  });
}

/** The log TFT's client writes. It starts a new one every time it opens. */
export const tftLog = () => path.join(process.env.LOCALAPPDATA ?? '', 'TFT', 'Saved', 'Logs', 'TFT.log');

// A game's map is loaded from a server ("LoadMap: 1.2.3.4:5/…"), the lobby's from this computer ("LoadMap: /Game/…").
// Matched from the start of the line, so that nothing quoted further along counts. What follows can hold a key to the
// game: only the first character is looked at, and nothing is kept.
const MAP_LOADED = /^\[[^\]\n]*\]\[[^\]\n]*\]LogLoad: LoadMap: (\S)/gm;
const CHUNK = 1 << 20;

/** Follows a log as it grows, reading only what is new. */
export class MatchLog {
  private at = 0;
  private rest = '';
  private inMatch?: boolean;

  constructor(private readonly file: string) {}

  /** Whether the last map loaded is a game's. Undefined before the first one. Fails when the log can't be read. */
  async read(): Promise<boolean | undefined> {
    const log = await open(this.file, 'r');
    try {
      const { size } = await log.stat();
      // Shorter than what was read of it: a new one.
      if (size < this.at) { this.at = 0; this.rest = ''; this.inMatch = undefined; }
      const buffer = Buffer.alloc(Math.min(CHUNK, size - this.at));
      while (this.at < size) {
        const { bytesRead } = await log.read(buffer, 0, Math.min(buffer.length, size - this.at), this.at);
        if (!bytesRead) break;
        this.at += bytesRead;
        const text = this.rest + buffer.toString('latin1', 0, bytesRead);
        const end = text.lastIndexOf('\n') + 1;
        this.rest = text.slice(end);
        for (const [, first] of text.slice(0, end).matchAll(MAP_LOADED)) this.inMatch = first !== '/';
      }
      return this.inMatch;
    } finally {
      await log.close();
    }
  }
}

/** How long TFT can be open without its log telling where you are. It normally takes a few seconds. */
export const LOG_WAIT_MS = 60_000;

export interface GameFinderDeps {
  find(image: string): Promise<number | undefined>;
  log: string;
  now(): number;
}

/** Tells whether a game is being played: the PID of the program it runs in, or undefined in the lobby and when TFT is closed. */
export function createGameFinder({ find = findProcess, log = tftLog(), now = Date.now }: Partial<GameFinderDeps> = {}): () => Promise<number | undefined> {
  let tft: { pid: number; since: number; log: MatchLog; known?: boolean } | undefined;
  let last: number | undefined;
  let looking: Promise<number | undefined> | undefined;

  const look = async () => {
    const pid = await find(TFT_PROCESS);
    if (pid === undefined) {
      tft = undefined;
      return find(LEAGUE_PROCESS);
    }
    if (tft?.pid !== pid) {
      // Just opened, perhaps: the log can still be the one from last time. The next look reads it.
      tft = { pid, since: now(), log: new MatchLog(log) };
      return undefined;
    }
    // When one read fails, the answer from before stands.
    tft.known = await tft.log.read().catch(() => undefined) ?? tft.known;
    // A log that says nothing must not cost you the recording: from then on, TFT being open counts as a game.
    return tft.known ?? now() - tft.since >= LOG_WAIT_MS ? pid : undefined;
  };

  return () => looking ??= look().then((pid) => (last = pid), () => last).finally(() => { looking = undefined; });
}
