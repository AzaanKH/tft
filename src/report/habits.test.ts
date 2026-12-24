import { describe, expect, it } from 'vitest';
import type { RoundReading, Timeline } from '../capture/api';
import { costLess, costMore, fightsOf, isHabit, lossByStage, oftenWaited, reached, regular, sharedRounds, type StageLoss } from './habits';

const round = (stage: string, start: number, more: Partial<RoundReading> = {}): RoundReading => ({ stage, start, end: start + 10, ...more });
const lobbyOf = (...hp: (number | undefined)[][]) => Array.from({ length: 7 }, (_, seat) => ({ rounds: hp.map((all) => ({ hp: all[seat % all.length], level: 6 })) }));

describe('habits', () => {
  it('says what each fight was like, without carousels and the first stage', () => {
    const rounds = [
      round('1-4', 0, { hpEnd: 100 }), round('2-1', 10, { hpStart: 100, hpEnd: 94, levelEnd: 4, board: { hexes: [1], at: 18 }, bench: { items: ['X_Component_Bow', 'X_Item_Whole'] } }),
      round('2-4', 20), round('2-5', 30, { board: { hexes: [1], at: 38 } }), round('2-6', 40),
    ];
    const gold: Timeline['gold'] = [[11, 30], [15, 12], [19, 17], [36, null]];
    expect(fightsOf({ rounds, gold, hp: [], lobby: lobbyOf([90], [90], [90], [90], [90]) })).toEqual([
      // What was left after spending, not what the round started or ended with.
      { stage: '2-1', at: 18, lost: 6, gold: 12, level: 4, lobbyLevel: 6, components: 1 },
      { stage: '2-5', at: 38, lobbyLevel: 6 },
      { stage: '2-6', at: 40, lobbyLevel: 6 },
    ]);
  });

  it('compares a stage with the others who were still in', () => {
    const rounds = [round('2-7', 0, { hpEnd: 80 }), round('3-1', 10, { hpEnd: 60 }), round('3-2', 20, { hpEnd: -4 })];
    // One was out already. Another goes out with 10 left, and can lose no more than that.
    const lobby = lobbyOf([0, 10, 50, 50, 50, 50, 50], [0, -5, 40, 40, 40, 40, 40], [-3, -5, 40, 40, 40, 40, 40]);
    expect(lossByStage([{ id: 'a', timeline: { rounds, gold: [], hp: [], lobby } }])).toEqual([{ stage: '3', games: [{ id: 'a', you: 80, others: 10 }] }]);
    const unread = lobbyOf([50], [50], [undefined, 40]);
    expect(lossByStage([{ id: 'a', timeline: { rounds, gold: [], hp: [], lobby: unread } }, { id: 'b', timeline: { rounds, gold: [], hp: [] } }])).toEqual([]);
  });

  it('calls something regular only when most of at least three games show it', () => {
    expect([[2, 2], [3, 3], [3, 5], [3, 6], [2, 3]].map(([n, of]) => isHabit(n, of))).toEqual([false, true, true, false, false]);
    const stage = (name: string, ...by: number[]): StageLoss => ({ stage: name, games: by.map((d, i) => ({ id: String(i), you: 20 + d, others: 20 })) });
    const stages = [stage('2', 2, 4, 3, 1), stage('3', 30, 30, 0, -9), stage('4', 6, 7, 8, -20), stage('5', -5, -9, -8, 4)];
    expect(stages.map(costMore)).toEqual([0, 2, 3, 0]);
    expect(regular(stages, costMore)?.stage).toBe('4');
    expect(regular(stages, costLess)?.stage).toBe('5');
    expect(regular(stages.slice(0, 2), costMore)).toBeUndefined();
  });

  it('counts how often an item sat out, once per fight', () => {
    const game = (...benches: string[][]) => ({ id: 'x', timeline: { gold: [], hp: [], rounds: benches.map((items, i) => round(`3-${i + 1}`, i * 10, { bench: { items } })) } });
    const [bow, vest] = ['X_Component_Bow', 'X_Component_Vest'];
    expect(oftenWaited([game([bow, bow], [bow, bow], [bow]), game([vest], [vest], []), game([bow], [], [bow]), game([vest], [vest], [vest])]))
      .toEqual([{ id: vest, games: 2, fights: 5 }, { id: bow, games: 1, fights: 3 }]);
  });

  it('knows when a level was reached, but not when the video starts after it', () => {
    const at = (...levels: (number | undefined)[]) => reached({ gold: [], hp: [], rounds: levels.map((levelEnd, i) => round(`4-${i + 1}`, i, { levelEnd })) }, 8);
    expect([at(7, undefined, 8), at(7, 9), at(8, 8), at(7)]).toEqual(['4-3', '4-2', undefined, undefined]);
    expect(reached({ gold: [], hp: [], rounds: [round('4-2', 0, { levelStart: 7, levelEnd: 8 })] }, 8)).toBe('4-2');
  });

  it('puts all rounds on one line', () => {
    const at = (stage: string) => ({ stage, at: 0 });
    expect(sharedRounds([[at('2-5'), at('3-1')], [at('2-1'), at('2-5'), at('4-1')]])).toEqual(['2-1', '2-5', '3-1', '4-1']);
  });
});
