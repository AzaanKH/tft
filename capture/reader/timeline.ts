import type { Change, LobbyPlayer, LobbyRound, RoundReading, Timeline } from '../../src/capture/api';
import { findBoards, type Look } from './board';
import type { HudReading, ScoreboardRow } from './hud';
import { trackPlayers, type Tracked } from './players';

/** A value hidden for longer than this (carousel, scouting, augment choice) is a gap in the line, not a flat stretch. */
const GAP_SECONDS = 3;
/** Health counts down on screen after a knockout; the reading settles within this long. */
const KNOCKOUT_SECONDS = 5;
/** The last fights of a round can still take health off the scoreboard this long after the round counter moves on. */
const SETTLE_SECONDS = 5;
/** Nobody loses health this early in a round, so what the scoreboard shows until then is the result of the round before. */
const PLANNING_SECONDS = 20;

/** A popup can cover the crossed swords for a moment, and one odd second should not add an opponent. */
const MARKED_SECONDS = 3;

const order = (stage: string) => Number(stage[0]) * 10 + Number(stage[2]);

/** When each round starts. A new round counts once two samples in a row agree, and rounds only move forward. */
function findRounds(readings: HudReading[]): { rounds: { stage: string; start: number; end: number }[]; end: number } {
  const rounds: { stage: string; start: number; end: number }[] = [];
  let pending: string | undefined;
  let lastSeen = 0;
  let outAt: number | undefined;
  for (const [t, { stage, hp }] of readings.entries()) {
    if (outAt !== undefined && t - outAt > KNOCKOUT_SECONDS) break;
    if (!stage) continue;
    const current = rounds.at(-1);
    if (stage === current?.stage) {
      pending = undefined;
    } else if (stage !== pending) {
      pending = stage;
      continue;
    } else if (!current || order(stage) > order(current.stage)) {
      const start = t - 1;
      if (current) current.end = start;
      rounds.push({ stage, start, end: start });
      pending = undefined;
    } else if (stage[0] === '1' && current.stage[0] !== '1') {
      break; // back to stage 1: a second game in the same recording
    } else {
      continue;
    }
    lastSeen = t;
    if (hp !== undefined && hp <= 0) outAt ??= t;
  }
  const last = rounds.at(-1);
  if (last) last.end = lastSeen + 1;
  return { rounds, end: lastSeen + 1 };
}

function changes(readings: HudReading[], key: 'gold' | 'hp' | 'level', start: number, end: number): Change[] {
  const out: Change[] = [];
  let lastSeen = start;
  for (let t = start; t < end; t += 1) {
    const value = readings[t]?.[key];
    if (value === undefined) continue;
    if (out.length && t - lastSeen > GAP_SECONDS) out.push([lastSeen + 1, null]);
    if (out.at(-1)?.[1] !== value) out.push([t, value]);
    lastSeen = t;
  }
  return out;
}

/** One opponent by round. A value counts when two seconds in a row agree: a spark over a "15" can leave a readable "5". */
function followPlayer(rows: (ScoreboardRow | undefined)[], rounds: RoundReading[]): LobbyPlayer {
  const seen = (key: 'hp' | 'level', from: number, to: number) => {
    const values: number[] = [];
    for (let t = from; t < Math.min(to, rows.length); t += 1) {
      const value = rows[t]?.[key];
      if (value !== undefined && (rows[t - 1]?.[key] === value || rows[t + 1]?.[key] === value)) values.push(value);
    }
    return values;
  };
  return {
    rounds: rounds.map(({ start, end }): LobbyRound => ({
      hp: seen('hp', end + SETTLE_SECONDS, end + PLANNING_SECONDS)[0] ?? seen('hp', start + SETTLE_SECONDS, end + SETTLE_SECONDS).at(-1),
      level: seen('level', rounds[0].start, end).at(-1),
      ...(rows.slice(start, end).filter((row) => row?.mayFace).length >= MARKED_SECONDS ? { mayFace: true } : {}),
    })),
  };
}

/**
 * One reading per second of video into the game's rounds. "Start" and "end"
 * are the first and last value visible during the round; a value that was
 * never on screen stays undefined.
 */
export function buildTimeline(readings: HudReading[], tracked: Tracked = trackPlayers(readings)): Timeline {
  const { rounds, end } = findRounds(readings);
  let level: number | undefined;
  const looks = readings.map((r): Look => ({ hexes: r.field, level: level = r.level ?? level }));
  const boards = findBoards(rounds, looks);
  const read = rounds.map((round, i): RoundReading => {
    const seen = readings.slice(round.start, round.end);
    const first = (key: 'gold' | 'hp' | 'level') => seen.find((r) => r[key] !== undefined)?.[key];
    const last = (key: 'gold' | 'hp' | 'level') => seen.findLast((r) => r[key] !== undefined)?.[key];
    return {
      ...round,
      goldStart: first('gold'), goldEnd: last('gold'),
      hpStart: first('hp'), hpEnd: last('hp'),
      levelStart: first('level'), levelEnd: last('level'),
      ...(boards[i] ? { board: boards[i] } : {}),
    };
  });
  const start = rounds[0]?.start ?? 0;
  const players = tracked.rows[0]?.length ?? 0;
  const lobby = Array.from({ length: players }, (_, p): LobbyPlayer => ({
    ...followPlayer(tracked.rows.map((row) => row[p]), read),
    ...(tracked.twins[p] ? { twin: true } : {}),
  }));
  return {
    rounds: read,
    gold: changes(readings, 'gold', start, end),
    hp: changes(readings, 'hp', start, end),
    level: changes(readings, 'level', start, end),
    ...(players && read.length ? { lobby } : {}),
  };
}
