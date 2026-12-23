import { describe, expect, it } from 'vitest';
import type { ExportUnit } from '../explorer/data';
import { boardsOf } from '../explorer/engine';
import { hardDuels, pairContext, periodMap, trendDeck, unitLabel } from './challenges';
import { fixture } from './fixture';
import { afterDrop, combine, components, coverage, effectFor, evidence, spots, type Part } from './itemLessons';
import { indexBoards } from './study';

describe('matched-board practice', () => {
  it('distinguishes forms with separate teammate counts', () => {
    const data = fixture();
    data.units = ['DA_AkaliKDA19', 'DA_Akali_TrueDamage19'].map(id => ({ id, name: 'Akali', cost: 5 }));
    expect(unitLabel(data, 0)).toBe('Akali (K/DA)');
    expect(unitLabel(data, 1)).toBe('Akali (True Damage)');
  });

  it('picks a close finish only when size, level, full holders and value match', () => {
    const data = fixture();
    const lobby = boardsOf(data).slice(0, 8);
    const lineup = (): ExportUnit[] => [
      [0, 2, [0, 1, 2]], [1, 2, [3, 4, 5]], [2, 1, []], [3, 1, []],
      [4, 1, []], [2, 1, []], [1, 1, []],
    ];
    const a = lobby[0], b = lobby[2];
    a.units = lineup();
    b.units = lineup();
    b.units[3][2] = [1];
    expect(hardDuels(data, lobby)).toHaveLength(1);
    expect(hardDuels(data, lobby.slice(0, 7))).toEqual([]);
    b.units[3][2].push(2);
    expect(hardDuels(data, lobby)).toEqual([]);
    b.units = lineup();
    b.units[4][1] = 3;
    expect(hardDuels(data, lobby)).toEqual([]);
    b.units = lineup();
    b.units[0][2].pop();
    expect(hardDuels(data, lobby)).toEqual([]);
    b.units = lineup().slice(1);
    expect(hardDuels(data, lobby)).toEqual([]);
    b.units = lineup();
    b.level--;
    expect(hardDuels(data, lobby)).toEqual([]);
    b.level++;
    b.placement = 4;
    expect(hardDuels(data, lobby)).toEqual([]);
  });

  it('keeps tied games together and divides each tier on its own timeline', () => {
    const data = fixture();
    data.matches = [[0, 5], [0, 1], [1, 22], [1, 21], [0, 5], [0, 0], [2, 6], [2, 6]];
    const map = periodMap(data);
    expect(data.matches.map((_, i) => map.get(i))).toEqual([
      'late', 'early', 'late', 'early', 'late', undefined, undefined, undefined,
    ]);
  });

  it('compares shares even when raw counts suggest another answer, with a real later example', () => {
    const data = fixture();
    expect(trendDeck(data, indexBoards(boardsOf(data)))).toEqual([]);
    data.matches.forEach((m, i) => { m[1] = 1 + i; });
    const boards = boardsOf(data).filter((b, i) => b.match >= 20 || i < 80);
    boards.forEach((b, i) => {
      const early = i < 80;
      const pos = early ? i : i - 80;
      b.units = [[0, 1, [0]], [1, 2, []]];
      if (pos < (early ? 8 : 48)) {
        b.units.push([2, 1, []], [2, 1, []]);
        b.traits = [[0, 2, 1]];
      }
      if (pos < (early ? 60 : 120)) b.units.push([3, 1, []]);
      if (pos < (early ? 40 : 60)) b.units.push([4, 1, []]);
    });
    const study = indexBoards(boards);
    const q = trendDeck(data, study).find(q => q.core.includes(0) && q.core.includes(1))!;
    expect(q.winner).toMatchObject({ unit: 2, before: 8, n: 48 });
    expect(q.winner.change).toBeCloseTo(0.2);
    expect(q.clue).toEqual({ id: 0, before: 0.1, after: 0.3 });
    expect(q.choices).toHaveLength(3);
    const ctx = pairContext(study, q.core, q.winner.unit, q.later);
    expect(ctx.n).toBe(160);
    expect(ctx.example.match).toBeGreaterThanOrEqual(20);
    expect(ctx.example.units.some(([u]) => u === 2)).toBe(true);
    expect(ctx.traits).toEqual([[0, 48]]);
    expect(ctx.loadouts).toContain(0);
    expect(trendDeck(data, indexBoards(boards.slice(1)))).toEqual([]);
  });
});

describe('item decisions', () => {
  it('covers all component pairs and spends the contested component only once', () => {
    const parts = Object.keys(components) as Part[];
    const made = new Set<string>();
    for (const a of parts) for (const b of parts) {
      expect(combine(a, b)).toEqual(combine(b, a));
      made.add(combine(a, b));
    }
    expect(made.size).toBe(36);
    for (const [resistance, wound] of Object.values(spots)) {
      expect(['sunder', 'shred']).toContain(effectFor(combine(resistance.shared, resistance.spare)));
      expect(effectFor(combine(wound.shared, wound.spare))).toEqual('wound');
      for (const spot of [resistance, wound]) {
        const goal = combine(spot.shared, spot.need);
        expect(afterDrop(spot, spot.need)).toContainEqual({ item: goal, left: spot.spare });
        expect(afterDrop(spot, spot.miss).some(o => o.item === goal)).toBe(false);
        expect(afterDrop(spot, spot.miss)).toContainEqual({ item: combine(spot.shared, spot.spare), left: spot.miss });
      }
    }
    expect(afterDrop(spots.kayle[1], 'Glove')).toEqual([
      { item: 'Last Whisper', left: 'Bow' }, { item: 'Red Buff', left: 'Glove' },
    ]);
  });

  it('distinguishes carry coverage from team coverage and counts one instance per board', () => {
    const data = fixture();
    data.units[0].name = 'Ashe';
    data.units[1].name = 'Annie';
    ['Infinity Edge', 'Radiant Evenshroud', 'Last Whisper', 'Sunfire Cape', 'Radiant Infinity Edge', 'Other']
      .forEach((s, i) => { data.items[i].name = s; });
    const boards = boardsOf(data).slice(0, 6);
    boards[0].units = [[0, 2, [0, 0, 2]], [0, 1, [2]], [1, 2, [1, 3]]];
    boards[1].units = [[0, 2, [3, 4, 5]], [1, 2, [1]]];
    boards[2].units = [[0, 2, [3, 5, 5]], [1, 2, []]];
    boards[3].units = [[0, 2, [2]]];
    boards[4].units = [[0, 2, [5, 5, 5]], [1, 2, []]];
    data.items.push({ name: "Radiant Thief's Gloves", id: 'tg', kind: 'radiant' });
    boards[5].units = [[0, 2, [6, 0, 5]], [1, 2, []]];
    expect(coverage(data, boards[1]).sunder).toEqual(['Annie · Radiant Evenshroud']);
    const stats = evidence(data, boards, 'ashe');
    expect(stats.n).toBe(5);
    expect(stats.utility).toEqual({ sunder: 2, shred: 0, wound: 3 });
    expect(stats.teammateOnly.sunder).toBe(1);
    expect(stats.builds[0].items).toContainEqual([5, 3]);
    expect(stats.goals[0]).toEqual({ n: 4, without: 2, top4: 1, example: { placement: 3, items: [3, 5, 5] } });
  });
});
