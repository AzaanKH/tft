import { matched, verdictOf, type Gap, type Verdict } from '../explorer/choices';
import type { ExplorerData, ExportUnit } from '../explorer/data';
import { traitBreakpoints, traitRows, type Board } from '../explorer/engine';
import { recipeParts } from './itemLessons';
import { itemLabel } from './matchup';

/** Boards a comp needs with an emblem before it counts as using it, and with a second one of the same. */
const ENOUGH = 20;
const SECOND = 10;
/** And their share of that comp's boards, or a popular comp would seem to use every emblem. */
const HABIT = .02;
/** Boards that have to use several emblems at once before a comp is said to. */
const TOGETHER = 5;
/** And before it is described from those boards alone. */
const DESCRIBE = 20;
const TEAM = 9;

export interface Emblem { item: number; trait: number; name: string }

/** Every emblem with the trait it adds to. */
export function emblemsOf(data: ExplorerData): Emblem[] {
  return data.items.flatMap((i, item) => {
    const name = itemLabel(i.name);
    const trait = name.endsWith(' Emblem') ? data.traits.findIndex((t) => `${t.name} emblem`.toLowerCase() === name.toLowerCase()) : -1;
    return trait < 0 ? [] : [{ item, trait, name: `${data.traits[trait].name} Emblem` }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

const GUARD = new Set(['Chain Vest', 'Negatron Cloak', "Giant's Belt"]);
const ATTACK = new Set(['B.F. Sword', 'Recurve Bow']);
/** 1 for a damage item, -1 for one that keeps its holder alive, by its components. A sword or bow beside armor is still a fighter's item. */
const damage = (name: string) => Math.sign(recipeParts(name.replace(/^Radiant /, '').replace('Hand of', 'Hand Of')).reduce((n, part) => n + (GUARD.has(part) ? -1 : ATTACK.has(part) ? 2 : 1), 0));

/** One emblem on one unit that raised its trait. Without it, the trait would have been a step lower. */
export interface Worn { item: number; unit: number; /** Champions the step takes. */ step: number }
export interface Use { board: Board; lead: number; worn: Worn[] }

interface Index { emblems: Emblem[]; uses: Use[]; /** Boards each champion carried, with or without an emblem. */ carried: Map<number, Board[]>; need: Map<string, number> }
const known = new WeakMap<Board[], Index>();

/** Goes over every board once: who carried it, and which emblems did something. */
export function indexUses(data: ExplorerData, boards: Board[]): Index {
  const found = known.get(boards);
  if (found) return found;
  const emblems = emblemsOf(data);
  const traitOf = new Map(emblems.map((e) => [e.item, e.trait]));
  const need = traitBreakpoints(boards);
  // Most traits count champions. One that counts higher than there are champions adds up their stars.
  const byStars = new Set(boards.flatMap((b) => b.traits.filter(([, n]) => n > b.units.length).map(([t]) => t)));
  const worth = data.items.map((i) => damage(i.name));
  const force = ([, , items]: ExportUnit) => items.reduce((n, i) => n + worth[i], 0);
  const carried = new Map<number, Board[]>();
  const uses = boards.flatMap((board): Use[] => {
    let lead: ExportUnit | undefined;
    for (const u of board.units) {
      if (u[2].length < 2 || force(u) <= 0) continue;
      if (!lead || force(u) > force(lead) || (force(u) === force(lead) && data.units[u[0]].cost > data.units[lead[0]].cost)) lead = u;
    }
    if (!lead) return [];
    const others = carried.get(lead[0]);
    if (others) others.push(board); else carried.set(lead[0], [board]);
    const worn = board.units.flatMap(([unit, stars, items]) => items.flatMap((item): Worn[] => {
      const active = board.traits.find(([t]) => t === traitOf.get(item));
      if (!active) return [];
      const step = need.get(`${active[0]}:${active[2]}`)!;
      return active[1] - (byStars.has(active[0]) ? stars : 1) < step ? [{ item, unit, step }] : [];
    }));
    return worn.length ? [{ board, lead: lead[0], worn }] : [];
  });
  const index = { emblems, uses, carried, need };
  known.set(boards, index);
  return index;
}

/** The most common values first. */
function common(values: number[]): number[] {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([v]) => v);
}
const copies = (use: Use, item: number) => use.worn.filter((w) => w.item === item).length;

/** What an emblem does on some boards that wore it: who usually has it and the step it reaches. */
export interface Role { item: number; trait: number; n: number; on: number[]; step: number }
export function roleOf(emblem: Emblem, uses: Use[]): Role {
  const worn = uses.flatMap((u) => u.worn.filter((w) => w.item === emblem.item));
  return { item: emblem.item, trait: emblem.trait, n: uses.length, on: common(worn.map((w) => w.unit)).slice(0, 2), step: common(worn.map((w) => w.step))[0] };
}

/** A comp, named after the champion that carries it, and what it does with the emblems at hand. */
export interface Fitting { lead: number; /** How many of the emblems its boards used at once, counting two of the same as two. */ used: number; /** Boards that used that many. */ together: Use[]; roles: (Role & { copies: number })[]; uses: Use[]; score: number }

/** Comps that make use of these emblems, those that use the most of them first. */
export function compsWith(data: ExplorerData, boards: Board[], held: number[]): Fitting[] {
  const { emblems, uses, carried } = indexUses(data, boards);
  const wanted = emblems.filter((e) => held.includes(e.item)).map((emblem) => ({ emblem, most: held.filter((i) => i === emblem.item).length, all: uses.filter((u) => copies(u, emblem.item)) }));
  return [...carried].flatMap(([lead, boardsOfLead]): Fitting[] => {
    let score = 0;
    const roles: Fitting['roles'] = [];
    const mine = new Set<Use>();
    for (const { emblem, most, all } of wanted) {
      const here = all.filter((u) => u.lead === lead);
      if (here.length < ENOUGH || here.length < boardsOfLead.length * HABIT) continue;
      let count = 1;
      while (count < most && here.filter((u) => copies(u, emblem.item) > count).length >= SECOND) count++;
      const enough = here.filter((u) => copies(u, emblem.item) >= count);
      roles.push({ ...roleOf(emblem, enough), copies: count });
      for (const u of enough) mine.add(u);
      // The square root favours a comp that fits both emblems over one that is only known for the first.
      score += Math.sqrt(here.length / all.length);
    }
    if (!roles.length) return [];
    const at = [...mine].map((use) => ({ use, n: roles.reduce((n, r) => n + Math.min(r.copies, copies(use, r.item)), 0) }));
    let used = roles.reduce((n, r) => n + r.copies, 0);
    while (used > 1 && at.filter((u) => u.n >= used).length < TOGETHER) used--;
    return [{ lead, roles, used, together: at.filter((u) => u.n >= used).map((u) => u.use), uses: [...mine], score }];
  }).sort((a, b) => b.used - a.used || b.score - a.score);
}

export interface Team { team: number[]; traits: { trait: number; units: number; share: number }[] }
export interface Described extends Team {
  /**
   * Boards that used as many of the emblems as the comp is said to, against the same comp without any of them, at the same level and star of its carry. Other comps are no fair
   * match: one that rerolls a cheap champion stays on a low level by choice, and looks good beside those stuck there.
   */
  gap: Gap;
  verdict: Verdict;
}

/** Each trait once, at the highest step that half of the boards reached, with the champions it takes. */
export function usualTraits(here: Board[], need: Map<string, number>): Described['traits'] {
  const tiers = traitRows(here).map((r) => { const [trait, tier] = r.key.split(':').map(Number); return { trait, tier, n: r.n }; });
  return [...new Set(tiers.map((t) => t.trait))].flatMap((trait) => {
    let reached = 0;
    for (const { tier, n } of tiers.filter((t) => t.trait === trait).sort((a, b) => b.tier - a.tier)) {
      reached += n;
      if (reached >= here.length / 2) return [{ trait, units: need.get(`${trait}:${tier}`) ?? 1, share: reached / here.length }];
    }
    return [];
  }).sort((a, b) => b.units - a.units || b.share - a.share);
}

/** Who is usually on these boards of one comp, and the traits they have. */
export function teamOf(data: ExplorerData, boards: Board[], lead: number, here: Board[]): Team {
  const share = new Map<number, number>();
  for (const b of here) for (const u of new Set(b.units.map(([u]) => u))) share.set(u, (share.get(u) ?? 0) + 1 / here.length);
  const team = [...share].filter(([u, s]) => u === lead || s >= .35).sort((a, b) => Number(b[0] === lead) - Number(a[0] === lead) || b[1] - a[1]).slice(0, TEAM).map(([u]) => u);
  team.sort((a, b) => Number(b === lead) - Number(a === lead) || data.units[b].cost - data.units[a].cost);
  return { team, traits: usualTraits(here, indexUses(data, boards).need).filter((t) => t.units > 1) };
}

export function describe(data: ExplorerData, boards: Board[], { lead, roles, uses, together }: Fitting): Described {
  const { carried } = indexUses(data, boards);
  const here = (together.length >= DESCRIBE ? together : uses).map((u) => u.board);
  const seen = (list: Board[]) => list.map((board) => ({ board, items: [], group: `${board.level}:${Math.max(...board.units.flatMap(([u, stars]) => u === lead ? [stars] : []))}` }));
  const plain = carried.get(lead)!.filter((b) => !b.units.some(([, , items]) => roles.some((r) => items.includes(r.item))));
  const gap = matched(seen(together.map((u) => u.board)), seen(plain));
  return { ...teamOf(data, boards, lead, here), gap, verdict: verdictOf(gap, together.length) };
}

/** The emblems these boards made use of, the most used first. */
export function emblemsIn(data: ExplorerData, boards: Board[], here: Board[], least = 10): Role[] {
  const { emblems, uses } = indexUses(data, boards);
  const inside = new Set(here);
  const mine = uses.filter((u) => inside.has(u.board));
  return emblems.map((e) => roleOf(e, mine.filter((u) => copies(u, e.item)))).filter((r) => r.n >= least).sort((a, b) => b.n - a.n);
}
