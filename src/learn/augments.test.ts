import { describe, expect, it } from 'vitest';
import { effect, judged, place, pool, type Augment, type Gift } from './augments';
import { canHold, score, slotWorth, type Fighter, type StrengthModel } from './strength';

const model: StrengthModel = {
  patch: 'test', games: 1, boards: 8, scale: 1, typical: [.3, .5, .8, 1], close: .7, checks: [],
  traits: [{ name: 'Rock', steps: [2], units: ['Ana', 'Bo'], emblem: 'Rock Emblem' }],
  weights: { '+t:Rock:1': 2, '+i:Bloodthirster': .4, '+i:Guinsoo\'s Rageblade': .9, '+i:Deathblade': .1, '+i:Rock Emblem': .2, '+i:Zhonya\'s Paradox': .6, '+i:Death\'s Defiance': .3 },
};
const known = ['Bloodthirster', "Guinsoo's Rageblade", 'Deathblade', 'Rock Emblem', "Zhonya's Paradox", "Death's Defiance"];
const kinds = new Map([['Rock Emblem', 'emblem'], ["Zhonya's Paradox", 'artifact'], ["Death's Defiance", 'artifact']]);
const fighter = (unit: string, ...items: string[]): Fighter => ({ unit, cost: 2, stars: 2, items });
const board = [fighter('Ana'), fighter('Cleo', 'Deathblade', 'Deathblade', 'Bloodthirster'), fighter('Dee')];
const augment = (...gifts: Gift[]): Augment => ({ id: 'x', name: 'X', text: '', gifts });
const run = (...gifts: Gift[]) => effect(augment(...gifts), board, model, known, kinds);

describe('who can hold an item', () => {
  it('never gives an emblem to a unit that has the trait or the emblem', () => {
    expect(canHold(fighter('Ana'), 'Rock Emblem', model)).toBe(false);
    expect(canHold(fighter('Dee', 'Rock Emblem'), 'Rock Emblem', model)).toBe(false);
    expect(canHold(fighter('Dee'), 'Rock Emblem', model)).toBe(true);
    expect(canHold(fighter('Dee', 'Deathblade'), 'Deathblade', model)).toBe(true);
  });
  it('places it where the board gains most, and swaps the weakest item out of a full unit', () => {
    const emblem = place(board, 'Rock Emblem', model);
    expect(emblem.index).toBeGreaterThan(0);
    expect(emblem.score).toBeGreaterThan(score(board, model) + 2);
    const swapped = place([board[1]], "Guinsoo's Rageblade", model);
    expect(swapped.board[0].items).toEqual(['Deathblade', 'Bloodthirster', "Guinsoo's Rageblade"]);
    expect(place(board, 'Unknown', model)).toEqual({ board, score: score(board, model) });
  });
});

describe('what an augment does to a board', () => {
  it('draws from what the calculator has learned about', () => {
    expect(pool({ what: 'completed', from: 'B.F. Sword', count: 1 }, known, kinds).sort()).toEqual(['Bloodthirster', 'Deathblade']);
    expect(pool({ what: 'artifact', count: 1 }, known, kinds)).toEqual(["Zhonya's Paradox", "Death's Defiance"]);
    expect(pool({ what: 'item', name: 'Unknown', count: 1 }, known, kinds)).toEqual([]);
  });
  it('says nothing about an augment it can’t judge', () => {
    expect(judged(augment(), known, kinds)).toBe(false);
    expect(run({ what: 'item', name: 'Unknown', count: 1 })).toBeUndefined();
  });
  it('puts named gifts on the board', () => {
    const found = run({ what: 'item', name: 'Rock Emblem', count: 1 })!;
    expect(found.low).toBe(found.high);
    expect(found.board![found.placed[0].index!].items).toContain('Rock Emblem');
    expect(found.mid).toBe(score(found.board!, model));
  });
  it('gives a range for random gifts, the same one every time', () => {
    const found = run({ what: 'completed', count: 1 })!;
    expect(found.low).toBeLessThan(found.high);
    expect(found.board).toBeUndefined();
    expect(run({ what: 'completed', count: 1 })).toEqual(found);
  });
  it('takes the better one when you choose', () => {
    const chosen = run({ what: 'artifact', offers: 4, count: 1 })!;
    expect(chosen.low).toBe(chosen.high);
    expect(chosen.mid).toBeCloseTo(score(board, model) + .6);
  });
  it('fills a team slot with an ordinary unit', () => {
    const found = run({ what: 'slot', count: 1 })!;
    expect(found.mid).toBeCloseTo(score(board, model) + slotWorth(board, 1, model));
    expect(slotWorth(board, 1, model)).toBeCloseTo(.3);
    expect(found.board).toBeUndefined();
  });
});
