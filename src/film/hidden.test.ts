import { describe, expect, it } from 'vitest';
import type { Timeline } from '../capture/api';
import { cutAt, decisionAt, findRound, laterRounds, openingFor } from './hidden';

const timeline: Timeline = {
  rounds: [
    { stage: '4-2', start: 100, end: 160, goldStart: 86, goldEnd: 115, hpStart: 35, hpEnd: 20, levelStart: 7, levelEnd: 7 },
    { stage: '4-3', start: 160, end: 230, goldStart: 125, goldEnd: 30, hpStart: 20, hpEnd: 12, levelStart: 7, levelEnd: 8, board: { hexes: [3, 21], at: 190 } },
    { stage: '4-5', start: 260, end: 330, goldStart: 5, goldEnd: 14, hpStart: 3, hpEnd: 3, levelStart: 9, levelEnd: 9 },
  ],
  gold: [[100, null], [110, 86], [160, 125], [162, 60], [260, null], [300, 5]],
  hp: [[100, 35], [150, 20], [220, 12], [260, null], [325, 3]],
  lobby: [{ rounds: [{ hp: 50, level: 7 }, { hp: 40, level: 8 }, { hp: 30, level: 8 }] }],
};

describe('hiding what happens next', () => {
  it('keeps the start of the asked round and nothing after it', () => {
    const { second, visible, seen } = cutAt(timeline, 1);
    expect(second).toBe(161);
    expect(visible.rounds).toEqual([timeline.rounds[0], { stage: '4-3', start: 160, end: 161, goldStart: 125, hpStart: 20, levelStart: 7 }]);
    expect(seen.rounds).toEqual([timeline.rounds[0]]);
    expect([visible.lobby![0].rounds, visible.gold.at(-1), visible.hp.at(-1)]).toEqual([[{ hp: 50, level: 7 }], [160, 125], [150, 20]]);
  });
  it('keeps the shops so far, without what was bought later', () => {
    const cards = ['Annie', 'Olaf', 'Zoe', 'Jax', 'Gnar'];
    const shops = [{ at: 150, cards, bought: [[0, 155], [1, 170]] as [number, number][] }, { at: 175, cards, bought: [] }];
    expect(cutAt({ ...timeline, shops }, 1).visible.shops).toEqual([{ at: 150, cards, bought: [[0, 155]] }]);
  });
  it('takes no start value that was first read after the round had begun', () => {
    // Gold, level and health came back on screen after the fight of 4-5.
    expect(cutAt(timeline, 2).visible.rounds[2]).toEqual({ stage: '4-5', start: 260, end: 261, goldStart: undefined, hpStart: 12, levelStart: undefined });
  });
  it('says a level only as it was read by the cut', () => {
    // Gold is readable at the cut, but level 8 was first seen later. The round before ended at 7.
    const late: Timeline = { ...timeline, rounds: timeline.rounds.map((r, i) => (i === 1 ? { ...r, levelStart: 8 } : r)) };
    const levelAt = (level?: Timeline['level']) => cutAt({ ...late, level }, 1).visible.rounds[1].levelStart;
    expect([levelAt(), levelAt([[100, 7], [155, null], [165, 8]]), levelAt([[100, 7], [160, 8]])]).toEqual([undefined, undefined, 8]);
    expect(cutAt({ ...late, level: [[100, 7], [165, 8]] }, 1).visible.level).toEqual([[100, 7]]);
  });
  it('stops at once when gold is spent within the first second', () => {
    const { second, visible } = cutAt({ ...timeline, gold: [[160, 125], [161, 121]] }, 1);
    expect([second, visible.rounds[1].goldStart]).toEqual([160, 125]);
  });
  it('stays before an XP purchase even when the first level was obscured and the bank never changes', () => {
    const late: Timeline = {
      ...timeline, level: [[100, null], [111, 7], [113, 8]],
      shops: [{ at: 110, cards: ['Jinx'], bought: [] }],
    };
    expect(decisionAt(late, 0)).toBe(112);
  });
  it('lists later rounds without saying which ones the game had', () => {
    expect(laterRounds('4-5').slice(0, 3)).toEqual(['4-6', '4-7', '5-1']);
    expect(laterRounds('1-3').slice(0, 2)).toEqual(['1-4', '2-1']);
    expect([laterRounds('2-1').at(-1), laterRounds('7-3').at(-1)]).toEqual(['7-7', '8-7']);
    expect(['4-3', '4-4', '6-1'].map((stage) => findRound(timeline.rounds, stage))).toEqual([1, 2, 2]);
  });
  it('marks what the player wrote as their own reasoning', () => {
    expect(openingFor('4-3')).toBe("Let's go over round 4-3. ");
    expect(openingFor('4-3', ' Roll to 50. ')).toBe("Let's go over round 4-3. My own reasoning, written before I revealed it: “Roll to 50.” ");
  });
});
