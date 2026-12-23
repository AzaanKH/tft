/** A unit in the calculator. `unit` is the game's own id, since two champions can share a name. */
export interface Fighter { unit: string; cost: number; stars: number; items: string[] }

export interface TraitRule {
  name: string;
  units: string[];
  /** The item that adds one to this trait. */
  emblem?: string;
  /** The trait counts star levels, not units. */
  byStars?: boolean;
  /** Smallest count for each step, lowest first. */
  steps: number[];
}

/** How often it was right, by how sure it was. */
export interface Check { from: number; said: number; was: number; pairs: number }

/** Written by `npm run kb -- strength` from the ranked games in the export. */
export interface StrengthModel {
  patch: string;
  games: number;
  boards: number;
  traits: TraitRule[];
  weights: Record<string, number>;
  /** Shrinks the raw score so the stated chance matches how often it was right. */
  scale: number;
  /** What a typical unit on a top-four board adds, by how many items it holds. */
  typical: number[];
  /** Two top-four boards from games it never saw. */
  checks: Check[];
  /** The same for boards it doesn't learn from: both finished 5th or lower, or one of them did. */
  lower?: { both: Check[]; one: Check[] };
  /** On games it never saw: how often it picked 1st over 2nd. */
  close: number;
}

/** It learned from boards at least this big. Smaller ones in the data had mostly been sold off. */
export const fewest = 7;

const plain = (item: string) => item.replace(/^Radiant /, '');
export const gloves = "Thief's Gloves";

export function traitCounts(board: Fighter[], rules: TraitRule[]) {
  const best = new Map<string, number>();
  for (const f of board) best.set(f.unit, Math.max(f.stars, best.get(f.unit) ?? 0));
  return rules.map(rule => {
    let count = 0;
    for (const unit of rule.units) if (best.has(unit)) count += rule.byStars ? best.get(unit)! : 1;
    if (rule.emblem) for (const f of board) if (f.items.includes(rule.emblem)) count += rule.byStars ? f.stars : 1;
    return { rule, count, step: rule.steps.filter(at => count >= at).length };
  });
}

const upTo = (count: number, key: (n: number) => string) => Array.from({ length: Math.max(0, count) }, (_, i) => key(i + 1));

/**
 * What one unit brings: itself, its stars and its items. Keys that start with + stack up, one for each star, item,
 * trait step or extra unit. Training never lets one of those go below zero, because more of them can't hurt a board.
 */
export function unitFeatures({ unit, cost, stars, items }: Fighter) {
  const held = built(items);
  return [`u:${unit}`, ...upTo(stars - 1, n => `+u:${unit}:${n}`), ...upTo(stars - 1, n => `+c:${cost}:${n}`), ...upTo(itemCount({ unit, cost, stars, items }), n => `+n:${n}`),
    ...held.flatMap(item => [`+i:${plain(item)}`, `+u:${unit}:${plain(item)}`, ...(item === plain(item) ? [] : ['+radiant'])])];
}
const sizeFeatures = (units: number) => upTo(Math.min(units, 11) - 6, n => `+size:${n + 6}`);
const traitFeatures = (name: string, step: number) => upTo(step, n => `+t:${name}:${n}`);

/** A unit can't hold the emblem of a trait it already has, or two of the same one. */
export function canHold(f: Fighter, item: string, model: StrengthModel) {
  const rule = model.traits.find(t => t.emblem === item);
  return !rule || !(rule.units.includes(f.unit) || f.items.includes(item));
}

/** What room for more units is worth, filled with ordinary ones that hold nothing. */
export const slotWorth = (board: Fighter[], count: number, { weights, typical }: StrengthModel) =>
  count * typical[0] + sum(sizeFeatures(board.length + count), weights) - sum(sizeFeatures(board.length), weights);

/** The one description of a board that both training and the page use. */
export function features(board: Fighter[], rules: TraitRule[]) {
  return [
    ...sizeFeatures(board.length),
    ...board.flatMap(unitFeatures),
    ...traitCounts(board, rules).flatMap(t => traitFeatures(t.rule.name, t.step)),
  ];
}

const sum = (keys: string[], weights: Record<string, number>) => keys.reduce((total, key) => total + (weights[key] ?? 0), 0);
export const score = (board: Fighter[], model: StrengthModel) => sum(features(board, model.traits), model.weights);
/** A chance as it is shown. It is never certain, and every place that shows one has to agree. */
export const percent = (p: number) => Math.min(99, Math.max(1, Math.round(p * 100)));
/** At either end, a change can be larger than what shows. */
export const atLimit = (shown: number) => shown <= 1 || shown >= 99;
/** How often it was right, which must not round up to always. */
export const record = (p: number) => p < 1 && p >= .995 ? Math.min(99.9, Math.round(p * 1000) / 10) : Math.round(p * 100);
export const chance = (difference: number) => 1 / (1 + Math.exp(-difference));

/** How likely the first board is to finish above the second. */
export const winChance = (a: Fighter[], b: Fighter[], model: StrengthModel) => chance((score(a, model) - score(b, model)) * model.scale);

/** How it did on pairs like this one, by where each board finished if that is known. */
export const checksFor = ({ checks, lower }: StrengthModel, places: (number | undefined)[]) => {
  const low = places.filter(p => p !== undefined && p > 4).length;
  return low && lower ? low > 1 ? lower.both : lower.one : checks;
};

/** Thief's Gloves fill all three slots, and the game lists what they rolled this round as if someone had built it. */
export const built = (items: string[]) => items.some(i => plain(i) === gloves) ? items.filter(i => plain(i) === gloves).slice(0, 1) : items;

/** Below this, it was wrong too often on real games to name a winner. */
export const sure = .6;

export interface Reason { side: 0 | 1; kind: 'unit' | 'trait' | 'size' | 'items'; name: string; value: number }

/** Items a unit counts as holding. Thief's Gloves count as three. */
export const itemCount = (f: Fighter) => f.items.some(item => plain(item) === gloves) ? 3 : Math.min(f.items.length, 3);
export const totalItems = (board: Fighter[]) => board.reduce((n, f) => n + itemCount(f), 0);

/**
 * What separates the boards most. A unit is measured against a typical one with as many items, so a support isn't called
 * weak for holding none. Having more units or more items is its own reason. A positive value helps its own side.
 */
export function reasons(a: Fighter[], b: Fighter[], model: StrengthModel): Reason[] {
  const { weights, scale, typical } = model;
  const pair = [a, b] as const;
  const all = pair.flatMap((board, i) => {
    const side = i as 0 | 1;
    return [
      ...board.map((f, k) => ({ side, kind: 'unit' as const, name: String(k), same: `${f.unit} ${f.stars} ${[...f.items].sort()}`, value: (sum(unitFeatures(f), weights) - typical[itemCount(f)]) * scale })),
      ...traitCounts(board, model.traits).filter(t => t.step).map(t => ({ side, kind: 'trait' as const, name: t.rule.name, same: `${t.rule.name} ${t.step}`, value: sum(traitFeatures(t.rule.name, t.step), weights) * scale })),
    ];
  });
  // Anything both boards have cancels out.
  const kept: Reason[] = all.filter(r => !all.some(o => o.side !== r.side && o.kind === r.kind && o.same === r.same))
    .map(({ side, kind, name, value }) => ({ side, kind, name, value }));
  const total = (kind: 'size' | 'items', of: (board: Fighter[]) => number) => {
    const value = (of(a) - of(b)) * scale;
    if (value) kept.push({ side: value > 0 ? 0 : 1, kind, name: '', value: Math.abs(value) });
  };
  total('size', board => sum(sizeFeatures(board.length), weights) + board.length * typical[0]);
  if (totalItems(a) !== totalItems(b)) total('items', board => board.reduce((n, f) => n + typical[itemCount(f)] - typical[0], 0));
  return kept.sort((x, y) => Math.abs(y.value) - Math.abs(x.value));
}
