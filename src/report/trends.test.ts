import { describe, expect, it } from 'vitest';
import type { Timeline } from '../capture/api';
import { examplesOf, EVERY_PATCH, findTrends, lately, onePatch, type Finished } from './trends';

const stages = ['4-1', '4-2', '4-3', '4-5', '4-6'];
/** A stage 4 with this much gold going into each fight, 5 health lost in every one. */
const game = (i: number, place: number | undefined, gold: (number | undefined)[], more: Partial<Timeline['rounds'][number]> = {}, hp = 90): Finished => ({
  id: `2026-01-${String(i).padStart(2, '0')}_00-00-00`, place,
  timeline: {
    rounds: stages.map((stage, n) => ({ stage, start: n * 60, end: n * 60 + 60, hpStart: hp - n * 5, hpEnd: hp - n * 5 - 5, board: { at: n * 60 + 30, hexes: [3] }, ...more })),
    gold: gold.map((g, n) => [n * 60 + 20, g ?? null]), hp: [],
  },
});
const name = (id: string) => id;
const poor = [50, 0, 4, 9, 20], fine = [50, 30, 4, 9, 20];

describe('onePatch', () => {
  const on = (patch: string | undefined, from: number, count: number) => Array.from({ length: count }, (_, i) => ({ id: `2027-01-${String(from + i).padStart(2, '0')}`, patch }));
  const old = on('19.2', 1, 9);

  it('stays on the older patch until the new one can be compared', () => {
    const early = onePatch([...on('19.3', 10, 5), ...old]);
    expect(early).toMatchObject({ patch: '19.2', patches: [{ patch: '19.3', count: 5 }, { patch: '19.2', count: 9 }] });
    expect(early.games).toEqual(old);
    expect(onePatch([...old, ...on('19.3', 10, 6)])).toMatchObject({ patch: '19.3', games: on('19.3', 10, 6) });
  });

  it('takes the choice, and every game when there is nothing to tell apart', () => {
    const both = [...old, ...on('19.3', 10, 2)];
    expect(onePatch(both, '19.3').games).toHaveLength(2);
    expect(onePatch(both, EVERY_PATCH)).toMatchObject({ patch: undefined, games: both });
    // A patch whose games are gone.
    expect(onePatch(both, '19.1').patch).toBe('19.2');
    expect(onePatch([...old, ...on(undefined, 10, 2)]).games).toHaveLength(11);
    expect(onePatch([...on('19.2', 1, 3), ...on('19.3', 10, 3)]).games).toHaveLength(6);
  });
});

describe('findTrends', () => {
  it('calls something costly when the games it happened in ended worse', () => {
    const games = [game(1, 2, fine), game(2, 7, poor), game(3, 3, fine), game(4, 8, poor), game(5, 1, fine), game(6, 6, poor)];
    const { costly } = findTrends([...games].reverse(), name);
    expect(costly).toMatchObject([{ kind: 'broke', times: 3, of: 6, finish: { with: 7, without: 2 } }]);
    // Oldest first, whatever order they came in.
    const shown = { stage: '4-2', at: 90, says: 'under 10 gold for 3 fights, 15 health lost' };
    expect(costly[0].games.map((g) => g.examples)).toEqual([[], [shown], [], [shown], [], [shown]]);
  });

  it('keeps it apart when it goes with no worse finish, and says nothing from two games', () => {
    const even = [game(1, 4, fine), game(2, 4, poor), game(3, 3, fine), game(4, 3, poor), game(5, 1, fine), game(6, 1, poor)];
    const { costly, fine: harmless } = findTrends(even, name);
    expect(costly).toEqual([]);
    expect(harmless.map((t) => t.kind)).toEqual(['broke']);
    expect(findTrends([game(1, 1, fine), game(2, 8, poor), game(3, 8, poor)], name)).toEqual({ costly: [], fine: [] });
  });

  it('does not take unread gold for none, or a game without a finish for a bad one', () => {
    const gaps = [50, 0, undefined, 0, 0];
    const { costly } = findTrends([game(1, 1, gaps), game(2, 7, poor), game(3, 2, fine), game(4, 8, poor), game(5, 3, fine), game(6, 7, poor), game(7, undefined, poor)], name);
    expect(costly[0]).toMatchObject({ times: 4, of: 7, finish: { with: 22 / 3, without: 2 } });
  });

  it('finds what started lately among many games', () => {
    const games = Array.from({ length: 20 }, (_, i) => game(i + 1, i >= 17 ? 8 : 3, i >= 17 ? poor : fine));
    const [trend] = findTrends(games, name).costly;
    expect([trend.times, trend.of, lately(trend)]).toEqual([3, 20, { times: 3, of: 8 }]);
  });

  it('counts an item as waiting only through fights after which it was still loose', () => {
    const loose = { bench: { items: ['Tear Of The Goddess', 'Chain Vest'] } };
    const waited = [game(1, 7, fine, loose), game(2, 1, fine), game(3, 8, fine, loose), game(4, 2, fine), game(5, 6, fine, loose), game(6, 1, fine, { bench: { items: [] } }), game(7, 2, fine, { bench: { items: [] } }), game(8, 1, fine, { bench: { items: [] } })];
    const trend = findTrends(waited, name).costly.find((t) => t.kind === 'items')!;
    // Five fights began with them. The last one may have been fought with the item.
    expect(trend.games[0].examples).toMatchObject([{ stage: '4-1', says: "Protector's Vow could be made for 4 fights, 20 health lost" }]);
    // No bench was read in the second game.
    expect([trend.games[1].examples, trend.games[5].examples]).toEqual([undefined, []]);
  });

  it('says what one-star boards went with, from ten fights of each on', () => {
    // Out of the others, so that the stage cost more: seven who lose nothing.
    const lobby = Array.from({ length: 7 }, () => ({ rounds: stages.map(() => ({ hp: 90 })) })) as Timeline['lobby'];
    const stage = (i: number, place: number, n: number, loses: boolean): Finished => {
      const g = game(i, place, [60, 60, 60, 60, 60], { oneStar: { n, of: 6 } });
      if (!loses) for (const r of g.timeline.rounds) r.hpStart = r.hpEnd = 90;
      return { ...g, timeline: { ...g.timeline, lobby } };
    };
    const games = [1, 2, 3, 4, 5, 6].map((i) => stage(i, i % 2 ? 7 : 2, i % 2 ? 4 : 3, i % 2 === 1));
    const trend = findTrends(games, name).costly.find((t) => t.kind === 'stage')!;
    expect(trend.seen).toBe('With mostly one-star units you lost 15 of 15 fights there, and with more upgrades 0 of 15. You had 50 gold or more going into 15 of the 15 fights you lost in the marked games.');
    expect(trend.instead).toMatch(/^After two losses in a row with mostly one-star units, go down to 30 gold/);
    expect(trend.rule).toBe('When I lose two fights in a row in stage 4 with mostly one-star units and have pairs, I roll down to 30 gold.');
    expect(trend.games[0].examples![0].says).toContain('4 of 6 units had one star');
    // As bad with upgrades: nothing to say about stars.
    const same = findTrends(games.map((g, i) => (i % 2 ? g : { ...g, timeline: { ...g.timeline, rounds: g.timeline.rounds.map((r) => ({ ...r, oneStar: { n: 1, of: 6 } })) } })), name).costly.find((t) => t.kind === 'stage')!;
    expect(same.seen).toMatch(/^You had 50 gold/);
    expect(same.instead).toMatch(/^After two losses in a row, go down/);
  });

  it('puts what went with the most places first, and not only what happened last', () => {
    const order = findTrends(Array.from({ length: 20 }, (_, i) => {
      const often = i < 9 && i % 3 !== 2, late = i >= 17;
      const g = game(i + 1, often || late ? 7 : 3, late ? poor : fine, often ? { bench: { items: ['Tear Of The Goddess', 'Chain Vest'] } } : { bench: { items: [] } });
      return g;
    }), name).costly.map((t) => t.kind);
    expect(order).toEqual(['items', 'broke']);
  });

  it('needs no comparison for gold left at the end', () => {
    const out = (i: number, place: number) => game(i, place, [50, 50, 50, 50, 44], {}, 20);
    const games = [out(1, 2), out(2, 5), out(3, 7)];
    for (const g of games) g.timeline.rounds.at(-1)!.hpEnd = -2;
    const trend = findTrends(games, name).costly.find((t) => t.kind === 'unspent')!;
    expect(trend.finish).toBeUndefined();
    expect(trend.games[0].examples).toEqual([{ stage: '4-6', at: 260, says: 'knocked out with 44 gold' }]);
  });

  it('leaves out what the player says is no problem, and finds one pattern in a single game', () => {
    const games = [game(1, 2, fine), game(2, 7, poor), game(3, 3, fine), game(4, 8, poor), game(5, 1, fine), game(6, 6, poor)];
    expect(findTrends(games, name, new Set(['broke'])).costly).toEqual([]);
    expect(examplesOf('broke', game(1, 1, poor).timeline, name)).toMatchObject([{ stage: '4-2' }]);
    expect(examplesOf('broke', game(1, 1, fine).timeline, name)).toEqual([]);
  });
});
