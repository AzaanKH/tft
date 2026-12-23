import { describe, expect, it } from 'vitest';
import type { ExplorerData, ExportBoard } from '../explorer/data';
import { boardsOf } from '../explorer/engine';
import { fixture } from './fixture';
import { guideFor, guides, guideStats } from './guides';
import { combine, components, type Part } from './itemLessons';
import { lines } from './journey';
import { comps } from './rosters';

/** 40 games of two Qiyana boards. The better one has three 3★ units, and half the time the only Qiyana in its game. */
function ranked(): ExplorerData {
  const boards = Array.from({ length: 40 }, (_, game): ExportBoard[] => [
    [game, 2, 8, [[0, 3, []], [1, 3, []], [2, 3, []]], []],
    [game % 2 ? game : game + 100, 6, 7, [[0, 3, []], [1, 2, []], [2, 3, []]], []],
  ]).flat();
  return {
    ...fixture(), patch: '19.2', boards, matches: [],
    units: ['Qiyana', 'Evelynn', 'Gragas'].map((name, i) => ({ name, cost: 2, id: `u${i}` })),
  };
}

describe('line guides', () => {
  it('climbs one level at a time and rolls on a level it reaches', () => {
    const round = (s: string) => Number(s.replace('-', ''));
    for (const g of guides) {
      g.levels.slice(1).forEach(([level, stage], i) => {
        expect(level).toBe(g.levels[i][0] + 1);
        expect(round(stage)).toBeGreaterThan(round(g.levels[i][1]));
      });
      expect(g.levels.slice(0, -1).some(([level]) => level === g.roll.level)).toBe(true);
    }
  });

  it('lists only items you can craft, and agrees with the practice run it links to', () => {
    const parts = Object.keys(components) as Part[];
    const craftable = new Set(parts.flatMap(a => parts.map(b => combine(a, b))));
    for (const g of guides) {
      for (const [name, items] of g.core) expect(items.filter(i => !craftable.has(i)), name).toEqual([]);
      if (!g.practice) continue;
      expect(guideFor(g.practice)).toBe(g);
      expect(g.core[0][0]).toBe(comps[g.practice].duo[0]);
      expect(g.core.map(([name]) => name)).toContain(comps[g.practice].duo[1]);
      expect(g.roll.level).toBe(lines[g.practice].cost ? lines[g.practice].cost === 3 ? 7 : 6 : 8);
    }
    expect(guideFor('ahri')).toBeUndefined();
  });

  it('groups finishes by level, 3★ units and rivals, and hides what has too few boards', () => {
    const data = ranked();
    const stats = guideStats(data, boardsOf(data), guides[0])!;
    expect(stats).toMatchObject({ n: 80, avg: 4 });
    expect(stats.rows).toEqual([
      { name: 'Level reached', marks: [{ label: 'Level 7', avg: 6, n: 40 }, { label: 'Level 8', avg: 2, n: 40 }] },
      { name: '3★ core units', marks: [{ label: 'Two', avg: 6, n: 40 }, { label: 'All three', avg: 2, n: 40 }] },
      { name: 'Same line in the lobby', marks: [{ label: 'Shared', avg: 4, n: 40 }, { label: 'Alone', avg: 4, n: 40 }] },
    ]);
    expect(guideStats(data, boardsOf(data).slice(0, 20), guides[0])).toBeUndefined();
    // The guides describe 19.2, so another patch's games never sit under them.
    expect(guideStats({ ...data, patch: '19.3' }, boardsOf(data), guides[0])).toBeUndefined();
  });
});
