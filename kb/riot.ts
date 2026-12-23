import { patchOf } from './cdragon';
import { transaction, type Db } from './db';
import { RANKED_QUEUE, type RiotClient, type RiotMatch } from './riotClient';

export * from './riotClient';

/**
 * The patch a match was played on: from game_version when it still holds one,
 * otherwise from the patch calendar by set number and start time.
 */
export function matchPatch(db: Db, info: RiotMatch['info']): string | undefined {
  const fromVersion = patchOf(info.game_version);
  if (fromVersion) return fromVersion;
  const row = db.prepare(
    'SELECT patch FROM patch_calendar WHERE set_number = ? AND starts_at <= ? ORDER BY starts_at DESC LIMIT 1',
  ).get(info.tft_set_number, info.game_datetime) as { patch: string } | undefined;
  return row?.patch;
}

/** Returns the match's patch, or undefined when the match was not stored. */
export function storeMatch(db: Db, match: RiotMatch, tier?: string): string | undefined {
  const patch = matchPatch(db, match.info);
  if (!patch) return undefined;
  const id = match.metadata.match_id;
  transaction(db, () => {
    for (const table of ['participants', 'participant_units', 'participant_traits']) {
      db.prepare(`DELETE FROM ${table} WHERE match_id = ?`).run(id);
    }
    db.prepare('INSERT OR REPLACE INTO matches (match_id, patch, set_number, queue_id, game_datetime, tier) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, patch, match.info.tft_set_number ?? null, match.info.queue_id ?? null, match.info.game_datetime ?? null, tier ?? null);
    const participant = db.prepare('INSERT INTO participants VALUES (?, ?, ?, ?, ?, ?, ?)');
    const unit = db.prepare('INSERT INTO participant_units VALUES (?, ?, ?, ?, ?)');
    const trait = db.prepare('INSERT INTO participant_traits VALUES (?, ?, ?, ?, ?)');
    match.info.participants.forEach((p, idx) => {
      participant.run(id, idx, p.puuid, p.placement, p.level ?? null, p.last_round ?? null, p.gold_left ?? null);
      for (const u of p.units ?? []) {
        unit.run(id, idx, u.character_id, u.tier, JSON.stringify(u.itemNames ?? []));
      }
      for (const t of p.traits ?? []) {
        // tier_current 0 means the trait is present but inactive.
        if (t.tier_current > 0) trait.run(id, idx, t.name, t.num_units, t.tier_current);
      }
    });
  });
  return patch;
}

export interface CrawlOptions {
  patch: string;
  tiers: string[];
  maxMatches: number;
  perPlayer: number;
  /** Only ask for matches newer than this (epoch seconds); keeps old-patch games out. */
  sinceSec?: number;
  log?: (message: string) => void;
}

export interface CrawlResult {
  stored: number;
  skippedOtherPatch: number;
  skippedOtherQueue: number;
  players: number;
}

export async function crawl(db: Db, client: RiotClient, options: CrawlOptions): Promise<CrawlResult> {
  const log = options.log ?? (() => {});
  const result: CrawlResult = { stored: 0, skippedOtherPatch: 0, skippedOtherQueue: 0, players: 0 };
  const known = db.prepare('SELECT 1 FROM matches WHERE match_id = ?');
  const markPlayer = db.prepare('INSERT OR REPLACE INTO crawl_players VALUES (?, ?, ?)');
  const seen = new Set<string>();

  for (const tier of options.tiers) {
    const puuids = await client.leaguePuuids(tier);
    log(`${tier}: ${puuids.length} players`);
    for (const puuid of puuids) {
      if (result.stored >= options.maxMatches) return result;
      result.players += 1;
      const ids = await client.matchIds(puuid, options.perPlayer, options.sinceSec);
      for (const id of ids) {
        if (result.stored >= options.maxMatches) break;
        if (seen.has(id) || known.get(id)) continue;
        seen.add(id);
        const match = await client.match(id);
        if (match.info.queue_id !== RANKED_QUEUE) { result.skippedOtherQueue += 1; continue; }
        if (matchPatch(db, match.info) !== options.patch) { result.skippedOtherPatch += 1; continue; }
        storeMatch(db, match, tier);
        result.stored += 1;
        if (result.stored % 25 === 0) log(`stored ${result.stored}/${options.maxMatches}`);
      }
      markPlayer.run(puuid, tier, Date.now());
    }
  }
  return result;
}
