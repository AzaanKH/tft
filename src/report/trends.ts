import type { Timeline } from '../capture/api';
import { itemLedger } from '../film/items';
import { ENOUGH, fightsOf, FULL_INTEREST, isKept, lossByStage, type Fight, type Played } from './habits';

/** A read game and where it finished, if Riot has published it. */
export interface Finished extends Played { place?: number }
/** A round that shows it. */
export interface Example { stage: string; /** The second of the video. */ at: number; says: string }
export type TrendKind = 'broke' | 'stage' | 'items' | 'unspent' | 'level' | 'kept';
export interface Trend {
  kind: TrendKind;
  /** The stage it is about, if it is about one. */
  stage?: string;
  title: string;
  /** One for each game, oldest first: its examples, none if it did not happen, and undefined where it could not be read. */
  games: { id: string; place?: number; examples?: Example[] }[];
  times: number;
  /** In how many games it could be read. */
  of: number;
  /** The average finish with it and without it, once there are enough games of both. */
  finish?: { with: number; without: number };
  /** What else these games show about it. */
  seen?: string;
  /** What to do about it, and a rule short enough to remember. */
  instead: string;
  rule: string;
}

/** Less than this cannot buy a 4-cost and one roll, or earn interest. */
export const BROKE = 10;
const BROKE_FIGHTS = 3;
/** As much health as two lost fights in stage 3. */
const STAGE_COST = 10;
/** A finish this much worse, on average. Less than a place can be luck. */
const WORSE = 1;
/** Seen in a quarter of the games or more. */
const SHARE = 4;
export const LATELY = 8;
/** The fewest games that can hold enough with a pattern and enough without it. */
export const COMPARES = ENOUGH * 2;
export const EVERY_PATCH = 'all';

/** Which games to look for trends in: one patch, so that an older one does not blur it. Without a choice that is the newest patch with enough games to compare, or all games if none has. */
export function onePatch<T extends { id: string; patch?: string }>(games: T[], choice?: string) {
  const counts = new Map<string, number>();
  for (const { patch } of [...games].sort((a, b) => b.id.localeCompare(a.id))) if (patch) counts.set(patch, (counts.get(patch) ?? 0) + 1);
  /** Newest first. */
  const patches = [...counts].map(([patch, count]) => ({ patch, count }));
  const several = patches.length > 1;
  const patch = !several || choice === EVERY_PATCH ? undefined
    : (patches.find((p) => p.patch === choice) ?? patches.find((p) => p.count >= COMPARES))?.patch;
  return { patches, patch, games: patch ? games.filter((g) => g.patch === patch) : games };
}

/** Runs of fights in a row for which something was true. A fight that could not be read ends one. */
function runs(fights: Fight[], is: (f: Fight) => boolean): Fight[][] {
  const found: Fight[][] = [];
  let open: Fight[] | undefined;
  for (const f of fights) {
    if (!is(f)) { open = undefined; continue; }
    if (open) open.push(f);
    else found.push(open = [f]);
  }
  return found;
}

const lostIn = (fights: { lost?: number }[]) => fights.reduce((sum, f) => sum + Math.max(0, f.lost ?? 0), 0);

/** Out of gold for a few fights in a row. Only from stages 3 and 4: after that, going all in can be the last chance. */
function broke(t: Timeline): Example[] | undefined {
  const fights = fightsOf(t).filter((f) => f.stage[0] === '3' || f.stage[0] === '4');
  if (!fights.some((f) => f.gold !== undefined)) return undefined;
  return runs(fights, (f) => f.gold !== undefined && f.gold < BROKE).filter((run) => run.length >= BROKE_FIGHTS)
    .map((run) => ({ stage: run[0].stage, at: run[0].at, says: `under ${BROKE} gold for ${run.length} fights, ${lostIn(run)} health lost` }));
}

/** Components that made an item and were still loose a fight later. The bench is read as a fight starts, so the last one of a wait may have been fought with the item. */
function items(t: Timeline, name: (id: string) => string): Example[] | undefined {
  if (!t.rounds.some((r) => r.bench)) return undefined;
  return itemLedger(t, undefined, name).decisions.flatMap((d): Example[] => {
    if (d.kind !== 'hold' || d.fights <= ENOUGH) return [];
    const lost = lostIn((d.rounds ?? []).slice(0, -1).map(({ index }) => ({ lost: (t.rounds[index].hpStart ?? 0) - (t.rounds[index].hpEnd ?? t.rounds[index].hpStart ?? 0) })));
    return lost ? [{ stage: t.rounds[d.index].stage, at: d.at, says: `${d.could[0]} could be made for ${d.fights - 1} fights, ${lost} health lost` }] : [];
  });
}

function unspent(t: Timeline): Example[] | undefined {
  const last = t.rounds.at(-1);
  if (last?.hpEnd === undefined) return undefined;
  const { unspent: left } = itemLedger({ ...t, rounds: t.rounds.map((r) => ({ ...r, bench: undefined })) }, undefined, (id) => id);
  return left ? [{ stage: last.stage, at: left.at, says: `knocked out with ${left.gold} gold` }] : [];
}

function level(t: Timeline): Example[] | undefined {
  const fights = fightsOf(t).filter((f) => f.stage[0] === '4' && f.level !== undefined && f.lobbyLevel !== undefined);
  const behind = fights.filter((f) => f.level! < f.lobbyLevel!);
  if (!fights.length) return undefined;
  return behind.length > fights.length / 2 ? [{ stage: behind[0].stage, at: behind[0].at, says: `level ${behind[0].level}, the lobby was ${behind[0].lobbyLevel}` }] : [];
}

function kept(t: Timeline): Example[] | undefined {
  const late = fightsOf(t).filter((f) => (f.level ?? 0) >= 8 && f.gold !== undefined);
  if (!late.length) return undefined;
  return late.filter((f) => isKept(f) && (f.lost ?? 0) > 0).map((f) => ({ stage: f.stage, at: f.at, says: `${f.gold} gold kept, ${f.lost} health lost` }));
}

const mean = (all: number[]) => all.reduce((sum, n) => sum + n, 0) / all.length;

type Words = Pick<Trend, 'title' | 'seen' | 'instead' | 'rule'>;

function trend(kind: TrendKind, games: Finished[], found: (g: Finished) => Example[] | undefined, words: Words): Trend {
  const rows = games.map((g) => ({ id: g.id, place: g.place, examples: found(g) }));
  const read = rows.filter((r) => r.examples);
  const places = (happened: boolean) => read.flatMap((r) => (r.place !== undefined && r.examples!.length > 0 === happened ? [r.place] : []));
  const [yes, no] = [places(true), places(false)];
  return {
    kind, ...words, games: rows, times: read.filter((r) => r.examples!.length).length, of: read.length,
    // Whoever wins is never knocked out, so finishes say nothing about gold left at that point.
    ...(kind !== 'unspent' && yes.length >= ENOUGH && no.length >= ENOUGH ? { finish: { with: mean(yes), without: mean(no) } } : {}),
  };
}

const gap = (t: Trend) => (t.finish ? t.finish.with - t.finish.without : 0);
/** Gold is worth nothing once you are out, so that needs no comparison. */
const costs = (t: Trend) => t.kind === 'unspent' || gap(t) >= WORSE;

/** How often it happened in the latest games. */
export const lately = (t: Trend) => {
  const last = t.games.slice(-LATELY).filter((g) => g.examples);
  return { times: last.filter((g) => g.examples!.length).length, of: last.length };
};

/** Seen often over all games, or often enough lately. */
const recurs = (t: Trend) => t.times >= ENOUGH && (t.times * SHARE >= t.of || lately(t).times >= ENOUGH);
/** The places it went with in all games together come first, and the latest games count twice. */
const weight = (t: Trend) => Math.max(WORSE, gap(t)) * (t.times + lately(t).times);

/** Two in three or more, of at least three that could be read. */
const mostlyOne = ({ oneStar }: Fight) => (oneStar && oneStar.of >= 3 ? oneStar.n * 3 >= oneStar.of * 2 : undefined);
/** Fewer fights than this on either side, or a smaller difference, can be luck. */
const FIGHTS = 10;
const DIFFERENCE = 0.15;

/** How fights in a stage went with mostly one-star units and with more upgrades, if that made a difference. The last round of a stage is against monsters. */
function starsSay(fights: Fight[]): string | undefined {
  const read = fights.filter((f) => f.lost !== undefined && !f.stage.endsWith('-7'));
  const [weak, strong] = [true, false].map((is) => { const all = read.filter((f) => mostlyOne(f) === is); return { of: all.length, lost: all.filter((f) => f.lost! > 0).length }; });
  if (weak.of < FIGHTS || strong.of < FIGHTS || weak.lost / weak.of - strong.lost / strong.of < DIFFERENCE) return undefined;
  return `With mostly one-star units you lost ${weak.lost} of ${weak.of} fights there, and with more upgrades ${strong.lost} of ${strong.of}.`;
}

/** The worst fight of a stage that cost much more health than it cost the others. */
function stageLoss(t: Timeline, stage: string): Example[] | undefined {
  const loss = lossByStage([{ id: '', timeline: t }]).find((s) => s.stage === stage)?.games[0];
  if (!loss) return undefined;
  if (loss.you - loss.others < STAGE_COST) return [];
  const worst = fightsOf(t).filter((f) => f.stage[0] === stage).sort((a, b) => (b.lost ?? 0) - (a.lost ?? 0))[0];
  return worst ? [{ stage: worst.stage, at: worst.at, says: `${loss.you} health lost in stage ${stage}, the others ${Math.round(loss.others)}${worst.oneStar ? `, and ${worst.oneStar.n} of ${worst.oneStar.of} units had one star in the costliest fight` : ''}` }] : [];
}

/** Where one game shows a pattern: nowhere if it is empty, and undefined if it could not be read. */
export function examplesOf(pattern: string, t: Timeline, name: (id: string) => string, stage?: string): Example[] | undefined {
  switch (pattern) {
    case 'broke': return broke(t);
    case 'items': return items(t, name);
    case 'unspent': return unspent(t);
    case 'level': return level(t);
    case 'kept': return kept(t);
    case 'stage': return stage ? stageLoss(t, stage) : undefined;
  }
  return undefined;
}

/** What keeps happening, told apart by whether the games it happened in ended worse. `name` turns an item id into its name, and `wrong` holds the patterns the player said are none. */
export function findTrends(played: Finished[], name: (id: string) => string, wrong: ReadonlySet<string> = new Set()): { costly: Trend[]; fine: Trend[] } {
  // A recording is named after when it started.
  const games = [...played].sort((a, b) => a.id.localeCompare(b.id));
  const stages = lossByStage(games).filter((s) => s.stage <= '5').map(({ stage }) => {
    const fightsIn = (g: Finished) => fightsOf(g.timeline).filter((f) => f.stage[0] === stage);
    const shown = (g: Finished) => stageLoss(g.timeline, stage);
    const hurt = games.filter((g) => shown(g)?.length).flatMap(fightsIn).filter((f) => (f.lost ?? 0) > 0 && f.gold !== undefined);
    const each = Math.round(lostIn(hurt) / hurt.length);
    const stars = starsSay(games.flatMap(fightsIn));
    const weak = stars ? ' with mostly one-star units' : '';
    const rich = hurt.filter((f) => f.gold! >= FULL_INTEREST).length;
    return { stage, ...trend('stage', games, shown, {
      title: `You lose more health in stage ${stage} than the others`,
      seen: [stars, rich * 2 > hurt.length && `You had ${FULL_INTEREST} gold or more going into ${rich} of the ${hurt.length} fights you lost in the marked games.`].filter(Boolean).join(' ') || undefined,
      instead: rich * 2 > hurt.length
        ? `After two losses in a row${weak}, go down to 30 gold if you have pairs to upgrade. That costs 2 gold of interest a round until you are back at ${FULL_INTEREST}. Each fight you lost there cost ${each} health on average.`
        : `Open the rounds above and compare your board with the one that beat you. Look for the first fight where a pair, an item or a slot was left unused, and fix that one a round earlier.`,
      rule: rich * 2 > hurt.length ? `When I lose two fights in a row in stage ${stage}${weak} and have pairs, I roll down to 30 gold.` : `When I lose two fights in a row in stage ${stage}, I check pairs, items and slots before I save.`,
    }) };
  });
  const stage = stages.filter((s) => recurs(s) && costs(s)).sort((a, b) => gap(b) * b.times - gap(a) * a.times)[0];
  const all = [
    trend('broke', games, (g) => broke(g.timeline), {
      title: `You roll to under ${BROKE} gold and stay there`,
      instead: `Decide where to stop before the first roll, and keep at least ${BROKE} gold. If you do go to zero, skip rolling the round after: every ${BROKE} gold you get back to pays 1 more every round.`,
      rule: `When I roll down, I stop at ${BROKE} gold or don't roll again until I am back at 20.`,
    }),
    ...(stage ? [stage] : []),
    trend('items', games, (g) => items(g.timeline, name), {
      title: 'Components that make an item wait on your bench while you lose',
      instead: 'After each lost fight, look at what two loose components make. If a unit on your board can use it, make it for the next fight. Keep waiting only if you can name the component you still need and who will hold the item.',
      rule: 'When I lose a fight with two components that fit, I make the item or name what I am waiting for.',
    }),
    trend('unspent', games, (g) => unspent(g.timeline), {
      title: 'You get knocked out with gold left',
      instead: 'Once one lost fight can knock you out, interest no longer pays back. Spend all of it that round: upgrades on the board first, then a level if you have a unit for the slot.',
      rule: 'When the next loss could knock me out, I spend all my gold before the fight.',
    }),
    trend('level', games, (g) => level(g.timeline), { title: 'You are behind the lobby on level in stage 4', instead: 'Before you stay a level down, name the units you are rolling for at that level.', rule: 'When I stay a level behind, I name the units I am rolling for.' }),
    trend('kept', games, (g) => kept(g.timeline), { title: `You keep ${FULL_INTEREST} gold or more at level 8 and lose the fight`, instead: `Gold above ${FULL_INTEREST} earns no interest. Spend it each round unless it is for level 9.`, rule: `When I am level 8, I spend everything above ${FULL_INTEREST} gold unless level 9 is next.` }),
  ].filter((t) => recurs(t) && !wrong.has(t.kind));
  return {
    costly: all.filter(costs).sort((a, b) => weight(b) - weight(a)),
    fine: all.filter((t) => !costs(t) && t.finish),
  };
}
