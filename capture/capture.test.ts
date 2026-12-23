import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { recordArgs, type Recording, type RecordOptions } from './ffmpeg';
import { READER_VERSION, type Filmstrip, type Timeline } from '../src/capture/api';
import { matchWindow, pickMatch, type LinkedMatch } from './link';
import { parseTasklist } from './process';
import { parseRange, route, type Capture } from './routes';
import { allowed, hostName } from './server';
import { CaptureService, LINK_WINDOW_MS, type CaptureDeps } from './service';
import { recordingId, RecordingStore } from './store';

describe('parseTasklist', () => {
  it('finds the game and ignores the no-match message', () => {
    const csv = '"League of Legends.exe","21044","Console","1","1,402,112 K"\r\n';
    expect(parseTasklist(csv)).toBe(21044);
    expect(parseTasklist('INFO: No tasks are running which match the specified criteria.\r\n')).toBeUndefined();
    expect(parseTasklist('"LeagueClient.exe","100","Console","1","90 K"')).toBeUndefined();
  });
});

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
  afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

  const match: LinkedMatch = {
    matchId: 'NA1_1', queueId: 1100, ranked: true, start: 0, end: 1, placement: 3, level: 8, lastRound: 30, units: [], traits: [],
  };

  const timeline: Timeline = { rounds: [{ stage: '1-1', start: 0, end: 9 }], gold: [], hp: [] };

  function setup(overrides: Partial<CaptureDeps> = {}, settings: object = { puuid: 'p', riotId: 'Me#NA1' }) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'hexline-capture-'));
    dirs.push(dir);
    const settingsFile = path.join(dir, 'settings.json');
    writeFileSync(settingsFile, JSON.stringify({ encoder: 'h264_nvenc', ...settings }));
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
    const service = new CaptureService(store, deps, settingsFile);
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
    expect(() => t.service.startReading(id)).toThrow('once the game is closed');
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
