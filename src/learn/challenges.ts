import type { ExplorerData } from '../explorer/data';
import { lobbies, type Board } from '../explorer/engine';
import { partners, shuffled, type Study } from './study';

// The two Akalis have separate counts and portraits in this export.
export function unitLabel(data: ExplorerData, index: number) {
  const unit = data.units[index];
  if (unit.id === 'DA_Akali_TrueDamage19') return 'Akali (True Damage)';
  if (unit.id === 'DA_AkaliKDA19') return 'Akali (K/DA)';
  return unit.name;
}

/** The champion a guide means. Two units are called Akali, and every line here that plays one is a K/DA line. */
export const unitNamed = (data: ExplorerData, name: string) =>
  data.units.find(u => u.id === 'DA_AkaliKDA19' && name === 'Akali') ?? data.units.find(u => u.name === name);

function strengthClues(data: ExplorerData, board: Board) {
  const units = board.units;
  return {
    full: units.filter(([, , held]) => held.length === 3).length,
    items: units.reduce((n, [, , held]) => n + held.length, 0),
    upgraded: units.filter(([u, stars]) => data.units[u].cost >= 4 && stars >= 2).length,
    value: units.reduce((n, [u, stars]) => n + data.units[u].cost * 3 ** (stars - 1), 0),
  };
}

// Make the usual shortcuts less useful. The value proxy counts base copies on the field,
// not actual spend, trait power or the quality of items. Never order the pair by its value.
export function hardDuels(data: ExplorerData, boards: Board[]) {
  const deck: Board[][] = [];
  for (const lobby of lobbies(boards)) {
    const entries = lobby.filter(b => b.level > 0 && b.units.length >= 7 && b.units.length <= 10)
      .map(b => ({ b, ...strengthClues(data, b) })).filter(x => x.full >= 2);
    const options: Board[][] = [];
    for (const x of entries) for (const y of entries) {
      const a = x.b, b = y.b;
      if (a.level !== b.level || a.units.length !== b.units.length || b.placement <= a.placement || b.placement - a.placement > 2) continue;
      if (x.full !== y.full || Math.abs(x.items - y.items) > 1 ||
          Math.abs(x.upgraded - y.upgraded) > 1 || Math.abs(x.value - y.value) > 12) continue;
      options.push([a, b]);
    }
    if (options.length) deck.push(shuffled(options[Math.floor(Math.random() * options.length)]));
  }
  return shuffled(deck);
}

function groupFor(study: Study, core: number[]) {
  return (study.byUnit.get(core[0]) ?? []).filter(b => b.units.some(u => u[0] === core[1]));
}

function traitCounts(group: Board[]) {
  // A board lists each trait once.
  const traits = new Map<number, number>();
  for (const b of group) for (const t of b.traits) if (t[2] > 0) traits.set(t[0], (traits.get(t[0]) ?? 0) + 1);
  return traits;
}

export function pairContext(study: Study, core: number[], third: number, later?: Board[]) {
  const group = later ?? groupFor(study, core);
  const levels = new Map<number, number>();
  for (const b of group) if (b.level) levels.set(b.level, (levels.get(b.level) ?? 0) + 1);
  const common = (m: Map<number, number>) => [...m].sort((a, b) => b[1] - a[1]);
  const [level, count] = common(levels)[0] ?? [0, 0];
  const trios = group.filter(b => b.units.some(([id]) => id === third));
  const example = trios.find(b => b.level === level && b.units.length === level) ?? trios[0];
  const loadouts = core.map(id => {
    const items = new Map<number, number>();
    for (const b of group) {
      const held = b.units.flatMap(([u, , list]) => u === id ? list : []);
      for (const item of new Set(held)) items.set(item, (items.get(item) ?? 0) + 1);
    }
    const top = common(items)[0];
    return top && top[1] >= group.length * 0.15 ? top[0] : undefined;
  });
  return { traits: common(traitCounts(group)).slice(0, 3), level, count, n: group.length, example, loadouts };
}

// Split entire games by start time within each crawl tier. A tier being crawled
// later than another should not turn a rank difference into a time comparison.
export function periodMap(data: ExplorerData) {
  const tiers = new Map<number, number[]>();
  data.matches.forEach(([tier, time], i) => {
    if (!Number.isFinite(time) || time <= 0) return;
    if (!tiers.has(tier)) tiers.set(tier, []);
    tiers.get(tier)!.push(i);
  });
  const period = new Map<number, 'early' | 'late'>();
  for (const ids of tiers.values()) {
    ids.sort((a, b) => data.matches[a][1] - data.matches[b][1]);
    const middle = data.matches[ids[Math.floor(ids.length / 2)]][1];
    if (data.matches[ids[0]][1] === middle) continue;
    for (const id of ids) period.set(id, data.matches[id][1] < middle ? 'early' : 'late');
  }
  return period;
}

export function trendDeck(data: ExplorerData, study: Study) {
  const period = periodMap(data);
  const questions = [];
  const seen = new Set<string>();
  for (const [id, boards] of study.byUnit) {
    if (boards.length < 160) continue;
    const mates = partners(boards, [id]).filter(x => x.n >= 160).slice(0, 3);
    for (const { unit } of mates) {
      const core = [id, unit];
      const key = [...core].sort().join(',');
      if (seen.has(key) || data.units[id].name === data.units[unit].name) continue;
      seen.add(key);
      const group = groupFor(study, core);
      const early = group.filter(b => period.get(b.match) === 'early');
      const late = group.filter(b => period.get(b.match) === 'late');
      if (Math.min(early.length, late.length) < 80) continue;
      const first = new Map(partners(early, core).map(x => [x.unit, x.n]));
      const names = new Set(core.map(u => data.units[u].name));
      const options = partners(late, core).map(x => {
        const before = first.get(x.unit) ?? 0;
        return { ...x, before, change: x.n / late.length - before / early.length };
      }).filter(x => {
        const name = data.units[x.unit].name;
        if (names.has(name) || Math.min(x.before, x.n) < 8) return false;
        names.add(name);
        return true;
      }).sort((a, b) => b.change - a.change);
      const [winner, ...rest] = options;
      if (!winner || winner.change < 0.06) continue;
      const alternatives = rest.filter(p => winner.change - p.change >= 0.03).slice(0, 7);
      if (alternatives.length < 2) continue;
      const choices = shuffled([winner, ...shuffled(alternatives).slice(0, 2)]);
      const previous = traitCounts(early);
      const rise = [...traitCounts(late)].map(([id, n]) => ({
        id, before: (previous.get(id) ?? 0) / early.length, after: n / late.length,
      })).sort((a, b) => (b.after - b.before) - (a.after - a.before))[0];
      const clue = rise && rise.after - rise.before >= 0.03 ? rise : undefined;
      questions.push({ core, winner, choices, early: early.length, late: late.length, later: late, clue });
    }
  }
  return shuffled(questions);
}
