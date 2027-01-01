import { READ_LATE, type ReadUnits, type Timeline } from '../capture/api';
import { components, craftables, itemsFrom, recipeParts } from '../learn/itemLessons';
import type { ItemDecision, ItemLedger } from './itemSchema';

/** Less than this buys nothing that matters. */
const LEFT = 10;
const parts = new Set(Object.values(components));
const made = new Set(craftables);
const thief = (items: string[]) => items.some((i) => i.endsWith("Thief's Gloves"));
const tally = (list: string[]) => list.reduce((counts, i) => counts.set(i, (counts.get(i) ?? 0) + 1), new Map<string, number>());

/** What was made, held back and left over, round by round. `name` turns an item id into its name, `holder` the hex a unit went into a round with. */
export function itemLedger(t: Timeline, units: ReadUnits | undefined, name: (id: string) => string, holder?: (index: number, hex: number) => string | undefined): ItemLedger {
  const slams: ItemDecision[] = [], runs: ItemDecision[] = [];
  const most = new Map<string, number>();
  /** As many copies as were ever seen at once, on units and the bench. One more was made since. */
  const owned = new Map<string, number>();
  const open: Partial<Record<'hold' | 'idle', ItemDecision>> = {};
  /** What lay there in the fight before. */
  const before: Partial<Record<'hold' | 'idle', string[]>> = {};
  /** The round each item of the open hold could first be made in. */
  let since = new Map<string, number>();
  let fights = 0;
  t.rounds.forEach((r, index) => {
    // A round nobody could read says nothing: a run goes on through it.
    if (!r.bench || !r.board) return;
    const lost = Math.max(0, (r.hpStart ?? 0) - (r.hpEnd ?? r.hpStart ?? 0));
    const at = r.board.at + READ_LATE;
    const bench = r.bench.items.map(name);
    // Copies of a champion show the same items again.
    const worn = units?.units.flatMap((u) => {
      const i = u.rounds.findIndex(([round]) => round === index);
      const items = (i >= 0 && u.held?.[i]?.items.map(name)) || [];
      // Thief's Gloves lend two items that change every fight.
      return items.length ? [{ hex: u.rounds[i][1], items: thief(items) ? items.filter((x) => x.endsWith("Thief's Gloves")) : items }] : [];
    }).filter((u, i, all) => u.items.length < 2 || all.findIndex((other) => String(other.items) === String(u.items)) === i) ?? [];
    const loose = bench.filter((i) => parts.has(i));
    const lent = worn.flatMap((u) => u.items.filter((i) => parts.has(i)));

    // Only more copies than anyone ever wore are new: a unit nobody could read takes its items out of sight and back.
    const now = worn.flatMap((u) => u.items).filter((i) => made.has(i));
    const fresh = [...tally(now)].flatMap(([item, n]) => Array<string>(Math.max(0, n - (most.get(item) ?? 0))).fill(item));
    for (const [item, n] of tally(now)) most.set(item, Math.max(n, most.get(item) ?? 0));
    // An item that only moved from the bench to a unit was made before, so its components were not at hand here.
    const all = tally([...now, ...bench.filter((i) => made.has(i))]);
    const built = [...tally(fresh)].flatMap(([item, n]) => Array<string>(Math.max(0, Math.min(n, all.get(item)! - (owned.get(item) ?? 0)))).fill(item));
    for (const [item, n] of all) owned.set(item, Math.max(n, owned.get(item) ?? 0));

    const counts = +r.stage[0] > 1;
    for (const item of new Set(built)) {
      const first = since.get(item);
      if (open.hold && first !== undefined) (open.hold.made ??= []).push({ item, since: first, index });
      since.delete(item);
    }
    if (counts) fights += 1;
    if (counts && fresh.length) {
      const could = !built.length ? [] : itemsFrom([...built.flatMap(recipeParts), ...loose]).filter((i) => !fresh.includes(i));
      const holders = worn.flatMap((u) => (u.items.some((i) => fresh.includes(i)) ? [holder?.(index, u.hex)] : [])).filter((n) => n !== undefined);
      slams.push({ kind: 'slam', index, until: index, at, items: fresh, could, fights: 1, lost, ...(holders.length ? { holders: [...new Set(holders)] } : {}) });
    }
    const run = (kind: 'hold' | 'idle', items: string[], could: string[], on: boolean) => {
      // Once everything that lay there is gone, what lies there now is another decision.
      const known = before[kind]?.some((i) => items.includes(i)) ? open[kind] : undefined;
      before[kind] = items;
      if (!counts || !on) { delete open[kind]; return; }
      if (!known) runs.push(open[kind] = { kind, index, until: index, at, items, could, fights: 1, lost, ...(kind === 'hold' && { rounds: [{ index, could }] }) });
      else {
        known.until = index;
        known.fights += 1;
        known.lost += lost;
        known.could = [...new Set([...known.could, ...could])];
        known.rounds?.push({ index, could });
        for (const [item, n] of tally(items)) {
          const have = known.items.filter((i) => i === item).length;
          known.items.push(...Array<string>(Math.max(0, n - have)).fill(item));
        }
      }
    };
    // A component on a unit takes one from the bench, but two units cannot put theirs together.
    const could = itemsFrom(loose, lent);
    const running = open.hold;
    run('hold', loose, could, could.length > 0);
    if (open.hold !== running) since = new Map();
    if (open.hold) for (const item of could) if (!since.has(item)) since.set(item, index);
    const waiting = bench.filter((i) => made.has(i));
    // Items can go on once the fight has begun. Worn by the next one, nobody can say they sat that fight out.
    const idle = open.idle;
    if (idle?.fights === 1 && idle.items.every((i) => now.includes(i) && !waiting.includes(i))) runs.splice(runs.indexOf(idle), 1);
    run('idle', waiting, [], waiting.length > 0);
  });
  const last = t.rounds.length - 1;
  const out = t.rounds[last]?.hpEnd;
  const gold = last < 0 ? undefined : goldAtFight(t, last);
  const holds = runs.filter((d) => d.kind === 'hold');
  return {
    decisions: [...slams, ...runs].sort((a, b) => a.index - b.index || a.at - b.at),
    fights, waited: holds.reduce((n, d) => n + d.fights, 0),
    ...(out !== undefined && out <= 0 && gold && gold[1] >= LEFT ? { unspent: { index: last, at: gold[0], gold: gold[1] } } : {}),
  };
}

/** When, and how much: the last gold read before the fight. Income after it would count as gold nobody could spend. */
export function goldAtFight(t: Timeline, index: number) {
  const r = t.rounds[index];
  const until = r.board?.at ?? Math.min(r.end, r.start + 30);
  return t.gold.findLast(([at, gold]) => at >= r.start && at <= until && gold !== null) as [number, number] | undefined;
}
