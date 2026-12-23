import { describe, expect, it } from 'vitest';
import type { ExplorerData, ExportBoard } from '../explorer/data';
import { boardsOf } from '../explorer/engine';
import { canStar, gameBoard, give, habits, improvements, itemLabel, lastTwo, lineBoard, rankedBoard, recruit } from './matchup';
import { destinations, type Path } from './openings';
import { fighters } from './hexes';
import { comps } from './rosters';
import { itemCount, percent, record, score, unitFeatures, type Fighter, type StrengthModel } from './strength';

const row = (match: number, place: number, stars: number, items: number[] = []): ExportBoard =>
  [match, place, 8, [[0, stars, items], ...[1, 2, 3, 4, 5, 6].map((u): [number, number, number[]] => [u, 1, []])], []];
const data: ExplorerData = {
  patch: 'test', generatedAt: 0, imageBase: '', tiers: [], traits: [], matches: [],
  units: ['Kayle', 'DA_Akali_TrueDamage19', 'DA_AkaliKDA19', 'x', 'y', 'z', 'w'].map((id, i) => ({ id, name: id.startsWith('DA_Akali') ? 'Akali' : id, cost: i ? 1 : 4 })),
  items: ["Thief's Gloves", 'Sword', 'B.F. Sword', 'Rare'].map(name => ({ id: name, name, kind: 'other' })),
  boards: Array.from({ length: 40 }, (_, m) => [row(m, 1, 2, [0, 1, 1]), row(m, 2, m < 30 ? 2 : 1, [1, 2]), row(m, 8, 3, [3])]).flat(),
};
const kayle = (...items: string[]): Fighter => ({ unit: 'Kayle', cost: 4, stars: 2, items });

describe('habits', () => {
  const usual = habits(data);
  it('starts a unit at the stars it usually has on top-four boards', () => expect(recruit(data, usual, 'Kayle').stars).toBe(2));
  it('ignores the two items Thief’s Gloves rolled, components and rare items', () => {
    expect(usual.items.get('Kayle')!.get('Sword')).toBe(40);
    expect(usual.known.sort()).toEqual(['Sword', "Thief's Gloves"]);
  });
  it('knows which star levels are too rare to judge', () => {
    expect(canStar(usual, 4, 2)).toBe(true);
    expect(canStar(usual, 4, 3)).toBe(false);
  });
});

describe('boards to start from', () => {
  it('uses the K/DA Akali on K/DA lines', () => expect(lineBoard(data, habits(data), 'kda15').map(f => f.unit)).toContain('DA_AkaliKDA19'));
  it('uses the guide’s later lineup where its board is still a small one', () => {
    const units = [...comps.ashe.front, ...comps.ashe.back].map(name => ({ id: name, name, cost: 2 }));
    const board = lineBoard({ ...data, units }, habits(data), 'ashe');
    expect(board).toHaveLength(8);
    expect(board.find(f => f.unit === 'Ashe')!.items).toHaveLength(3);
  });
  it('only plays Akali on K/DA lines', () => {
    const with_ = (Object.keys(destinations) as Path[]).filter(id => fighters(destinations[id].board).some(p => p.name === 'Akali'));
    expect(with_.every(id => id.startsWith('kda'))).toBe(true);
  });
  it('loads 1st and 2nd from the same game', () => {
    const [a, b] = lastTwo(boardsOf(data), () => .7)!;
    expect(a.match).toBe(b.match);
    expect([a.placement, b.placement]).toEqual([2, 1]);
    expect(lastTwo([])).toBeUndefined();
  });
});

describe('what would have helped', () => {
  const lobby: ExplorerData = {
    ...data,
    items: [...data.items, { id: 'BT', name: 'Bloodthirster', kind: 'other' }],
    boards: Array.from({ length: 40 }, (_, m): ExportBoard => [m, 1, 8, [[0, 2, [4]], [3, 3, []], [4, 2, []], [5, 2, []]], []]),
  };
  const usual = habits(lobby);
  const model: StrengthModel = {
    patch: 'test', games: 1, boards: 8, traits: [], scale: 1, typical: [0, 0, 0, 0], close: .7, checks: [],
    weights: { '+u:x:1': .5, '+u:x:2': .5, '+u:y:1': .2, '+u:y:2': 9, 'u:z': 1, '+u:Kayle:2': 9, '+i:Bloodthirster': .3 },
  };
  it('reads a recorded board and skips champions this patch lacks', () => {
    expect(gameBoard(lobby, [{ id: 'Kayle', star: 2, items: ['BT', 'gone'] }, { id: 'gone', star: 1, items: [] }]))
      .toEqual([{ unit: 'Kayle', cost: 4, stars: 2, items: ['Bloodthirster'] }]);
  });
  it('names one star, one item and one unit, the biggest first', () => {
    const board: Fighter[] = [{ unit: 'x', cost: 1, stars: 1, items: [] }, { ...kayle(), stars: 2 }];
    const found = improvements(lobby, usual, model, board);
    expect(found.map(c => c.kind).sort()).toEqual(['item', 'star', 'unit']);
    expect(found.map(c => c.score)).toEqual(found.map(c => c.score).sort((a, b) => b - a));
    expect(found.every(c => c.score === score(c.board, model))).toBe(true);
    expect(found.find(c => c.kind === 'star')!.text).toBe('x 2★');
    expect(found.find(c => c.kind === 'unit')!.text).toBe('Add z 2★');
  });
  it('swaps when the board already fills its level, and hands the items over', () => {
    const board: Fighter[] = [{ unit: 'x', cost: 1, stars: 2, items: ['Bloodthirster'] }, { ...kayle(), stars: 2 }];
    const swap = improvements(lobby, usual, model, board, 2).find(c => c.kind === 'unit')!;
    expect(swap.text).toBe('z 2★ for Kayle');
    expect(swap.board).toHaveLength(2);
    const alone = improvements(lobby, usual, { ...model, weights: { 'u:z': 9 } }, board.slice(0, 1), 1).find(c => c.kind === 'unit')!;
    expect(alone.board).toEqual([{ unit: 'z', cost: 1, stars: 2, items: ['Bloodthirster'] }]);
  });
  it('only asks for a 3★ where that is the usual sight, and never for a 3★ four-cost', () => {
    const star = (unit: string, cost: number) => improvements(lobby, usual, model, [{ unit, cost, stars: 2, items: [] }]).find(c => c.kind === 'star')?.text;
    expect(star('x', 1)).toBe('x 3★');
    expect(star('y', 1)).toBeUndefined();
    expect(star('Kayle', 4)).toBeUndefined();
  });
});

describe('Thief’s Gloves on a loaded board', () => {
  it('drops the two items they rolled, so taking them off leaves nothing behind', () => {
    const holder = gameBoard(data, [{ id: 'Kayle', star: 2, items: ['Sword', "Thief's Gloves", 'Rare'] }]);
    expect(holder[0].items).toEqual(["Thief's Gloves"]);
    expect(rankedBoard(data, boardsOf(data)[0]).find(f => f.unit === 'Kayle')!.items).toEqual(["Thief's Gloves"]);
  });
});

describe('numbers on screen', () => {
  it('never call a board or a record certain', () => {
    expect([percent(.999), percent(.001), percent(.764)]).toEqual([99, 1, 76]);
    expect([record(.9949), record(.9951), record(.99996), record(1), record(.7386)]).toEqual([99, 99.5, 99.9, 100, 74]);
  });
});

describe('items', () => {
  it('stops at three', () => expect(give(kayle('a', 'b', 'c'), 'd').items).toEqual(['a', 'b', 'c']));
  it('lets Thief’s Gloves take every slot, and swaps them out for a new item', () => {
    const held = give(kayle('a', 'b'), "Thief's Gloves");
    expect(held.items).toEqual(["Thief's Gloves"]);
    expect(itemCount(held)).toBe(3);
    expect(give(held, 'Sword').items).toEqual(['Sword']);
    expect(unitFeatures(held)).toEqual(unitFeatures(kayle("Thief's Gloves", 'a', 'b')));
  });
  it('names the emblems that came through as file names', () => expect(itemLabel('DA_Manager19_Emblem')).toBe('Manager Emblem'));
});
