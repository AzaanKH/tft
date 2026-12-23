import { describe, expect, it } from 'vitest';
import { fixture } from './fixture';
import {
  blocked, choices, playTurn, poolFor, setHolding, stage, startRun, usesSample,
  type Plan, type Run,
} from './journey';
import { lesson, spot } from './lessons';
import { rankedOverlap, rivalSummary, scarcity, scoutHint } from './scouting';
import { samplePace } from './tempo';

const take = (s: Run, id: Plan['id']) => playTurn(s, choices(s).find(p => p.id === id)!);

describe('scouting practice', () => {
  it('tracks seven independent seats without mutating earlier turns or overbooking a bag', () => {
    const first = startRun('draven');
    const held = setHolding(setHolding(first, 0, 'star', 5), 6, 'star', 4);
    const both = setHolding(held, 0, 'guard', 3);
    expect(rivalSummary(both)).toEqual(['Rival 1 · Draven ×5, Braum ×3', 'Rival 7 · Draven ×4']);
    expect(poolFor(both, 'star')).toMatchObject({ size: 18, owned: 4, players: 2, held: 9, remaining: 5, need: 5, short: 0 });
    expect(scoutHint(both)).toContain('every remaining Draven');
    expect(poolFor(held, 'guard').held).toBe(0);
    expect(usesSample(first)).toBe(false);
    expect(usesSample(held)).toBe(true);
    expect(setHolding(both, 7, 'star', 2)).toBe(both);
    expect(setHolding(both, -1, 'star', 2)).toBe(both);
    expect(setHolding(both, 1, 'guard', NaN)).toBe(both);
    const capped = setHolding(both, 1, 'star', 100);
    expect(poolFor(capped, 'star')).toMatchObject({ held: 14, remaining: 0, short: 5 });
    expect(poolFor(setHolding(capped, 1, 'star', -1), 'star')).toEqual(poolFor(both, 'star'));
  });

  it('reuses the same samples for a 3-5 decision with different rivals and restores the baseline on sale', () => {
    const s = take(take(startRun('ashe'), 'light').after, 'light').after;
    const contested = setHolding(setHolding(s, 0, 'star', 5), 0, 'guard', 3);
    const split = setHolding(setHolding(contested, 0, 'star', 2), 1, 'star', 3);
    const open = samplePace(s)!;
    const forecast = samplePace(contested)!;
    expect(forecast.hits).toBeLessThan(open.hits);
    expect(forecast.completions.star).toBeLessThan(open.completions.star);
    expect(forecast.completions.guard).toBeLessThan(open.completions.guard);
    expect(forecast.now!.deepHits).toBeLessThan(open.now!.deepHits);
    expect(samplePace(split)).toEqual(forecast);
    expect(samplePace({ ...contested, rivals: [] })).toEqual(open);
    expect(take(split, 'deep').hits).toEqual(take(contested, 'deep').hits);
    expect(take(contested, 'light').after.rivals).toEqual(contested.rivals);
  });

  it('stops paying for a blocked carry while preserving the tank search and a path back after a sale', () => {
    const s = startRun('draven');
    s.copies.star = 7;
    const split = setHolding(setHolding(s, 0, 'star', 7), 1, 'star', 3);
    expect(blocked(split)).toEqual(['star']);
    expect(spot(split)[1]).toContain('Draven needs 2 with 1 left');
    expect(scarcity(split)).toContain('roll for Braum');
    const projected = samplePace(split)!;
    expect(projected.completions.star).toBe(0);
    expect(projected.completions.guard).toBeGreaterThan(0);
    expect(projected.hits).toBe(0);
    const closed = setHolding(setHolding(split, 0, 'guard', 6), 1, 'guard', 4);
    expect(choices(closed).map(p => p.title)).toEqual(['Wait for copies']);
    const waiting = take(closed, 'hold');
    expect(waiting.rolls).toBe(0);
    expect(waiting.hits).toEqual([]);
    expect(lesson(waiting)).toContain('Extra rolls can’t finish');
    const sold = setHolding(waiting.after, 1, 'star', 2);
    expect(blocked(sold)).toEqual(['guard']);
    expect(choices(sold).some(p => p.id === 'all')).toBe(true);
  });

  it('applies rival counts to later four-cost shops, including loot', () => {
    const s = setHolding(setHolding(startRun('kayle'), 0, 'wall', 10), 1, 'carry', 8);
    let next = s;
    for (const plan of ['hold', 'hold', 'level'] as const) next = take(next, plan).after;
    expect([stage(next), next.level, next.copies.wall]).toEqual(['4-5', 8, 0]);
    expect(poolFor(next, 'wall').remaining).toBe(0);
    // Two Kayles left cannot make a 2★ either, so no roll is offered. Saving for the slot still is.
    expect(blocked(next)).toEqual(['carry', 'wall']);
    expect(choices(next).every(p => !p.cap)).toBe(true);
    expect(choices(next)[0].title).toBe('Save for level 9');
    const sold = setHolding(next, 1, 'carry', 2);
    expect(choices(sold).some(p => p.id === 'deep')).toBe(true);
    expect(take(sold, 'deep').hits.every(h => h.unit === 'carry')).toBe(true);
  });

  it('counts distinct final boards in complete patch lobbies that fielded the unit', () => {
    const data = fixture();
    expect(rankedOverlap(data, 'Anchor')).toBeUndefined();
    data.patch = '19.2';
    data.boards = data.boards.slice(0, 31);
    data.boards.forEach(([game, place, , units]) => {
      if (game === 0 || (game === 1 && place !== 1)) units.shift();
      if (game === 1 && place === 1) units.push([0, 1, []]);
    });
    expect(rankedOverlap(data, 'Anchor')).toEqual({ games: 3, played: 2, shared: 1 });
    expect(rankedOverlap(data, 'Unknown')).toBeUndefined();
  });
});
