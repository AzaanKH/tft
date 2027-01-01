import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { closeAll, DB_FILE } from './db';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { guidedServer } from '../coach/guided';
import { decisionAt, decisionFrames } from '../src/film/hidden';
import { itemLedger } from '../src/film/items';
import type { Timeline } from '../src/capture/api';
import { compReference, judgeItems, replayEvidence } from './guideTurns';
import { createChats, type Start } from './chat';
import { RecordingStore } from './store';

const id = '2026-01-01_00-00-00';
const t: Timeline = {
  rounds: [{ stage: '4-1', start: 10, end: 60, goldStart: 77, goldEnd: 45, hpEnd: 78, board: { at: 36, hexes: [3] }, bench: { items: ['after'] } }],
  gold: [[10, 77], [30, 45]], hp: [[10, 90], [58, 78]],
  shops: [{ at: 11, cards: ['earlier'], bought: [[0, 25]] }, { at: 31, cards: ['later'], bought: [] }],
};
const call = { question: 'What is the play?', options: [
  { label: 'Greed 9', kind: 'save', reasons: ['Spend HP'] }, { label: 'Roll for pairs', kind: 'roll', reasons: ['Stabilize'] },
] };
const merits = { gain: 'Interest', risk: 'HP', when: 'Healthy' };
const verdict = { judgment: 'Makes sense', tradeoff: 'Risk', best: 1, plays: [{ choice: 0, ...merits }, { choice: 1, ...merits }] };
const observation = { observed: 'Bought 8', second: 36, alternative: 'Wait', focus: 'Look at slot eight', played: 'Levelled to 8', matched: null, wrong: 'Left a pair on the bench' };
const overview = { story: 'Overview', pivot: 0, strength: 'Tempo', lesson: 'Check costs', links: [{ index: 0, impact: 'One slot', alternative: 'Wait' }],
  improve: [{ index: 0, wrong: 'Levelled with a pair', instead: 'Roll to 50', next: 'When a pair is benched, roll first.' }], think: [{ index: 0, question: 'Was the slot worth it?' }] };
const answer = { type: 'answer', index: 0, answer: { choice: 0, reason: 'Spend HP', items: 'Save bow' } };
const begin = { type: 'start', app: 'codex' };
const next = { type: 'continue' };
let dir: string, store: RecordingStore;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'hexline-guide-'));
  store = new RecordingStore(path.join(dir, 'video'));
  store.save({ id, file: id + '.mp4', startedAt: 1, endedAt: 60000, monitor: 1, encoder: 'libx264', trigger: 'manual', status: 'unmatched', read: { status: 'done' } });
  store.saveTimeline(id, t);
});
afterEach(() => { reference = undefined; closeAll(); rmSync(dir, { recursive: true, force: true }); });

type Request = 'plan' | 'call' | 'compare' | 'footage' | 'reply' | 'trace' | 'items';
/** What a request asks for, by a field only its answer has. */
const kindOf = (fields: object): Request => 'verdicts' in fields ? 'items' : 'indices' in fields ? 'plan' : 'options' in fields ? 'call' : 'plays' in fields ? 'compare' : 'observed' in fields ? 'footage' : 'reply' in fields ? 'reply' : 'trace';
const fails = (kind: Request) => ({ fails: kind });

/** Requests can run side by side, so each takes the first reply meant for its kind. */
let reference: Parameters<typeof createChats>[0]['reference'];
function setup(...outputs: object[]) {
  const calls: { kind: Request; seconds: string; input: string }[] = [];
  const start: Start = (command, args, input, send) => {
    const config = command === 'codex' ? JSON.parse(args.find(a => a.startsWith('mcp_servers.hexline.args='))!.split('=')[1])
      : JSON.parse(args[args.indexOf('--mcp-config') + 1]).mcpServers.hexline.args;
    expect(config.slice(-5, -2)).toEqual(['--guided', path.resolve(store.dir), id]);
    expect(args).not.toContain('--resume');
    expect(args).toContain(command === 'codex' ? '--ephemeral' : '--no-session-persistence');
    const kind = kindOf(JSON.parse(input).schema.properties);
    calls.push({ kind, seconds: config.at(-2), input });
    const at = outputs.findIndex(o => ('fails' in o ? o.fails : kindOf(o)) === kind);
    const text = JSON.stringify({ receipt: config.at(-1), ...(at < 0 ? {} : outputs.splice(at, 1)[0]) });
    send(JSON.stringify(command === 'codex' ? { type: 'item.completed', item: { type: 'agent_message', text } }
      : { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } }));
    return { stop() {}, done: Promise.resolve({ code: 0, stderr: '' }) };
  };
  const guided = createChats({ store, start, gameRunning: () => false, reference, coach: async () => ({ command: 'node', args: ['coach'] }) }).guided;
  async function run(action: object) {
    await guided.send(id, action);
    await vi.waitFor(() => expect(guided.get(id).doing).toBeUndefined(), { interval: 5 });
    return guided.get(id);
  }
  const of = (kind: Request) => calls.filter(c => c.kind === kind);
  /** Work in advance has come to rest. */
  const rest = async () => { for (let n = -1; n !== calls.length;) { n = calls.length; await new Promise(done => setTimeout(done, 40)); } };
  return { guided, calls, run, of, rest };
}

it('uses separate restricted calls, resumes from disk, checks a challenge and ties the trace to reviewed rounds', async () => {
  store.saveUnits(id, {
    bought: [], fought: [{ at: 55, units: [['Hidden champion', 2]] }],
    units: [{ from: 20, rounds: [[0, 3]], held: [{ items: ['Deathblade'] }], pictures: [] }],
  });
  const first = setup({ indices: [0] }, call);
  expect((await first.run(begin)).guide?.steps[0].call).toEqual(call);
  expect(first.calls.map(c => c.seconds)).toEqual(['-', '11,16']);
  const { run, calls, guided } = setup(verdict, observation, { reply: 'Keep the bow' },
    overview);
  await expect(guided.send(id, { ...answer, index: 1 })).rejects.toThrow();
  expect((await run(answer)).guide?.steps[0].lens).toEqual(observation);
  for (const turn of [first.calls[1], calls[0]]) {
    const data = JSON.parse(turn.input).evidence;
    expect(data.pause).toEqual({ stage: '4-1', start: 10, end: 16, goldStart: 77, hpStart: 90 });
    expect(data.shop).toEqual({ at: 11, cards: ['earlier'], bought: [] });
    expect(JSON.stringify(data)).not.toMatch(/after|later|78|45|Deathblade|Hidden champion/);
  }
  expect(calls[0].input + calls[1].input).not.toMatch(/Save bow|Spend HP"/);
  expect(calls[1].input).toContain('after');
  expect(calls[1].input).toContain('Deathblade');
  expect(calls[1].input).toContain('Hidden champion');
  expect(JSON.parse(calls[1].input).evidence).toMatchObject({ gold: t.gold, shops: t.shops, purchases: [{ at: 25, card: 'earlier' }] });
  expect((await run({ type: 'ask', index: 0, question: 'What about components?' })).guide?.steps[0].discussion[0].reply).toBe('Keep the bow');
  expect(calls[2].input).toContain('Save bow');
  expect((await run(next)).guide?.trace?.pivot).toBe(0);
  expect(calls.map(c => c.seconds)).toEqual(['11,16', '16,25,36,46,56', '16,25,36,46,56', '-']);
  expect(calls.at(-1)?.input).toContain('Keep the bow');
  expect(calls.at(-1)?.input).toContain('Deathblade');
  store.saveTimeline(id, { ...t, hp: [] });
  expect(guided.get(id).guide).toBeUndefined();
  expect(guided.get(id).archived?.trace?.pivot).toBe(0);
});

it('pauses at a newly visible 4-2 shop and never advances into spending or combat', async () => {
  const late = { ...t, rounds: [{ ...t.rounds[0], stage: '4-2' }], gold: [[10, null], [23, 65], [26, 61]],
    shops: [{ at: 23.3, cards: ['Open'], bought: [[0, 25]] }] } satisfies Timeline;
  store.saveTimeline(id, late);
  const { calls, run } = setup({ indices: [0] }, call);
  expect((await run(begin)).guide?.steps[0].second).toBe(24.5);
  expect(JSON.parse(calls[1].input).evidence).toMatchObject({ pause: { goldStart: 65 }, shop: { cards: ['Open'], bought: [] } });
  expect(decisionAt({ ...late, shops: [{ at: 28, cards: ['Late'], bought: [] }] }, 0)).toBe(23);
  expect(decisionAt({ ...late, gold: [[10, null], [38, 60]], shops: [] }, 0)).toBe(11);
});

it('keeps an AI result in memory through a locked checkpoint and retries only the write', async () => {
  let other: DatabaseSync | undefined;
  const lock = () => { other = new DatabaseSync(path.join(store.dir, DB_FILE)); other.exec('BEGIN IMMEDIATE'); };
  const { calls, run, guided } = setup({ indices: [0] }, {
    options: call.options, get question() { lock(); return call.question; },
  });
  const interrupted = await run(begin);
  expect(interrupted.unsaved).toBe(true);
  expect(interrupted.guide?.steps[0].call).toEqual(call);
  other!.close();
  expect(guided.get(id).unsaved).toBe(false);
  expect(setup().guided.get(id).guide?.steps[0].call).toEqual(call);
  expect(calls).toHaveLength(2);
});

it('reopens Lens after Trace and rebuilds only on request with the new discussion', async () => {
  const { calls, run } = setup({ indices: [0] }, call, verdict, observation, overview, { reply: 'Better with the bow' }, { ...overview, story: 'Updated' });
  await run(begin);
  await run(answer);
  await run(next);
  expect((await run({ type: 'ask', index: 0, question: 'Keep bow?' })).guide).toMatchObject({ stale: true, trace: overview });
  expect(calls).toHaveLength(6);
  expect((await run({ type: 'rebuild' })).guide).toMatchObject({ stale: false, trace: { story: 'Updated' } });
  expect(calls[6].input).toContain('Better with the bow');
});

it('separates recording libraries and retains the review if removing the video fails', async () => {
  const first = setup({ indices: [0] }, call);
  await first.run(begin);
  await expect(first.guided.clear(id, () => { throw new Error('File in use'); })).rejects.toThrow('File in use');
  expect(first.guided.get(id).guide?.steps[0].call).toEqual(call);
  const meta = store.get(id)!;
  store = new RecordingStore(path.join(dir, 'other library'));
  store.save(meta);
  store.saveTimeline(id, t);
  const second = setup();
  expect(second.guided.get(id).guide).toBeUndefined();
  await second.guided.clear(id);
  expect(first.guided.get(id).guide?.steps[0].call).toEqual(call);
});

it('rejects unseen evidence and impossible timestamps and retries only missing steps with Claude Code', async () => {
  const { run, calls } = setup({ indices: [0] }, { ...call, receipt: 'invented' }, call, verdict, { ...observation, second: 99 }, observation);
  expect((await run({ ...begin, app: 'claude-code' })).problem).toContain('video');
  expect((await run(next)).guide?.steps[0].call).toEqual(call);
  expect((await run(answer)).problem).toContain('outside');
  expect((await run(next)).guide?.steps[0].lens).toEqual(observation);
  expect(calls.map(c => c.seconds)).toEqual(['-', '11,16', '11,16', '11,16', '16,25,36,46,56', '16,25,36,46,56']);
});

it('prepares only the next decision and keeps later boards out of the first two calls', async () => {
  store.saveTimeline(id, { ...t, rounds: [...t.rounds,
    { stage: '4-6', start: 60, end: 110, board: { at: 80, hexes: [7] }, bench: { items: ['late item'] } },
    { stage: '5-2', start: 110, end: 170, bench: { items: ['final item'] } },
  ] });
  const { run, calls } = setup({ indices: [2, 0, 1] }, call, verdict, observation, call, verdict, { ...observation, second: 80 }, call);
  const planned = await run(begin);
  expect(planned.guide?.steps.map(s => s.index)).toEqual([0, 1, 2]);
  expect(planned.guide?.steps[1].call).toBeUndefined();
  expect((await run(answer)).guide?.steps[0].lens).toEqual(observation);
  expect((await run(next)).guide?.steps[1].call).toEqual(call);
  expect(calls.slice(1).every(c => !c.input.includes('late item') && !c.input.includes('final item'))).toBe(true);
  await run({ ...answer, index: 1 });
  expect((await run(next)).guide?.steps[2].call).toEqual(call);
  expect(calls.at(-1)?.input).toContain('late item');
  expect(calls.at(-1)?.input).not.toContain('final item');
});

it('refuses live work, prevents overlapping jobs, stops, and clears a review', async () => {
  let playing = true;
  const stop = vi.fn();
  const guided = createChats({ store, gameRunning: () => playing, coach: async () => ({ command: 'node', args: [] }),
    start: () => ({ done: new Promise(resolve => stop.mockImplementation(() => resolve({ code: 1, stderr: '' }))), stop }),
  }).guided;
  await expect(guided.send(id, begin)).rejects.toThrow(/game/);
  playing = false;
  await guided.send(id, begin);
  await expect(guided.send(id, next)).rejects.toThrow(/Wait/);
  expect((await guided.send(id, { type: 'stop' })).doing).toBeUndefined();
  expect(stop).toHaveBeenCalledOnce();
  await guided.clear(id);
  expect(guided.get(id).guide).toBeUndefined();
});

it('gives the model no way to request other frames and withholds evidence during a game', async () => {
  let playing = false;
  const frame = vi.fn(async () => Buffer.from('frame'));
  const server = guidedServer({ list: () => store.list(), timeline: () => t, lessons: () => [], frame }, async () => playing, id, '11', 'proof');
  const client = new Client({ name: 'test', version: '1.0.0' });
  const [front, back] = InMemoryTransport.createLinkedPair();
  await server.connect(back);
  await client.connect(front);
  try {
    expect((await client.listTools()).tools.map(t => t.name)).toEqual(['view_recording']);
    const read = (args: object) => client.callTool({ name: 'view_recording', arguments: { ...args } });
    expect((await read({ second: 44 })).isError).toBeTruthy();
    expect(JSON.stringify((await read({})).content)).toContain('proof');
    playing = true;
    expect((await read({})).isError).toBeTruthy();
    expect(frame).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id }), 11);
  } finally { await client.close(); await server.close(); }
});

it('shows collected loot and landed boards without crossing the first observed purchase', () => {
  const at = (start: number, opening: number, changes: Timeline['gold'], buy: number) =>
    decisionAt({ rounds: [{ stage: '3-2', start, end: start + 80 }], gold: changes, hp: [],
      shops: [{ at: opening, cards: ['Yunara'], bought: [[0, buy]] }] }, 0);
  expect(at(265, 277.3, [[265, null], [277, 68], [284, null], [287, 68], [293, 63]], 300)).toBe(283);
  expect(at(740, 766.8, [[740, null], [767, 56], [768, 54]], 768.1)).toBe(767.5);
  expect(at(1006, 1006, [[1006, 49], [1007, 46]], 1007.5)).toBe(1006.8);
  expect(at(358, 358.1, [[358, 35], [359, 31]], 359)).toBe(358.7);
  expect(at(626, 626.3, [[626, 67], [627, 62]], 627.3)).toBe(626.8);
  expect(at(1349, 1348.6, [[1349, 13], [1350, 6]], 1349.6)).toBe(1349.3);
});

const longer = () => store.saveTimeline(id, { ...t, rounds: [...t.rounds,
  { stage: '4-6', start: 60, end: 110 }, { stage: '5-2', start: 110, end: 170 }] });

it('answers at once from what it made while the player thought, one decision ahead', async () => {
  longer();
  const later = { ...observation, second: 86, observed: 'Second look' };
  const { run, calls, guided, rest, of } = setup({ indices: [0, 1, 2] }, call, verdict, observation, call, verdict, later, call, verdict, { ...observation, second: 136 },
    { ...overview, links: [0, 1, 2].map(index => ({ ...overview.links[0], index })) });
  await run({ ...begin, preload: true });
  await rest();
  // The open decision and the next one, not the third.
  expect(calls.map(c => c.kind).sort()).toEqual(['call', 'call', 'compare', 'compare', 'footage', 'footage', 'plan']);
  // Nothing of it reaches the page before the player has answered.
  expect(JSON.stringify(guided.get(id))).not.toMatch(/Makes sense|Bought 8|Second look|ahead/);
  expect(guided.get(id).guide?.steps[1].call).toBeUndefined();

  const answered = await guided.send(id, answer);
  expect(answered.doing).toBeUndefined();
  expect(answered.guide?.steps[0]).toMatchObject({ assessment: { best: 1 }, lens: { wrong: 'Left a pair on the bench' } });
  const moved = await guided.send(id, next);
  expect(moved.doing).toBeUndefined();
  expect(moved.guide?.steps[1].call).toEqual(call);
  expect(moved.guide?.steps[1].lens).toBeUndefined();
  await rest();
  expect((await guided.send(id, { ...answer, index: 1 })).guide?.steps[1].lens?.observed).toBe('Second look');
  await guided.send(id, next);
  await rest();
  await guided.send(id, { ...answer, index: 2 });
  await rest();
  expect(guided.get(id).guide?.trace).toBeUndefined();
  const traced = await guided.send(id, next);
  expect(traced.doing).toBeUndefined();
  expect(traced.guide?.trace?.improve?.[0].next).toContain('When a pair');
  // No request was made twice: one plan, three for each decision and one trace.
  expect(calls).toHaveLength(11);
  expect(of('trace')).toHaveLength(1);
});

it('keeps what it made in advance across a restart, and asks for nothing until the player does something', async () => {
  const first = setup({ indices: [0] }, call, verdict, observation);
  await first.run({ ...begin, preload: true });
  await first.rest();
  const { guided, calls, rest } = setup();
  guided.get(id);
  await rest();
  expect(calls).toHaveLength(0);
  expect((await guided.send(id, answer)).guide?.steps[0].lens).toEqual(observation);
});

it('marks a trace made before the last question as out of date', async () => {
  const { run, rest } = setup({ indices: [0] }, call, verdict, observation, overview, { reply: 'Hold' });
  await run({ ...begin, preload: true });
  await rest();
  await run(answer);
  await rest();
  await run({ type: 'ask', index: 0, question: 'Hold?' });
  expect((await run(next)).guide).toMatchObject({ stale: true, trace: overview });
});

it('turns down a comparison that leaves out a play', async () => {
  const { run } = setup({ indices: [0] }, call, { ...verdict, plays: [verdict.plays[0], verdict.plays[0]] }, observation);
  await run(begin);
  expect((await run(answer)).problem).toContain('every play');
});

it('retries only the blind half when footage succeeds, and allows one new attempt after Trace', async () => {
  const { run, calls, of } = setup({ indices: [0] }, call, fails('compare'), observation, verdict, overview, call, verdict, observation);
  await run(begin);
  const partial = await run(answer);
  expect(partial.problem).toBeTruthy();
  expect(partial.guide?.steps[0].assessment).toBeUndefined();
  expect((await run(next)).guide?.steps[0].lens).toEqual(observation);
  expect(calls).toHaveLength(5);
  expect(of('footage')).toHaveLength(1);
  await run(next);
  const refreshed = await run({ type: 'redo', index: 0 });
  expect(refreshed.guide?.trace).toBeUndefined();
  expect(refreshed.guide?.steps[0].answer).toBeUndefined();
  expect((await run(answer)).guide?.steps[0].lens).toEqual(observation);
});

it('recovers a failed lookahead on Continue without a second click', async () => {
  longer();
  const { run, rest, of } = setup({ indices: [0, 1, 2] }, call, verdict, observation, fails('call'), call);
  await run({ ...begin, preload: true });
  await rest();
  // A failure in advance is neither shown nor tried again on its own.
  expect(of('call')).toHaveLength(2);
  expect((await run(answer)).problem).toBeUndefined();
  await rest();
  const advanced = await run(next);
  expect(advanced.problem).toBeUndefined();
  expect(advanced.guide?.steps[1].call).toEqual(call);
});

it('can drop a failed question without blocking Trace or losing earlier replies', async () => {
  const { run } = setup({ indices: [0] }, call, verdict, observation, { reply: 'Hold', followUps: ['Why hold?'] }, fails('reply'), overview);
  await run(begin);
  await run(answer);
  const ask = { type: 'ask', question: 'Roll?', index: 0 };
  await run(ask);
  expect((await run({ ...ask, question: 'Why hold?' })).problem).toBeTruthy();
  const discarded = await run({ type: 'discard' });
  expect(discarded.guide?.steps[0].discussion).toEqual([{ question: 'Roll?', reply: 'Hold', followUps: ['Why hold?'] }]);
  expect((await run(next)).guide?.trace).toEqual(overview);
});

it('matches both early and late compositions without assuming every game is Ionic', () => {
  expect(compReference(['Yunara', 'Sett', 'Annie', 'Elise'])?.lines.map(l => l.title)).toContain('Seven Ionic Spark');
  expect(compReference(['Gragas', 'Neeko', 'Lillia', 'Seraphine', 'Ekko'])?.lines[0].title).toBe('K/DA reroll');
  expect(compReference(['Elise'])).toBeUndefined();
});

it('enlarges the opening and settled benches without advancing either frame', async () => {
  const frame = vi.fn(async () => Buffer.from('frame'));
  const server = guidedServer({ list: () => store.list(), timeline: () => t, lessons: () => [], frame }, async () => false, id, '11,15.5', 'proof');
  const client = new Client({ name: 'test', version: '1.0.0' });
  const [front, back] = InMemoryTransport.createLinkedPair();
  await server.connect(back);
  await client.connect(front);
  try {
    await client.callTool({ name: 'view_recording', arguments: {} });
    expect(frame).toHaveBeenNthCalledWith(1, expect.objectContaining({ id }), 11, true);
    expect(frame).toHaveBeenNthCalledWith(2, expect.objectContaining({ id }), 15.5, true);
  } finally { await client.close(); await server.close(); }
});

it('shows augment choices before the shop and keeps later purchases out of the blind assessment', async () => {
  const game: Timeline = {
    rounds: [{ stage: '3-2', start: 265, end: 358, board: { at: 318, hexes: [4] } },
      { stage: '3-3', start: 358, end: 361 }],
    gold: [[265, null], [277, 68], [290, 20]], hp: [],
    shops: [{ at: 277.3, cards: ['Sett'], bought: [[0, 302]] }, { at: 358.1, cards: ['Jinx'], bought: [[0, 359]] }],
  };
  const units = { units: [], bought: [], fought: [
    { at: 252, units: [['Annie']] }, { at: 336, units: [['Annie'], ['Briar'], ['Ziggs'], ['Sett']] },
  ] } satisfies import('../src/capture/api').ReadUnits;
  expect(decisionFrames(game, 0, 283)).toEqual([277, 278, 283]);
  expect(replayEvidence(game, 0, [{ index: 1, second: 358, discussion: [] }], units).nextBuy).toBeUndefined();
  store.saveTimeline(id, game);
  store.saveUnits(id, units);
  const { run, calls } = setup({ indices: [0] }, { ...call, unidentifiedDrops: 2 }, verdict, { ...observation, second: 318 }, overview);
  const before = await run(begin);
  expect(before.replay?.[0]).toBeUndefined();
  const after = await run({ ...answer, answer: { ...answer.answer, loot: 'Briar', lootSource: 'Augment' } });
  const replay = { newWithoutPurchase: ['Briar', 'Ziggs'], nextBuy: { at: 359, name: 'Jinx', stage: '3-3' } };
  expect(after.replay?.[0]).toEqual(replay);
  await run(next);
  const evidence = calls.map(c => JSON.parse(c.input).evidence);
  expect(evidence[2]).toMatchObject({ unidentifiedDrops: 2, playerReward: { source: 'Augment', detail: 'Briar' } });
  expect(JSON.stringify(evidence[2])).not.toMatch(/Jinx|Ziggs|nextBuy/);
  expect(evidence[3].replay).toEqual(replay);
  expect(evidence[4].decisions[0].replay).toEqual(replay);
});

it('updates saved coaching atomically without changing the play or earlier conversation', async () => {
  const { run } = setup({ indices: [0] }, call, verdict, observation, { reply: 'Yes' }, verdict, fails('footage'), verdict, { ...observation, observed: 'Updated' });
  await run(begin);
  await run(answer);
  const old = (await run({ type: 'ask', index: 0, question: 'Hold?' })).guide!.steps[0];
  const refresh = { type: 'recoach', index: 0 };
  expect((await run(refresh)).guide!.steps[0]).toEqual(old);
  const updated = (await run(refresh)).guide!.steps[0];
  expect(updated.lens?.observed).toBe('Updated');
  expect(updated.answer).toEqual(old.answer);
  expect(updated.discussion).toEqual(old.discussion);
});

it('judges every item decision beside the trace, keeps only plays that were possible, and shows nothing of it before', async () => {
  const none = { patch: 'x', boards: 0, item: (i: string) => i, champion: () => undefined, trait: (i: string) => i, builds: () => [] };
  reference = () => none;
  store.saveTimeline(id, { ...t, rounds: [{ ...t.rounds[0], hpStart: 90, bench: { items: ['Chain Vest', 'Tear Of The Goddess'] } }] });
  const said = (instead: object | null, decision = 0) => ({ summary: 'One late item', next: 'When two components fit, build.',
    verdicts: [{ decision, verdict: 'bad', why: 'Both were there', instead }] });
  const make = { item: "Protector's Vow", holder: null, stage: '4-1' };
  const { run, guided, rest, of } = setup({ indices: [0] }, call, verdict, observation, overview, said(make), said({ ...make, item: 'Deathblade' }), said(make, 7));
  await run({ ...begin, preload: true });
  await rest();
  expect(of('items')).toHaveLength(0);
  await run(answer);
  await rest();
  // It is ready, and the page hears of it with the trace.
  expect(of('items')).toHaveLength(1);
  expect(JSON.stringify(guided.get(id))).not.toMatch(/Vow|late item/);
  const { guide } = await run(next);
  expect(guide?.items).toMatchObject({ verdicts: [{ instead: make }], ledger: { waited: 1, decisions: [{ kind: 'hold', lost: 12 }] } });
  expect(JSON.parse(of('items')[0].input).evidence.decisions).toEqual([expect.objectContaining({ decision: 0, stage: '4-1', could: ["Protector's Vow"] })]);

  // Asked for again, with an item the components could not make, and with a decision that is not there.
  expect((await run({ type: 'items' })).guide?.items?.verdicts[0].instead).toBeNull();
  expect((await run({ type: 'items' })).problem).toContain('every item');
});

it('does not let the coach suggest an item before its components were there', async () => {
  const game: Timeline = { ...t, rounds: [{ ...t.rounds[0], bench: { items: ['Chain Vest', 'Tear Of The Goddess'] } },
    { stage: '4-2', start: 60, end: 110, board: { at: 80, hexes: [3] }, bench: { items: ['Chain Vest', 'Tear Of The Goddess', 'Chain Vest'] } }] };
  const ledger = itemLedger(game, undefined, i => i);
  const context = { game: async () => ({ rounds: [] }), bench: () => [], board: async () => ({}) } as unknown as Parameters<typeof judgeItems>[3];
  const judge = async (stage: string) => {
    let input = '';
    const ask = (async (_: unknown, ...rest: unknown[]) => {
      input = JSON.stringify(rest);
      return { summary: '', next: '', verdicts: [{ decision: 0, verdict: 'bad', why: '', instead: { item: 'Bramble Vest', holder: null, stage } }] };
    }) as unknown as Parameters<typeof judgeItems>[0];
    return { instead: (await judgeItems(ask, game, ledger, context)).verdicts[0].instead, sent: () => input };
  };
  const early = await judge('4-1');
  expect(early.instead).toBeNull();
  expect(early.sent()).toContain(JSON.stringify([{ stage: '4-1', could: ["Protector's Vow"] }, { stage: '4-2', could: ["Protector's Vow", 'Bramble Vest'] }]));
  expect((await judge('4-2')).instead).toMatchObject({ stage: '4-2' });
});

it('shows what it read about the items without a request, and judges them only when asked', async () => {
  const none = { patch: 'x', boards: 0, item: (i: string) => i, champion: () => undefined, trait: (i: string) => i, builds: () => [] };
  reference = () => none;
  store.saveTimeline(id, { ...t, rounds: [{ ...t.rounds[0], bench: { items: ['Recurve Bow', 'Recurve Bow'] } }] });
  const { run, of } = setup({ indices: [0] }, call, verdict, observation, overview);
  await run(begin);
  expect((await run(answer)).items).toBeUndefined();
  expect((await run(next)).items).toMatchObject({ waited: 1, decisions: [{ could: ['Red Buff'] }] });
  expect(of('items')).toHaveLength(0);
});

it('goes straight to the trace past unanswered questions, and resumes there after a failure', async () => {
  longer();
  const later = (second: number) => ({ ...observation, second });
  const { run, calls, guided, of } = setup({ indices: [0, 1, 2] }, call, verdict, observation, call, call, verdict, verdict, later(86), fails('footage'), later(136),
    { ...overview, links: [0, 1, 2].map(index => ({ ...overview.links[0], index })) });
  await run(begin);
  await run(answer);
  const stuck = await run({ type: 'trace' });
  expect(stuck.problem).toBeTruthy();
  expect(stuck.guide).toMatchObject({ skip: true });
  const { guide } = await run(next);
  expect(guide?.trace?.story).toBe('Overview');
  expect(guide?.skip).toBeUndefined();
  expect(guide?.steps.map(s => [!!s.call, !!s.answer, !!s.lens, !!s.assessment])).toEqual([[true, true, true, true], [true, false, true, true], [true, false, true, true]]);
  expect(Object.keys(guided.get(id).replay!)).toEqual(['0', '1', '2']);
  // Only the request that failed was made again.
  expect(calls).toHaveLength(1 + 3 * 3 + 1 + 1);
  expect(of('trace')).toHaveLength(1);
});

it('starts straight to the trace without waiting for an answer', async () => {
  const { run } = setup({ indices: [0] }, call, verdict, observation, overview);
  expect((await run({ ...begin, skip: true })).guide).toMatchObject({ trace: overview, steps: [{ call, lens: observation }] });
});

it('tells the coach that items can go on during the fight, and shows it that fight', async () => {
  const { run, of } = setup({ indices: [0] }, call, verdict, observation);
  await run(begin);
  await run(answer);
  const [footage] = of('footage');
  expect(footage.seconds.split(',')).toContain('46');
  expect(JSON.parse(footage.input).evidence).toHaveProperty('equipmentAtFightStart');
});
