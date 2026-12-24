import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createGameFinder, LEAGUE_PROCESS, LOG_WAIT_MS, MatchLog, parseTasklist, TFT_PROCESS } from './process';

const line = (text: string) => `[2026.12.24-06.33.19:490][439]${text}\r\n`;
const LOBBY = line('LogLoad: LoadMap: /Game/Maps/Empty?GameModeName=Frontend19');
const GAME = line('LogLoad: LoadMap: 192.0.2.1:7123/Game/Maps/Empty?PlayerKey=secret');
const LEFT = line('LogLoad: LoadMap: /Mode_Bootstrap/Bootstrap?closed');

let dir: string;
let file: string;
beforeEach(() => { dir = mkdtempSync(path.join(os.tmpdir(), 'hexline-log-')); file = path.join(dir, 'TFT.log'); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('parseTasklist', () => {
  it('finds the program and ignores others and the no-match message', () => {
    const csv = '"TFTClient-Win64-Shipping.exe","21044","Console","1","1,402,112 K"\r\n';
    expect(parseTasklist(csv, TFT_PROCESS)).toBe(21044);
    expect(parseTasklist(csv, LEAGUE_PROCESS)).toBeUndefined();
    expect(parseTasklist('INFO: No tasks are running which match the specified criteria.\r\n', TFT_PROCESS)).toBeUndefined();
  });
});

describe('MatchLog', () => {
  it('follows a log into games and back to the lobby', async () => {
    writeFileSync(file, 'Log file open\r\n');
    const log = new MatchLog(file);
    expect(await log.read()).toBeUndefined();
    for (const [text, inMatch] of [[LOBBY, false], [GAME, true], [line('TFT: something else'), true], [LEFT, false], [LOBBY, false], [GAME, true]] as const) {
      appendFileSync(file, text);
      expect(await log.read()).toBe(inMatch);
    }
  });

  it('waits for the end of a line, and does not count the words inside another one', async () => {
    writeFileSync(file, LOBBY + GAME.slice(0, 55));
    const log = new MatchLog(file);
    expect(await log.read()).toBe(false);
    appendFileSync(file, GAME.slice(55));
    expect(await log.read()).toBe(true);
    appendFileSync(file, line('Chat: LogLoad: LoadMap: /Game/Maps/Empty') + line(`Chat: ${LOBBY.trim()}`));
    expect(await log.read()).toBe(true);
  });

  it('finds the last map in a log of several megabytes, and starts over with a new log', async () => {
    writeFileSync(file, LOBBY + line('x'.repeat(200)).repeat(9000) + GAME + line('y'.repeat(200)).repeat(9000));
    const log = new MatchLog(file);
    expect(await log.read()).toBe(true);
    writeFileSync(file, 'Log file open\r\n');
    expect(await log.read()).toBeUndefined();
  });
});

describe('createGameFinder', () => {
  function setup() {
    const running: Record<string, number | undefined> = {};
    const t = { running, clock: 0, broken: false, look: async (): Promise<number | undefined> => undefined };
    t.look = createGameFinder({ log: file, now: () => t.clock, find: async (image) => { if (t.broken) throw new Error('busy'); return running[image]; } });
    return t;
  }

  it('is a game only from the loading screen until you leave, not while TFT is open', async () => {
    const t = setup();
    expect(await t.look()).toBeUndefined();
    t.running[TFT_PROCESS] = 7;
    writeFileSync(file, LOBBY);
    expect([await t.look(), await t.look()]).toEqual([undefined, undefined]);
    appendFileSync(file, GAME);
    expect(await t.look()).toBe(7);
    appendFileSync(file, LEFT + LOBBY);
    expect(await t.look()).toBeUndefined();
    t.clock += LOG_WAIT_MS * 60;
    expect(await t.look()).toBeUndefined();
    // Closed or crashed in the middle of a game.
    appendFileSync(file, GAME);
    expect(await t.look()).toBe(7);
    t.running[TFT_PROCESS] = undefined;
    expect(await t.look()).toBeUndefined();
  });

  it('does not take the game in the log from last time for one now', async () => {
    writeFileSync(file, LOBBY + GAME);
    const t = setup();
    t.running[TFT_PROCESS] = 8;
    expect(await t.look()).toBeUndefined();
    writeFileSync(file, LOBBY);
    expect(await t.look()).toBeUndefined();
  });

  it('notices a game that was already on when Hexline opened', async () => {
    writeFileSync(file, LOBBY + GAME);
    const t = setup();
    t.running[TFT_PROCESS] = 7;
    await t.look();
    expect(await t.look()).toBe(7);
  });

  it.each(['is missing', 'says nothing'])('counts TFT being open as a game when its log %s', async (what) => {
    if (what === 'says nothing') writeFileSync(file, 'Log file open\r\n');
    const t = setup();
    t.running[TFT_PROCESS] = 7;
    await t.look();
    t.clock += LOG_WAIT_MS - 1;
    expect(await t.look()).toBeUndefined();
    t.clock += 1;
    expect(await t.look()).toBe(7);
  });

  it('keeps its answer when Windows does not answer or the log cannot be read for a moment', async () => {
    const t = setup();
    t.running[TFT_PROCESS] = 7;
    writeFileSync(file, GAME);
    await t.look();
    expect(await t.look()).toBe(7);
    t.broken = true;
    expect(await t.look()).toBe(7);
    t.broken = false;
    rmSync(file);
    expect(await t.look()).toBe(7);
    t.running[TFT_PROCESS] = undefined;
    expect(await t.look()).toBeUndefined();
  });

  it('still notices the League game client', async () => {
    const t = setup();
    t.running[LEAGUE_PROCESS] = 9;
    expect(await t.look()).toBe(9);
  });
});
