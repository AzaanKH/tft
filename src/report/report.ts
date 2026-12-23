import type { LinkedMatch, Timeline } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { lobbyLevel } from '../film/moments';
import { healthLost } from '../film/timeline';

/** The units a board is built around: those with a full set of items or, failing that, with the most. */
export function carriers(units: LinkedMatch['units']): string[] {
  const most = Math.max(0, ...units.map((u) => u.items.length));
  return most ? [...new Set(units.filter((u) => u.items.length === most).map((u) => u.id))].slice(0, 3) : [];
}

export const listed = new Intl.ListFormat('en', { type: 'conjunction' });
export const displayName = (id: string) => id.replace(/^[A-Z]+_|\d+$/g, '');

export function carryNames(ids: string[], data?: ExplorerData): string {
  return listed.format(ids.map((id) => data?.units.find((u) => u.id === id)?.name ?? displayName(id)));
}

export interface Stretch { from: string; to: string; fights: number }

/**
 * Fights against players and the stretches of them that cost no health, longest
 * first. A round counts when the game marked someone as a possible opponent, so
 * monsters and carousels neither add to a stretch nor end it. Undefined when
 * the marks were not read.
 */
export function fightsHeld({ rounds, lobby = [] }: Timeline): { fights: number; held: number; stretches: Stretch[] } | undefined {
  const stretches: Stretch[] = [];
  let [fights, held] = [0, 0];
  let open: Stretch | undefined;
  rounds.forEach((round, i) => {
    if (!lobby.some((p) => p.rounds[i].mayFace)) return;
    const lost = healthLost(round);
    if (lost === undefined) { open = undefined; return; }
    fights += 1;
    if (lost > 0) { open = undefined; return; }
    held += 1;
    if (open) { open.to = round.stage; open.fights += 1; }
    else stretches.push(open = { from: round.stage, to: round.stage, fights: 1 });
  });
  return fights ? { fights, held, stretches: stretches.sort((a, b) => b.fights - a.fights) } : undefined;
}

export interface CostlyRound { index: number; stage: string; start: number; lost: number; left: number; gold?: number; level?: number; lobbyLevel?: number }

const TOP = 4;
/** Gold worth mentioning when it was left over: enough for full interest. */
const MUCH_GOLD = 50;

/** The rounds that cost the most health, with what else was true at the time. Facts to ask about, not mistakes. */
export function costliest(timeline: Timeline): CostlyRound[] {
  return timeline.rounds.flatMap((r, index) => {
    const lost = healthLost(r);
    if (!lost || lost < 0) return [];
    const theirs = lobbyLevel(timeline, index);
    return [{
      index, stage: r.stage, start: r.start, lost, left: r.hpEnd!,
      ...(r.goldEnd !== undefined && r.goldEnd >= MUCH_GOLD ? { gold: r.goldEnd } : {}),
      ...(theirs !== undefined && r.levelEnd !== undefined && theirs > r.levelEnd ? { level: r.levelEnd, lobbyLevel: theirs } : {}),
    }];
  }).sort((a, b) => b.lost - a.lost).slice(0, TOP);
}
