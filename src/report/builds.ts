import type { RosterUnit } from '../capture/api';

/** Something a champion had from one round to another. */
export interface Spell { id: string; from: string; /** Missing while it had it to the end. */ to?: string }
export interface Build { stars: { stars: number; from: string }[]; items: Spell[] }

const order = (stage: string) => { const [a, b] = stage.split('-').map(Number); return a * 10 + b; };

/** When a champion of one game reached each star level and got each item, as it was going into the fights. Copies count as the one that had more. */
export function buildOf(units: RosterUnit[], name: string): Build | undefined {
  const rounds = new Map<string, { stars: number; items: Map<string, number> }>();
  for (const unit of units) {
    if (unit.name !== name) continue;
    for (const [i, [stage]] of unit.rounds.entries()) {
      const held = unit.held?.[i];
      if (!held) continue;
      const round = rounds.get(stage) ?? { stars: 0, items: new Map<string, number>() };
      rounds.set(stage, round);
      round.stars = Math.max(round.stars, held.stars ?? 0);
      for (const id of new Set(held.items)) round.items.set(id, Math.max(round.items.get(id) ?? 0, held.items.filter((item) => item === id).length));
    }
  }
  if (!rounds.size) return undefined;
  const stages = [...rounds.keys()].sort((a, b) => order(a) - order(b));
  const build: Build = { stars: [], items: [] };
  for (const stage of stages) {
    const { stars, items } = rounds.get(stage)!;
    if (stars > (build.stars.at(-1)?.stars ?? 0)) build.stars.push({ stars, from: stage });
    for (const [id, count] of items) {
      while (build.items.filter((item) => item.id === id).length < count) build.items.push({ id, from: stage });
    }
  }
  for (const item of build.items) {
    // The same item twice: the one that came later is the first to go.
    const nth = build.items.filter((other) => other.id === item.id).indexOf(item) + 1;
    const last = stages.findLast((stage) => (rounds.get(stage)!.items.get(item.id) ?? 0) >= nth)!;
    if (last !== stages.at(-1)) item.to = last;
  }
  return build;
}
