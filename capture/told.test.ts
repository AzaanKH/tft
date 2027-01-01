import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeAll } from './db';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { READER_VERSION, type Correction, type Timeline } from '../src/capture/api';
import { fightSeconds } from '../src/report/fights';
import { ffmpegPath, still } from './ffmpeg';
import { createChats, type Start } from './chat';
import { toldFor } from './guideTurns';
import { route, type Capture } from './routes';
import { CaptureService, type CaptureDeps } from './service';
import { pictureAt, stillSeconds } from './stills';
import { RecordingStore } from './store';

const id = '2026-12-29_00-00-00';
const t: Timeline = {
  rounds: [
    { stage: '4-1', start: 10, end: 70, hpStart: 60, hpEnd: 46, goldStart: 90, goldEnd: 90, levelEnd: 7, board: { at: 40, hexes: [3] } },
    { stage: '4-2', start: 70, end: 130, hpStart: 46, hpEnd: 46, board: { at: 100, hexes: [3] } },
  ],
  gold: [[12, 90]], hp: [[10, 60], [62, 46]],
};
const verdict = { enemy: [{ name: 'Jinx', stars: 2, items: ['Guinsoo'] }], survivors: 3, reason: 'stars', why: 'Your items sat on the bench', change: 'Roll to 50', sure: 'likely', second: 43 };
const better = { ...verdict, why: 'Their Jinx had two stars' };

let dir: string, store: RecordingStore;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'hexline-told-'));
  store = new RecordingStore(path.join(dir, 'recordings'));
  store.save({ id, file: `${id}.mp4`, startedAt: 1, endedAt: 130_000, monitor: 0, encoder: 'libx264', trigger: 'auto', status: 'linked', read: { status: 'done', version: READER_VERSION } });
  store.saveTimeline(id, t);
});
afterEach(() => { vi.useRealTimers(); closeAll(); rmSync(dir, { recursive: true, force: true }); });

function chatsWith(...outputs: object[]) {
  const asked: { task: string; evidence: Record<string, unknown> }[] = [];
  const start: Start = (_command, args, input, send) => {
    const config = JSON.parse(args[args.indexOf('--mcp-config') + 1]).mcpServers.hexline.args;
    asked.push(JSON.parse(input));
    send(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: JSON.stringify({ receipt: config.at(-1), ...outputs.shift() }) } } }));
    return { stop() {}, done: Promise.resolve({ code: 0, stderr: '' }) };
  };
  return { asked, chats: createChats({ store, start, gameRunning: () => false, coach: async () => ({ command: 'node', args: [] }) }) };
}
const call = (capture: Partial<Capture>, method: string, url: string, body = {}) => route({ store, ...capture } as Capture, method, `/api/${url}`, async () => body) as Promise<{ status: number; json: unknown }>;

it('looks at a lost fight once, and keeps what the coach saw', async () => {
  const { asked, chats } = chatsWith(verdict);
  expect((await call({ chats }, 'POST', `recordings/${id}/fights`, { app: 'claude-code', round: '4-1' })).status).toBe(200);
  await vi.waitFor(() => expect(chats.fights.get(id).looking).toBeUndefined());
  expect(store.fights(id)).toEqual({ '4-1': verdict });
  expect(asked).toHaveLength(1);
  expect(asked[0].evidence).toMatchObject({ fight: { healthLost: 14, goldAtFight: 90, level: 7, lostAtSecond: 62 }, frameTimes: [40, 43, 50, 57, 61] });
  // A round that cost nothing has nothing to explain.
  chats.fights.look(id, '4-2', 'claude-code');
  await vi.waitFor(() => expect(chats.fights.get(id).problem).toMatch(/could not be read/));
});

it('has every answer checked against what the player corrected, and asks again when a mistake is back', async () => {
  await call({ chats: chatsWith().chats }, 'POST', 'corrections', { recording: id, stage: '4-2', claim: 'Items were benched', text: 'I equip once the fight starts' });
  const { asked, chats } = chatsWith(verdict, { repeated: [{ said: verdict.why, truth: 'I equip once the fight starts' }] }, better);
  chats.fights.look(id, '4-1', 'claude-code');
  await vi.waitFor(() => expect(chats.fights.get(id).looking).toBeUndefined());
  expect(asked[0].evidence.player).toEqual({ corrections: [{ claim: 'Items were benched', truth: 'I equip once the fight starts' }] });
  expect(asked[1].evidence.text).toEqual(verdict);
  expect(asked[2].evidence.rejected).toEqual([{ said: verdict.why, truth: 'I equip once the fight starts' }]);
  expect(store.fights(id)['4-1'].why).toBe(better.why);
});

it('tells the coach only what counts for the game and the round', () => {
  const c = (more: Partial<Correction>): Correction => ({ id: '1', text: 'x', recording: id, always: false, ...more });
  const told = { facts: { augments: ['First', '', 'Third'], plan: 'Fast 9' }, corrections: [c({ text: 'here', stage: '3-5' }), c({ text: 'later', stage: '5-1' }), c({ text: 'elsewhere', recording: 'other' }), c({ text: 'always', recording: 'other', always: true }), c({ text: 'trend', always: true, pattern: 'broke' })] };
  expect(toldFor(told, id, '4-1')).toEqual({ augments: [{ round: '2-1', name: 'First' }], plan: 'Fast 9', corrections: [{ truth: 'here', round: '3-5' }, { truth: 'always' }] });
  expect(toldFor(told, id).corrections).toHaveLength(3);
  expect(toldFor(told, id).augments).toHaveLength(2);
  expect(toldFor({ facts: {}, corrections: [] }, id)).toEqual({});
  // What the player wrote goes before what was read, and nothing from a later round is given away.
  const augments = { art: '19.2', seen: [{ round: '2-1', names: ['Read'] }, { round: '3-2', names: ['Two', 'Two+', 'Two++'] }, { round: '3-2', names: ['Gift'] }, { round: '4-2', names: [] }] };
  expect(toldFor({ facts: { augments: ['First', '', ''] }, corrections: [], augments }, id).augments).toEqual([{ round: '2-1', name: 'First' }, { round: '3-2', name: 'Two, + or ++' }, { round: '3-2', name: 'Gift' }]);
  expect(toldFor({ facts: {}, corrections: [], augments }, id, '2-5').augments).toEqual([{ round: '2-1', name: 'Read' }]);
});

it('keeps facts, the focus and corrections until they are taken back', async () => {
  const { chats } = chatsWith();
  await call({ chats }, 'POST', `recordings/${id}/facts`, { augments: ['One', '', ''], plan: ' Roll at 8 ' });
  expect(store.facts(id)).toEqual({ augments: ['One', '', ''], plan: 'Roll at 8' });
  await call({}, 'POST', 'focus', { rule: 'Stop at 10 gold', pattern: 'broke' });
  await call({}, 'POST', 'focus', { recording: id, kept: true });
  expect(store.focus()).toEqual({ rule: 'Stop at 10 gold', pattern: 'broke', since: id, said: { [id]: true } });
  await call({}, 'DELETE', 'focus');
  expect(store.focus()).toBeUndefined();
  const { json } = await call({ chats }, 'POST', 'corrections', { recording: 'games', pattern: 'broke', text: 'It is my plan' }) as { json: Correction[] };
  expect(json).toMatchObject([{ always: true, pattern: 'broke' }]);
  await call({}, 'DELETE', `corrections/${json[0].id}`);
  expect(store.corrections()).toEqual([]);
});

it('looks at a fight only until the winner’s animation covers the screen', () => {
  const ends = (hp: Timeline['hp']) => fightSeconds({ ...t, hp }, 0).at(-1);
  expect(ends([[10, 60], [62, 46]])).toBe(61);
  expect(ends([[10, 60], [55, null], [62, 46]])).toBe(54);
  // A reading that failed earlier on says nothing about the end.
  expect(ends([[10, 60], [45, null], [47, 60], [62, 46]])).toBe(61);
});

it('keeps pictures all through planning, and one of every shop', () => {
  const shop = (at: number) => ({ at, cards: ['Lux'], bought: [] });
  const kept = stillSeconds({ ...t, shops: [shop(20.5), shop(21), shop(110.3)] });
  expect(kept).toEqual(expect.arrayContaining([20.7, 21.2, 110.5]));
  const planning = kept.filter((s) => s >= 10 && s <= 40);
  expect(Math.max(...planning.slice(1).map((s, i) => s - planning[i]))).toBeLessThanOrEqual(3);
});

it('opens a kept picture with the real ffmpeg, for the coach', async (test) => {
  if (spawnSync(ffmpegPath(), ['-version']).status !== 0) return test.skip();
  const file = path.join(dir, 'still.jpg');
  expect(spawnSync(ffmpegPath(), ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=red:s=640x360', '-frames:v', '1', file]).status).toBe(0);
  expect((await still(file, 0, '[0:v]scale=320:-2[out]'))?.length).toBeGreaterThan(100);
});

function service(deps: Partial<CaptureDeps> = {}) {
  let game: number | undefined;
  const s = new CaptureService(store, { findGame: async () => game, still: async () => Buffer.from('jpeg'), filmstrip: async () => ({ every: 90, frames: ['data:image/jpeg;base64,AAAA'] }), ffmpegVersion: async () => '8', probeEncoder: async () => 'libx264', ...deps } as unknown as CaptureDeps);
  return { s, play: (on: boolean) => { game = on ? 42 : undefined; } };
}
const video = (of = id) => { const file = store.pathOf(`${of}.mp4`); writeFileSync(file, 'video'); return file; };

it('deletes a video only once every picture of the game is there', async () => {
  const file = video();
  const size = store.save(store.get(id)!).bytes;
  let left = 5;
  const broken = service({ still: async () => (left-- > 0 ? Buffer.from('jpeg') : undefined) });
  await expect(broken.s.keepPictures(id)).rejects.toThrow('The video was kept');
  expect(existsSync(file)).toBe(true);
  expect(store.get(id)?.videoGone).toBeUndefined();

  const { s } = service();
  await s.keepPictures(id);
  expect(existsSync(file)).toBe(false);
  // The guided review knows a game by its size among others, so that stays.
  expect(store.get(id)).toMatchObject({ videoGone: true, bytes: size });
  expect(store.stills(id)).toEqual(stillSeconds(t));
  expect(store.timeline(id)).toEqual(t);
  // Never a later picture, which could show what is hidden.
  expect(pictureAt(store, store.get(id)!, 42)?.shown).toBeLessThanOrEqual(42);
  expect(await s.picture(id, 43)).toMatchObject({ second: 43 });
  expect(() => s.startReading(id)).toThrow('gone');
  expect(s.state().storage).toMatchObject({ videos: 0, bytes: 0 });
  s.remove(id);
  expect(existsSync(path.dirname(store.stillFile(id, 43)))).toBe(false);
});

it('can keep only the stats, or nothing at all', async () => {
  const file = video();
  const { s } = service();
  const { asked, chats } = chatsWith();
  const capture = { service: s, chats };
  await s.keepPictures(id);
  store.saveNote(id, '4-1', 'Roll.');
  expect((await call(capture, 'POST', `recordings/${id}/pictures`, { keep: 'stats' })).status).toBe(200);
  expect([existsSync(file), store.stills(id), store.get(id)?.noPictures]).toEqual([false, [], true]);
  expect([store.timeline(id), store.notes(id)]).toEqual([t, { '4-1': 'Roll.' }]);
  expect(await s.picture(id, 43)).toBeUndefined();
  // Without pictures there is nothing to send to the coach.
  expect((await call(capture, 'POST', `recordings/${id}/fights`, { app: 'claude-code', round: '4-1' })).json).toEqual({ error: expect.stringContaining('without its pictures') });
  expect((await call(capture, 'POST', `recordings/${id}/guided`, { type: 'start', app: 'claude-code' })).json).toEqual({ error: expect.stringContaining('without its pictures') });
  expect(asked).toEqual([]);
  expect((await call(capture, 'DELETE', `recordings/${id}`)).json).toEqual({ removed: true });
  expect([store.list(), store.timeline(id), store.notes(id)]).toEqual([[], undefined, {}]);
});

it.each(['stats', 'nothing'] as const)('makes room with the older games as chosen: %s', async (older) => {
  const ids = ['2026-12-28_00-00-00', '2026-12-27_00-00-00', '2026-12-26_00-00-00'];
  for (const [i, other] of ids.entries()) {
    store.save({ ...store.get(id)!, id: other, file: `${other}.mp4`, startedAt: -i, ...(i === 1 ? { keepVideo: true as const } : {}) });
    store.saveTimeline(other, t);
  }
  [id, ...ids].map(video);
  const { s } = service();
  await s.updateSettings({ autoRecord: false });
  await s.updateSettings({ keepVideos: 1, older });
  const whole = [id, ids[1]];
  await vi.waitFor(() => expect(store.list().filter((g) => !g.noPictures).map((g) => g.id)).toEqual(whole));
  expect(store.list()).toHaveLength(older === 'nothing' ? 2 : 4);
});

it('stops for a game, and leaves the video alone', async () => {
  const file = video();
  const { s, play } = service({ still: async () => { play(true); await s.poll(); return Buffer.from('jpeg'); } });
  await s.updateSettings({ autoRecord: false });
  await expect(s.keepPictures(id)).rejects.toThrow('a game started');
  expect(existsSync(file)).toBe(true);
});

it('makes room only when asked to, and never with a starred or unread game', async () => {
  const ids = ['2026-12-28_00-00-00', '2026-12-27_00-00-00', '2026-12-26_00-00-00'];
  for (const [i, other] of ids.entries()) {
    store.save({ ...store.get(id)!, id: other, file: `${other}.mp4`, startedAt: -i, ...(i === 1 ? { keepVideo: true as const } : {}), ...(i === 2 ? { read: undefined } : {}) });
    store.saveTimeline(other, t);
  }
  const files = [id, ...ids].map(video);
  const { s } = service();
  await s.updateSettings({ autoRecord: false });
  expect(files.every((f) => existsSync(f))).toBe(true);
  await s.updateSettings({ keepVideos: 1 });
  await vi.waitFor(() => expect(files.map((f) => existsSync(f))).toEqual([true, false, true, true]));
  await expect(s.updateSettings({ keepVideos: 0 })).rejects.toThrow();
});

it('labels games with the patch of their day, and again when a patch is added', async () => {
  const at = Date.UTC(2027, 0, 8);
  store.save({ ...store.get(id)!, startedAt: at });
  const { s } = service();
  await s.init();
  expect(store.get(id)?.patch).toBe('19.2');
  await s.updateSettings({ patch: { patch: '19.3', start: Date.UTC(2027, 0, 6) } });
  expect(store.get(id)?.patch).toBe('19.3');
  await expect(s.updateSettings({ patch: { patch: 'new', start: 1 } })).rejects.toThrow('19.3');
});

it('saves the pictures of reviewed games one after another, whatever else is reviewed meanwhile', async () => {
  const other = '2026-12-28_00-00-00', starred = '2026-12-27_00-00-00';
  for (const game of [other, starred]) { store.save({ ...store.get(id)!, id: game, file: `${game}.mp4` }); store.saveTimeline(game, t); }
  const files = [id, other, starred].map(video);
  let go = () => {};
  const first = new Promise<void>((resolve) => { go = resolve; });
  const { s } = service({ still: async () => { await first; return Buffer.from('jpeg'); } });
  const { chats } = chatsWith();
  const capture = { service: s, chats };
  await s.updateSettings({ autoRecord: false });
  const done = (game: string) => call(capture, 'POST', `recordings/${game}/quick/done`, { pictures: true });
  for (const game of [id, other, starred]) expect((await done(game)).json).toMatchObject({ reviewed: expect.any(Number), wish: 'pictures' });
  // The player can still change their mind.
  await call(capture, 'POST', `recordings/${starred}/keep`, { keep: true });
  expect(store.get(starred)?.wish).toBeUndefined();
  expect(files.every((f) => existsSync(f))).toBe(true);
  go();
  await vi.waitFor(() => expect(files.map((f) => existsSync(f))).toEqual([false, false, true]));
  expect(store.list().filter((g) => g.wish)).toEqual([]);
  expect(store.get(id)).toMatchObject({ videoGone: true, reviewed: expect.any(Number) });
});

it('keeps what was said in a five-minute review with the game, and takes only real answers', async () => {
  const { s } = service();
  const { chats } = chatsWith();
  const capture = { service: s, chats };
  const answers = { '4-1': { changes: ['roll'], text: 'I had 90 gold.' } };
  expect((await call(capture, 'POST', `recordings/${id}/quick`, { answers })).status).toBe(200);
  expect((await call(capture, 'GET', `recordings/${id}/quick`)).json).toEqual(answers);
  for (const bad of [undefined, { '4-1': { changes: ['dance'] } }, { x: { changes: [] } }, { '4-1': { changes: [], text: 'a'.repeat(301) } }, { '4-1': null }]) {
    expect((await call(capture, 'POST', `recordings/${id}/quick`, { answers: bad })).status).toBe(400);
  }
  expect(store.quick(id)).toEqual(answers);
  await call(capture, 'DELETE', `recordings/${id}`);
  expect(store.quick(id)).toEqual({});
});
