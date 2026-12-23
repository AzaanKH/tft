import { describe, expect, it } from 'vitest';
import type { ExplorerData } from '../src/explorer/data';
import { readAugments, readGifts } from './augments';

const names = ['Arcanist Emblem', "Thief's Gloves", 'Jeweled Gauntlet', 'Tear of the Goddess', 'Hand Of Justice', "Tactician's Crown", 'DA_Manager19_Emblem'];
const items = new Map(names.map(name => [name.toLowerCase(), name]));
const read = (text: string) => readGifts(text, items);

// Riot's own sentences from set 19.
describe('what an augment gives', () => {
  it('reads named items and skips components, champions and gold', () => {
    expect(read('Gain an Arcanist Emblem, a Tear Of The Goddess, a Swain, and a Karthus.')).toEqual([{ what: 'item', name: 'Arcanist Emblem', count: 1 }]);
    expect(read('Gain an Arcanist Emblem, a Jeweled Gauntlet, a Swain, and a Ziggs.').map(g => g.name)).toEqual(['Arcanist Emblem', 'Jeweled Gauntlet']);
  });
  it('keeps what comes later apart', () => {
    expect(read("Gain 2 Thief's Gloves. After 5 player combats, gain another.")).toEqual([
      { what: 'item', name: "Thief's Gloves", count: 2 }, { what: 'item', name: "Thief's Gloves", count: 1, later: true }]);
    expect(read('Gain 1 random completed item that builds from B.F. Sword now and another in 1 round.')).toEqual([
      { what: 'completed', from: 'B.F. Sword', count: 1 }, { what: 'completed', from: 'B.F. Sword', count: 1, later: true }]);
  });
  it('knows a choice from a random gift', () => {
    expect(read('Choose 1 of 4 Artifacts. Artifacts are more powerful items with a unique effect.')).toEqual([{ what: 'artifact', offers: 4, count: 1 }]);
    expect(read('Choose 1 of 5 Radiant Items. Gain a Magnetic Remover.')).toEqual([{ what: 'radiant', offers: 5, count: 1 }]);
    expect(read('Gain an Artifact Anvil. After you open it, gain a Component Anvil. After you open that, gain 6 gold.')).toEqual([{ what: 'artifact', offers: 4, count: 1 }]);
    expect(read('Gain 3 random Emblems and 2 gold.')).toEqual([{ what: 'emblem', count: 3 }]);
  });
  it('counts a Tactician’s item as a team slot', () => {
    expect(read('Gain +2 max team size, but you take double player damage when you lose a player combat.')).toEqual([{ what: 'slot', count: 2 }]);
    expect(read("Gain a Tactician's Crown and 2 gold. Every round for the rest of the game, gain 2 gold.")).toEqual([{ what: 'slot', count: 1 }]);
  });
  it('leaves out anything with a condition it can’t judge', () => {
    expect(read("Gain a Training Dummy with a Thief's Gloves. It always rolls Tank items.")).toEqual([]);
    expect(read('Gain 2 gold and flip a coin. If heads, gain a Radiant Lucky Item Chest. If tails, gain 2 Completed Item anvils.')).toEqual([]);
    expect(read('Gain a 3-cost non-Tank champion and an Emblem that matches their class.')).toEqual([]);
    expect(read("Gain a Jeweled Gauntlet. Champions holding Jeweled Gauntlet take up +1 team slot but gain 600 Health.")).toEqual([]);
    expect(read('Allies that start combat in the back row begin combat at 80% Health but gain 16% Damage Amp.')).toEqual([]);
  });
});

it('cleans Riot’s text, finds emblems saved by file name and sorts by name', () => {
  const data = { patch: '19.2', items: names.map(name => ({ id: name, name, kind: 'other' })) } as ExplorerData;
  const { augments, patch, version } = readAugments([
    { id: 'b', name: 'Zed', description: 'Gain a <b>Tactician’s Crown</b>.<br>Nice.' },
    { id: 'a', name: 'Boss', description: 'Gain a Manager Emblem.', image: { full: 'boss.png' } },
    { id: 'c', name: 'None' },
  ], data, '16.1.1');
  expect([patch, version]).toEqual(['19.2', '16.1.1']);
  expect(augments).toEqual([
    { id: 'a', name: 'Boss', text: 'Gain a Manager Emblem.', image: 'tft-augment/boss.png', gifts: [{ what: 'item', name: 'DA_Manager19_Emblem', count: 1 }] },
    { id: 'c', name: 'None', text: '', gifts: [] },
    { id: 'b', name: 'Zed', text: "Gain a Tactician's Crown. Nice.", gifts: [{ what: 'slot', count: 1 }] },
  ]);
});
