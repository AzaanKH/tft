import { describe, expect, it } from 'vitest';
import { guides } from './guides';
import { fighters, rowOf } from './hexes';
import { buildable, canBuild, carryOver, destinations, openers, rank } from './openings';

describe('openers', () => {
  it('has legal boards, and every line is reachable', () => {
    const boards = [...openers.map(o => [o.id, o.board] as const), ...Object.entries(destinations).map(([id, d]) => [id, d.board] as const)];
    for (const [id, board] of boards) {
      expect(new Set(board.map(p => p.hex)).size, id).toBe(board.length);
      expect(new Set(board.map(p => p.name)).size, id).toBe(board.length);
      expect(board.every(p => p.hex >= 0 && rowOf(p.hex) < 4 && (p.items?.length ?? 0) <= 3), id).toBe(true);
    }
    for (const { board } of openers) expect(fighters(board).length).toBeLessThanOrEqual(5);
    const reached = new Set(openers.flatMap(o => o.into));
    expect(Object.keys(destinations).filter(id => !reached.has(id as never))).toEqual([]);
    for (const { guide } of Object.values(destinations) as { guide?: string }[])
      if (guide && guide !== 'ahri') expect(guides.some(g => g.practice === guide), guide).toBe(true);
  });
  it('knows what two components make, and that some items need two of one', () => {
    expect(canBuild("Guinsoo's Rageblade", { Bow: 1, Rod: 1 })).toBe(true);
    expect(canBuild("Rabadon's Deathcap", { Rod: 1 })).toBe(false);
    expect(canBuild("Rabadon's Deathcap", { Rod: 2 })).toBe(true);
    expect(canBuild('Beach Pop Emblem', { Rod: 2 })).toBe(false);
  });
  it('spends each component once, and names what else they could make', () => {
    const slayers = openers.find(o => o.id === 'slayers')!.board;
    const { together, instead } = buildable(slayers, { Sword: 1, Glove: 1, Bow: 1 });
    expect(together).toEqual([{ item: 'Infinity Edge', holder: 'Kayn' }]);
    expect(instead).toEqual([{ item: 'Last Whisper', holder: 'Kayn' }]);
    // With a second pair of gloves both work.
    expect(buildable(slayers, { Sword: 1, Glove: 2, Bow: 1 })).toEqual({ together: [...together, ...instead], instead: [] });
  });
  it('puts the opener you have most of first, and the guide’s order breaks ties', () => {
    expect(rank([], {})[0].opener).toBe(openers[0]);
    expect(rank(['Nasus', 'Kennen', "K'Sante"], {})[0].opener.id).toBe('jax');
    // Items matter, but units matter more.
    expect(rank(['Gnar', 'Olaf', 'Taric'], { Tear: 2, Rod: 2 })[0].opener.id).toBe('trickshot');
  });
  it('separates units that stay from items that move', () => {
    const trickshot = openers.find(o => o.id === 'trickshot')!;
    expect(carryOver(trickshot, 'vayne').keep).toEqual(['Taric', 'Olaf', 'Gnar']);
    expect(carryOver(trickshot, 'zeri')).toEqual({ keep: [], moves: [
      { item: 'Infinity Edge', from: 'Gnar', to: 'Zeri' }, { item: 'Last Whisper', from: 'Samira', to: 'Zeri' },
    ] });
  });
});
