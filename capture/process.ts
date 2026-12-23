import { execFile } from 'node:child_process';

/** The game client process, shared by League and TFT; which one it was is settled when the match is linked. */
export const GAME_PROCESS = 'League of Legends.exe';

/**
 * PID of `image` in `tasklist /FO CSV /NH` output, or undefined. When nothing
 * matches, tasklist prints an INFO line instead of CSV.
 */
export function parseTasklist(csv: string, image = GAME_PROCESS): number | undefined {
  for (const line of csv.split(/\r?\n/)) {
    const cells = line.match(/"([^"]*)"/g)?.map((c) => c.slice(1, -1));
    if (cells && cells[0]?.toLowerCase() === image.toLowerCase()) {
      const pid = Number(cells[1]);
      if (Number.isInteger(pid)) return pid;
    }
  }
  return undefined;
}

export function findGame(image = GAME_PROCESS): Promise<number | undefined> {
  return new Promise((resolve) => {
    execFile('tasklist', ['/FO', 'CSV', '/NH', '/FI', `IMAGENAME eq ${image}`], { windowsHide: true }, (error, stdout) => {
      resolve(error ? undefined : parseTasklist(stdout, image));
    });
  });
}
