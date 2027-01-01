import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DB_FILE = 'hexline.sqlite';
export const BACKUP_FILE = 'hexline.backup.sqlite';
/** Where the files from before there was a database are kept. */
export const BEFORE = 'before-database';
const VERSION = 1;
/** Only Hexline writes here, and the coach only reads, so nobody waits long. */
const WAIT_MS = 250;

/** `games` is a readable overview for anyone who opens the file in a database viewer. */
const SCHEMA = `
CREATE TABLE saved (
  kind TEXT NOT NULL,
  game TEXT NOT NULL DEFAULT '',
  json TEXT NOT NULL,
  changed INTEGER NOT NULL,
  PRIMARY KEY (kind, game)
);
CREATE INDEX saved_game ON saved (game);
CREATE VIEW games AS
  SELECT game AS id, datetime(json ->> '$.startedAt' / 1000, 'unixepoch', 'localtime') AS played, json ->> '$.patch' AS patch,
    json ->> '$.match.placement' AS place, json ->> '$.match.level' AS level
  FROM saved WHERE kind = 'game' AND json_valid(json) ORDER BY id DESC;
PRAGMA user_version = ${VERSION};
`;

/** Everything Hexline saves as one piece. Without a game it is about the player. */
export type Kind = 'game' | 'timeline' | 'units' | 'chat' | 'notes' | 'facts' | 'fights' | 'quick' | 'guided' | `guided-archive-${number}`
  | 'lessons' | 'corrections' | 'focus' | 'named-units' | 'settings';

/** The file it was before there was a database. */
export const fileOf = (kind: Kind, game = '') => (!game ? `${kind}.json` : kind === 'game' ? `${game}.json` : `${game}.${kind}.json`);

const inUse = (error: unknown) => [5, 6].includes(((error as { errcode?: number }).errcode ?? 0) & 0xff);
function explained<T>(work: () => T): T {
  try { return work(); }
  catch (error) { throw inUse(error) ? new Error(`Another program is using ${DB_FILE} in your recordings folder.`) : error; }
}

const open = new Set<Saved>();
/** Windows deletes no folder with an open database in it. */
export const closeAll = () => { for (const saved of [...open]) saved.close(); };

/** What Hexline knows about the player and their games: one SQLite file on their computer, beside the videos. */
export class Saved {
  private db?: DatabaseSync;
  readonly file: string;

  constructor(private readonly dir: string, name = DB_FILE) { this.file = path.join(dir, name); }

  /** The coach can be asked before the app has moved the old files into a database. Then they are read as they are. */
  private opened(create = false): DatabaseSync | undefined {
    if (this.db) return this.db;
    if (!create && !existsSync(this.file)) return undefined;
    const db = new DatabaseSync(this.file, { timeout: WAIT_MS });
    try {
      const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
      if (version > VERSION) throw new Error(`${DB_FILE} was saved by a newer Hexline. Update Hexline to open it.`);
      // What is deleted is written over, not only marked as free.
      db.exec('PRAGMA secure_delete = ON');
      if (!version) db.exec(`BEGIN IMMEDIATE; ${SCHEMA} COMMIT;`);
    } catch (error) { db.close(); throw error; }
    open.add(this);
    return this.db = db;
  }

  read(kind: Kind, game = ''): string | undefined {
    return explained(() => {
      const db = this.opened();
      if (db) return (db.prepare('SELECT json FROM saved WHERE kind = ? AND game = ?').get(kind, game) as { json: string } | undefined)?.json;
      const file = path.join(this.dir, fileOf(kind, game));
      return existsSync(file) ? readFileSync(file, 'utf8') : undefined;
    });
  }

  has(kind: Kind, game = ''): boolean {
    return explained(() => {
      const db = this.opened();
      return db ? Boolean(db.prepare('SELECT 1 FROM saved WHERE kind = ? AND game = ?').get(kind, game)) : existsSync(path.join(this.dir, fileOf(kind, game)));
    });
  }

  /** Every game's details, in one go. */
  games(): { game: string; json: string }[] {
    return explained(() => {
      const db = this.opened();
      if (db) return db.prepare("SELECT game, json FROM saved WHERE kind = 'game'").all() as { game: string; json: string }[];
      return readdirSync(this.dir).flatMap((name) => {
        const game = /^([0-9_-]{19})\.json$/.exec(name)?.[1];
        return game ? [{ game, json: readFileSync(path.join(this.dir, name), 'utf8') }] : [];
      });
    });
  }

  write(kind: Kind, game: string, json: string): void {
    explained(() => this.opened(true)!.prepare(`INSERT INTO saved (kind, game, json, changed) VALUES (?, ?, ?, ?)
      ON CONFLICT (kind, game) DO UPDATE SET json = excluded.json, changed = excluded.changed`).run(kind, game, json, Date.now()));
  }

  /** Writes only what is not there yet. */
  add(kind: Kind, game: string, json: string, changed: number): void {
    explained(() => this.opened(true)!.prepare('INSERT OR IGNORE INTO saved (kind, game, json, changed) VALUES (?, ?, ?, ?)').run(kind, game, json, Math.round(changed)));
  }

  remove(kind: Kind, game = ''): void {
    explained(() => this.opened()?.prepare('DELETE FROM saved WHERE kind = ? AND game = ?').run(kind, game));
  }

  /** Everything about one game. What the player learned in it is about the player and stays. */
  forget(game: string): void {
    if (game) explained(() => this.opened()?.prepare('DELETE FROM saved WHERE game = ?').run(game));
  }

  /** All of it or, when something in it fails, nothing. */
  whole<T>(work: () => T): T {
    const db = this.opened(true)!;
    explained(() => db.exec('BEGIN IMMEDIATE'));
    try {
      const result = work();
      explained(() => db.exec('COMMIT'));
      return result;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }

  /** A second copy of the file, complete or not at all. */
  backup(): void {
    const db = this.opened();
    if (!db) return;
    const to = path.join(this.dir, BACKUP_FILE), next = `${to}.new`;
    rmSync(next, { force: true });
    db.prepare('VACUUM INTO ?').run(next);
    renameSync(next, to);
  }

  /** Checks the file once at the start, and keeps a copy of it that is a day old at most. Throws when it is damaged. */
  check(now = Date.now()): void {
    const copy = path.join(this.dir, BACKUP_FILE);
    const old = existsSync(copy) ? statSync(copy).mtimeMs : undefined;
    let fine: boolean;
    try { fine = (this.opened(true)!.prepare('PRAGMA quick_check(1)').get() as { quick_check: string }).quick_check === 'ok'; }
    catch (error) {
      // 11 is a damaged database, and 26 a file that is none.
      if (![11, 26].includes((error as { errcode?: number }).errcode ?? 0)) throw inUse(error) ? explained(() => { throw error; }) : error;
      fine = false;
    }
    if (!fine) {
      this.close();
      throw new Error(`${DB_FILE} in your recordings folder is damaged, so Hexline left it as it is.${old ? ` ${BACKUP_FILE} is a copy from ${new Date(old).toLocaleString()}: move the damaged file away and give the copy its name.` : ''}`);
    }
    if (!old || now - old > 86_400_000) try { this.backup(); } catch { /* a full disk stops no recording; the next start tries again */ }
  }

  close(): void {
    open.delete(this);
    this.db?.close();
    this.db = undefined;
  }
}
