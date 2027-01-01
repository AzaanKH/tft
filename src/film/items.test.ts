import { expect, it } from 'vitest';
import type { ReadUnits, Timeline } from '../capture/api';
import { itemLedger } from './items';

const round = (stage: string, i: number, items: string[] | undefined, hp: [number, number]) => ({
  stage, start: i * 60, end: i * 60 + 60, hpStart: hp[0], hpEnd: hp[1],
  ...(items ? { board: { at: i * 60 + 30, hexes: [3] }, bench: { items } } : {}),
});
const game = (rounds: Timeline['rounds'], gold: Timeline['gold'] = []): Timeline => ({ rounds, gold, hp: [] });
/** One unit on hex 3 with these items in each round. */
const worn = (...held: (string[] | undefined)[]): ReadUnits => ({ bought: [], units: [{ from: 0, pictures: [],
  rounds: held.flatMap((h, i) => (h ? [[i, 3] as [number, number]] : [])), held: held.flatMap((h) => (h ? [{ items: h }] : [])) }] });
const read = (t: Timeline, u?: ReadUnits) => itemLedger(t, u, (id) => id, () => 'Gragas');

it('finds an item left loose through a fight, and the slam a round later', () => {
  const t = game([round('4-1', 0, ['Tear Of The Goddess', 'Chain Vest'], [37, 25]), round('4-2', 1, [], [25, 25])]);
  const { decisions, waited, fights } = read(t, worn(['Gargoyle Stoneplate'], ['Gargoyle Stoneplate', "Protector's Vow"]));
  expect([waited, fights]).toEqual([1, 2]);
  expect(decisions).toMatchObject([
    { kind: 'slam', items: ['Gargoyle Stoneplate'], holders: ['Gragas'] },
    { kind: 'hold', index: 0, until: 0, could: ["Protector's Vow"], lost: 12, at: 30.4, made: [{ item: "Protector's Vow", since: 0, index: 1 }] },
    { kind: 'slam', index: 1, items: ["Protector's Vow"], could: [] },
  ]);
});

it('follows a hold through a round nobody could read, and starts another once those components are gone', () => {
  const t = game([
    round('2-1', 0, ['B.F. Sword', "Giant's Belt"], [100, 95]), round('2-2', 1, undefined, [95, 90]),
    round('2-3', 2, ['B.F. Sword', "Giant's Belt", 'B.F. Sword'], [90, 80]), round('2-5', 3, ['Recurve Bow', 'Recurve Bow'], [80, 80]),
  ]);
  expect(read(t).decisions).toMatchObject([
    { index: 0, until: 2, fights: 2, lost: 15, items: ['B.F. Sword', "Giant's Belt", 'B.F. Sword'], could: ["Sterak's Gage", 'Deathblade'] },
    { index: 3, until: 3, could: ['Red Buff'] },
  ]);
});

it('lets a component on a unit take one from the bench, but not one from another unit', () => {
  const units = worn(['Sparring Gloves']);
  units.units.push({ from: 0, pictures: [], rounds: [[0, 9]], held: [{ items: ['Chain Vest'] }] });
  expect(read(game([round('3-5', 0, ['Negatron Cloak'], [48, 37])]), units).decisions[0].could).toEqual(['Quicksilver', 'Gargoyle Stoneplate']);
  expect(read(game([round('3-5', 0, [], [48, 37])]), units).decisions).toEqual([]);
});

it('does not take lent items, or items that come back into sight, for new ones', () => {
  const t = game(['2-1', '2-2', '2-3', '2-5'].map((s, i) => round(s, i, [], [100, 100])));
  const { decisions } = read(t, worn(["Thief's Gloves", 'Deathblade'], ["Thief's Gloves", 'Red Buff'], undefined, ["Thief's Gloves"]));
  expect(decisions.map((d) => d.items)).toEqual([["Thief's Gloves"]]);
});

it('does not take an item that sat on the bench apart when a unit gets it', () => {
  const t = game([round('4-1', 0, ["Protector's Vow"], [90, 80]), round('4-2', 1, ['B.F. Sword'], [80, 80]), round('4-3', 2, [], [80, 80])]);
  const { decisions } = read(t, worn(undefined, ["Protector's Vow"], ["Protector's Vow", 'Deathblade']));
  expect(decisions.filter((d) => d.kind === 'slam')).toMatchObject([{ index: 1, items: ["Protector's Vow"], could: [] }, { index: 2, items: ['Deathblade'] }]);
});

it('counts the gold of the last fight only when it was the last, and not the income after it', () => {
  const gold: Timeline['gold'] = [[2, 14], [20, 24], [50, 30]];
  expect(read(game([round('4-6', 0, [], [3, -6])], gold)).unspent).toEqual({ index: 0, gold: 24, at: 20 });
  expect(read(game([round('4-6', 0, [], [30, 20])], gold)).unspent).toBeUndefined();
});

it('counts the items of a champion that was copied once', () => {
  const units = worn(['Void Staff', 'Blue Buff']);
  units.units.push({ from: 0, pictures: [], rounds: [[0, 9]], held: [{ items: ['Void Staff', 'Blue Buff'] }] });
  expect(read(game([round('6-1', 0, [], [16, 16])]), units).decisions[0].items).toEqual(['Void Staff', 'Blue Buff']);
});

it('does not say an item sat out a fight it may have been put on in', () => {
  const t = game([round('4-2', 0, ['Jeweled Gauntlet'], [24, 24]), round('4-3', 1, [], [24, 24])]);
  const idle = (u?: ReadUnits) => read(t, u).decisions.filter((d) => d.kind === 'idle');
  expect(idle(worn([], ['Jeweled Gauntlet']))).toEqual([]);
  expect(idle(worn([], []))).toHaveLength(1);
});
