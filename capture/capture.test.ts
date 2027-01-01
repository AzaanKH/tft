import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { closeAll, DB_FILE } from './db';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { recordArgs, type Recording, type RecordOptions } from './ffmpeg';
import { READER_VERSION, type Filmstrip, type Timeline } from '../src/capture/api';
import { matchWindow, otherBoards, pickMatch, type LinkedMatch } from './link';
import { parseRange, route, type Capture } from './routes';
import { allowed, hostName } from './server';
import { CaptureService, LINK_WINDOW_MS, type CaptureDeps } from './service';
import { recordingId, RecordingStore } from './store';

describe('recordArgs', () => {
  it('feeds GPU frames straight to NVENC and downloads them for x264', () => {
    const nvenc = recordArgs({ encoder: 'h264_nvenc', output: 'a.mkv', monitor: 1 }).join(' ');
    expect(nvenc).toContain('ddagrab=output_idx=1:framerate=30');
    expect(nvenc).toContain('-c:v h264_nvenc');
    expect(nvenc).not.toContain('hwdownload');
    const x264 = recordArgs({ encoder: 'libx264', output: 'a.mkv', seconds: 3 }).join(' ');
    expect(x264).toContain('hwdownload,format=bgra');
    expect(x264).toMatch(/-t 3 a\.mkv$/);
  });
});

describe('pickMatch', () => {
  const min = 60_000;
  const matches = [
    { id: 'earlier', start: 0, end: 35 * min },
    { id: 'this', start: 40 * min, end: 75 * min },
  ];
  it('links a recording that ends early (out 8th) to the match it overlaps', () => {
    expect(pickMatch({ start: 40.5 * min, end: 58 * min }, matches)).toBe('this');
  });
  it('links nothing when the overlap is a sliver, as for a League game in between', () => {
    expect(pickMatch({ start: 34 * min, end: 64 * min }, [matches[0]])).toBeUndefined();
    expect(pickMatch({ start: 80 * min, end: 100 * min }, matches)).toBeUndefined();
  });
  it('reads the window from gameCreation and game_length', () => {
    expect(matchWindow({ gameCreation: 1000, game_length: 60, game_datetime: 99_999 } as never)).toEqual({ start: 1000, end: 61_000 });
  });
});

describe('otherBoards', () => {
  it('keeps where everyone else finished and what they had, never who they are', () => {
    const player = (puuid: string, placement: number) => ({ puuid, riotIdGameName: `name-${puuid}`, placement, level: 8, units: [{ character_id: 'U', tier: 2, itemNames: ['I'] }, { character_id: 'V', tier: 1 }] });
    const info = (...places: number[]) => ({ participants: places.map((p) => player(`p${p}`, p)) }) as unknown as Parameters<typeof otherBoards>[0];
    const lobby = otherBoards(info(5, 3, 1, 2, 4, 8, 7, 6), 3);
    const units = [{ id: 'U', star: 2, items: ['I'] }, { id: 'V', star: 1, items: [] }];
    expect(lobby).toEqual([1, 2, 4, 5, 6, 7, 8].map((placement) => ({ placement, level: 8, units })));
    // Two in one place, one nobody has, or someone missing: better none than the wrong ones.
    for (const places of [[1, 2, 2, 4, 5, 6, 7, 8], [1, 2, 3, 4, 5, 6, 7, 9], [1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6, 7, undefined as never]]) {
      expect(otherBoards(info(...places), 1), String(places)).toBeUndefined();
    }
    expect(otherBoards(info(1, 2, 3, 4, 5, 6, 7, 8), 9)).toBeUndefined();
  });
});

describe('recordingId', () => {
  it('is a sortable, file-safe timestamp', () => {
    expect(recordingId(Date.UTC(2026, 11, 18, 20, 31, 5, 123))).toBe('2026-12-18_20-31-05');
  });
});

describe('parseRange', () => {
  it('reads the three Range forms and rejects ranges past the end', () => {
    expect(parseRange('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
    expect(parseRange('bytes=900-', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=-100', 1000)).toEqual({ start: 900, end: 999 });
    expect(parseRange('bytes=0-5000', 1000)).toEqual({ start: 0, end: 999 });
    expect(parseRange('bytes=1000-', 1000)).toBe('invalid');
    expect(parseRange(undefined, 1000)).toBeUndefined();
  });
});

describe('server guard', () => {
  it('accepts local pages and refuses other hosts and form posts', () => {
    expect(hostName('127.0.0.1:5174')).toBe('127.0.0.1');
    expect(hostName('[::1]:5174')).toBe('[::1]');
    expect(allowed({ method: 'GET', headers: { host: 'localhost:5174' } })).toBe(true);
    expect(allowed({ method: 'GET', headers: { host: 'evil.example:5174' } })).toBe(false);
    const json = { host: '127.0.0.1:5174', 'content-type': 'application/json' };
    expect(allowed({ method: 'POST', headers: { ...json, origin: 'http://127.0.0.1:5173' } })).toBe(true);
    expect(allowed({ method: 'POST', headers: { ...json, origin: 'https://evil.example' } })).toBe(false);
    expect(allowed({ method: 'POST', headers: { host: '127.0.0.1:5174', 'content-type': 'text/plain' } })).toBe(false);
  });
});

describe('CaptureService', () => {
  const dirs: string[] = [];
  afterEach(() => { closeAll(); for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

  const match: LinkedMatch = {
    matchId: 'NA1_1', queueId: 1100, ranked: true, start: 0, end: 1, placement: 3, level: 8, lastRound: 30, units: [], traits: [],
  };

  const timeline: Timeline = { rounds: [{ stage: '1-1', start: 0, end: 9 }], gold: [], hp: [] };

  function setup(overrides: Partial<CaptureDeps> = {}, settings: object = { puuid: 'p', riotId: 'Me#NA1' }) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'hexline-capture-'));
    dirs.push(dir);
    let clock = 1_000_000;
    let game: number | undefined;
    const recorded: RecordOptions[] = [];
    const finds: number[] = [];
    let found: LinkedMatch | undefined = match;
    let exit: (code: number | null) => void = () => {};
    const deps: CaptureDeps = {
      findGame: async () => game,
      record(options): Recording {
        recorded.push(options);
        writeFileSync(options.output, 'video');
        const done = new Promise<{ code: number | null; stderr: string }>((resolve) => {
          exit = (code) => resolve({ code, stderr: 'boom' });
          if (options.seconds) resolve({ code: 0, stderr: '' });
        });
        return { done, stop: async () => exit(0) };
      },
      remux: async (input, output) => { writeFileSync(output, 'mp4'); rmSync(input); return true; },
      duration: async () => 90,
      thumbnail: async (_input, _at, output) => { writeFileSync(output, 'jpg'); return true; },
      filmstrip: async () => STRIP,
      meanLuma: async () => 90,
      probeEncoder: async () => 'h264_nvenc',
      ffmpegVersion: async () => '7.0',
      readTimeline: async () => timeline,
      linker: {
        account: async (riotId) => ({ puuid: 'p', riotId }),
        find: async () => { finds.push(clock); return found; },
      },
      now: () => clock,
      ...overrides,
    };
    const store = new RecordingStore(path.join(dir, 'rec'));
    store.saveSettings({ encoder: 'h264_nvenc', ...settings });
    const service = new CaptureService(store, deps);
    return {
      service, store, recorded, finds,
      setGame: (pid?: number) => { game = pid; },
      advance: (ms: number) => { clock += ms; },
      setFound: (m?: LinkedMatch) => { found = m; },
      crash: () => exit(1),
    };
  }

  const STRIP: Filmstrip = { every: 90, frames: ['data:image/jpeg;base64,AAAA'] };
  const settle = () => new Promise((r) => setTimeout(r, 0));
  /** Keeps the details of a recording from being written, as another program can. */
  const block = (store: RecordingStore) => {
    const other = new DatabaseSync(path.join(store.dir, DB_FILE));
    other.exec('BEGIN IMMEDIATE');
    return () => other.close();
  };

  async function replay(overrides: Partial<CaptureDeps>) {
    const t = setup(overrides, { autoRecord: false });
    await t.service.init();
    const id = recordingId(0);
    t.store.save({
      id, startedAt: 0, endedAt: 9000, file: `${id}.mp4`, trigger: 'manual', encoder: 'libx264',
      monitor: 0, status: 'unmatched', read: { status: 'done' },
    });
    const get = (target = id) => route(t as unknown as Capture, 'GET', `/api/recordings/${target}/filmstrip`, async () => ({}));
    return { ...t, id, get };
  }

  it('shares a filmstrip job, serves its cache and deletes it with the game', async () => {
    let runs = 0;
    const t = await replay({ filmstrip: async (_file, seconds) => { runs++; expect(seconds).toBe(9); return STRIP; } });
    const ok = { status: 200, json: STRIP };
    expect(await Promise.all([t.get(), t.get()])).toEqual([ok, ok]);
    expect(t.store.filmstrip(t.id)).toEqual(STRIP);
    t.setGame(42);
    await t.service.poll();
    expect(await t.get()).toEqual(ok);
    expect(runs).toBe(1);
    t.service.remove(t.id);
    expect(t.store.filmstrip(t.id)).toBeUndefined();
    expect((await t.get()).status).toBe(404);
  });

  it('makes frames again that are from before they had a set interval', async () => {
    const t = await replay({});
    writeFileSync(t.store.pathOf(`${t.id}.filmstrip.json`), JSON.stringify(STRIP.frames));
    expect(t.store.filmstrip(t.id)).toBeUndefined();
    expect(await t.get()).toEqual({ status: 200, json: STRIP });
  });

  it('skips a running game and retries failed frame extraction without caching failures', async () => {
    let runs = 0;
    const t = await replay({ filmstrip: async () => ++runs === 1 ? undefined : STRIP });
    t.setGame(42);
    expect((await t.get()).status).toBe(503);
    await t.service.poll();
    expect((await t.get()).status).toBe(503);
    expect(runs).toBe(0);
    t.setGame();
    await t.service.poll();
    expect((await t.get()).status).toBe(503);
    expect(t.store.filmstrip(t.id)).toBeUndefined();
    expect((await t.get()).status).toBe(200);
  });

  it.each(['game', 'recording', 'remove', 'close'])('cancels unfinished filmstrips on %s', async (action) => {
    let aborted = false;
    const t = await replay({ filmstrip: (_video, _seconds, signal) => new Promise((resolve) => {
      signal.addEventListener('abort', () => { aborted = true; resolve(STRIP); });
    }) });
    const result = t.get();
    await settle();
    if (action === 'game') { t.setGame(42); await t.service.poll(); }
    if (action === 'recording') await t.service.start();
    if (action === 'remove') t.service.remove(t.id);
    if (action === 'close') await t.service.close();
    expect(aborted).toBe(true);
    expect((await result).status).toBe(503);
    expect(t.store.filmstrip(t.id)).toBeUndefined();
    if (action === 'recording') expect((await t.get()).status).toBe(503);
  });

  it('records while the game runs, then saves an MP4 and links the match', async () => {
    const t = setup();
    await t.service.init();
    await t.service.poll();
    expect(t.recorded).toHaveLength(0);

    t.setGame(42);
    await t.service.poll();
    expect(t.service.state().phase).toBe('recording');
    expect(t.recorded[0].output).toMatch(/\.mkv$/);

    t.advance(25 * 60_000);
    t.setGame(undefined);
    await t.service.poll();
    await settle();
    const [rec] = t.service.recordings();
    expect(rec.file).toMatch(/\.mp4$/);
    expect(rec.thumbnail).toBeDefined();
    expect(rec.status).toBe('linked');
    expect(rec.match?.placement).toBe(3);
    expect(t.service.state().phase).toBe('watching');
  });

  it('adds the other boards to games linked before it kept them, and changes nothing when that fails', async () => {
    const lobby = [{ placement: 1, level: 9, units: [] }];
    let fail = true;
    const asked: string[] = [];
    const linker: CaptureDeps['linker'] = {
      account: async (riotId) => ({ puuid: 'p', riotId }), find: async () => undefined,
      lobby: async (id) => { asked.push(id); if (fail) throw new Error('Riot is down'); return lobby; },
    };
    const t = setup({ linker }, { puuid: 'p', autoRecord: false });
    const base = { startedAt: 0, endedAt: 1, trigger: 'manual', encoder: 'libx264', monitor: 0, status: 'linked' } as const;
    const old = t.store.save({ ...base, id: recordingId(0), file: 'a.mp4', match });
    const full = t.store.save({ ...base, id: recordingId(5000), file: 'b.mp4', match: { ...match, matchId: 'NA1_2', lobby: [] } });
    const before = JSON.stringify(t.store.list());
    await t.service.fillLobbies();
    expect(JSON.stringify(t.store.list())).toBe(before);
    fail = false;
    await t.service.fillLobbies();
    expect(t.store.get(old.id)).toEqual({ ...old, match: { ...match, lobby } });
    expect(t.store.get(full.id)).toEqual(full);
    expect(asked).toEqual(['NA1_1', 'NA1_1']);
  });

  it('keeps retrying until Riot publishes the match, then gives up after the window', async () => {
    const t = setup();
    t.setFound(undefined);
    await t.service.init();
    await t.service.start('manual');
    t.advance(60_000);
    await t.service.stop();
    await settle();
    expect(t.service.recordings()[0].status).toBe('linking');

    t.advance(LINK_WINDOW_MS + 1);
    await t.service.linkPending();
    const [rec] = t.service.recordings();
    expect(rec.status).toBe('unmatched');
    expect(t.finds.length).toBeGreaterThanOrEqual(2);

    t.setFound(match);
    expect((await t.service.link(rec.id, true))?.status).toBe('linked');
  });

  it('does not stop a manual recording when the game exits', async () => {
    const t = setup();
    await t.service.init();
    t.setGame(42);
    await t.service.start('manual');
    t.setGame(undefined);
    await t.service.poll();
    expect(t.service.state().phase).toBe('recording');
  });

  it('leaves the rest of a game alone once you stop recording it, and records the next one', async () => {
    const t = setup();
    await t.service.init();
    t.setGame(42);
    await t.service.poll();
    await t.service.stop();
    await t.service.poll();
    expect(t.recorded).toHaveLength(1);
    expect(t.service.state()).toMatchObject({ phase: 'watching', gameRunning: true, skipping: true });
    t.setGame();
    await t.service.poll();
    expect(t.service.state().skipping).toBe(false);
    // TFT stays open between games: the next one is in the same program.
    t.advance(60_000);
    t.setGame(42);
    await t.service.poll();
    expect(t.recorded).toHaveLength(2);
    // Turning automatic recording on says you do want this one.
    await t.service.stop();
    await t.service.updateSettings({ autoRecord: true });
    t.advance(60_000);
    await t.service.poll();
    expect(t.recorded).toHaveLength(3);
  });

  it('waits longer each time before it tries again when recording keeps failing', async () => {
    const t = setup();
    await t.service.init();
    t.setGame(42);
    for (let i = 0; i < 60; i++) {
      await t.service.poll();
      if (t.service.state().phase === 'recording') { t.crash(); await settle(); await settle(); }
      t.advance(30_000);
    }
    // Half an hour of a game, looked at every 30 seconds.
    expect(t.recorded).toHaveLength(5);
    t.setGame();
    await t.service.poll();
    t.setGame(42);
    await t.service.poll();
    expect(t.recorded).toHaveLength(6);
  });

  it('keeps the video and explains when there is no Riot ID', async () => {
    const t = setup({}, {});
    await t.service.init();
    await t.service.start();
    await t.service.stop();
    await settle();
    const [rec] = t.service.recordings();
    expect(rec.status).toBe('unmatched');
    expect(rec.note).toMatch(/Riot ID/);
    expect(existsSync(t.store.pathOf(rec.file))).toBe(true);
  });

  it('saves what it has when ffmpeg dies mid-game', async () => {
    const t = setup();
    await t.service.init();
    t.setGame(42);
    await t.service.poll();
    t.crash();
    await settle(); await settle();
    const [rec] = t.service.recordings();
    expect(rec.warning).toMatch(/stopped unexpectedly: boom/);
    expect(rec.status).toBe('linked');
    expect(t.service.state().phase).toBe('watching');
  });

  it('keeps recording games when the details of one cannot be saved, and saves those later', async () => {
    const t = setup();
    await t.service.init();
    t.setGame(42);
    await t.service.poll();
    const release = block(t.store);
    t.setGame();
    await t.service.poll();
    expect(t.service.state().phase).toBe('watching');
    expect(t.service.recordings()).toMatchObject([{ status: 'linked', file: expect.stringMatching(/mp4$/) }]);
    t.advance(60_000);
    t.setGame(43);
    await t.service.poll();
    expect([t.service.state().phase, t.service.recordings().length]).toEqual(['recording', 2]);
    release();
    t.setGame();
    await t.service.poll();
    await t.service.linkPending();
    expect(new RecordingStore(t.store.dir).list().map((rec) => rec.status)).toEqual(['linked', 'linked']);
  });

  it('plays, reads and deletes a recording by the details that wait to be saved', async () => {
    const t = setup({}, { autoRecord: false });
    await t.service.init();
    const { id } = await t.service.start();
    const release = block(t.store);
    await t.service.stop();
    expect(t.store.get(id)).toMatchObject({ file: `${id}.mp4` });
    release();
    t.service.startReading(id);
    await vi.waitFor(() => expect(t.service.recordings()[0].read?.status).toBe('done'));
    await t.service.close();
    expect(new RecordingStore(t.store.dir).get(id)).toMatchObject({ file: `${id}.mp4`, read: { status: 'done' } });
    const again = block(t.store);
    t.store.save({ ...t.store.get(id)!, thumbnail: `${id}.jpg` });
    expect(() => t.service.remove(id)).toThrow(/Another program is using/);
    expect(existsSync(t.store.pathOf(`${id}.mp4`))).toBe(true);
    again();
    expect(t.service.remove(id)).toBe(true);
    expect([t.service.recordings(), readdirSync(t.store.dir)]).toEqual([[], [DB_FILE]]);
  });

  it('neither deletes a recording nor closes while it is being saved', async () => {
    let done = () => {};
    const t = setup({ thumbnail: () => new Promise((resolve) => { done = () => resolve(false); }) }, { autoRecord: false });
    await t.service.init();
    const { id } = await t.service.start();
    void t.service.stop();
    await vi.waitFor(() => expect(t.service.state().phase).toBe('saving'));
    await settle();
    const again = t.service.stop();
    expect(() => t.service.remove(id)).toThrow(/still being saved/);
    let closed = false;
    const closing = t.service.close().then(() => { closed = true; });
    await settle();
    expect(closed).toBe(false);
    done();
    await closing;
    expect((await again)?.id).toBe(id);
    expect(await t.service.stop()).toBeUndefined();
    expect(t.store.get(id)!.status).not.toBe('saving');
    expect(t.service.remove(id)).toBe(true);
  });

  it('gives a recording an earlier version recovered its length, and converts it before reading', async () => {
    let convert = false;
    const seen: string[] = [];
    const t = setup({
      remux: async (input, output) => { if (convert) { writeFileSync(output, 'mp4'); rmSync(input); } return convert; },
      readTimeline: async (video) => { seen.push(path.extname(video)); return timeline; },
    }, { autoRecord: false });
    const id = recordingId(0);
    t.store.save({ id, startedAt: 1000, endedAt: 1000, file: `${id}.mkv`, trigger: 'auto', encoder: 'libx264', monitor: 0, status: 'unmatched' });
    writeFileSync(t.store.pathOf(`${id}.mkv`), 'video');
    await t.service.init();
    expect(t.store.get(id)!.endedAt).toBe(91_000);
    convert = true;
    t.service.startReading(id);
    await vi.waitFor(() => expect(t.store.get(id)).toMatchObject({ file: `${id}.mp4`, read: { status: 'done' } }));
    expect(seen).toEqual(['.mp4']);
  });

  it('finds the MP4 of a recording that was cut off before it was noted down', async () => {
    const t = setup();
    const id = recordingId(0);
    t.store.save({ id, startedAt: 0, file: `${id}.mkv`, trigger: 'auto', encoder: 'libx264', monitor: 0, status: 'saving' });
    writeFileSync(t.store.pathOf(`${id}.mp4`), 'mp4');
    await t.service.init();
    // Its end was never noted, and without one it could not be linked to its match.
    expect(t.service.recordings()).toMatchObject([{ file: `${id}.mp4`, endedAt: 90_000, warning: expect.stringContaining('stopped') }]);
  });

  it('reads a linked game by itself and serves the timeline until the recording is deleted', async () => {
    const t = setup();
    await t.service.init();
    await t.service.start();
    await t.service.stop();
    await settle(); await settle();
    const [rec] = t.service.recordings();
    expect(rec).toMatchObject({ status: 'linked', read: { status: 'done' } });
    expect(t.store.timeline(rec.id)).toEqual(timeline);
    t.service.remove(rec.id);
    expect(t.store.timeline(rec.id)).toBeUndefined();
    expect(t.service.recordings()).toEqual([]);
  });

  it('does not read a clip of a game that is still being played', async () => {
    const t = setup();
    t.setFound(undefined);
    await t.service.init();
    t.setGame(42);
    await t.service.poll();
    await t.service.stop();
    const [{ id }] = t.service.recordings();
    expect(() => t.service.startReading(id)).toThrow('once your game is over');
    t.setGame(undefined);
    await t.service.poll();
    t.service.startReading(id);
    await settle();
    expect(t.store.get(id)?.read?.status).toBe('done');
  });

  it('gives way to a game, then reads again once it closes', async () => {
    let reads = 0;
    const t = setup({
      readTimeline: (_video, _progress, signal) => {
        reads += 1;
        return reads > 1 ? Promise.resolve(timeline) : new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
      },
    });
    await t.service.init();
    await t.service.start();
    await t.service.stop();
    await settle();
    const [{ id }] = t.service.recordings();
    expect(t.service.state().reading).toEqual({ id, progress: 0 });

    t.setGame(42);
    await t.service.poll();
    await settle();
    expect(t.service.state().reading).toBeUndefined();
    expect(t.store.get(id)?.read).toBeUndefined();

    t.setGame(undefined);
    await t.service.poll();
    await settle(); await settle();
    expect(t.store.get(id)?.read).toEqual({ status: 'done', version: READER_VERSION });
  });

  it('looks for the augments of games read before, once, and again when a newer patch may know them', async () => {
    let art: string | undefined = '19.2';
    let looks = 0;
    const augments = { art: () => art, read: async () => { looks += 1; return { art: art!, seen: [{ round: '2-1', names: looks > 1 ? ['New one'] : [] }] }; } };
    const t = setup({ augments }, { autoRecord: false });
    const id = recordingId(0);
    t.store.save({ id, startedAt: 0, endedAt: 9000, file: `${id}.mp4`, trigger: 'auto', encoder: 'libx264', monitor: 0, status: 'linked', match, read: { status: 'done', version: READER_VERSION } });
    t.store.saveTimeline(id, timeline);
    await t.service.init();
    await t.service.link(id);
    await settle(); await settle();
    expect(t.store.get(id)?.augments).toEqual({ art: '19.2', seen: [{ round: '2-1', names: [] }] });
    await t.service.link(id);
    await settle();
    expect(looks).toBe(1);
    art = '19.3';
    await t.service.link(id);
    await settle(); await settle();
    await t.service.link(id);
    await settle();
    expect(looks).toBe(2);
    expect(t.store.get(id)?.augments?.seen[0].names).toEqual(['New one']);
  });

  it('stops looking for augments when a game starts, and goes on after it', async () => {
    let looks = 0;
    const augments = { art: () => '19.2', read: (_video: string, _timeline: Timeline, signal: AbortSignal) => {
      looks += 1;
      return looks > 1 ? Promise.resolve({ art: '19.2', seen: [] }) : new Promise<undefined>((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    } };
    const t = setup({ augments });
    await t.service.init();
    await t.service.start();
    await t.service.stop();
    await settle(); await settle();
    const [{ id }] = t.service.recordings();
    expect(looks).toBe(1);
    t.setGame(42);
    await t.service.poll();
    await settle();
    expect(t.service.state().reading).toBeUndefined();
    expect(t.store.get(id)?.augments).toBeUndefined();
    t.setGame(undefined);
    await t.service.poll();
    await t.service.link(id);
    await settle(); await settle();
    expect(t.store.get(id)?.augments).toEqual({ art: '19.2', seen: [] });
  });

  it('reads a game again after the reader has learned more, once', async () => {
    let reads = 0;
    const t = setup({ readTimeline: async () => { reads += 1; return timeline; } });
    await t.service.init();
    await t.service.start();
    await t.service.stop();
    await settle(); await settle();
    const [rec] = t.service.recordings();
    t.store.save({ ...rec, read: { status: 'done' } }); // as saved by the first version
    await t.service.link(rec.id);
    await settle(); await settle();
    await t.service.link(rec.id);
    await settle();
    expect(reads).toBe(2);
    expect(t.store.get(rec.id)?.read).toEqual({ status: 'done', version: READER_VERSION });
  });

  it('does not lose a finished read when linking ends after it', async () => {
    let answer: (m: LinkedMatch) => void = () => {};
    const t = setup({ linker: { account: async (riotId) => ({ puuid: 'p', riotId }), find: () => new Promise((r) => { answer = r; }) } });
    await t.service.init();
    await t.service.start();
    await t.service.stop();
    const [{ id }] = t.service.recordings();
    t.service.startReading(id);
    await settle();
    answer(match);
    await settle();
    expect(t.store.get(id)).toMatchObject({ status: 'linked', read: { status: 'done' } });
  });

  it('keeps the reason when a video cannot be read', async () => {
    const t = setup({ readTimeline: async () => { throw new Error('No TFT round counter was found in this video.'); } });
    await t.service.init();
    await t.service.start();
    await t.service.stop();
    await settle(); await settle();
    expect(t.service.recordings()[0].read).toEqual({ status: 'failed', note: 'No TFT round counter was found in this video.' });
  });

  it('flags a black test capture', async () => {
    const t = setup({ meanLuma: async () => 1 });
    await t.service.init();
    const result = await t.service.testRecording();
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/black/);
  });
});
