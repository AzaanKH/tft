import type { HudReading, ScoreboardRow } from './hud';

/** The same portrait stays within about 60 of itself, streak flames included; two different ones are 75 or more apart. */
const SAME_FACE = 60;
const OPPONENTS = 7;
/** A picture that shows up in fewer frames than this is something covering the scoreboard, not a player. */
const MIN_SHARE = 0.2;
/** The scoreboard has to look the same this long before and after a second for its portraits to be cut from the video there. */
const STEADY_SECONDS = 3;

function faceDistance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum / a.length);
}

interface Portrait {
  face: Uint8Array;
  /** Rows per frame that show this picture, by frame. */
  frames: Map<number, number>;
}

/** The pictures on the scoreboard over the whole game, one entry per opponent. Fewer than seven if some never read clearly. */
function findPortraits(readings: HudReading[]): Uint8Array[] {
  const found: Portrait[] = [];
  let boards = 0;
  for (const [t, { others }] of readings.entries()) {
    if (!others) continue;
    boards += 1;
    for (const { face } of others) {
      let best: Portrait | undefined;
      let bestDistance = SAME_FACE;
      for (const p of found) {
        const d = faceDistance(face, p.face);
        if (d < bestDistance) { best = p; bestDistance = d; }
      }
      if (best) best.frames.set(t, (best.frames.get(t) ?? 0) + 1);
      else found.push({ face, frames: new Map([[t, 1]]) });
    }
  }
  return found
    .filter((p) => p.frames.size >= boards * MIN_SHARE)
    .sort((a, b) => b.frames.size - a.frames.size)
    // Two players can pick the same portrait. They get one entry each and are told apart by health order.
    .flatMap((p) => {
      const copies = [...p.frames.values()].sort((a, b) => a - b)[p.frames.size >> 1];
      return Array.from({ length: copies }, () => p.face);
    })
    .slice(0, OPPONENTS);
}

export interface Tracked {
  /** For each second, each opponent's row, in the same order every time. */
  rows: (ScoreboardRow | undefined)[][];
  /** Whether each opponent shares a portrait with another. Those two swap places here whenever their health order changes. */
  twins: boolean[];
  /** A steady second when every portrait is clear, and which row (0 to 7, yours included) you and each opponent are on. */
  clearest?: { second: number; places: number[] };
}

/**
 * Follows the seven opponents through the game. The scoreboard is sorted by
 * health, so a player's row changes; the portrait does not.
 */
export function trackPlayers(readings: HudReading[]): Tracked {
  const portraits = findPortraits(readings);
  const complete: ({ places: number[]; distance: number } | undefined)[] = [];
  const rows = readings.map(({ others, place }, second) => {
    const seated: (number | undefined)[] = portraits.map(() => undefined);
    const taken = new Set<number>();
    // Closest pairs first, so one player cannot be on two rows.
    const pairs = portraits.flatMap((face, player) => (others ?? []).map((row, i) => ({ player, i, d: faceDistance(face, row.face) })))
      .filter((p) => p.d < SAME_FACE)
      .sort((a, b) => a.d - b.d || a.player - b.player || a.i - b.i);
    let distance = 0;
    for (const { player, i, d } of pairs) {
      if (seated[player] !== undefined || taken.has(i)) continue;
      seated[player] = i;
      taken.add(i);
      distance += d;
    }
    // Someone just knocked out is drawn with an effect no picture matches. With one player and one row left, they belong together.
    const missing = seated.flatMap((i, p) => (i === undefined ? [p] : []));
    if (portraits.length === OPPONENTS && others?.length === OPPONENTS && missing.length === 1) {
      seated[missing[0]] = others.findIndex((_, i) => !taken.has(i));
      distance = Infinity;
    }
    // Identical portraits: the first is whoever is higher on the scoreboard.
    for (let p = 1; p < portraits.length; p += 1) {
      const [above, below] = [seated[p - 1], seated[p]];
      if (portraits[p] === portraits[p - 1] && above !== undefined && below !== undefined && above > below) {
        [seated[p - 1], seated[p]] = [below, above];
      }
    }
    if (portraits.length && place !== undefined && Number.isFinite(distance) && seated.every((i) => i !== undefined)) {
      complete[second] = { distance, places: [place, ...seated.map((i) => (i! < place ? i! : i! + 1))] };
    }
    return seated.map((i) => (i === undefined ? undefined : others![i]));
  });
  let clearest: { second: number; places: number[]; distance: number } | undefined;
  complete.forEach((seen, second) => {
    if (!seen || (clearest && seen.distance >= clearest.distance)) return;
    for (let t = second - STEADY_SECONDS; t <= second + STEADY_SECONDS; t += 1) {
      if (complete[t]?.places.join() !== seen.places.join()) return;
    }
    clearest = { second, ...seen };
  });
  const twins = portraits.map((face) => portraits.filter((other) => other === face).length > 1);
  return { rows, twins, clearest: clearest && { second: clearest.second, places: clearest.places } };
}
