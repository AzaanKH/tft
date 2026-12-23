import { RANKED_QUEUE, type RiotClient, type RiotMatch } from '../kb/riotClient';
import type { LinkedMatch } from '../src/capture/api';

export type { LinkedMatch } from '../src/capture/api';

type MatchInfo = RiotMatch['info'];

/**
 * When a match ran. `gameCreation` is the start; `game_datetime` is close to
 * the end in current data, so it is only the fallback.
 */
export function matchWindow(info: MatchInfo): { start: number; end: number } {
  const length = (info.game_length ?? 0) * 1000;
  const start = info.gameCreation ?? info.game_datetime - length;
  return { start, end: start + length };
}

/**
 * The match that best overlaps a recording. A match counts only when at least
 * half of the shorter of the two overlaps, so a recording of a League game or
 * of the client lobby links to nothing rather than to the nearest TFT game.
 */
export function pickMatch(recording: { start: number; end: number }, matches: { id: string; start: number; end: number }[]): string | undefined {
  let best: { id: string; overlap: number } | undefined;
  for (const m of matches) {
    const overlap = Math.min(recording.end, m.end) - Math.max(recording.start, m.start);
    const needed = 0.5 * Math.min(recording.end - recording.start, m.end - m.start);
    if (overlap > 0 && overlap >= needed && (!best || overlap > best.overlap)) best = { id: m.id, overlap };
  }
  return best?.id;
}

/** Finds the player's TFT match that this recording captured, or undefined if Riot has none (yet). */
export async function findMatch(client: RiotClient, puuid: string, recording: { start: number; end: number }): Promise<LinkedMatch | undefined> {
  // Match ids are filtered by start time; allow for the recording starting after the game did.
  const ids = await client.matchIds(puuid, 5, Math.floor(recording.start / 1000) - 3_600);
  const fetched: { id: string; start: number; end: number; info: MatchInfo }[] = [];
  for (const id of ids) {
    const { info } = await client.match(id);
    fetched.push({ id, ...matchWindow(info), info });
  }
  const id = pickMatch(recording, fetched);
  const hit = fetched.find((m) => m.id === id);
  if (!hit) return undefined;
  const me = hit.info.participants.find((p) => p.puuid === puuid);
  if (!me) return undefined;
  return {
    matchId: hit.id,
    queueId: hit.info.queue_id,
    ranked: hit.info.queue_id === RANKED_QUEUE,
    start: hit.start,
    end: hit.end,
    placement: me.placement,
    level: me.level,
    lastRound: me.last_round,
    units: (me.units ?? []).map((u) => ({ id: u.character_id, star: u.tier, items: u.itemNames ?? [] })),
    traits: (me.traits ?? []).filter((t) => t.tier_current > 0).map((t) => ({ id: t.name, units: t.num_units, tier: t.tier_current })),
  };
}
