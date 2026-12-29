import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { ExplorerData } from '../src/explorer/data';
import { boardsOf, holderRows, holdersOf, type Summary } from '../src/explorer/engine';
import { buildItems, coreStudy, inComp, indexBoards, itemStudy, levelSamples, unitStudy } from '../src/learn/study';
import { copies, costs, interest, planFor } from '../src/learn/rolling';
import { registerGames, type Games } from './games';

const instructions = [
  'Use Hexline for practice before a game or review after it ends. Never give dynamic in-game advice.',
  'Ask the learner for their reasoning first. Cite the patch, board counts and comparison group.',
  'To go over a game the player recorded, start with review_recording and look at frames with view_recording. For what several of their games have in common, use compare_games.',
  'Distinguish observed final boards from hypotheses. In the ranked data, shop offers, positions, health, timing and intent are unknown.',
  'For contest reviews count visible board and bench copies in one recorded planning round. Unseen holdings are unknown. Never infer mid-game counts from final boards.',
  'Contrast two choices with tradeoffs and finish with one concrete practice question.',
].join(' ');

function stats(s: Summary) {
  if (!s.n) return { boards: 0 };
  return {
    boards: s.n, topFourPercent: +(100 * s.top4).toFixed(1), averagePlace: +s.avg.toFixed(2),
    meanLevel: +s.level.toFixed(2), smallSample: s.n < 30,
  };
}

const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const unit = z.string().trim().min(1).max(120).describe('Exact name or unit ID from this patch');

/** `playing` tells whether a TFT game is on. No tool answers until it is over: Riot does not allow help with a game while it is played. */
export function makeCoach(data: ExplorerData, games?: Games, playing: () => Promise<boolean> = async () => false) {
  const server = new McpServer({ name: 'hexline-coach', version: '1.0.0' }, { instructions });
  const register = server.registerTool.bind(server) as (name: string, config: object, run: (...args: unknown[]) => unknown) => unknown;
  server.registerTool = ((name: string, config: object, run: (...args: unknown[]) => unknown) => register(name, config, async (...args) => (await playing()
    ? { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: 'The player is in a TFT game. Hexline answers again once it is over. Until then, give no advice about TFT, from your own knowledge either.' }) }] }
    : run(...args)))) as typeof server.registerTool;
  const boards = boardsOf(data);
  const study = indexBoards(boards);
  const source = {
    patch: data.patch, generatedAt: data.generatedAt, games: data.matches.length, boards: boards.length,
    scope: 'Local ranked final boards. Frequencies and placements are descriptive. No evidence of causation or decisions during play.',
  };
  function reply(fields: Record<string, unknown>, isError = false) {
    return { isError, content: [{ type: 'text' as const, text: JSON.stringify({ source, ...fields }) }] };
  }
  /** The position of a named unit or item, or an answer that says why it is not clear which one is meant. */
  function find(list: { id: string; name: string }[], value: string) {
    const plain = (text: string) => text.toLowerCase().replaceAll('’', "'");
    const key = plain(value);
    const matches = list.flatMap((x, i) => plain(x.id) === key || plain(x.name) === key ? [i] : []);
    if (matches.length === 1) return matches[0];
    if (matches.length) return reply({ error: 'Ambiguous name. Use one of these IDs.', ids: matches.map(i => list[i].id) }, true);
    return reply({ error: `Unknown name: ${value}. Use one from this patch.`, similar: list.filter(x => plain(x.name).includes(key)).slice(0, 8).map(x => x.name) }, true);
  }
  const lookup = (value: string) => find(data.units, value);
  /** All of them, or the first answer that is not clear. */
  function findAll(list: { id: string; name: string }[], values: string[]) {
    const found: number[] = [];
    for (const value of values) {
      const i = find(list, value);
      if (typeof i !== 'number') return i;
      found.push(i);
    }
    return found;
  }
  const identity = (id: number) => ({ name: data.units[id].name, id: data.units[id].id });

  server.registerTool('snapshot_overview', {
    description: 'Check the export version and rank coverage before studying. Include the roster to resolve names.',
    inputSchema: z.object({ roster: z.boolean().optional() }), annotations,
  }, ({ roster }) => reply({
    gamesByCrawlTier: Object.fromEntries(data.tiers.map((tier, i) => [tier, data.matches.filter(([t]) => t === i).length])),
    units: roster ? data.units.map((_, i) => identity(i)) : undefined,
    limits: instructions,
  }));

  server.registerTool('compare_roll_plans', {
    description: 'Compare hypothetical patch 19.2 roll limits for a training exercise. No live advice or match outcome prediction.',
    inputSchema: z.object({
      level: z.number().int().min(4).max(10),
      gold: z.number().int().min(0).max(100),
      pairs: z.array(z.literal(costs)).min(1).max(8).describe('One cost per distinct pair, e.g. [3,3,4]'),
      goal: z.literal([1, 2]),
      limits: z.array(z.number().int().min(0).max(50)).min(1).max(6),
      wide: z.boolean().default(false).describe('Include all 1–5 cost unlocks at full weight'),
      contested: z.number().int().min(0).max(6).default(0).describe('Uniform rival holdings if heldByPair is omitted'),
      heldByPair: z.array(z.number().int().min(0).max(28)).min(1).max(8).optional()
        .describe('Hypothetical rival board + bench copies in pair order, e.g. [6,1,0]. Overrides contested.'),
    }), annotations,
  }, ({ limits, ...shop }) => {
    const held = shop.heldByPair;
    if (held && (held.length !== shop.pairs.length || shop.pairs.some((cost, i) => held[i] + 2 > copies[cost - 1])))
      return reply({ error: 'Use one rival count per pair. The count plus your two copies must fit the champion pool.' }, true);
    const plans = limits.map(requested => {
      const p = planFor(shop, requested);
      return {
        requested, affordableLimit: p.cap, goalAvailableInPool: p.attainable, purchaseReserve: p.reserve,
        goalPercent: +(p.success * 100).toFixed(2), anyUpgradePercent: +(p.any * 100).toFixed(2),
        meanPaidRolls: +p.averageRolls.toFixed(2), meanUpgrades: +p.upgrades.toFixed(2),
        minimumGoldLeft: p.floor, minimumInterest: interest(p.floor),
      };
    });
    return reply({
      source: { patch: '19.2', scope: 'Hypothetical fixed shop model. Five independent slots, 2g per refresh. Two copies held per pair. Stop at the goal or cap. No special shops, combat outcomes or XP costs.' },
      shop, remainingByPair: shop.pairs.map((cost, i) => copies[cost - 1] - 2 - (held?.[i] ?? shop.contested)), plans,
    });
  });

  server.registerTool('study_core', {
    description: 'Count boards fielding ALL listed units, with the most frequent partners. Each board counts once.',
    inputSchema: z.object({ units: z.array(unit).min(1).max(5) }), annotations,
  }, ({ units }) => {
    const ids = findAll(data.units, units);
    if (!Array.isArray(ids)) return ids;
    if (new Set(ids).size < ids.length) return reply({ error: 'Use distinct units.' }, true);
    const { summary, teammates } = coreStudy(study, ids);
    return reply({
      core: ids.map(identity), sample: stats(summary),
      partners: teammates.slice(0, 10).map(p => ({
        ...identity(p.unit), boards: p.n, percentOfCore: +(100 * p.n / summary.n).toFixed(1),
      })),
    });
  });

  server.registerTool('study_unit', {
    description: 'Review one unit by final level, plus common items and exact triples among three-item holders. Pass a comp in `with` to count only boards that also field those units, and `items` to see how boards holding those items on the unit did, however rare. Counts are board-level.',
    inputSchema: z.object({
      unit,
      with: z.array(unit).min(1).max(8).optional().describe('The comp: only count boards that field all of these units too'),
      items: z.array(z.string().trim().min(1).max(120).describe('Exact item name or ID')).min(1).max(3).optional()
        .describe('Items to look up on the unit, alone and together'),
    }), annotations,
  }, input => {
    const id = lookup(input.unit);
    if (typeof id !== 'number') return id;
    const comp = findAll(data.units, input.with ?? []);
    if (!Array.isArray(comp)) return comp;
    const asked = findAll(data.items, input.items ?? []);
    if (!Array.isArray(asked)) return asked;
    const group = inComp(study, id, comp);
    const result = unitStudy(group, id);
    const lookUp = (items: number[]) => {
      const { withItems, without } = itemStudy(group.byUnit.get(id)!, id, items);
      return { items: items.map(i => data.items[i].name), withItems: stats(withItems), otherThreeItemHolders: stats(without) };
    };
    return reply({
      unit: identity(id), ...(comp.length ? { onlyBoardsWith: comp.map(identity) } : {}), withUnit: stats(result.holders),
      byFinalLevel: levelSamples(group, id).map(row => ({
        level: row.level, withUnit: stats(row.withUnit), allBoardsAtLevel: stats(row.overall),
      })),
      threeItemHolders: stats(result.full),
      ...(asked.length ? { asked: [...(asked.length > 1 ? [lookUp(asked)] : []), ...[...new Set(asked)].map(i => lookUp([i]))] } : {}),
      items: result.items.slice(0, 10).map(r => ({ item: data.items[+r.key].name, ...stats(r) })),
      builds: result.builds.slice(0, 8).map(r => ({ items: buildItems(r.key).map(i => data.items[i].name), ...stats(r) })),
    });
  });

  server.registerTool('study_item', {
    description: 'See which units hold an item, most often first. Pass a comp in `with` to count only boards that field those units. For each holder it also compares its three-item copies with and without the item. This is where players put it, which does not prove it is the best place.',
    inputSchema: z.object({
      item: z.string().trim().min(1).max(120).describe('Exact item name or ID'),
      with: z.array(unit).min(1).max(8).optional().describe('The comp: only count boards that field all of these units'),
    }), annotations,
  }, input => {
    const item = find(data.items, input.item);
    if (typeof item !== 'number') return item;
    const comp = findAll(data.units, input.with ?? []);
    if (!Array.isArray(comp)) return comp;
    const pool = comp.reduce((group, id) => holdersOf(group, id), boards);
    const holders = holderRows(pool, item).sort((a, b) => b.n - a.n);
    return reply({
      item: data.items[item].name, ...(comp.length ? { onlyBoardsWith: comp.map(identity) } : {}), boardsConsidered: pool.length,
      holders: holders.slice(0, 10).map(h => {
        const { withItems, without } = itemStudy(pool, +h.key, [item]);
        return { ...identity(+h.key), ...stats(h), threeItemCopies: { withItem: stats(withItems), without: stats(without) } };
      }),
      otherHolders: Math.max(0, holders.length - 10),
    });
  });

  server.registerTool('review_final_boards', {
    description: 'Recover one board or a same-lobby pair from Copy for coach. Require the original export timestamp to avoid stale IDs.',
    inputSchema: z.object({ generatedAt: z.number().int().nonnegative(), boardIds: z.array(z.number().int().nonnegative()).min(1).max(2) }),
    annotations,
  }, ({ generatedAt, boardIds }) => {
    if (generatedAt !== data.generatedAt) return reply({ error: 'Export changed. Use the pasted evidence or copy a fresh round.' }, true);
    const selection = boardIds.map(i => boards[i]);
    if (selection.some(b => !b) || new Set(boardIds).size !== boardIds.length || selection.some(b => b.match !== selection[0].match)) {
      return reply({ error: 'Supply one board or two distinct boards from the same game.' }, true);
    }
    return reply({ boards: selection.map(b => ({
      boardId: b.id, placement: b.placement, finalLevel: b.level, crawlTier: data.tiers[b.tier] ?? null,
      units: b.units.map(([id, stars, items]) => ({ ...identity(id), stars, items: items.map(i => data.items[i].name) })),
      traits: b.traits.map(([t, count, tier]) => ({ name: data.traits[t].name, count, tier })),
    })) });
  });

  server.registerPrompt('practice_review', {
    description: 'Start a guided review of a finished exercise or a completed match.',
    argsSchema: z.object({ evidence: z.string().min(1).max(6000).describe('Paste a finished exercise or post-game board summary') }),
  }, ({ evidence }) => ({
    messages: [{ role: 'user' as const, content: { type: 'text' as const, text:
      `${instructions} Check snapshot_overview first. If the patch is unknown, ask before comparing.\nMy review material follows.\n${evidence}` } }],
  }));
  if (games) registerGames(server, games, data);
  return server;
}
