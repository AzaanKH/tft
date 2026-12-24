import { UNKNOWN, type Held } from '../src/capture/api';

/** Who was on the board in one round, without saying where. */
export interface Lineup {
  round: number;
  /** How many units there were. */
  count: number;
  units: { name: string; stars?: number; /** Only known for the board a game ended with. */ items?: string[] }[];
  /** Riot's board at the end. It leaves out units that were summoned. */
  final?: true;
}
export interface Placed { rounds: [round: number, hex: number][]; held?: Held[] }

/** Stands for a unit that is in no list. */
export const NOBODY = '';
/** Someone in the lists, but with a picture of no known champion. */
export const isUnknown = (name: string) => name.startsWith(UNKNOWN);

const sameItems = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
const agrees = (held: Held | undefined, { stars, items }: Lineup['units'][number]) => (!stars || !held?.stars || stars === held.stars)
  && (!items || !held || held.unsure || sameItems(items, held.items));

/** Whether everyone can have a place of their own: `open[i]` are the places that fit the i-th. */
function fits(open: number[][]): boolean {
  const taken = new Map<number, number>();
  const seat = (i: number, tried: Set<number>): boolean => open[i].some((place) => {
    if (tried.has(place)) return false;
    tried.add(place);
    const other = taken.get(place);
    if (other !== undefined && !seat(other, tried)) return false;
    taken.set(place, i);
    return true;
  });
  return open.every((_, i) => seat(i, new Set()));
}

/**
 * Before which of its rounds a unit may have become another one: it looks different there (`apart` says how much, `most` is
 * how much is allowed), it has fewer stars, or nobody is in all complete lists of its time with as many stars as it had.
 */
export function cutsOf({ rounds, held }: Placed, lineups: Lineup[], apart: number[] = [], most = Infinity): number[] {
  let can: string[] | undefined;
  return rounds.flatMap(([round], i) => {
    const lineup = lineups.find((l) => l.round === round && !l.final && l.units.length === l.count);
    const here = lineup?.units.filter((u) => agrees(held?.[i], u)).map((u) => u.name);
    const left: string[] | undefined = can && here ? can.filter((name) => here.includes(name)) : can ?? here;
    const cut = i > 0 && (apart[i] > most || (held?.[i].stars ?? Infinity) < (held?.[i - 1].stars ?? 0) || (can?.length && !left!.length));
    can = cut ? here : left;
    return cut ? [i] : [];
  });
}

interface Told { /** Who it is for certain. */ name?: string; /** Who it is not. */ never?: Set<string> }
type Board = Lineup & { there: { unit: number; held?: Held }[] };

/** The places in a list a unit can have. Those the list does not show can be anybody's. */
const places = ({ units, count }: Lineup, held: Held | undefined, names: Set<string>) => [
  ...units.flatMap((u, i) => (names.has(u.name) && agrees(held, u) ? [i] : [])),
  ...Array.from({ length: count - units.length }, (_, i) => units.length + i),
];

/** Leaves out who somebody cannot be until nothing changes. Returns the units on a board that does not add up. */
function narrow(can: (Set<string> | undefined)[], boards: Board[]): number[] | undefined {
  for (let changed = true; changed;) {
    changed = false;
    for (const board of boards) {
      const at = board.there.filter(({ unit }) => can[unit]);
      if (!at.length) continue;
      const open = at.map(({ unit, held }) => places(board, held, can[unit]!));
      if (!fits(open)) return at.map(({ unit }) => unit);
      for (const [i, { unit, held }] of at.entries()) {
        const left = [...can[unit]!].filter((name) => fits(open.map((all, j) => (j === i ? places(board, held, new Set([name])) : all))));
        if (left.length === can[unit]!.size) continue;
        can[unit] = new Set(left);
        changed = true;
      }
    }
  }
  return undefined;
}

const boardsOf = (units: Placed[], lineups: Lineup[]): Board[] => lineups
  // More in the list than on the board: then somebody on it was not seen, and it cannot tell who is who.
  .filter((lineup) => lineup.units.length <= lineup.count)
  .map((lineup) => ({ ...lineup, there: units.flatMap(({ rounds, held }, unit) => rounds.flatMap(([round], i) => (round === lineup.round ? [{ unit, held: held?.[i] }] : []))) }));

/**
 * Who each unit can be. After a fight the game lists who was on your board, but not where. A unit that stood there from 2-5
 * to 4-2 has to be in every list of that time, with as many stars as it had, and on each board everyone else has to fit
 * in too. Where that does not add up, one of the units there was not followed right. As it cannot be told which one, all of
 * them can be anybody, which is undefined, and nothing follows from them.
 */
export function whoFits(units: Placed[], lineups: Lineup[], told: Told[] = []): (Set<string> | undefined)[] {
  const everyone = [...new Set([...lineups.flatMap((l) => l.units.map((u) => u.name)), NOBODY])];
  const boards = boardsOf(units, lineups);
  const lost = new Set<number>();
  for (;;) {
    const can = units.map((_, i) => (lost.has(i) ? undefined : new Set(told[i]?.name === undefined ? everyone.filter((name) => !told[i]?.never?.has(name)) : [told[i].name!])));
    const wrong = narrow(can, boards);
    if (!wrong) return can;
    for (const unit of wrong) lost.add(unit);
  }
}

/**
 * Some champions change their looks with their stars, and then the game lists them with a picture Hexline does not have. If
 * Riot's board at the end names everyone, whoever on it was never listed beside that picture is behind it. When that is not
 * exactly one, Riot's board is left out, as it would speak of somebody the lists do not know.
 */
export function unmask(lineups: Lineup[]): Lineup[] {
  const last = lineups.find((l) => l.final);
  const lists = lineups.filter((l) => !l.final);
  if (!last || last.units.length < last.count) return lineups;
  const masks = new Set((lists.at(-1)?.units ?? []).map((u) => u.name).filter(isUnknown));
  const names = new Map([...masks].flatMap((mask): [string, string][] => {
    const beside = new Set(lists.filter((l) => l.units.some((u) => u.name === mask)).flatMap((l) => l.units.map((u) => u.name)));
    const [who, ...others] = last.units.filter((u) => !beside.has(u.name));
    return who && !others.length ? [[mask, who.name]] : [];
  }));
  if (names.size < masks.size) return lists;
  return lineups.map((l) => ({ ...l, units: l.units.map((u) => ({ ...u, name: names.get(u.name) ?? u.name })) }));
}
