import { matched, type Gap } from '../explorer/choices';
import type { ExplorerData } from '../explorer/data';
import type { Board } from '../explorer/engine';
import { indexUses, teamOf, type Emblem, type Team } from './emblemComps';
import type { TraitRule } from './strength';

/**
 * Where emblems would fit. Three random ones, as from The Trait Tree, were hardly ever played together, so there is
 * nothing to look up. But any real board shows whether an emblem would have raised a trait on it, or how many champions short it was.
 */

/** Boards a comp needs before its room is judged. */
const COMMON = 200;
/** Boards a team is read from: those of the comp with the most room. */
const SAMPLE = 40;
/** Boards that show who wears an emblem in a comp. */
const WORN = 5;
const FAR = 4;
/** Two comps that share this much of their team are one comp with its items on someone else. */
const SAME = .7;

/** Champions still missing before the `copy`th emblem finishes a step, and that step. Stars are counted for two-star champions. */
export function shortBy({ steps, byStars }: TraitRule, count: number, copy = 1): { missing: number; step?: number } {
  const each = byStars ? 2 : 1;
  for (let missing = 0; missing < FAR; missing++) {
    const before = count + (missing + copy - 1) * each;
    const step = steps.findLast((s) => before < s && before + each >= s);
    if (step !== undefined) return { missing, step };
  }
  // Too far off, or already at the last step.
  return { missing: FAR };
}

interface Comp { lead: number; boards: Board[]; /** By emblem: champions missing on average, and the share of boards with none missing. */ short: number[]; fits: number[] }
interface Index { emblems: Emblem[]; rules: TraitRule[]; natural: Map<Board, number[]>; comps: Comp[] }
const known = new WeakMap<Board[], { traits: TraitRule[]; index: Index }>();

function indexRoom(data: ExplorerData, boards: Board[], traits: TraitRule[]): Index {
  const found = known.get(boards);
  if (found?.traits === traits) return found.index;
  const { emblems: all, carried } = indexUses(data, boards);
  const ruled = all.flatMap((emblem) => { const rule = traits.find((r) => r.name === data.traits[emblem.trait].name); return rule ? [{ emblem, rule }] : []; });
  const rules = ruled.map((r) => r.rule);
  const has = data.units.map((u) => rules.flatMap((r, i) => r.units.includes(u.id) ? [i] : []));
  const natural = new Map(boards.map((b) => {
    const best = new Map<number, number>();
    for (const [u, stars] of b.units) best.set(u, Math.max(stars, best.get(u) ?? 0));
    const counts = rules.map(() => 0);
    for (const [u, stars] of best) for (const i of has[u]) counts[i] += rules[i].byStars ? stars : 1;
    return [b, counts];
  }));
  const comps = [...carried].filter(([, list]) => list.length >= COMMON).map(([lead, list]): Comp => {
    const missing = rules.map((rule, i) => list.map((b) => shortBy(rule, natural.get(b)![i]).missing));
    return { lead, boards: list, short: missing.map((m) => m.reduce((a, b) => a + b, 0) / m.length), fits: missing.map((m) => m.filter((n) => !n).length / m.length) };
  });
  const index = { emblems: ruled.map((r) => r.emblem), rules, natural, comps };
  known.set(boards, { traits, index });
  return index;
}

export interface Part {
  emblem: Emblem;
  copies: number;
  /** Champions this team is short, and the step the emblem reaches with them. */
  missing: number;
  step?: number;
  /** Champions of the trait that are not in the team, those this comp fields most first. */
  add: number[];
  /** Who wears it in this comp, where that has been seen. */
  on: number[];
}
/** A comp, with the traits its team has before any emblem. */
export interface Room extends Team { lead: number; /** Others who carry nearly the same team. */ also: number[]; /** Boards of this comp, and those where every emblem raises something. */ of: number; all: number; parts: Part[] }

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** Comps by how few champions they are short of using all of these emblems, the fewest first. */
export function roomFor(data: ExplorerData, boards: Board[], traits: TraitRule[], held: number[], most = 5): Room[] {
  const { emblems, rules, natural, comps } = indexRoom(data, boards, traits);
  const { uses } = indexUses(data, boards);
  const wanted = emblems.flatMap((emblem, i) => { const copies = held.filter((h) => h === emblem.item).length; return copies ? [{ emblem, i, copies }] : []; });
  if (!wanted.length) return [];
  const shortOn = (b: Board) => wanted.reduce((n, { i, copies }) => n + shortBy(rules[i], natural.get(b)![i], copies).missing, 0);
  const ranked = comps.map((comp) => ({ comp, short: wanted.reduce((n, { i, copies }) =>
    n + (copies === 1 ? comp.short[i] : comp.boards.reduce((sum, b) => sum + shortBy(rules[i], natural.get(b)![i], copies).missing, 0) / comp.boards.length), 0) }));
  const found: Room[] = [];
  for (const { comp: { lead, boards: mine } } of ranked.sort((a, b) => a.short - b.short)) {
    if (found.length === most) break;
    const sorted = mine.map((board) => ({ board, short: shortOn(board) })).sort((a, b) => a.short - b.short);
    const here = sorted.filter((b) => b.short <= sorted[Math.min(SAMPLE, sorted.length) - 1].short).map((b) => b.board);
    const { team } = teamOf(data, boards, lead, here);
    const same = found.find((r) => team.filter((u) => r.team.includes(u)).length >= SAME * Math.min(team.length, r.team.length));
    if (same) { same.also.push(lead); continue; }
    const seen = new Map<number, number>();
    for (const b of mine) for (const [u] of b.units) seen.set(u, (seen.get(u) ?? 0) + 1);
    // Counted on the team that is shown, so it adds up with what the player sees.
    const stars = new Map(team.map((u) => [u, middle(here.flatMap((b) => { const mine = b.units.flatMap(([v, s]) => v === u ? [s] : []); return mine.length ? [Math.max(...mine)] : []; }))]));
    const count = (rule: TraitRule) => team.reduce((n, u) => n + (rule.units.includes(data.units[u].id) ? rule.byStars ? stars.get(u)! : 1 : 0), 0);
    const active = traits.flatMap((rule) => {
      const units = rule.steps.findLast((s) => s <= count(rule)) ?? 0;
      return units > 1 ? [{ trait: data.traits.findIndex((t) => t.name === rule.name), units, share: 1 }] : [];
    }).sort((a, b) => b.units - a.units);
    const parts = wanted.map(({ emblem, i, copies }): Part => {
      const { missing, step } = shortBy(rules[i], count(rules[i]), copies);
      const worn = new Map<number, number>();
      for (const use of uses) if (use.lead === lead) for (const w of use.worn) if (w.item === emblem.item) worn.set(w.unit, (worn.get(w.unit) ?? 0) + 1);
      const add = data.units.flatMap((u, k) => rules[i].units.includes(u.id) && !team.includes(k) ? [k] : []).sort((a, b) => (seen.get(b) ?? 0) - (seen.get(a) ?? 0));
      return { emblem, copies, missing, step, add: missing ? add.slice(0, 3) : [], on: [...worn].filter(([, n]) => n >= WORN).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([u]) => u) };
    });
    found.push({ team, traits: active, lead, also: [], of: mine.length, all: sorted.filter((b) => !b.short).length, parts });
  }
  return found;
}

export interface Chart { lead: number; boards: Board[]; emblems: { emblem: Emblem; share: number }[] }
/** The emblems that would raise a trait on most boards of each comp, the comps with room for the most first. The same in every game. */
export function roomChart(data: ExplorerData, boards: Board[], traits: TraitRule[], least = .6): Chart[] {
  const { emblems, comps } = indexRoom(data, boards, traits);
  return comps.map(({ lead, boards: mine, fits }) => ({ lead, boards: mine,
    emblems: emblems.map((emblem, i) => ({ emblem, share: fits[i] })).filter((e) => e.share >= least).sort((a, b) => b.share - a.share) }))
    .filter((c) => c.emblems.length > 1).sort((a, b) => b.emblems.length - a.emblems.length || b.boards.length - a.boards.length);
}

/** Boards that wore three emblems: getting use of all three against two, at the same level. */
export function allThree(data: ExplorerData, boards: Board[]): Gap & { n: number } {
  const { emblems, uses } = indexUses(data, boards);
  const ids = new Set(emblems.map((e) => e.item));
  const wore = uses.filter((u) => u.board.units.reduce((n, [, , items]) => n + items.filter((i) => ids.has(i)).length, 0) === 3);
  const of = (n: number) => wore.filter((u) => u.worn.length === n).map(({ board }) => ({ board, items: [], group: String(board.level) }));
  return { ...matched(of(3), of(2)), n: of(3).length };
}
