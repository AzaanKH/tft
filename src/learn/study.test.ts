import { describe, expect, it } from 'vitest';
import { boardsOf } from '../explorer/engine';
import { fixture } from './fixture';
import {
  buildKey, coreStudy, duelDeck, indexBoards, itemDeck, levelSamples, teammateDeck,
} from './study';

const data = fixture();
const boards = boardsOf(data);
const study = indexBoards(boards);

describe('practice questions', () => {
  it('samples only complete lobbies with a shared level and separated placements', () => {
    const pairs = duelDeck(boards);
    expect(pairs).toHaveLength(40);
    for (const [a, b] of pairs) {
      expect(a.match).toBe(b.match);
      expect(a.level).toBe(b.level);
      expect(Math.abs(a.placement - b.placement)).toBeGreaterThanOrEqual(2);
    }
    expect(duelDeck(boards.slice(0, 7))).toEqual([]);
  });

  it('counts duplicate units only once and scores a teammate against the actual pair', () => {
    const [a, b] = boards;
    const repeated = { ...a, units: [...a.units, ...a.units] };
    const sample = coreStudy(indexBoards([repeated, b]), [0, 1]);
    expect(sample.summary.n).toBe(2);
    expect(sample.teammates[0].n).toBe(2);
    const q = teammateDeck(data, study).find(t => t.core.includes(0) && t.core.includes(1))!;
    expect(q.n).toBe(320);
    expect(q.winner).toEqual({ unit: 2, n: 240 });
    expect(q.choices).toHaveLength(3);
  });

  it('chooses a unique, observed three-item set independent of item order, rejecting ties', () => {
    const [q] = itemDeck(data, study);
    expect(q.n).toBe(320);
    expect(q.choices).toHaveLength(6);
    expect(q.target.key).toBe(buildKey([2, 1, 0]));
    expect(q.target.n).toBe(200);
    const tied = indexBoards(boards.filter(b => b.placement > 2));
    expect(itemDeck(data, tied)).toEqual([]);
  });

  it('keeps the overall unit and level cohorts distinct and rejects sparse data', () => {
    const q = levelSamples(study, 2).find(q => q.level === 9)!;
    expect(q.overall.n).toBe(160);
    expect(q.withUnit.top4).toBe(1);
    expect(q.withUnit.n).toBe(160);
    const small = indexBoards(boards.slice(0, 8));

    expect(teammateDeck(data, small)).toEqual([]);
    expect(itemDeck(data, small)).toEqual([]);
  });
});
