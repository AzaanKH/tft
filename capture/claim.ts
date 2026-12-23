import { createHash } from 'node:crypto';
import { mkdirSync, realpathSync } from 'node:fs';
import { createServer } from 'node:net';

/**
 * Makes this the only Hexline that writes to a recordings folder. Two would both record the same game, take each other's
 * unfinished recording for one a crash left behind, and write over each other's reviews.
 * The claim is a named pipe, which Windows gives to one process and takes back however that ends. A lock file would stay behind after a crash.
 */
export async function claim(dir: string): Promise<() => void> {
  // Recording is for Windows only.
  if (process.platform !== 'win32') return () => {};
  mkdirSync(dir, { recursive: true });
  const name = createHash('sha256').update(realpathSync.native(dir).toLowerCase()).digest('hex').slice(0, 32);
  const pipe = createServer((socket) => socket.destroy());
  await new Promise<void>((resolve, reject) => {
    pipe.once('error', () => reject(new Error('Hexline is already open: the desktop app in the tray, or another "npm run capture". Close that one first.')));
    pipe.listen(`\\\\.\\pipe\\hexline-${name}`, resolve);
  });
  pipe.unref();
  return () => { pipe.close(); };
}
