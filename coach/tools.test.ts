import { describe, expect, it } from 'vitest';
import { Client, InMemoryTransport, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { fixture } from '../src/learn/fixture';
import type { RecordingMeta, Timeline } from '../src/capture/api';
import type { Games } from './games';
import { findMoments } from '../src/film/moments';
import { makeCoach } from './tools';

describe('local coach protocol', () => {
  it('answers from one export, handles ambiguous IDs and refuses mixed lobbies or stale board references', async () => {
    const data = fixture();
    data.units.push({ name: 'Anchor', id: 'duplicate', cost: 1 });
    const server = makeCoach(data);
    const client = new Client({ name: 'test', version: '1.0.0' });
    const [frontend, backend] = InMemoryTransport.createLinkedPair();
    await server.connect(backend);
    await client.connect(frontend);
    try {
      const call = async (name: string, args: Record<string, unknown>, error = false) => {
        const result = await client.callTool({ name, arguments: args });
        expect(result.isError).toBe(error);
        return JSON.parse((result.content as { text: string }[])[0].text);
      };
      const tools = (await client.listTools()).tools;
      expect(tools).toHaveLength(6);
      expect(tools.every(t => t.annotations?.readOnlyHint)).toBe(true);
      expect((await call('snapshot_overview', {})).source.boards).toBe(320);
      const training = await call('compare_roll_plans', { level: 7, gold: 48, pairs: [3, 3, 4], goal: 2, limits: [0, 7, 40] });
      expect(training.source.patch).toBe('19.2');
      expect(training.plans[0].minimumGoldLeft).toBe(48);
      expect(training.plans[1]).toMatchObject({ goalPercent: 48.32, anyUpgradePercent: 89.25, minimumGoldLeft: 27 });
      expect(training.plans[2].affordableLimit).toBe(20);
      const contest = { level: 8, gold: 48, pairs: [4, 4], goal: 2, limits: [7] };
      const split = await call('compare_roll_plans', { ...contest, heldByPair: [8, 1] });
      expect(split.remainingByPair).toEqual([0, 7]);
      expect(split.plans[0].goalAvailableInPool).toBe(false);
      await call('compare_roll_plans', { ...contest, heldByPair: [1] }, true);
      await call('compare_roll_plans', { ...contest, heldByPair: [1, 9] }, true);
      expect((await call('study_core', { units: ['u0', 'partner'] })).partners[0].boards).toBe(240);
      expect((await call('study_unit', { unit: 'u0' })).builds[0].boards).toBe(200);
      // Fifth is only on the top four, who all hold items 0 to 2; Partner is on everyone's board.
      const inComp = await call('study_unit', { unit: 'u0', with: ['Fifth'], items: ['Item 0', 'item 1', 'Item 3'] });
      expect(inComp.withUnit).toMatchObject({ boards: 160, averagePlace: 2.5 });
      expect(inComp.byFinalLevel.map((l: Record<string, { boards: number }>) => [l.withUnit.boards, l.allBoardsAtLevel.boards])).toEqual([[0, 160], [160, 160]]);
      expect(inComp.asked.map((a: Record<string, { boards: number }>) => [a.withItems.boards, a.otherThreeItemHolders.boards]))
        .toEqual([[0, 160], [160, 0], [160, 0], [0, 160]]);
      const everywhere = await call('study_unit', { unit: 'u0', with: ['Partner'], items: ['Item 3', 'Item 4'] });
      expect(everywhere.asked[0]).toMatchObject({ items: ['Item 3', 'Item 4'], withItems: { boards: 120, averagePlace: 7 }, otherThreeItemHolders: { boards: 200, averagePlace: 3 } });
      expect((await call('study_unit', { unit: 'u0', items: ['Item 0', 'Item 0'] })).asked[0].withItems.boards).toBe(0);
      expect((await call('study_unit', { unit: 'u0', items: ['item'] }, true)).similar).toContain('Item 5');
      await call('study_unit', { unit: 'u0', with: ['Unknown'] }, true);
      expect((await call('study_unit', { unit: 'Anchor' }, true)).ids).toEqual(['u0', 'duplicate']);
      // Only Anchor holds items. Fourth is on the top five, who hold items 0 to 2.
      const held = await call('study_item', { item: 'item 3' });
      expect(held).toMatchObject({ item: 'Item 3', boardsConsidered: 320, otherHolders: 0 });
      expect(held.holders).toMatchObject([{ name: 'Anchor', boards: 120, averagePlace: 7, threeItemCopies: { withItem: { boards: 120 }, without: { boards: 200, averagePlace: 3 } } }]);
      expect(await call('study_item', { item: 'Item 3', with: ['Fourth'] })).toMatchObject({ boardsConsidered: 200, holders: [] });
      expect((await call('study_item', { item: 'it' }, true)).similar).toHaveLength(6);
      await call('study_core', { units: ['u0', 'u0'] }, true);
      await call('study_unit', { unit: 'Unknown' }, true);
      const input = { boardIds: [0, 2], generatedAt: 1234 };
      expect((await call('review_final_boards', input)).boards[1].placement).toBe(3);
      await call('review_final_boards', { ...input, boardIds: [0, 8] }, true);
      await call('review_final_boards', { ...input, generatedAt: 0 }, true);
      expect((await client.listPrompts()).prompts[0].name).toBe('practice_review');
    } finally {
      await client.close();
      await server.close();
    }
  });
});

/** Three rounds with two opponents left: behind on level and rich in 3-2, a big spend in 3-3, out in 3-5. */
const timeline: Timeline = {
  rounds: [
    { stage: '3-2', start: 100, end: 160, goldStart: 60, goldEnd: 52, hpStart: 50, hpEnd: 38, levelStart: 5, levelEnd: 5 },
    { stage: '3-3', start: 160, end: 220, goldStart: 60, goldEnd: 10, hpStart: 38, hpEnd: 38, levelStart: 5, levelEnd: 7, board: { hexes: [0, 3, 27], at: 190 }, bench: { items: ['it1'], other: 2 } },
    { stage: '3-5', start: 220, end: 280, hpStart: 38, hpEnd: -2 },
  ],
  gold: [[100, 60], [110, 52], [160, 60], [170, 40], [175, null], [180, 42], [185, 10]],
  hp: [[100, 50], [150, 38], [270, -2]],
  lobby: [
    { rounds: [{ hp: 90, level: 6 }, { hp: 80, level: 6, mayFace: true }, { hp: 80, level: 7 }] },
    { rounds: [{ hp: 20, level: 7 }, { hp: 0, level: 7 }, { hp: 0, level: 7 }] },
    ...Array.from({ length: 5 }, () => ({ rounds: Array(3).fill({ hp: 0, level: 4 }) })),
  ],
  portraits: 'data:image/jpeg;base64,PORTRAITS',
  // The first one came just before 3-3 began, and the last one once the game was over.
  shops: [
    { at: 157, cards: ['Anchor', 'Zoe', 'Jax', 'Gnar', 'Olaf'], bought: [[0, 165]] },
    { at: 170, cards: ['Anchor', 'Anchor', 'Jax', 'Gnar', 'Olaf'], bought: [] },
    { at: 278, cards: ['Anchor', 'Zoe', 'Jax', 'Gnar', 'Olaf'], bought: [] },
  ],
};

describe('moments', () => {
  it('points at losses, levels, spare gold and spending without repeating or inventing any', () => {
    expect(findMoments(timeline)).toEqual({
      biggestLosses: [{ round: '3-5', second: 270, healthLost: 40, healthAfter: -2 }, { round: '3-2', second: 150, healthLost: 12, healthAfter: 38 }],
      behindOnLevel: [{ from: '3-2', to: '3-2', second: 100, yourLevel: 5, lobbyLevel: 6 }],
      goldKeptWhileLosing: [{ round: '3-2', second: 150, goldLeft: 52, healthLost: 12 }],
      biggestSpends: [{ round: '3-3', second: 170, goldSpent: 52, goldLeft: 10, levelBefore: 5, levelAfter: 7 }],
    });
  });

  it('sees gold spent before it changed in the round, and compares no levels with a lobby it could not read', () => {
    const rounds = [{ stage: '4-1', start: 0, end: 50, levelEnd: 4 }, { stage: '4-2', start: 50, end: 90, goldEnd: 20, levelEnd: 4 }];
    const lobby = Array.from({ length: 7 }, (_, i) => ({ rounds: [{ hp: 50, level: 7 }, { hp: 50, level: i ? 7 : undefined }] }));
    const found = findMoments({ rounds, gold: [[10, 60], [55, 20]], hp: [], lobby });
    expect(found.biggestSpends).toMatchObject([{ round: '4-2', second: 55, goldSpent: 40, goldLeft: 20 }]);
    expect(found.behindOnLevel).toEqual([{ from: '4-1', to: '4-1', second: 0, yourLevel: 4, lobbyLevel: 7 }]);
  });
});

describe('protocol', () => {
  it('answers the stateless 2026-07-28 protocol, where no request relies on an earlier one', async () => {
    // Each request gets a server of its own, so anything kept between calls would show up here.
    const handler = createMcpHandler(() => makeCoach(fixture()));
    const client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
    await client.connect(new StreamableHTTPClientTransport(new URL('http://in.process/mcp'), {
      fetch: (url, init) => handler.fetch(new Request(url, init)),
    }));
    expect(client.getProtocolEra()).toBe('modern');
    expect((await client.listTools()).tools).toHaveLength(6);
    const { content } = await client.callTool({ name: 'study_unit', arguments: { unit: 'u0' } });
    expect(JSON.parse((content as { text: string }[])[0].text).unit.name).toBe('Anchor');
    await client.close();
  });
});

describe('recorded games', () => {
  const recording = (id: string, read?: RecordingMeta['read']): RecordingMeta => ({
    id, file: `${id}.mp4`, startedAt: 0, encoder: 'libx264', monitor: 0, trigger: 'auto', status: 'linked', read,
    match: {
      matchId: 'NA1_SECRET', queueId: 1100, ranked: true, start: 0, end: 1, placement: 6, level: 7, lastRound: 17,
      units: [{ id: 'u0', star: 2, items: ['it1', 'unlisted'] }], traits: [],
    },
  });
  async function connect(games: Games, playing?: () => Promise<boolean>) {
    const server = makeCoach(fixture(), games, playing);
    const client = new Client({ name: 'test', version: '1.0.0' });
    const [frontend, backend] = InMemoryTransport.createLinkedPair();
    await server.connect(backend);
    await client.connect(frontend);
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args });
      const content = result.content as { type: string; text: string; data: string }[];
      return { isError: result.isError ?? false, content, json: () => JSON.parse(content[0].text) };
    };
    return { client, call };
  }

  it('reviews the latest read game and shows frames from it', async () => {
    const asked: [string, number][] = [];
    const { client, call } = await connect({
      list: () => [recording('live'), { ...recording('new', { status: 'done', version: 2 }), augments: { art: '19.2', seen: [{ round: '2-1', names: ['Ionic Spark Circlet', 'Ionic Spark Crown'] }] } }, recording('old', { status: 'done' })],
      timeline: () => timeline,
      units: async () => [{ name: 'Annie', by: 'you', rounds: [['3-3', 3]], held: [{ stars: 2, items: ['it1'] }], from: 100 }, { rounds: [['3-3', 27]], held: [{ items: [], unsure: true }], from: 100 }],
      lessons: () => [{ id: '1', text: 'Remove items at the start of planning.', recording: 'old' }, { id: '2', text: 'Scout first.', recording: 'new' }],
      frame: async ({ id }, second) => { asked.push([id, second]); return second === 105 ? undefined : Buffer.from('jpeg'); },
    });
    const tools = (await client.listTools()).tools;
    expect(tools).toHaveLength(10);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
    expect((await client.listPrompts()).prompts.map((p) => p.name)).toContain('review_my_game');

    const list = (await call('list_recordings')).json();
    expect(list.recordings.map((r: { id: string }) => r.id)).toEqual(['new', 'old']);
    expect(list.notReady).toBe(1);

    const reply = await call('review_recording');
    const review = reply.json();
    expect(review.recording).toBe('new');
    expect(review.augments).toEqual([{ round: '2-1', name: 'Ionic Spark Circlet or Ionic Spark Crown' }]);
    expect(review.lessons).toEqual([{ lesson: 'Remove items at the start of planning.' }, { lesson: 'Scout first.', from: 'this game' }]);
    expect(review.finalBoard.units).toEqual([{ name: 'Anchor', stars: 2, items: ['Item 1', 'unlisted'], copiesInShops: { offered: 3, taken: 1 } }]);
    expect(review.rounds.map((r: { yourBoard?: object }) => r.yourBoard)).toEqual([undefined, { frontRow: [1, '4 Annie (2-star, with Item 1)'], secondRow: [], thirdRow: [], backRow: ['7 unnamed unit (maybe more items)'], seenAt: 190.4 }, undefined]);
    expect(review.rounds[1]).toMatchObject({ round: '3-3', gold: [60, 10], placeByHealth: 2, lobbyMiddleLevel: 6, opponents: ['80 HP, level 6, possible opponent', ...Array(6).fill('out')] });
    expect(review.rounds.map((r: { itemBench?: object }) => r.itemBench)).toEqual([undefined, { items: ['Item 1'], more: 2 }, undefined]);
    expect(review.rounds.map((r: { shops?: object }) => r.shops)).toEqual([undefined, { seen: 2, bought: ['Anchor'] }, undefined]);
    expect(review.rounds[2]).toMatchObject({ level: null, knockedOut: true });
    // Neither pictures nor account details belong in the text.
    expect(reply.content[0].text).not.toMatch(/PORTRAITS|SECRET/);

    const view = await call('view_recording', { recording: 'old', seconds: [150, 105] });
    expect(asked).toEqual([['old', 150], ['old', 105]]);
    expect(view.content.map((c) => c.text ?? Buffer.from(c.data, 'base64').toString())).toEqual([
      '2:30 (second 150), round 3-2', 'jpeg', '1:45 (second 105), round 3-2: no picture',
    ]);
    // Outside the game the video can show the desktop.
    for (const second of [99, 280]) expect((await call('view_recording', { seconds: [second] })).isError).toBe(true);
    expect((await call('review_recording', { recording: '' })).isError).toBe(true);
  });

  it('compares the last read games in the words of the page, with every fight', async () => {
    const fight = (stage: string, start: number, hpStart: number, hpEnd: number, levelEnd: number) => ({ stage, start, end: start + 10, hpStart, hpEnd, levelEnd, board: { hexes: [3], at: start + 8 }, bench: { items: ['X_Component_Bow', 'it1'] } });
    const played: Timeline = { rounds: [fight('4-1', 0, 80, 80, 7), { ...fight('4-2', 10, 80, 64, 8), bench: undefined }, { stage: '4-4', start: 20, end: 30 }], gold: [[2, 60], [14, 52]], hp: [] };
    const { client, call } = await connect({
      list: () => [recording('live'), recording('new', { status: 'done' }), recording('gone', { status: 'done' }), recording('old', { status: 'done' })],
      timeline: (id) => (id === 'gone' ? undefined : played), lessons: () => [{ id: '1', text: 'Scout first.', recording: 'games' }], frame: async () => undefined,
    });
    const reply = await call('compare_games');
    const all = reply.json();
    expect(all.games.map((g: { recording: string }) => g.recording)).toEqual(['new', 'old']);
    expect(all.games[0]).toMatchObject({ finished: 6, builtAround: ['Anchor'], fights: {
      '4-1': 'no health lost; 60 gold left; level 7; waiting: X_Component_Bow',
      '4-2': '16 health lost; 52 gold left (counted as kept); level 8; item bench not read',
    } });
    expect(Object.keys(all.games[0].fights)).toHaveLength(2);
    expect(all.findings).toContain('From level 8 on you kept 50 gold or more in 2 of 2 fights');
    expect(all).toMatchObject({ keptGold: '2 of the 2 fights with gold kept from level 8 on cost health', lessons: ['Scout first.'] });
    expect(reply.content[0].text).not.toContain('SECRET');
    expect((await client.listPrompts()).prompts.map((p) => p.name)).toContain('compare_my_games');
  });

  it('looks for trends in one patch, and says which', async () => {
    const played: Timeline = { rounds: [{ stage: '4-1', start: 0, end: 10, hpStart: 80, hpEnd: 70, board: { hexes: [3], at: 8 } }], gold: [[2, 60]], hp: [] };
    const ids = Array.from({ length: 8 }, (_, i) => `2027-01-0${8 - i}`);
    const { call } = await connect({ list: () => ids.map((id, i) => ({ ...recording(id, { status: 'done' }), patch: i < 2 ? '19.3' : '19.2' })), timeline: () => played, lessons: () => [], frame: async () => undefined });
    const trends = async (args = {}) => (await call('compare_games', args)).json().trends;
    expect(await trends()).toMatchObject({ patch: '19.2', games: 6, gamesByPatch: { '19.3': 2, '19.2': 6 } });
    expect(await trends({ patch: '19.3' })).toMatchObject({ patch: '19.3', games: 2 });
    expect(await trends({ patch: 'all' })).toMatchObject({ patch: 'all patches', games: 8 });
    expect((await call('compare_games', { patch: '19.1' })).json().error).toContain('19.3, 19.2');
  });

  it('answers nothing while a game is played, and again afterwards', async () => {
    let playing = true;
    const { client, call } = await connect({ list: () => [recording('new', { status: 'done' })], timeline: () => timeline, lessons: () => [], frame: async () => undefined }, async () => playing);
    const tools = (await client.listTools()).tools;
    for (const { name } of tools) {
      const reply = await client.callTool({ name, arguments: name === 'view_recording' ? { seconds: [150] } : name === 'study_unit' ? { unit: 'u0' } : name === 'study_core' ? { units: ['u0'] } : name === 'study_item' ? { item: 'Item 0' }
        : name === 'review_final_boards' ? { generatedAt: 1, boardIds: [1] } : name === 'compare_roll_plans' ? { level: 7, gold: 48, pairs: [3], goal: 1, limits: [2] } : {} });
      expect(reply.isError, name).toBe(true);
      expect((reply.content as { text: string }[])[0].text, name).toContain('in a TFT game');
    }
    playing = false;
    expect((await call('review_recording')).json().recording).toBe('new');
  });

  it('refuses games that have not been read, which includes one being played', async () => {
    const { call } = await connect({ list: () => [recording('live')], timeline: () => timeline, lessons: () => [], frame: async () => Buffer.from('x') });
    expect((await call('review_recording', { recording: 'live' })).isError).toBe(true);
    expect((await call('view_recording', { recording: 'live', seconds: [1] })).isError).toBe(true);
    expect((await call('review_recording')).json().error).toMatch(/No recorded game/);
    expect((await call('compare_games')).json().error).toMatch(/two games/);
  });
});
