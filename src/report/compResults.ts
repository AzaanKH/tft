import type { RecordingMeta } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { boardsOf, holdersOf, summarize } from '../explorer/engine';

export interface CompResult {
  /** The units that carry it, by id, the most common first. */
  core: string[];
  /** Oldest first. */
  games: { id: string; place: number; patch?: string }[];
  average: number;
  top4: number;
  /** How boards with the same core did in Hexline's ranked games. */
  others?: { average: number; boards: number };
}

/** A unit with two items or more is what a comp is built around. */
const HOLDS = 2;
/** What such a unit counts next to one that only fills a slot. */
const CARRIES = 3;
/** Boards this alike are the same comp: between unrelated ones of the same set it stays well below. */
const ALIKE = .38;
/** Comps are told apart by this many names. */
const CORE = 3;
const BOARDS = 30;

type Weights = Map<string, number>;
const weigh = (units: { id: string; items: string[] }[]): Weights => {
  const weights: Weights = new Map();
  for (const u of units) weights.set(u.id, Math.max(weights.get(u.id) ?? 0, u.items.length >= HOLDS ? CARRIES : 1));
  return weights;
};

/** Shared weight over all weight: 1 for the same board, 0 for nothing in common. */
export function alike(a: Weights, b: Weights): number {
  let [shared, all] = [0, 0];
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const [x, y] = [a.get(id) ?? 0, b.get(id) ?? 0];
    shared += Math.min(x, y);
    all += Math.max(x, y);
  }
  return all ? shared / all : 0;
}

const mean = (all: number[]) => all.reduce((sum, n) => sum + n, 0) / all.length;

/** Your finished games put together by their last board, the comp you played most first. */
export function resultsByComp(games: RecordingMeta[], data?: ExplorerData): CompResult[] {
  const played = games.filter((g) => g.match?.units.length).map((g) => ({ game: g, match: g.match!, weights: weigh(g.match!.units) }));
  let groups = played.map((p) => [p]);
  // The two most alike join first, so the order the games were played in changes nothing.
  for (;;) {
    let best: { a: number; b: number; how: number } | undefined;
    for (let a = 0; a < groups.length; a += 1) for (let b = a + 1; b < groups.length; b += 1) {
      const how = mean(groups[a].flatMap((x) => groups[b].map((y) => alike(x.weights, y.weights))));
      if (how >= ALIKE && how > (best?.how ?? 0)) best = { a, b, how };
    }
    if (!best) break;
    const { a, b } = best;
    groups = [...groups.filter((_, i) => i !== a && i !== b), [...groups[a], ...groups[b]]];
  }
  const boards = data && boardsOf(data);
  return groups.map((group): CompResult => {
    const held = new Map<string, number>();
    for (const { match } of group) for (const u of match.units) held.set(u.id, (held.get(u.id) ?? 0) + u.items.length);
    const core = [...held].filter(([, n]) => n >= HOLDS).sort((a, b) => b[1] - a[1]).slice(0, CORE).map(([id]) => id);
    const places = group.map((g) => g.match.placement);
    const index = core.map((id) => data?.units.findIndex((u) => u.id === id) ?? -1);
    const same = boards && index.length && index.every((i) => i >= 0) ? summarize(index.reduce((left, unit) => holdersOf(left, unit), boards)) : undefined;
    return {
      core, average: mean(places), top4: places.filter((p) => p <= 4).length,
      games: group.map(({ game, match }) => ({ id: game.id, place: match.placement, ...(game.patch ? { patch: game.patch } : {}) })).sort((a, b) => a.id.localeCompare(b.id)),
      ...(same && same.n >= BOARDS ? { others: { average: same.avg, boards: same.n } } : {}),
    };
  }).sort((a, b) => b.games.length - a.games.length || a.average - b.average);
}
