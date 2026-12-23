import { describe, expect, it } from 'vitest';
import {
  chances, goalChance, interest, planFor, play, pressure, rollsAbove, scenarios, shopOdds, startTrial, targetsFor,
} from './rolling';

const base = scenarios[0].situation;

describe('roll planning', () => {
  it('subtracts rival copies separately for each target and jointly for their cost tier', () => {
    const [a, b, c] = targetsFor({ ...base, heldByPair: [6, 1, 8] });
    expect(a.chance).toBeCloseTo(0.43 * 10 / (252 - 11), 10);
    expect(b.chance).toBeCloseTo(0.43 * 15 / (252 - 11), 10);
    expect(c.chance).toBe(0);
    const empty = planFor({ ...base, pairs: Array(8).fill(5), heldByPair: Array(8).fill(7) }, 5);
    expect(empty.attainable).toBe(false);
    expect(empty.success).toBe(0);
    expect(empty.targets.every(t => t.chance === 0)).toBe(true);
  });

  it('uses five slots per shop and removes the owned copies from the shared tier', () => {
    Object.values(shopOdds).forEach(row => expect(row.reduce((a, b) => a + b)).toBe(100));
    const targets = targetsFor(base);
    expect(targets[0].chance).toBeCloseTo(0.43 * 16 / (252 - 4), 10);
    expect(targets[1].chance).toBe(targets[0].chance);
    expect(targets[2].chance).toBeCloseTo(0.10 * 8 / 128, 10);
    const p = 0.43 * 32 / 248 + 0.1 * 8 / 128;
    expect(chances(targets, 7).any).toBeCloseTo(1 - (1 - p) ** 35, 10);
    expect(chances(targets, 0)).toEqual({ any: 0, two: 0 });
  });

  it('only counts distinct pairs and stops paying once the goal is met', () => {
    const s = { ...base, goal: 2 as const };
    const plan = planFor(s, 7);
    expect(plan.success).toBeCloseTo(0.48322897);
    expect(plan.averageRolls).toBeCloseTo(5.77979, 4);
    expect(plan.upgrades).toBeCloseTo(plan.any + plan.two);
    const first = play(s, plan, startTrial, 1, () => 0);
    expect(first.hits).toHaveLength(1);
    const second = play(s, plan, first, 6, () => 0.03);
    expect(second.hits.map(h => h.id)).toEqual([0, 1]);
    expect(second.rolls).toBe(2);
    expect(play(s, plan, second, 99)).toEqual(second);
    expect(play(s, plan, startTrial, 99, () => 0.99)).toEqual({ hits: [], rolls: 7 });
  });

  it('reserves the most expensive reachable upgrades and respects every interest floor', () => {
    const s = { ...base, goal: 2 as const };
    expect(planFor(s, 80)).toMatchObject({ cap: 20, floor: 1, reserve: 7 });
    expect(planFor({ ...s, gold: 8 }, 4)).toMatchObject({ cap: 0, floor: 8 });
    for (const { situation } of scenarios) {
      const { reserve } = planFor(situation, 4);
      for (const floor of [0, 10, 20, 30, 40, 50]) {
        const n = rollsAbove(situation.gold, reserve, floor);
        if (!n) continue;
        const plan = planFor(situation, n);
        expect(interest(plan.floor)).toBe(floor / 10);
        expect(plan.floor - 2).toBeLessThan(floor);
      }
    }
    expect(interest(81)).toBe(5);
  });

  it('changes with level, number of targets, dilution and contention, but never with HP', () => {
    const chance = goalChance(base, 5);
    expect(goalChance({ ...base, wide: true }, 5)).toBeLessThan(chance);
    expect(goalChance({ ...base, contested: 3 }, 5)).toBeLessThan(chance);
    expect(goalChance({ ...base, pairs: [3] }, 5)).toBeLessThan(chance);
    expect(goalChance({ ...base, pairs: [4], level: 8 }, 5)).toBeGreaterThan(goalChance({ ...base, pairs: [4] }, 5));
    expect(goalChance({ ...base, hp: 1 }, 5)).toBe(chance);
    expect(pressure({ ...base, hp: 1 })).toContain('One more loss');
    expect(pressure({ ...base, damage: 0 })).toContain('No HP lost');
    expect(planFor({ ...base, pairs: [] }, 4)).toMatchObject({ attainable: false, cap: 0 });
    expect(planFor({ ...base, pairs: [5], level: 6 }, 4)).toMatchObject({ attainable: false, cap: 0 });
  });

  it('matches the analytic probability, mean rolls and upgrades across seeded trials', () => {
    let seed = 42;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const goal of [1, 2] as const) {
      const s = { ...base, goal };
      const plan = planFor(s, 7);
      let success = 0, rolls = 0, upgrades = 0;
      const runs = 30000;
      for (let i = 0; i < runs; i++) {
        const r = play(s, plan, startTrial, 7, random);
        success += Number(r.hits.length === goal);
        upgrades += r.hits.length;
        rolls += r.rolls;
      }
      expect(Math.abs(success / runs - plan.success)).toBeLessThan(0.01);
      expect(Math.abs(upgrades / runs - plan.upgrades)).toBeLessThan(0.02);
      expect(Math.abs(rolls / runs - plan.averageRolls)).toBeLessThan(0.04);
    }
  });
});
