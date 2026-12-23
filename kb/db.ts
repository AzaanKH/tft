import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Db = DatabaseSync;

/** Ranked tiers, lowest first. A tier's index orders it, so "Diamond and up" is index >= 6. */
export const TIERS = ['iron', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'challenger'] as const;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS patches (
  patch TEXT PRIMARY KEY,
  cdragon_version TEXT NOT NULL,
  set_number INTEGER NOT NULL,
  mutator TEXT NOT NULL,
  ingested_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS units (
  patch TEXT NOT NULL,
  api_name TEXT NOT NULL,
  name TEXT NOT NULL,
  cost INTEGER NOT NULL,
  playable INTEGER NOT NULL,
  traits TEXT NOT NULL,
  stats TEXT NOT NULL,
  ability_name TEXT,
  ability_desc TEXT,
  ability_text TEXT,
  ability_vars TEXT NOT NULL,
  PRIMARY KEY (patch, api_name)
);
CREATE TABLE IF NOT EXISTS traits (
  patch TEXT NOT NULL,
  api_name TEXT NOT NULL,
  name TEXT NOT NULL,
  desc TEXT,
  text TEXT,
  effects TEXT NOT NULL,
  PRIMARY KEY (patch, api_name)
);
CREATE TABLE IF NOT EXISTS items (
  patch TEXT NOT NULL,
  api_name TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  desc TEXT,
  text TEXT,
  effects TEXT NOT NULL,
  composition TEXT NOT NULL,
  PRIMARY KEY (patch, api_name)
);
CREATE TABLE IF NOT EXISTS patch_changes (
  from_patch TEXT NOT NULL,
  to_patch TEXT NOT NULL,
  entity TEXT NOT NULL,
  api_name TEXT NOT NULL,
  name TEXT NOT NULL,
  field TEXT NOT NULL,
  old TEXT,
  new TEXT
);
CREATE INDEX IF NOT EXISTS patch_changes_pair ON patch_changes (from_patch, to_patch);
CREATE TABLE IF NOT EXISTS patch_notes (
  patch TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  fetched_at INTEGER NOT NULL,
  text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS matches (
  match_id TEXT PRIMARY KEY,
  patch TEXT NOT NULL,
  set_number INTEGER,
  queue_id INTEGER,
  game_datetime INTEGER,
  -- Tier of the ranked ladder the match was crawled from: an approximation of the lobby's rank.
  tier TEXT
);
CREATE INDEX IF NOT EXISTS matches_patch ON matches (patch);
CREATE TABLE IF NOT EXISTS participants (
  match_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  puuid TEXT NOT NULL,
  placement INTEGER NOT NULL,
  level INTEGER,
  last_round INTEGER,
  gold_left INTEGER,
  PRIMARY KEY (match_id, idx)
);
CREATE TABLE IF NOT EXISTS participant_units (
  match_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  character_id TEXT NOT NULL,
  tier INTEGER NOT NULL,
  items TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS participant_units_match ON participant_units (match_id, idx);
CREATE INDEX IF NOT EXISTS participant_units_char ON participant_units (character_id);
CREATE TABLE IF NOT EXISTS participant_traits (
  match_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  name TEXT NOT NULL,
  num_units INTEGER NOT NULL,
  tier_current INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS participant_traits_match ON participant_traits (match_id, idx);
-- Riot match data no longer carries a patch (game_version is "TFT Unreal Version ?.?.?.?"),
-- so matches are assigned to the newest patch of their set that had started when they were played.
CREATE TABLE IF NOT EXISTS patch_calendar (
  patch TEXT PRIMARY KEY,
  set_number INTEGER NOT NULL,
  starts_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS crawl_players (
  puuid TEXT PRIMARY KEY,
  tier TEXT NOT NULL,
  crawled_at INTEGER
);
`;

export const DEFAULT_DB_PATH = path.join('data', 'kb.sqlite');

export function openDb(file = DEFAULT_DB_PATH): Db {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

function migrate(db: Db) {
  const columns = (db.prepare('PRAGMA table_info(matches)').all() as { name: string }[]).map((c) => c.name);
  if (columns.includes('tier')) return;
  db.exec('ALTER TABLE matches ADD COLUMN tier TEXT');
  // Matches stored before the column existed: use the highest crawled tier among the lobby's players.
  const rank = `CASE cp.tier ${TIERS.map((t, i) => `WHEN '${t}' THEN ${i}`).join(' ')} ELSE -1 END`;
  db.exec(`UPDATE matches SET tier = (
    SELECT cp.tier FROM participants p JOIN crawl_players cp USING (puuid)
    WHERE p.match_id = matches.match_id ORDER BY ${rank} DESC LIMIT 1)`);
}

export function transaction<T>(db: Db, run: () => T): T {
  db.exec('BEGIN');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function latestPatch(db: Db): string | undefined {
  const rows = db.prepare('SELECT patch FROM patches').all() as { patch: string }[];
  return rows.map((row) => row.patch).sort(comparePatch).at(-1);
}

export function comparePatch(a: string, b: string) {
  const [a1, a2] = a.split('.').map(Number);
  const [b1, b2] = b.split('.').map(Number);
  return a1 - b1 || a2 - b2;
}
