import type { RoundReading, Timeline } from '../capture/api';

export const stageOf = (round: { stage: string }) => round.stage.split('-')[0];

/** The round on screen at a moment of the video. */
export function roundAt(rounds: RoundReading[], second: number): RoundReading {
  // Players report a seek to 563 as 562.99.
  return rounds.findLast((r) => r.start <= second + 0.5) ?? rounds[0];
}

/** Health lost during a round. Undefined when health was not visible. */
export function healthLost(round: RoundReading): number | undefined {
  return round.hpStart === undefined || round.hpEnd === undefined ? undefined : round.hpStart - round.hpEnd;
}

/** The same in words. */
export function lossText(round: RoundReading): string | undefined {
  const lost = healthLost(round);
  return lost === undefined ? undefined : lost < 0 ? `${-lost} health gained` : `${lost || 'No'} health lost`;
}

export const knockedOut = (round: RoundReading) => round.hpEnd !== undefined && round.hpEnd <= 0;

/** The level first seen in this round, if it is higher than the last one seen. Rounds that hide the level are skipped. */
export function leveledTo(rounds: RoundReading[], index: number): number | undefined {
  const level = rounds[index].levelEnd;
  const before = rounds.slice(0, index).findLast((r) => r.levelEnd !== undefined)?.levelEnd ?? rounds[index].levelStart;
  return level !== undefined && before !== undefined && level > before ? level : undefined;
}

export interface Standing {
  /** 0 is you; 1 and up are the opponents, the same number for the same player all game. */
  seat: number;
  /** Health once the round is over. */
  hp?: number;
  level?: number;
  /** Health gained or lost (below zero) in this round. Unknown for players who cannot be told apart. */
  change?: number;
  /** You could have fought this player in this round. */
  mayFace?: true;
}

/**
 * Everyone after a round, healthiest first, then the knocked out, last one out
 * first: how far below zero someone ended does not decide their place. Only you when the other players were not read.
 */
export function standings({ rounds, lobby = [] }: Timeline, index: number): Standing[] {
  const round = rounds[index];
  const lost = healthLost(round);
  const you: Standing = { seat: 0, hp: round.hpEnd, level: round.levelEnd, change: lost === undefined ? undefined : -lost };
  const others = lobby.map((player, i): Standing => {
    const { hp, level, mayFace } = player.rounds[index];
    const before = player.twin ? undefined : player.rounds[index - 1]?.hp;
    return { seat: i + 1, hp, level, change: hp === undefined || before === undefined ? undefined : hp - before, ...(mayFace ? { mayFace } : {}) };
  });
  const outSince = ({ seat }: Standing) => (seat ? lobby[seat - 1].rounds.findIndex((r) => (r.hp ?? 1) <= 0) : rounds.findIndex(knockedOut));
  /** Going out in the same round, whoever went into it with more health is ahead. */
  const lastHealth = ({ seat }: Standing, out: number) => Math.min(100, (seat ? lobby[seat - 1].rounds : rounds.map((r) => ({ hp: r.hpEnd })))[out - 1]?.hp ?? 0) / 101;
  // Every living player has at least 1, so a fraction of a point sorts the others below them.
  const rank = (p: Standing) => {
    if (p.hp === undefined) return -1;
    if (p.hp > 0) return p.hp;
    const out = outSince(p);
    return (out + lastHealth(p, out)) / rounds.length;
  };
  return [you, ...others].sort((a, b) => rank(b) - rank(a));
}

const OPPONENTS = 7;

/** Your place if the game were decided by health now. Unknown unless everyone's health is. Players level with you do not count as ahead. Once you are out it is your finish that counts, which health does not tell. */
export function placeByHealth(timeline: Timeline, index: number): number | undefined {
  const { hpEnd } = timeline.rounds[index];
  const others = (timeline.lobby ?? []).flatMap((p) => p.rounds[index].hp ?? []);
  if (hpEnd === undefined || hpEnd <= 0 || others.length < OPPONENTS) return undefined;
  return 1 + others.filter((hp) => hp > hpEnd).length;
}

/** Health below zero with a real minus sign. */
export const signed = (value: number) => (value < 0 ? `−${-value}` : String(value));

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
