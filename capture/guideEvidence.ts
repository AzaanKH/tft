import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ReadUnits, RosterUnit, Timeline } from '../src/capture/api';
import type { ExplorerData } from '../src/explorer/data';
import { itemLedger } from '../src/film/items';
import { boardsOf } from '../src/explorer/engine';
import { buildItems, indexBoards, unitStudy } from '../src/learn/study';
import { nameRecording } from './names';
import type { RecordingStore } from './store';

/** Aggregates only. The reference patch may differ from the recorded game. */
export function rankedReference(data: ExplorerData) {
  const study = indexBoards(boardsOf(data));
  const items = new Map(data.items.map(i => [i.id, i.name]));
  const champions = new Map(data.units.map(u => [u.id, u.name]));
  const traits = new Map(data.traits.map(t => [t.id, t.name]));
  const item = (id: string) => items.get(id) ?? id;
  const champion = (id: string) => champions.get(id);
  const trait = (id: string) => traits.get(id) ?? id;
  function builds(names: string[]) {
    return [...new Set(names)].flatMap(name => {
      const unit = data.units.findIndex(u => u.name === name);
      if (unit < 0) return [];
      const result = unitStudy(study, unit);
      return [{ name, cost: data.units[unit].cost, threeItemBoards: result.full.n,
        commonItems: result.items.slice(0, 6).map(row => ({ item: data.items[+row.key].name, boards: row.n })),
        commonBuilds: result.builds.slice(0, 3).map(row => ({ items: buildItems(row.key).map(i => data.items[i].name), boards: row.n })),
      }];
    });
  }
  return { patch: data.patch, boards: study.boards.length, item, champion, trait, builds };
}
type Reference = ReturnType<typeof rankedReference>;

export function referenceFrom(dir: string) {
  let cached: Reference | undefined;
  return () => {
    if (cached) return cached;
    try {
      const patch = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8')).patches[0];
      if (typeof patch !== 'string' || !/^\d+(?:\.\d+)+[a-z]?$/.test(patch)) return;
      const data: ExplorerData = JSON.parse(readFileSync(path.join(dir, patch + '.json'), 'utf8'));
      if (data.patch === patch && data.boards.length) cached = rankedReference(data);
    } catch { /* Film review also works before the first ranked export. */ }
    return cached;
  };
}

export function gameEvidence(store: RecordingStore, id: string, t: Timeline, units?: ReadUnits, reference?: Reference) {
  const item = (id: string) => reference?.item(id) ?? id;
  const champion = (id: string) => reference?.champion(id);
  const names = async (until: number) => {
    if (!units?.units.length) return [];
    try { return await nameRecording(store, id, champion, { until }) ?? []; }
    catch { return []; } // Incomplete naming data must not prevent a video review.
  };
  function holders(index: number, roster: RosterUnit[]) {
    return units?.units.flatMap(unit => {
      const i = unit.rounds.findIndex(([r]) => r === index);
      if (i < 0) return [];
      const hex = unit.rounds[i][1];
      const known = roster.find(u => u.rounds.some(([stage, h]) => stage === t.rounds[index].stage && h === hex));
      const held = unit.held?.[i];
      return [{ hex, name: known?.name, identifiedBy: known?.by, stars: held?.stars, items: held?.items.map(item), unsure: held?.unsure }];
    }) ?? [];
  }
  async function board(index: number, until: number) {
    const equipment = index < 0 ? [] : holders(index, await names(until));
    const carriers = equipment.flatMap(u => u.items?.length && u.name ? [u.name] : []);
    return {
      stage: t.rounds[index]?.stage, equipment, benchItems: t.rounds[index]?.bench?.items.map(item),
      rankedFinalBoards: reference && { referencePatch: reference.patch, totalBoards: reference.boards,
        holders: reference.builds(carriers) },
    };
  }
  async function game() {
    const roster = await names(Infinity);
    const match = store.get(id)?.match;
    return {
      rounds: t.rounds.map((r, index) => ({
        stage: r.stage, equipment: holders(index, roster).filter(u => u.items?.length),
        fought: units?.fought?.find(f => f.at >= r.start && f.at < r.end)?.units,
        bought: units?.bought.filter(([at]) => at >= r.start && at < r.end).map(([, name]) => name)
          ?? t.shops?.flatMap(s => s.bought.flatMap(([i, at]) => at >= r.start && at < r.end ? [s.cards[i]] : [])),
      })),
      finish: match && { placement: match.placement, level: match.level,
        units: match.units.map(u => ({ name: champion(u.id) ?? u.id, stars: u.star, items: u.items.map(item) })),
        traits: match.traits.map(tr => ({ name: reference?.trait(tr.id) ?? tr.id, units: tr.units, tier: tr.tier })),
      },
    };
  }
  /** Every item decision, with who held the new ones. Nothing without the names of the items. */
  async function items() {
    if (!reference) return;
    const roster = await names(Infinity);
    return itemLedger(t, units, reference.item, (index, hex) =>
      roster.find(u => u.rounds.some(([stage, h]) => stage === t.rounds[index].stage && h === hex))?.name);
  }
  const bench = (index: number) => t.rounds[index].bench?.items.map(item);
  return { board, bench, game, items };
}
export type Evidence = ReturnType<typeof gameEvidence>;
