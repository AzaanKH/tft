import { describe, expect, it } from 'vitest';
import type { NamedUnit, ReadUnit, ReadUnits, RoundReading } from '../src/capture/api';
import { lookOf, nameUnits, settle, typical } from './names';
import { PICTURE } from './reader/units';

type Colour = [number, number, number];
const picture = (head: Colour, body: Colour, lean = 0) => {
  const rgb = new Uint8Array(PICTURE * PICTURE * 3);
  for (let y = 0; y < PICTURE; y += 1) {
    for (let x = 0; x < PICTURE; x += 1) rgb.set(x >= 7 + lean && x < 17 + lean && y > 3 && y < 21 ? (y < 10 ? head : body) : [30, 150, 80], (y * PICTURE + x) * 3);
  }
  return Buffer.from(rgb).toString('base64');
};
const red = (lean?: number) => picture([250, 220, 190], [210, 20, 30], lean);
const blue = (lean?: number) => picture([20, 20, 30], [60, 60, 240], lean);
const gold = (lean?: number) => picture([240, 240, 250], [250, 210, 20], lean);

const rounds: RoundReading[] = ['2-1', '2-2', '2-3', '2-5'].map((stage, i) => ({ stage, start: i * 40, end: i * 40 + 40, board: { hexes: [], at: i * 40 + 30 } }));
const unit = (rgb: string, from: number, ...at: [number, number][]): ReadUnit => ({ from, rounds: at, pictures: [{ at: from, x: 0, y: 0, rgb }] });
const answer = (name: string, round: string, hex: number, rgb: string, recording = 'a'): NamedUnit => ({ name, recording, round, hex, pictures: [rgb] });
const names = async (read: Partial<ReadUnits>, named: NamedUnit[], recording = 'a', until?: number) => nameUnits(recording, { units: [], bought: [], ...read }, rounds, named, { until });

describe('nameUnits', () => {
  it('uses your name for a unit, and gives it to one that looks the same, in any game', async () => {
    const units = [unit(red(), 10, [0, 3], [1, 3]), unit(blue(), 10, [0, 21]), unit(red(1), 90, [2, 5])];
    const named = [answer('Annie', '2-2', 3, red())];
    expect((await names({ units }, named)).map((u) => [u.name, u.by])).toEqual([['Annie', 'you'], [undefined, undefined], ['Annie', 'looks']]);
    expect((await names({ units }, named, 'b')).map((u) => [u.name, u.by])).toEqual([['Annie', 'looks'], [undefined, undefined], ['Annie', 'looks']]);
  });

  it('leaves out a unit that two champions look alike to', async () => {
    const [u] = await names({ units: [unit(red(), 10, [0, 3])] }, [answer('Annie', '2-1', 4, red(1), 'b'), answer('Vi', '2-1', 5, red(-1), 'b')]);
    expect(u.name).toBeUndefined();
    expect(u.offered).toEqual(expect.arrayContaining(['Annie', 'Vi']));
  });

  it('does not put a champion on one board twice, but suggests it', async () => {
    const units = [unit(red(), 10, [0, 3]), unit(red(1), 10, [0, 21])];
    const [mine, twin] = await names({ units }, [answer('Annie', '2-1', 3, red())]);
    expect([mine.name, twin.name]).toEqual(['Annie', undefined]);
    expect(twin.offered).toEqual(['Annie']);
  });

  it('leaves it to you when one unit has two of your answers, as after a new reading that takes two for one', async () => {
    const [u] = await names({ units: [unit(red(), 10, [0, 3], [2, 9])] }, [answer('Sett', '2-1', 3, red()), answer('Jinx', '2-3', 9, red())]);
    expect(u.name).toBeUndefined();
    expect(u.offered).toEqual(['Sett', 'Jinx']);
  });

  it('does not call a second Sett by the name of someone who looks nearly like Sett', async () => {
    const units = [unit(red(), 10, [0, 3]), unit(red(), 10, [0, 21])];
    const [, twin] = await names({ units }, [answer('Sett', '2-1', 3, red()), answer('Lux', '2-1', 5, red(1), 'b')]);
    expect(twin.name).toBeUndefined();
    expect(twin.offered).toEqual(expect.arrayContaining(['Lux', 'Sett']));
  });

  it('does not come back with a name you said is wrong, there or on units that look like that one', async () => {
    const units = [unit(red(), 10, [0, 3]), unit(red(1), 90, [2, 5])];
    const named = [answer('Annie', '2-1', 9, red(2), 'b'), { ...answer('Annie', '2-1', 3, red()), not: true as const }];
    const [no, other] = await names({ units }, named);
    expect([no.name, no.offered]).toEqual([undefined, []]);
    expect(other.name).toBeUndefined();
    // Where the likeness to the real one is greater, the name stays.
    expect((await names({ units: [unit(red(2), 10, [0, 3])] }, named, 'c'))[0].name).toBe('Annie');
  });

  it('knows nothing from after the moment you hid', async () => {
    const early = unit(red(), 10, [0, 3], [2, 3]);
    early.pictures.push({ at: 100, x: 0, y: 0, rgb: gold() });
    const units = [early, unit(blue(), 80, [2, 21])];
    const bought: ReadUnits['bought'] = [[5, 'Olaf'], [12, 'Jinx']];
    const named = [answer('Zoe', '2-3', 21, blue())];
    // Until second 11: one round, one unit, one card.
    expect(await names({ units, bought }, named, 'a', 30)).toEqual([{ offered: ['Jinx', 'Olaf'], rounds: [['2-1', 3]], from: 10 }]);
    expect(typical(early, 30).at).toBe(10);
    // An answer you gave about this very unit in a later round still is about this unit.
    expect((await names({ units }, [answer('Annie', '2-3', 3, red())], 'a', 30))[0].name).toBe('Annie');
  });

  it('suggests what it looks like, then what you bought before it showed up, last one first', async () => {
    const units = [unit(red(), 10, [0, 3]), unit(blue(), 50, [2, 9])];
    const bought: ReadUnits['bought'] = [[5, 'Olaf'], [40, 'Zoe'], [45, '?yke'], [49, 'Olaf'], [200, 'Jinx']];
    expect((await names({ units, bought }, []))[1].offered).toEqual(['Olaf', 'Zoe']);
    // Something in between the two: not enough for a name, enough for a suggestion.
    const like = Buffer.from(blue(), 'base64');
    for (let i = 0; i < like.length; i += 1) if (Math.floor(i / 72) > 9 && Math.floor(i / 72) < 21) like[i] = i % 3 === 0 ? 235 : 160;
    const offered = (await names({ units, bought }, [answer('Gwen', '2-1', 0, like.toString('base64'), 'b')]))[1];
    expect([offered.name, offered.offered]).toEqual([undefined, ['Gwen', 'Olaf', 'Zoe']]);
  });
});

describe('with the game’s lists of who fought', () => {
  const boards = rounds.map((r) => ({ ...r, board: { ...r.board!, hexes: [3, 21] } }));
  const seen = (rgb: string, ...at: [number, number][]): ReadUnit => ({
    from: at[0][0] * 40 + 5, rounds: at, held: at.map(() => ({ stars: 1, items: [] })), apart: at.map(() => 0), pictures: at.map(([round]) => ({ at: round * 40 + 30, x: 0, y: 0, rgb })),
  });
  const fought = (...lists: string[][]) => lists.map((units, i) => ({ at: i * 40 + 38, units: units.map((name): [string, number] => [name, 1]) }));
  const go = (units: ReadUnit[], lists: string[][], named: NamedUnit[] = [], more = {}) => nameUnits('a', { units, bought: [], fought: fought(...lists) }, boards, named, more);
  const pair = [seen(red(), [0, 3], [1, 3]), seen(blue(), [0, 21], [1, 21])];

  it('needs no answer where the lists leave one champion', async () => {
    const units = [seen(red(), [0, 3], [1, 3]), seen(blue(), [0, 21]), seen(gold(), [1, 21])];
    expect((await go(units, [['Annie', 'Vi'], ['Annie', 'Jinx']])).map((u) => [u.name, u.by])).toEqual([['Annie', 'list'], ['Vi', 'list'], ['Jinx', 'list']]);
  });

  it('asks only for those that are left, and one answer settles the other', async () => {
    const lists = [['Annie', 'Vi'], ['Annie', 'Vi']];
    expect((await go(pair, lists)).map((u) => [u.name, u.only, u.offered])).toEqual([[undefined, true, ['Annie', 'Vi']], [undefined, true, ['Annie', 'Vi']]]);
    expect((await go(pair, lists, [answer('Vi', '2-1', 3, red())])).map((u) => [u.name, u.by])).toEqual([['Vi', 'you'], ['Annie', 'list']]);
    // What it looks like in another game does as well.
    expect((await go(pair, lists, [answer('Vi', '2-1', 3, red(1), 'b'), answer('Annie', '2-1', 3, blue(1), 'b')])).map((u) => u.name)).toEqual(['Vi', 'Annie']);
  });

  it('believes you more than a list, and then says nothing about the rest of that board', async () => {
    const [mine, other] = await go(pair, [['Annie', 'Vi'], ['Annie', 'Vi']], [answer('Zoe', '2-1', 3, red())]);
    expect([mine.name, mine.by, other.name]).toEqual(['Zoe', 'you', undefined]);
  });

  it('takes one unit apart that was two, and gives each its own name', async () => {
    const mixed = [seen(red(), [0, 3], [1, 3]), seen(blue(), [0, 21], [1, 21])];
    mixed[0].apart = [0, 0.9];
    const found = await go(mixed, [['Annie', 'Vi'], ['Jinx', 'Vi']]);
    expect(found.map((u) => [u.name, u.rounds])).toEqual([['Annie', [['2-1', 3]]], ['Jinx', [['2-2', 3]]], ['Vi', [['2-1', 21], ['2-2', 21]]]]);
  });

  it('does not ask about a unit the game shows with a picture of nobody', async () => {
    const units = [seen(red(), [0, 3], [1, 3]), seen(blue(), [0, 21]), seen(gold(), [1, 21])];
    expect((await go(units, [['#1', 'Vi'], ['#1', 'Jinx']])).map((u) => [u.name, u.unlisted])).toEqual([[undefined, true], ['Vi', undefined], ['Jinx', undefined]]);
  });

  it('uses no list from after the moment you hid, and not the last board', async () => {
    const units = [seen(red(), [0, 3], [1, 3]), seen(blue(), [0, 21]), seen(gold(), [1, 21])];
    const lists = [['Annie', 'Vi'], ['Annie', 'Jinx']];
    const final = [{ name: 'Annie', stars: 1, items: [] }, { name: 'Jinx', stars: 1, items: [] }];
    expect((await go(units, lists, [], { until: 39, final })).map((u) => [u.name, u.offered])).toEqual([[undefined, ['Annie', 'Vi']], [undefined, ['Annie', 'Vi']]]);
    expect((await go(units, lists, [], { until: 31, final }))[0].offered).toEqual([]);
  });

  it('keeps what a game settles by itself for the others', async () => {
    const units = [seen(red(), [0, 3], [1, 3]), seen(blue(), [0, 21]), seen(gold(), [1, 21])];
    expect((await settle({ units, bought: [], fought: fought(['Annie', 'Vi'], ['Annie', 'Jinx']) }, boards)).settled).toEqual([['Annie', '2-1', 3, 2], ['Vi', '2-1', 21, 1], ['Jinx', '2-2', 21, 1]]);
  });
});

it('learns nothing from pictures of somebody else', () => {
  const pictures = [blue(), red(), red(1), red(2)].map((rgb, at) => ({ at, x: 0, y: 0, rgb }));
  expect(lookOf({ from: 1, rounds: [], pictures })).toEqual([red(), red(1), red(2)]);
});

it('shows a unit standing still if it ever did', () => {
  const pictures = [{ at: 1, x: 0, y: 0, rgb: gold() }, { at: 2, x: 0, y: 0, rgb: gold(1) }, { at: 3, x: 0, y: 0, rgb: gold(4), steady: true as const }];
  expect(typical({ from: 1, rounds: [], pictures }).at).toBe(3);
  expect(typical({ from: 1, rounds: [], pictures: pictures.map(({ steady: _, ...p }) => p) }).at).toBe(2);
});
