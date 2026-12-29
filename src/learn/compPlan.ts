import { itemChoices, usualBuilds, waiting, type Choice, type Choices, type Waiting } from '../explorer/choices';
import type { ExplorerData } from '../explorer/data';
import { unitRows, type Board } from '../explorer/engine';
import type { Augment } from './augments';
import { unitNamed } from './challenges';
import { emblemsIn, indexUses, usualTraits, type Role } from './emblemComps';
import { props } from './hexes';

/** Boards needed before the numbers are about this comp. Rare comps make do with the second. */
const ENOUGH = [400, 100];
/** Full copies needed to say what a champion holds in this comp. Below it, every board with the champion counts. */
const COPIES = 150;
/** A champion holds items in this comp when at least this share of its copies is full. */
const HOLDS = .25;
const MOST = 5;
/** Champions a trait takes before its emblem is worth pointing out. */
const LEANS = 3;

export interface Close { boards: Board[]; /** How many of the comp's champions each board has at least. */ shared: number }

/**
 * Boards like this comp. All of them field its lead, and as many of its other champions as leaves enough boards.
 * Without a lead a comp drifts: most boards with Ezreal's teammates are not Ezreal boards.
 */
export function close(boards: Board[], team: number[], lead: number, enough: number[] = ENOUGH): Close | undefined {
  const wanted = new Set(team);
  const with_ = boards.flatMap((board) => {
    const found = new Set(board.units.flatMap(([u]) => wanted.has(u) ? [u] : []));
    return found.has(lead) ? [{ board, found: found.size }] : [];
  });
  for (const least of enough) for (let shared = team.length; shared >= Math.ceil(team.length / 2); shared--) {
    const found = with_.filter((b) => b.found >= shared);
    if (found.length >= least) return { boards: found.map((b) => b.board), shared };
  }
}

export interface Holder {
  unit: number;
  build: number[];
  choices: Choices;
  /** The choices come from every board with this champion, as too few of these boards have it full. */
  anywhere: boolean;
}
/** What a champion does with the items nobody can build. Too rare to count in one comp, so every board with the champion counts. */
export interface Special { unit: number; radiant: Choice[]; artifact: Choice[] }
export interface Plan {
  /** Boards the comp's numbers come from. */
  n: number;
  shared: number;
  of: number;
  holders: Holder[];
  /** Traits most of these boards had active, with the champions it takes. */
  traits: { trait: number; units: number; share: number }[];
  /** Champions these boards often add. */
  partners: { unit: number; share: number }[];
  specials: Special[];
  /** Emblems that raised a trait on these boards. */
  emblems: Role[];
}

const everywhere = new WeakMap<Board[], ReturnType<typeof usualBuilds>>();
function buildsAnywhere(data: ExplorerData, boards: Board[]) {
  let found = everywhere.get(boards);
  if (!found) everywhere.set(boards, found = usualBuilds(data, boards, 1));
  return found;
}

export function planFor(data: ExplorerData, boards: Board[], names: string[], lead: string, enough = ENOUGH, copies = COPIES): Plan | undefined {
  const id = (name: string) => { const unit = unitNamed(data, name); return unit ? [data.units.indexOf(unit)] : []; };
  const team = [...new Set(names.filter((n) => !props.has(n)).flatMap(id))];
  const near = close(boards, team, id(lead)[0], enough);
  if (!near) return;
  const here = near.boards;
  const units = unitRows(here);
  const rows = usualBuilds(data, here, 1).filter(({ unit, n }) => team.includes(unit) && n / (units.find((r) => +r.key === unit)?.n ?? Infinity) >= HOLDS);
  // The lead comes first, then whoever is full most often.
  rows.sort((a, b) => Number(b.unit === id(lead)[0]) - Number(a.unit === id(lead)[0]) || b.n - a.n);
  const holders = rows.slice(0, MOST).map(({ unit, items, n }): Holder => {
    const anywhere = n < copies;
    const pool = anywhere ? boards : here;
    const build = anywhere ? buildsAnywhere(data, boards).find((b) => b.unit === unit)?.items ?? items : items;
    return { unit, build, choices: itemChoices(data, pool, unit), anywhere };
  });
  const traits = usualTraits(here, indexUses(data, boards).need);
  const partners = units.filter((r) => !team.includes(+r.key) && r.share >= .15).sort((a, b) => b.share - a.share).slice(0, 8).map((r) => ({ unit: +r.key, share: r.share }));
  return { n: here.length, shared: near.shared, of: team.length, holders, traits, partners, specials: specialsFor(data, boards, holders), emblems: emblemsIn(data, boards, here).slice(0, 8) };
}

/** Radiants and artifacts seen on each holder, the most used first. A handful of boards is no habit. */
export function specialsFor(data: ExplorerData, boards: Board[], holders: Holder[], least = 10): Special[] {
  return holders.flatMap(({ unit, anywhere, choices }) => {
    const { items } = anywhere ? choices : itemChoices(data, boards, unit);
    const of = (kind: string) => items.filter((c) => data.items[c.item].kind === kind && c.n >= least).slice(0, 5);
    const special = { unit, radiant: of('radiant'), artifact: of('artifact') };
    return special.radiant.length || special.artifact.length ? [special] : [];
  });
}

/** Whether the last item is worth waiting for, over every champion that usually ends up full. */
export const waitingAnywhere = (data: ExplorerData, boards: Board[], least?: number): Waiting => waiting(data, boards, usualBuilds(data, boards, least));

export interface Fit { augment: Augment; why: string }

/** Augments that hand this comp something it uses: an emblem of a trait it has, or an item from its builds. Rules, not results. */
export function fits(data: ExplorerData, plan: Plan, augments: Augment[]): Fit[] {
  const traits = new Set(plan.traits.filter((t) => t.units >= LEANS).map((t) => data.traits[t.trait].name.toLowerCase()));
  const wants = new Map<string, string>();
  for (const h of plan.holders) for (const i of h.build) if (!wants.has(data.items[i].name)) wants.set(data.items[i].name, data.units[h.unit].name);
  const seen = new Set<string>();
  return augments.flatMap((augment): Fit[] => {
    // The same augment comes in several sizes, as Name, Name+ and Name II.
    const base = augment.name.replace(/( I+)?\+*$/, '');
    const why = augment.gifts.flatMap(({ name }) => {
      if (!name) return [];
      const emblem = name.match(/^(.*) Emblem$/)?.[1];
      if (emblem) return traits.has(emblem.toLowerCase()) ? [name] : [];
      return wants.has(name) ? [`${name} for ${wants.get(name)}`] : [];
    });
    if (!why.length || seen.has(base)) return [];
    seen.add(base);
    return [{ augment, why: [...new Set(why)].join(', ') }];
  }).sort((a, b) => Number(b.why.includes('Emblem')) - Number(a.why.includes('Emblem')));
}
