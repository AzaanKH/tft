import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { readHud, STRIP, type HudReading, type ScoreboardRow } from './hud';
import { framesName, saveRead } from './cli';
import * as reader from './read';
import { parseInfo, readArgs, showsLobby, frameFilter } from './read';
import { buildTimeline } from './timeline';

type Expected = Omit<HudReading, 'others'> & { others?: string };

/**
 * Ten HUD strips cut from a real 1440p ranked game (other players' names
 * blanked), and what a person reads on them. The others are health/level,
 * top of the scoreboard first.
 */
const FRAMES: [what: string, expected: Expected][] = [
  ['stage 1, where the round bar is narrower', { stage: '1-3', level: 2, gold: 0, hp: 100, place: 4, others: '100/2 100/2 100/2 100/2 100/2 100/2 100/2' }],
  ['a single digit of gold', { stage: '1-4', level: 3, gold: 2, hp: 100, place: 4, others: '100/3 100/3 100/3 100/3 100/3 100/3 100/3' }],
  ['the HUD dimmed behind a menu', { stage: '2-1', level: 3, gold: 14, hp: 100, place: 4, others: '100/3 100/3 100/3 100/4 100/3 100/3 100/4' }],
  ['carousel, with no shop bar', { stage: '2-4', level: 4, hp: 90, place: 5, others: '100/4 100/4 97/4 96/4 93/4 86/4 84/4' }],
  ['a digit smeared by compression, and a portrait on fire', { stage: '3-4', level: 6, hp: 56, place: 6, others: '100/6 97/6 87/6 76/6 67/6 63/6 41/7' }],
  ['the same smear on the last digit', { stage: '4-1', level: 7, gold: 76, hp: 35, place: 6, others: '90/7 87/6 87/6 76/7 56/7 39/8 33/8' }],
  ['three digits of gold', { stage: '4-2', level: 7, gold: 115, hp: 35, place: 6, others: '87/6 80/7 72/6 68/8 56/8 39/8 23/8' }],
  ['one digit of health, below a streak and above the knocked out', { stage: '5-3', level: 9, gold: 26, hp: 4, place: 5, others: '87/8 39/9 18/9 15/9 10/8 0/9 0/8' }],
  ['the knockout animation, with no HUD at all', {}],
  ['health below zero after a knockout', { stage: '5-3', level: 9, hp: -11, place: 5, others: '73/8 39/9 18/9 15/9 -9/8 0/9 0/8' }],
];

describe('readHud', () => {
  const frames = gunzipSync(readFileSync(new URL('./fixtures/hud-1440p.gray.gz', import.meta.url)));
  const size = STRIP.width * STRIP.height;
  it.each(FRAMES.map(([what, expected], i) => ({ what, expected, i })))('reads $what', ({ expected, i }) => {
    const { others, ...own } = readHud({ data: frames.subarray(i * size, (i + 1) * size), ...STRIP });
    expect({ ...own, others: others?.map((o) => `${o.hp}/${o.level}`).join(' ') }).toEqual(expected);
  });

  it('sees who is marked as a possible opponent, only while planning', () => {
    const marks = FRAMES.map((_, i) => readHud({ data: frames.subarray(i * size, (i + 1) * size), ...STRIP }).others?.map((o) => (o.mayFace ? 'X' : '.')).join(''));
    expect(marks).toEqual(['.......', '.......', 'XXXXXXX', '.......', '.......', '..X..XX', 'X..X.X.', '.XXXX..', undefined, '.......']);
  });

  it('reads nothing from an empty or noisy picture', () => {
    expect(readHud({ data: new Uint8Array(size), ...STRIP })).toEqual({});
    let seed = 7;
    const noise = Uint8Array.from({ length: size }, () => { seed = (seed * 16807) % 2147483647; return seed & 255; });
    expect(readHud({ data: noise, ...STRIP })).toEqual({});
  });
});

/** The same reading for a number of seconds. */
const hold = (seconds: number, reading: HudReading) => Array.from({ length: seconds }, () => reading);

describe('buildTimeline', () => {
  it('splits rounds and keeps the first and last value of each', () => {
    const { rounds, level } = buildTimeline([
      ...hold(3, {}),
      ...hold(4, { stage: '2-1', gold: 10, hp: 100, level: 4 }), ...hold(2, { stage: '2-1', gold: 4, hp: 94, level: 5 }),
      ...hold(5, { stage: '2-2', gold: 12, hp: 94, level: 5 }),
    ]);
    expect(rounds).toEqual([
      { stage: '2-1', start: 3, end: 9, goldStart: 10, goldEnd: 4, hpStart: 100, hpEnd: 94, levelStart: 4, levelEnd: 5 },
      { stage: '2-2', start: 9, end: 14, goldStart: 12, goldEnd: 12, hpStart: 94, hpEnd: 94, levelStart: 5, levelEnd: 5 },
    ]);
    expect(level).toEqual([[3, 4], [7, 5]]);
  });

  it('ignores a round counter misread for one frame, and rounds that go backwards', () => {
    const { rounds } = buildTimeline([
      ...hold(4, { stage: '3-1' }), { stage: '3-7' }, ...hold(4, { stage: '3-1' }), ...hold(3, { stage: '2-1' }), ...hold(4, { stage: '3-2' }),
    ]);
    expect(rounds.map((r) => [r.stage, r.start])).toEqual([['3-1', 0], ['3-2', 12]]);
  });

  it('marks a value that was off screen as a gap, but bridges a short flicker', () => {
    const { gold, rounds } = buildTimeline([
      ...hold(2, { stage: '2-3', gold: 20 }), ...hold(2, { stage: '2-3' }), ...hold(2, { stage: '2-3', gold: 20 }),
      ...hold(10, { stage: '2-4' }), ...hold(3, { stage: '2-5', gold: 31 }),
    ]);
    expect(gold).toEqual([[0, 20], [6, null], [16, 31]]);
    expect(rounds[1]).toMatchObject({ stage: '2-4', goldStart: undefined, goldEnd: undefined });
  });

  it('stops shortly after a knockout, once health has finished counting down', () => {
    const { rounds, hp } = buildTimeline([
      ...hold(5, { stage: '5-3', hp: 4 }), { stage: '5-3', hp: 0 }, { stage: '5-3', hp: -6 }, ...hold(4, { stage: '5-3', hp: -11 }),
      ...hold(30, { stage: '5-4', hp: 60 }),
    ]);
    expect(rounds).toHaveLength(1);
    expect(rounds[0].hpEnd).toBe(-11);
    expect(hp.at(-1)).toEqual([7, -11]);
  });

  it('stops when a second game starts in the same recording', () => {
    const { rounds } = buildTimeline([...hold(5, { stage: '6-2', hp: 30 }), ...hold(5, {}), ...hold(5, { stage: '1-1', hp: 100 }), ...hold(5, { stage: '6-3', hp: 100 })]);
    expect(rounds.map((r) => r.stage)).toEqual(['6-2']);
    expect(rounds[0].hpEnd).toBe(30);
  });

  it('is empty for a video with no TFT HUD', () => {
    expect(buildTimeline(hold(60, {})).rounds).toEqual([]);
  });
});

describe('the other players', () => {
  /** A flat picture per player: far enough apart to be told apart, as real portraits are. */
  const row = (player: number, hp?: number, level?: number): ScoreboardRow => ({ hp, level, face: Uint8Array.from({ length: 144 }, (_, i) => (i % 8 === player ? 255 : 0)) });
  /** A second on the scoreboard: players in this order, everyone at level 5 unless said otherwise. */
  const board = (stage: string, ...rows: [player: number, hp?: number, level?: number][]): HudReading =>
    ({ stage, hp: 1, place: 7, others: rows.map(([p, hp, level = 5]) => row(p, hp, level)) });
  const everyone = (stage: string, hp = 100) => board(stage, [0, hp], [1, hp], [2, hp], [3, hp], [4, hp], [5, hp], [6, hp]);

  it('follows a player whose place changes, and counts health lost as the round ends', () => {
    const after = board('2-2', [1, 100], [2, 100], [3, 100], [4, 100], [5, 100], [6, 100], [0, 88, 6]);
    const { lobby } = buildTimeline([...hold(30, everyone('2-1')), ...hold(3, everyone('2-2')), ...hold(30, after)]);
    expect(lobby).toHaveLength(7);
    // Still 100 when the counter moved to 2-2, but the loss belongs to 2-1.
    expect(lobby!.filter((p) => p.rounds[0].hp === 88)).toEqual([{ rounds: [{ hp: 88, level: 5 }, { hp: 88, level: 6 }] }]);
    expect(lobby!.filter((p) => p.rounds[1].hp === 100)).toHaveLength(6);
  });

  it('ignores a number misread for one second and anything covering the scoreboard', () => {
    const misread = board('2-1', [0, 5], [1, 100], [2, 100], [3, 100], [4, 100], [5, 100], [6, 100]);
    const report = board('2-1', ...Array.from({ length: 7 }, (): [number, number] => [7, 42]));
    const { lobby } = buildTimeline([...hold(20, everyone('2-1')), misread, ...hold(3, report), ...hold(6, { stage: '2-1' })]);
    expect(lobby!.map((p) => p.rounds[0].hp)).toEqual(Array(7).fill(100));
  });

  it('keeps two players with the same portrait apart by health order', () => {
    const twins = board('2-1', [0, 90], [1, 80], [2, 70], [2, 60], [4, 50], [5, 40], [6, 30]);
    const { lobby } = buildTimeline(hold(30, twins));
    expect(lobby!.map((p) => p.rounds[0].hp).sort()).toEqual([30, 40, 50, 60, 70, 80, 90]);
    expect(lobby!.filter((p) => p.twin).map((p) => p.rounds[0].hp)).toEqual([70, 60]);
  });

  it('knows who was knocked out while an effect hides the portrait', () => {
    const effect = 7; // a picture that belongs to nobody
    const out = board('5-3', [1, 100], [2, 100], [3, 100], [4, 100], [5, 100], [6, 100], [effect, -9]);
    const { lobby } = buildTimeline([...hold(30, everyone('5-3', 100)), ...hold(4, out)]);
    expect(lobby!.map((p) => p.rounds[0].hp).sort((a, b) => a! - b!)).toEqual([-9, 100, 100, 100, 100, 100, 100]);
  });

  it('marks who you could fight in a round, but not from a stray second', () => {
    const marked = (...players: number[]): HudReading => {
      const all = everyone('2-1');
      return { ...all, others: all.others!.map((r, i) => (players.includes(i) ? { ...r, mayFace: true } : r)) };
    };
    const { lobby } = buildTimeline([...hold(10, marked(1, 4)), marked(4), marked(1, 4, 6), ...hold(10, everyone('2-1')), ...hold(20, everyone('2-2'))]);
    expect(lobby!.filter((p) => p.rounds[0].mayFace)).toHaveLength(2);
    expect(lobby!.some((p) => p.rounds[1].mayFace)).toBe(false);
  });

  it('leaves the lobby out when the scoreboard was never on screen', () => {
    expect(buildTimeline(hold(30, { stage: '2-1' })).lobby).toBeUndefined();
  });
});

describe('video', () => {
  it('reads size and length from ffmpeg', () => {
    const stderr = "  Duration: 00:28:22.80, start: 0.000000, bitrate: 11572 kb/s\n  Stream #0:0[0x1](und): Video: h264 (Main) (avc1 / 0x31637661), yuv420p(progressive), 2560x1440, 11571 kb/s, 30 fps";
    expect(parseInfo(stderr)).toEqual({ width: 2560, height: 1440, seconds: 1702.8 });
    expect(parseInfo('No such file or directory')).toBeUndefined();
  });

  it('scales other sizes to the one the regions are written for', () => {
    expect(frameFilter({ width: 1920, height: 1080 })).toContain('fps=1,scale=2560:1440');
    expect(frameFilter({ width: 2560, height: 1440 })).not.toContain('scale=2560');
  });

  it('looks at the shop ten times a second and still sends one frame a second', () => {
    const filter = frameFilter({ width: 3840, height: 2160 });
    // The same place in the shop, on a larger screen.
    expect(filter).toContain('fps=10,crop=2010:54:966:2091,scale=1340:36:flags=bicubic,format=gray,tile=1x10,');
    // These lose the frame rate, and then ffmpeg repeats every frame many times over.
    expect(filter).not.toMatch(/setpts|settb/);
  });
  it('reads the other players only where their digits are large enough', () => {
    expect([1080, 1440, 2160].map((height) => showsLobby({ height }))).toEqual([false, true, true]);
  });

  it('takes the scoreboard from the blue channel, where streak flames vanish', () => {
    expect(frameFilter({ width: 2560, height: 1440 }).match(/extractplanes=b/g)).toHaveLength(1);
  });
});

describe('keeping the decoded frames', () => {
  const info = { width: 2560, height: 1440, seconds: 60 };

  it('only happens when asked, from the same picture the reader gets', () => {
    expect(readArgs('a.mp4', info)).toEqual(['-hide_banner', '-loglevel', 'error', '-y', '-skip_frame', 'noref', '-i', 'a.mp4',
      '-filter_complex', frameFilter(info), '-map', '[frame]', '-f', 'rawvideo', '-']);
    const args = readArgs('a.mp4', info, 'kept.mkv');
    expect(args[args.indexOf('-filter_complex') + 1]).toBe(`${frameFilter(info)};[frame]split[raw][kept]`);
    expect(args.slice(args.indexOf('[kept]') + 1)).toEqual(['-c:v', 'ffv1', '-level', '3', '-slices', '12', '-f', 'matroska', 'kept.mkv']);
  });

  it('uses another name for a video that changed', () => {
    const name = framesName('recordings/game.mp4', { size: 5, mtimeMs: 7 });
    expect(name).toMatch(/^game\.[0-9a-f]{12}\.mkv$/);
    expect(framesName('elsewhere/game.mp4', { size: 5, mtimeMs: 7 })).toBe(name);
    expect(framesName('recordings/game.mp4', { size: 6, mtimeMs: 7 })).not.toBe(name);
    expect(framesName('recordings/game.mp4', { size: 5, mtimeMs: 8 })).not.toBe(name);
  });

  it('uses another name when ffmpeg is asked for something else, not only for other parts of the screen', () => {
    const name = framesName('game.mp4', { size: 5, mtimeMs: 7 });
    const args = vi.spyOn(reader, 'readArgs').mockReturnValue(readArgs('', info).filter((a) => a !== 'noref'));
    try { expect(framesName('game.mp4', { size: 5, mtimeMs: 7 })).not.toBe(name); } finally { args.mockRestore(); }
  });

  it('leaves no units from an earlier read behind', async () => {
    const out = mkdtempSync(path.join(os.tmpdir(), 'hexline-read-'));
    const units = path.join(out, 'game.units.json');
    try {
      await saveRead(out, 'game', { rounds: [], gold: [], hp: [], units: { units: [], bought: [] } } as never);
      expect(JSON.parse(readFileSync(units, 'utf8'))).toEqual({ units: [], bought: [] });
      await saveRead(out, 'game', { rounds: [], gold: [], hp: [], noUnits: 'no' } as never);
      expect(existsSync(units)).toBe(false);
      expect(JSON.parse(readFileSync(path.join(out, 'game.timeline.json'), 'utf8'))).toEqual({ rounds: [], gold: [], hp: [] });
    } finally { rmSync(out, { recursive: true, force: true }); }
  });
});
