import { READ_LATE, type RecordingMeta, type Timeline } from '../src/capture/api';
import { decisionAt, decisionFrames } from '../src/film/hidden';
import { fightSeconds } from '../src/report/fights';
import type { RecordingStore } from './store';

/** Large enough to read stars, items and the shop. */
export const STILL = '[0:v]scale=1920:-2[out]';
/** The name of a picture goes down to a tenth of a second. */
export const tenth = (second: number) => Math.round(second * 10) / 10;

/** Seconds between two pictures while the player plans. */
const PLANNING = 3;
/** A shop is first read up to this long before all its cards are on the screen. */
const DEALT = .2;

/**
 * The moments that tell a game without its video: the planning of every round with each shop, the board going in, the fight and how it ended.
 * They include all the coach looks at.
 */
export function stillSeconds(t: Timeline): number[] {
  const all = t.rounds.flatMap((r, i) => {
    const board = r.board?.at;
    const until = board ?? r.end;
    return [
      ...Array.from({ length: Math.ceil((until - r.start) / PLANNING) }, (_, n) => r.start + n * PLANNING),
      ...(t.shops ?? []).flatMap((s) => (s.at >= r.start && s.at < r.end ? [s.at + DEALT] : [])),
      r.start + 1, ...decisionFrames(t, i, decisionAt(t, i)),
      ...(board === undefined ? [(r.start + r.end) / 2] : [board, board + READ_LATE, Math.min(board + 10, r.end - 4), ...fightSeconds(t, i)]),
      r.end - 4,
    ].filter((s) => s >= t.rounds[0].start && s < r.end);
  });
  return [...new Set(all.map(tenth))].sort((a, b) => a - b);
}

/**
 * Where the picture of a moment comes from: the video or, without one, the last picture before it. Never one from later,
 * which could give away what a player has hidden.
 */
export function pictureAt(store: RecordingStore, meta: RecordingMeta, second: number): { file: string; at: number; shown: number } | undefined {
  if (!meta.videoGone) return { file: store.pathOf(meta.file), at: second, shown: second };
  const kept = store.stills(meta.id);
  // Names of pictures are rounded.
  const found = kept.findLast((s) => s <= second + .05) ?? kept[0];
  return found === undefined ? undefined : { file: store.stillFile(meta.id, found), at: 0, shown: found };
}
