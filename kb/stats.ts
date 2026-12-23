import type { Db } from './db';

export interface StatRow {
  key: string;
  /** Boards containing the key. One board is one player's final board in one match. */
  boards: number;
  avgPlacement: number;
  top4Rate: number;
  winRate: number;
  /** Share of all boards on the patch that contain the key. */
  playRate: number;
}

const SELECT = `
  COUNT(*) AS boards,
  AVG(p.placement) AS avgPlacement,
  AVG(p.placement <= 4) AS top4Rate,
  AVG(p.placement = 1) AS winRate`;

function totalBoards(db: Db, patch: string): number {
  const row = db.prepare(
    'SELECT COUNT(*) AS n FROM participants p JOIN matches m USING (match_id) WHERE m.patch = ?',
  ).get(patch) as { n: number };
  return row.n;
}

function finish(rows: Omit<StatRow, 'playRate'>[], total: number): StatRow[] {
  return rows.map((row) => ({ ...row, playRate: total ? row.boards / total : 0 }));
}

/**
 * All figures describe final boards only. They show what finished well, not
 * whether choosing to play toward a unit or item caused the placement.
 */
export function unitStats(db: Db, patch: string, minBoards = 30): StatRow[] {
  const rows = db.prepare(`
    SELECT u.character_id AS key, ${SELECT}
    FROM (SELECT DISTINCT match_id, idx, character_id FROM participant_units) u
    JOIN participants p USING (match_id, idx)
    JOIN matches m USING (match_id)
    WHERE m.patch = ?
    GROUP BY u.character_id HAVING boards >= ? ORDER BY avgPlacement`).all(patch, minBoards);
  return finish(rows as never, totalBoards(db, patch));
}

export function traitStats(db: Db, patch: string, minBoards = 30): StatRow[] {
  const rows = db.prepare(`
    SELECT t.name || ' ' || t.tier_current AS key, ${SELECT}
    FROM participant_traits t
    JOIN participants p USING (match_id, idx)
    JOIN matches m USING (match_id)
    WHERE m.patch = ?
    GROUP BY t.name, t.tier_current HAVING boards >= ? ORDER BY avgPlacement`).all(patch, minBoards);
  return finish(rows as never, totalBoards(db, patch));
}

/** Items held by one unit. `playRate` here is the share of that unit's boards holding the item. */
export function itemHolderStats(db: Db, patch: string, characterId: string, minBoards = 20): StatRow[] {
  const holders = db.prepare(`
    SELECT COUNT(*) AS n FROM (
      SELECT DISTINCT u.match_id, u.idx FROM participant_units u JOIN matches m USING (match_id)
      WHERE m.patch = ? AND u.character_id = ?)`).get(patch, characterId) as { n: number };
  const rows = db.prepare(`
    SELECT key, ${SELECT} FROM (
      SELECT DISTINCT u.match_id, u.idx, item.value AS key
      FROM participant_units u, json_each(u.items) item
      WHERE u.character_id = ?) held
    JOIN participants p USING (match_id, idx)
    JOIN matches m USING (match_id)
    WHERE m.patch = ?
    GROUP BY key HAVING boards >= ? ORDER BY avgPlacement`).all(characterId, patch, minBoards);
  return finish(rows as never, holders.n);
}

export function sampleSize(db: Db, patch: string) {
  const matches = db.prepare('SELECT COUNT(*) AS n FROM matches WHERE patch = ?').get(patch) as { n: number };
  return { matches: matches.n, boards: totalBoards(db, patch) };
}
