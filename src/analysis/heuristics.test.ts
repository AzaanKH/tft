import { describe, expect, it } from 'vitest';
import { reviewRound } from './heuristics';

describe('reviewRound', () => {
  it('flags a high-gold Stage 4 loss with an unupgraded board', () => {
    const findings = reviewRound({
      stage: '4-1',
      healthAtStart: 61,
      healthAtEnd: 48,
      goldAtStart: 52,
      level: 7,
      oneStarUnits: 3,
      completedItemsBenched: 0,
      fightWon: false,
      survivorsAgainst: 5,
    });

    expect(findings[0]).toMatchObject({ code: 'GREED_WINDOW', severity: 'critical' });
    expect(findings[0].evidence).toContain('13 HP lost');
  });

  it('does not call every low-damage loss a mistake', () => {
    const findings = reviewRound({
      stage: '2-5',
      healthAtStart: 96,
      healthAtEnd: 92,
      goldAtStart: 30,
      level: 5,
      oneStarUnits: 2,
      completedItemsBenched: 0,
      fightWon: false,
      survivorsAgainst: 1,
    });

    expect(findings).toContainEqual(expect.objectContaining({ code: 'GOOD_ECON_LOSS', severity: 'positive' }));
  });
});
