import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { BACKUP_FILE, BEFORE, closeAll, DB_FILE, Saved } from './db';
import { importFiles } from './importFiles';
import { RecordingStore } from './store';

const A = '2026-01-02_03-04-05', B = '2026-01-03_03-04-05';
let root: string, dir: string, guided: string, settings: string;
const put = (file: string, content: unknown) => writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
beforeEach(() => {
  root = mkdtempSync(path.join(os.tmpdir(), 'hexline-db-'));
  [dir, guided, settings] = [path.join(root, 'recordings'), path.join(root, 'data', 'guided'), path.join(root, 'data', 'capture-settings.json')];
  mkdirSync(dir);
  mkdirSync(guided, { recursive: true });
  for (const [id, startedAt] of [[A, 1], [B, 2]] as const) put(path.join(dir, `${id}.json`), { id, file: `${id}.mp4`, startedAt, status: 'linked', patch: '19.2', match: { placement: 3, level: 8 } });
  put(path.join(dir, `${A}.timeline.json`), { rounds: [], gold: [], hp: [] });
  put(path.join(dir, `${A}.notes.json`), { '4-1': 'Roll.' });
  put(path.join(dir, 'games.chat.json'), { messages: [{ from: 'player', text: 'Hi' }] });
  put(path.join(dir, 'lessons.json'), [{ id: '1', text: 'Scout.', recording: A }]);
  put(path.join(dir, 'corrections.json'), '[{"id":');
  put(path.join(dir, `${A}.mp4`), 'video');
  put(path.join(dir, `${A}.filmstrip.json`), {});
  put(path.join(guided, `${A}.json`), { version: 'x' });
  put(path.join(guided, `${A}.archive.17.json`), { version: 'old' });
  put(path.join(guided, `${A}.json.before-something`), 'mine');
  put(settings, { riotId: 'Me#NA1', autoRecord: false, monitor: 1 });
});
afterEach(() => { closeAll(); rmSync(root, { recursive: true, force: true }); });
const run = () => importFiles(dir, guided, { file: settings, shared: false });

it('moves every old file into one database, and keeps the files as they were', () => {
  const before = readFileSync(path.join(dir, `${A}.json`), 'utf8');
  // The coach can be asked before that, and reads the files.
  const early = new RecordingStore(dir);
  expect([early.list().map((g) => g.id), early.notes(A), early.lessons().length]).toEqual([[B, A], { '4-1': 'Roll.' }, 1]);
  expect(existsSync(path.join(dir, DB_FILE))).toBe(false);

  expect(run()).toBe(10);
  const store = new RecordingStore(dir);
  store.check();
  expect(store.list().map((g) => g.id)).toEqual([B, A]);
  expect([store.timeline(A)?.rounds, store.notes(A), store.chat('games').messages.length, store.lessons()[0].text]).toEqual([[], { '4-1': 'Roll.' }, 1, 'Scout.']);
  expect(store.settings()).toEqual({ riotId: 'Me#NA1', autoRecord: false, monitor: 1 });
  expect(() => store.corrections()).toThrow(/could not be read/);
  const db = new Saved(dir);
  expect([db.read('guided', A), db.read('guided-archive-17', A)].map((x) => JSON.parse(x!).version)).toEqual(['x', 'old']);

  expect(readdirSync(dir).sort()).toEqual([`${A}.filmstrip.json`, `${A}.mp4`, BEFORE, BACKUP_FILE, DB_FILE].sort());
  expect(readFileSync(path.join(dir, BEFORE, `${A}.json`), 'utf8')).toBe(before);
  expect(readdirSync(guided)).toEqual([`${A}.json.before-something`]);
  expect(existsSync(settings)).toBe(false);
  expect(run()).toBe(0);
  // Anybody can look inside.
  const view = new DatabaseSync(path.join(dir, DB_FILE), { readOnly: true });
  expect(view.prepare('SELECT id, patch, place FROM games').all().map((r) => ({ ...r }))).toEqual([{ id: B, patch: '19.2', place: 3 }, { id: A, patch: '19.2', place: 3 }]);
  view.close();
});

it('goes on where it was stopped, and never writes over what is newer', () => {
  // Stopped while it was being built: the files are all still there.
  put(path.join(dir, `${DB_FILE}.new`), 'half of it');
  expect(run()).toBe(10);
  const store = new RecordingStore(dir);
  store.saveNote(A, '4-1', 'Newer.');
  put(path.join(dir, `${A}.notes.json`), { '4-1': 'Roll.' });
  expect(run()).toBe(1);
  expect(store.notes(A)).toEqual({ '4-1': 'Newer.' });
  expect(readdirSync(path.join(dir, BEFORE)).filter((n) => n.startsWith(`${A}.notes`))).toHaveLength(2);
});

it('leaves the settings where another recordings folder uses them too', () => {
  importFiles(dir, guided, { file: settings, shared: true });
  expect(existsSync(settings)).toBe(true);
  expect(new RecordingStore(dir).settings()).toMatchObject({ riotId: 'Me#NA1' });
});

it('deletes a game from the database, its copies and the files from before', () => {
  run();
  const store = new RecordingStore(dir);
  store.check();
  store.saveStill(A, 3, Buffer.from('jpeg'));
  expect(store.remove(A)).toBe(true);
  const left = (from: string): string[] => readdirSync(from, { withFileTypes: true, recursive: true }).filter((f) => f.isFile()).map((f) => f.name);
  expect(left(dir).filter((name) => name.startsWith(A))).toEqual([]);
  const ids = (name: string) => { const db = new DatabaseSync(path.join(dir, name), { readOnly: true }); try { return db.prepare("SELECT DISTINCT game FROM saved WHERE game LIKE '2026%'").all().map((r) => r.game); } finally { db.close(); } };
  expect([ids(DB_FILE), ids(BACKUP_FILE)]).toEqual([[B], [B]]);
  expect(readFileSync(path.join(dir, DB_FILE)).includes(A + '.mp4')).toBe(false);
  // A lesson is about the player.
  expect(store.lessons()).toHaveLength(1);
});

it('keeps a daily copy, and says where it is when the database is damaged', () => {
  const store = new RecordingStore(dir);
  store.saveSettings({ monitor: 2 });
  store.check();
  const copy = path.join(dir, BACKUP_FILE);
  store.saveSettings({ monitor: 3 });
  store.check();
  const inCopy = () => { const db = new Saved(dir, BACKUP_FILE); try { return JSON.parse(db.read('settings')!).monitor; } finally { db.close(); } };
  expect(inCopy()).toBe(2);
  utimesSync(copy, 1, 1);
  store.check();
  expect(inCopy()).toBe(3);
  closeAll();
  put(path.join(dir, DB_FILE), 'not a database at all, but long enough to look like something else'.repeat(40));
  expect(() => new RecordingStore(dir).check()).toThrow(/damaged.*hexline\.backup\.sqlite is a copy from/);
  const newer = new DatabaseSync(path.join(root, DB_FILE));
  newer.exec('PRAGMA user_version = 9');
  newer.close();
  expect(() => new RecordingStore(root).lessons()).toThrow(/newer Hexline/);
});
