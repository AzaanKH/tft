import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { BEFORE, DB_FILE, Saved, type Kind } from './db';

interface Old { kind: Kind; game: string; file: string; /** Only copied: another recordings folder uses it too. */ shared?: boolean }

const OF_GAME = /^([0-9_-]{19}|games)(?:\.(timeline|units|chat|notes|facts|fights))?\.json$/;
const OF_PLAYER = /^(lessons|corrections|focus|named-units)\.json$/;
const GUIDED = /^([0-9_-]{19})(?:\.archive\.(\d+))?\.json$/;
const names = (dir?: string) => (dir && existsSync(dir) ? readdirSync(dir) : []);

/** The files earlier versions kept everything in. */
function oldFiles(dir: string, guided?: string, settings?: { file: string; shared: boolean }): Old[] {
  return [
    ...names(dir).flatMap((name): Old[] => {
      const file = path.join(dir, name);
      const player = OF_PLAYER.exec(name)?.[1] as Kind | undefined;
      if (player) return [{ kind: player, game: '', file }];
      const [, game, kind] = OF_GAME.exec(name) ?? [];
      return game && (kind || game !== 'games') ? [{ kind: (kind ?? 'game') as Kind, game, file }] : [];
    }),
    ...names(guided).flatMap((name): Old[] => {
      const [, game, archived] = GUIDED.exec(name) ?? [];
      return game ? [{ kind: archived ? `guided-archive-${Number(archived)}` : 'guided', game, file: path.join(guided!, name) }] : [];
    }),
    ...(settings && existsSync(settings.file) ? [{ kind: 'settings' as const, game: '', file: settings.file, shared: settings.shared }] : []),
  ];
}

/**
 * Moves what earlier versions saved in many small files into the database. Only for the one Hexline that has claimed the folder.
 * The database appears under its name once all of it is in, and the files move to a folder beside it after that. So whenever
 * this stops, nothing is lost and the next start goes on. What is in the database already is never written over.
 */
export function importFiles(dir: string, guided?: string, settings?: { file: string; shared: boolean }): number {
  const final = path.join(dir, DB_FILE), fresh = !existsSync(final);
  const old = oldFiles(dir, guided, settings).filter((f) => fresh || !f.shared);
  if (!old.length) return 0;
  const building = `${DB_FILE}.new`;
  if (fresh) for (const left of [building, `${building}-journal`]) rmSync(path.join(dir, left), { force: true });
  const db = new Saved(dir, fresh ? building : DB_FILE);
  try {
    db.whole(() => {
      for (const { kind, game, file } of old) {
        // As it is, even if it is damaged: then it is reported when it is used, as before.
        const json = readFileSync(file, 'utf8');
        db.add(kind, game, json, statSync(file).mtimeMs);
        if (fresh && db.read(kind, game) !== json) throw new Error(`${path.basename(file)} could not be moved into the database.`);
      }
    });
  } finally { db.close(); }
  if (fresh) renameSync(path.join(dir, building), final);
  for (const { kind, file, shared } of old) {
    const away = path.join(dir, BEFORE, ...(kind.startsWith('guided') ? ['guided'] : []));
    mkdirSync(away, { recursive: true });
    const to = path.join(away, path.basename(file));
    try {
      if (shared) copyFileSync(file, to);
      else renameSync(file, existsSync(to) ? `${to}.${Date.now()}` : to);
    } catch {
      // Something has it open, or it is on another drive. It is in the database, and the next start tries again.
    }
  }
  return old.length;
}
