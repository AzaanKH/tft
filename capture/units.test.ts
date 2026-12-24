import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReadUnits, RosterUnit, Timeline } from '../src/capture/api';
import { route, type Capture } from './routes';
import { CaptureService, type CaptureDeps } from './service';
import { RecordingStore } from './store';

const ID = '2026-12-24_07-57-04';
const OTHER = '2026-12-24_08-57-04';
const picture = (red: number) => Buffer.from(Uint8Array.from({ length: 1728 }, (_, i) => {
  const [x, y, c] = [Math.floor(i / 3) % 24, Math.floor(i / 72), i % 3];
  return x > 6 && x < 17 && y > 3 && y < 21 ? [red, 20, 250 - red][c] : [30, 150, 80][c];
})).toString('base64');
const timeline: Timeline = { rounds: [{ stage: '2-1', start: 0, end: 30, board: { hexes: [3], at: 25 } }, { stage: '2-2', start: 30, end: 60, board: { hexes: [4, 21], at: 55 } }], gold: [], hp: [] };
const units: ReadUnits = {
  units: [
    { from: 3, rounds: [[0, 3], [1, 4]], pictures: [{ at: 20, x: 1200, y: 500, rgb: picture(240) }] },
    { from: 5, rounds: [[1, 21]], pictures: [{ at: 50, x: 700, y: 800, rgb: picture(10) }] },
  ],
  bought: [[1, 'Annie']],
};

describe('units in a recording', () => {
  const dirs: string[] = [];
  afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

  async function setup(read: Timeline & { units?: ReadUnits; noUnits?: string } = { ...timeline, units }, deps: Partial<CaptureDeps> = {}) {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'hexline-units-'));
    dirs.push(dir);
    const store = new RecordingStore(dir);
    let game: number | undefined;
    const asked: unknown[] = [];
    const service = new CaptureService(store, {
      findGame: async () => game, readTimeline: async () => read, ffmpegVersion: async () => '7', probeEncoder: async () => 'libx264',
      unitPicture: async (_video, shown) => { asked.push(shown); return Buffer.from('jpeg'); },
      ...deps,
    } as Partial<CaptureDeps> as CaptureDeps);
    const add = async (id: string) => {
      store.save({ id, file: `${id}.mp4`, startedAt: 0, endedAt: 60_000, encoder: 'libx264', monitor: 0, trigger: 'auto', status: 'linked' });
      writeFileSync(store.pathOf(`${id}.mp4`), 'mp4');
      service.startReading(id);
      await new Promise((resolve) => setTimeout(resolve, 20));
    };
    await add(ID);
    const api = async (method: string, url: string, body = {}) => await route({ service, store } as Partial<Capture> as Capture, method, `/api/recordings/${url}`, async () => body) as { status: number; json: any };
    const names = async (id = ID) => ((await api('GET', `${id}/units`)).json as RosterUnit[]).map((u) => u.name);
    return { dir, store, service, api, names, add, asked, setGame: (pid?: number) => { game = pid; } };
  }

  it('are saved with the game, named by you, and recognised in the next one', async () => {
    const t = await setup();
    expect(await t.names()).toEqual([undefined, undefined]);
    // Naming it by a later round is the same unit.
    const answer = await t.api('POST', `${ID}/units`, { round: '2-2', hex: 4, name: ' Annie ' });
    expect(answer.json[0]).toEqual({ name: 'Annie', by: 'you', rounds: [['2-1', 3], ['2-2', 4]], from: 3 });
    await t.add(OTHER);
    expect(await t.names(OTHER)).toEqual(['Annie', undefined]);
    // The timeline stays small: the pictures have a file of their own.
    expect(t.store.timeline(ID)).toEqual(timeline);
  });

  it('takes a name back, and changes one without keeping the old', async () => {
    const t = await setup();
    await t.api('POST', `${ID}/units`, { round: '2-1', hex: 3, name: 'Vi' });
    await t.api('POST', `${ID}/units`, { round: '2-2', hex: 4, name: 'Annie' });
    expect(t.store.named().map((n) => n.name)).toEqual(['Annie']);
    await t.api('POST', `${ID}/units`, { round: '2-1', hex: 3, name: '' });
    expect(t.store.named()).toEqual([]);
    expect(await t.names()).toEqual([undefined, undefined]);
  });

  it('keep the names when their game is deleted or read again', async () => {
    const t = await setup();
    await t.api('POST', `${ID}/units`, { round: '2-1', hex: 3, name: 'Annie' });
    await t.add(ID);
    expect(await t.names()).toEqual(['Annie', undefined]);
    t.service.remove(ID);
    expect(existsSync(path.join(t.dir, `${ID}.units.json`))).toBe(false);
    expect(t.store.named()).toHaveLength(1);
  });

  it('show their picture from the video, but not during a game', async () => {
    const t = await setup();
    expect((await t.api('GET', `${ID}/units/2-2/21`)).json).toEqual({ picture: `data:image/jpeg;base64,${Buffer.from('jpeg').toString('base64')}` });
    expect(t.asked).toMatchObject([{ at: 50, x: 700, y: 800 }]);
    // The game counts from its first second, not from the next look at it.
    t.setGame(1);
    for (const url of [`${ID}/units/2-2/21`, `${ID}/units`]) expect((await t.api('GET', url)).json.error).toContain('once your game is over');
    expect((await t.api('POST', `${ID}/units`, { round: '2-1', hex: 3, name: 'Annie' })).status).toBe(400);
    expect([t.store.named(), t.asked.length]).toEqual([[], 1]);
  });

  it('stop cutting a picture when a game starts', async () => {
    let stopped = false;
    let cutting = false;
    const t = await setup(undefined, { unitPicture: (_video, _shown, signal) => new Promise((resolve) => { cutting = true; signal.addEventListener('abort', () => { stopped = true; resolve(undefined); }); }) });
    const picture = t.api('GET', `${ID}/units/2-2/21`);
    await vi.waitFor(() => expect(cutting).toBe(true));
    t.setGame(1);
    await t.service.poll();
    expect((await picture).status).toBe(503);
    expect(stopped).toBe(true);
  });

  it('stop looking for a picture when a game starts before it is cut', async () => {
    const unitPicture = vi.fn(async () => undefined);
    const t = await setup(undefined, { unitPicture });
    // The naming that comes before it rests now and then. The game starts in the first of these.
    const units = vi.spyOn(t.service, 'units').mockImplementationOnce(async () => { t.setGame(1); await t.service.poll(); throw new Error('Your units show up again once your game is over.'); });
    expect((await t.api('GET', `${ID}/units/2-2/21`)).status).toBe(503);
    expect(units).toHaveBeenCalledTimes(1);
    expect(unitPicture).not.toHaveBeenCalled();
  });

  it('say nothing about rounds that are hidden', async () => {
    const t = await setup();
    expect((await t.api('GET', `${ID}/units/until/30`)).json).toEqual([{ offered: ['Annie'], rounds: [['2-1', 3]], from: 3 }]);
    expect((await t.api('POST', `${ID}/units/until/30`, { round: '2-1', hex: 3, name: 'Annie' })).json).toEqual([{ name: 'Annie', by: 'you', rounds: [['2-1', 3]], from: 3 }]);
    expect((await t.api('GET', `${ID}/units/2-2/21/until/30`)).status).toBe(503);
    expect((await t.api('GET', `${ID}/units/until/soon`)).status).toBe(400);
  });

  it('do not cost you the rest of a reading', async () => {
    const t = await setup({ ...timeline, noUnits: 'Your units could not be read: no idea.' });
    expect(t.store.get(ID)?.read).toMatchObject({ status: 'done', noUnits: expect.any(String) });
    expect(t.store.timeline(ID)).toEqual(timeline);
    expect((await t.api('GET', `${ID}/units`)).json.error).toBe('Your units could not be read: no idea. To try again, press Read video in Capture.');
  });

  it('that cannot be saved are missing, and old ones do not stand in for them', async () => {
    const later: Timeline = { ...timeline, rounds: timeline.rounds.map((r) => ({ ...r, start: r.start + 1 })) };
    const t = await setup();
    vi.spyOn(t.store, 'saveUnits').mockImplementation(() => { throw new Error('locked'); });
    t.store.saveTimeline(ID, later);
    expect(t.store.units(ID)).toBeUndefined();
    await t.add(ID);
    expect(t.store.get(ID)?.read).toMatchObject({ status: 'done', noUnits: 'Your units could not be saved: locked' });
    expect(t.store.timeline(ID)).toEqual(timeline);
  });

  it('are read again after a game that started meanwhile, also when you asked for it', async () => {
    let reads = 0;
    const t = await setup(undefined, { readTimeline: (_v, _p, signal) => (reads += 1) === 1
      ? new Promise((_, reject) => { signal.addEventListener('abort', () => reject(new Error('stopped'))); }) : Promise.resolve({ ...timeline, units }) });
    t.setGame(1);
    await t.service.poll();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect([t.service.state().reading, reads]).toEqual([undefined, 1]);
    t.setGame(undefined);
    await t.service.poll();
    await vi.waitFor(() => expect(t.store.get(ID)?.read?.status).toBe('done'));
    expect(reads).toBe(2);
  });

  it('can be said not to be somebody', async () => {
    const t = await setup();
    await t.api('POST', `${ID}/units`, { round: '2-1', hex: 3, name: 'Annie' });
    await t.add(OTHER);
    expect(await t.names(OTHER)).toEqual(['Annie', undefined]);
    // Even once the game the name came from is gone.
    t.service.remove(ID);
    await t.api('POST', `${OTHER}/units`, { round: '2-1', hex: 3, not: 'Annie' });
    expect(await t.names(OTHER)).toEqual([undefined, undefined]);
    await t.api('POST', `${OTHER}/units`, { round: '2-1', hex: 3, name: 'Annie' });
    expect(await t.names(OTHER)).toEqual(['Annie', undefined]);
    expect(t.store.named().filter((n) => n.not)).toEqual([]);
  });

  it('refuse what cannot be, and leave a damaged file of names alone', async () => {
    const t = await setup();
    for (const body of [{ round: '2-1', hex: 9, name: 'Annie' }, { round: '../x', hex: 3, name: 'Annie' }, { round: '2-1', name: 'Annie' }, { round: '2-1', hex: 3, name: 'x'.repeat(41) }, { round: '2-1', hex: 3 }, { round: '2-1', hex: 3, not: '' }, { round: '2-1', hex: 3, name: 'Annie', not: 'Vi' }]) {
      expect((await t.api('POST', `${ID}/units`, body)).status).toBe(400);
    }
    writeFileSync(path.join(t.dir, 'named-units.json'), '[{"name":');
    const answer = await t.api('POST', `${ID}/units`, { round: '2-1', hex: 3, name: 'Annie' });
    expect([answer.status, answer.json.error]).toEqual([400, expect.stringContaining('left the file as it is')]);
  });

  it('are missing for a game read before, or too small to read', async () => {
    const t = await setup(timeline);
    expect((await t.api('GET', `${ID}/units`)).status).toBe(404);
  });
});
