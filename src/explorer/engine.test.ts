import { describe, expect, it } from 'vitest';
import type { ExplorerData } from './data';
import {
  boardsOf, buildRows, compare, detectableGap, itemRows, lobbies, pairsRight, select,
  signalsFor, signalTable, summarize, traitBreakpoints, traitRows, unitRows,
} from './engine';

// Units: 0 Jinx (4), 1 Vi (2), 2 Rakan (7). Items: 0 Rageblade, 1 Infinity Edge, 2 Last Whisper.
const data: ExplorerData = {
  patch: '19.2', generatedAt: 0, imageBase: '',
  tiers: ['iron', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'challenger'],
  units: [{ id: 'jinx', name: 'Jinx', cost: 4 }, { id: 'vi', name: 'Vi', cost: 2 }, { id: 'rakan', name: 'Rakan', cost: 7 }],
  items: [{ id: 'rb', name: 'Rageblade', kind: 'other' }, { id: 'ie', name: 'Infinity Edge', kind: 'other' }, { id: 'lw', name: 'Last Whisper', kind: 'other' }],
  traits: [{ id: 'sniper', name: 'Sniper' }],
  matches: [[9, 0], [6, 0]],
  boards: [
    [0, 1, 9, [[0, 2, [0, 1, 2]], [2, 1, []]], [[0, 4, 2]]],
    [0, 2, 9, [[0, 2, [1, 0, 2]]], [[0, 2, 1]]],
    [0, 3, 8, [[0, 1, [0]], [1, 3, []]], [[0, 2, 1]]],
    [0, 4, 8, [[1, 2, []]], []],
    [0, 5, 8, [[1, 2, [1]]], []],
    [0, 6, 7, [[1, 1, []]], []],
    [0, 7, 7, [], []],
    [0, 8, 7, [[0, 1, []]], []],
    [1, 1, 9, [[0, 3, [0]]], [[0, 3, 1]]],
  ],
};
const boards = boardsOf(data);

describe('explorer engine', () => {
  it('filters by unit star level, held item, exclusion, and scope', () => {
    expect(select(boards, [{ kind: 'unit', id: 0, minStar: 2 }]).map((b) => b.id)).toEqual([0, 1, 8]);
    expect(select(boards, [{ kind: 'unit', id: 0, minStar: 1, items: [2] }]).map((b) => b.id)).toEqual([0, 1]);
    expect(select(boards, [{ kind: 'unit', id: 0, minStar: 1, exclude: true }]).map((b) => b.id)).toEqual([3, 4, 5, 6]);
    expect(select(boards, [{ kind: 'trait', id: 0, minTier: 2 }]).map((b) => b.id)).toEqual([0]);
    expect(select(boards, [{ kind: 'item', id: 1 }]).map((b) => b.id)).toEqual([0, 1, 4]);
    expect(select(boards, [], { minTier: 7, minLevel: 9, maxLevel: 99 }).map((b) => b.id)).toEqual([0, 1]);
  });

  it('summarizes placements with a 95% interval', () => {
    const s = summarize(boards.slice(0, 8));
    expect(s.n).toBe(8);
    expect(s.avg).toBe(4.5);
    expect(s.top4).toBe(0.5);
    expect(s.win).toBe(0.125);
    // Sample SD of 1..8 is sqrt(6); 1.96 * sqrt(6/8)
    expect(s.ci).toBeCloseTo(1.96 * Math.sqrt(6 / 8), 6);
    expect(summarize([]).n).toBe(0);
    expect(summarize(boards.slice(0, 1)).ci).toBe(Infinity);
  });

  it('counts a unit once per board and compares rows to the selection', () => {
    const lobby = boards.slice(0, 8);
    const jinx = unitRows(lobby).find((r) => r.key === '0')!;
    expect(jinx.n).toBe(4);
    expect(jinx.avg).toBe((1 + 2 + 3 + 8) / 4);
    expect(jinx.share).toBe(0.5);
    expect(jinx.delta).toBeCloseTo(3.5 - 4.5);
  });

  it('gives item shares among the unit holders and groups full builds regardless of order', () => {
    const lobby = boards.slice(0, 8);
    const onJinx = itemRows(lobby, 0);
    expect(onJinx.find((r) => r.key === '0')!.share).toBe(3 / 4);
    expect(onJinx.find((r) => r.key === '2')!.avg).toBe(1.5);
    const builds = buildRows(lobby, 0);
    expect(builds).toHaveLength(1);
    expect(builds[0].key).toBe('0,1,2');
    expect(builds[0].n).toBe(2);
    expect(itemRows(lobby).find((r) => r.key === '1')!.n).toBe(3);
    // Only fully built Jinx: boards 0 and 1, so Rageblade is on both and the baseline drops the unbuilt copies.
    const full = itemRows(lobby, 0, true);
    expect(full.find((r) => r.key === '0')).toMatchObject({ n: 2, share: 1, delta: 0 });
    expect(full.map((r) => r.key).sort()).toEqual(['0', '1', '2']);
  });

  it('labels traits by tier and finds breakpoints', () => {
    expect(traitRows(boards).map((r) => r.key).sort()).toEqual(['0:1', '0:2']);
    expect(traitBreakpoints(boards).get('0:1')).toBe(2);
    expect(traitBreakpoints(boards).get('0:2')).toBe(4);
  });

  it('calls a comparison unclear when the gap is inside the noise', () => {
    const a = { n: 100, avg: 4.4, ci: 0.45, top4: 0.5, win: 0.1, level: 8.5 };
    expect(compare(a, { ...a, avg: 4.2 }).verdict).toBe('unclear');
    expect(compare(a, { ...a, avg: 3.6, level: 9.1 })).toMatchObject({ verdict: 'b', levelGap: expect.closeTo(0.6) });
    expect(compare(a, { ...a, avg: 5.2 }).verdict).toBe('a');
    expect(detectableGap(100)).toBeCloseTo(0.64, 2);
  });

  it('scores a ranking by pairs in the right order', () => {
    const [lobby] = lobbies(boards);
    expect(lobby.map((b) => b.placement)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const ids = lobby.map((b) => b.id);
    expect(pairsRight(ids, lobby)).toEqual({ right: 28, total: 28 });
    expect(pairsRight([...ids].reverse(), lobby)).toEqual({ right: 0, total: 28 });
    expect(pairsRight([ids[1], ids[0], ...ids.slice(2)], lobby).right).toBe(27);
  });

  it('builds signal evidence from how all boards finished', () => {
    const signals = signalsFor(data);
    const table = signalTable(signals, boards);
    expect(table.get('level')!.get(9)).toEqual({ n: 3, avg: (1 + 2 + 1) / 3 });
    expect(table.get('unlock')!.get(1)).toEqual({ n: 1, avg: 1 });
    expect(signals.find((s) => s.id === 'three')!.value(boards[8])).toBe(1);
  });
});
