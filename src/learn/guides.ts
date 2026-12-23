import type { ExplorerData } from '../explorer/data';
import type { Board } from '../explorer/engine';
import type { Line } from './journey';

/** [champion, items in the order to build them] */
type Holder = [string, string[]];
export interface Guide {
  id: string;
  title: string;
  /** The units that decide the line. The first carries. Those with the first two count as playing it. */
  core: Holder[];
  others: string[];
  pace: string;
  when: string[];
  /** Level reached and the round to reach it. */
  levels: [number, string][];
  roll: { level: number; text: string };
  steps: [string, string][];
  note?: string;
  source: string;
  practice: Line;
}

const reroll: Guide['levels'] = [[3, '2-1'], [4, '2-3'], [5, '3-1'], [6, '3-2'], [7, '4-7'], [8, '5-7'], [9, '6-5']];
const fastEight: Guide['levels'] = [[4, '2-1'], [5, '2-5'], [6, '3-2'], [7, '4-1'], [8, '4-2'], [9, '5-5']];
const [stone, visage, crown] = ['Gargoyle Stoneplate', 'Spirit Visage', 'Crownguard'];

// Written from the patch 19.2b guides on TFT Academy and Mobalytics, read December 22, 2026. See docs/learning.md.
export const guides: Guide[] = [
  {
    id: 'qiyana', title: 'Qiyana and Evelynn', practice: 'qiyana', source: 'https://tftacademy.com/tierlist/comps/set-19-samira-qiyana',
    core: [
      ['Qiyana', ['Edge of Night', 'Hand Of Justice', 'Deathblade']],
      ['Evelynn', ["Rabadon's Deathcap", 'Hand Of Justice', 'Jeweled Gauntlet']],
      ['Gragas', [stone, visage, crown]],
    ],
    others: ['Ekko', 'Kennen', "K'Sante", 'Aurora', 'Graves'],
    pace: 'Slow roll at level 6 until Qiyana and Gragas are 3★, then find Evelynn at 7.',
    when: ['You found early copies of Qiyana and Gragas.', 'You have B.F. Swords for Qiyana.', 'You started with True Damage or got a reroll augment.'],
    levels: reroll, roll: { level: 6, text: 'Slow roll above 50 gold' },
    steps: [
      ['Stages 1 and 2', 'Field three different K/DA or Renegade champions to unlock Evelynn. Qiyana, Gragas and Lillia are the easy three. Play True Damage’s A-side if you can win, or the B-side if you can’t.'],
      ['Stage 3', 'Go 6 on 3-2. Roll for 2★ units if you’re losing fights. Otherwise save to 50 and spend only what’s above it.'],
      ['Stage 4', 'Cash out True Damage to finish your 3★ units. Once the 2-costs are done, go 7 and roll for Evelynn.'],
      ['Late game', 'Keep Qiyana near the edge of the front row with Evelynn behind on the same side. Add front row and Renegades. Akali is the best last unit.'],
    ],
  },
  {
    id: 'ashe', title: 'Ashe, Lulu and Annie', practice: 'ashe', source: 'https://tftacademy.com/tierlist/comps/set-19-ashe-lulu',
    core: [
      ['Ashe', ['Infinity Edge', 'Last Whisper', 'Deathblade']],
      ['Lulu', ['Spear of Shojin', "Archangel's Staff", 'Blue Buff']],
      ['Annie', [stone, crown, visage]],
    ],
    others: ['Ziggs', 'Taric', 'Syndra', 'Zac', 'Yorick'],
    pace: 'Slow roll at level 6 for three 3★ units, all of them 2-costs.',
    when: ['You opened with a 2★ Ziggs.', 'You have tank items for Annie.', 'You have Tears for Lulu’s mana items.'],
    levels: reroll, roll: { level: 6, text: 'Slow roll above 50 gold' },
    steps: [
      ['Stages 1 and 2', 'Put two items on a Beach Pop champion to unlock Ashe. An item on a 2★ Ziggs unlocks Kobuko, then ten casts from Hyperpop champions unlock Lulu. Build Annie’s and Lulu’s items first.'],
      ['Stage 3', 'Go 6 on 3-2. Roll for 2★ units if your board is weak. Otherwise slow roll above 50 gold.'],
      ['Stage 4', 'Finish Ashe, Lulu and Annie. Add Syndra to reach three Beach Pop. Take a 3★ Ziggs or Taric only if the copies come on their own.'],
      ['Late game', 'Level for more Juggernauts. Keep Ashe and Lulu on the Beach Pop hexes. Ashe wants crit and attack damage, not attack speed.'],
    ],
    note: 'Annie was nerfed in patch 19.2b. Games from before that can make this line look stronger than it is now.',
  },
  {
    id: 'jax', title: 'Jax, Nasus and Seraphine', practice: 'jax', source: 'https://tftacademy.com/tierlist/comps/set-19-jaxdd',
    core: [
      ['Jax', ['Spear of Shojin', "Titan's Resolve", 'Bloodthirster']],
      ['Nasus', [visage, "Warmog's Armor", crown]],
      ['Seraphine', ['Morellonomicon', 'Void Staff', 'Spear of Shojin']],
    ],
    others: ['Kennen', 'Lillia', "K'Sante", 'Leona', 'Vi'],
    pace: 'Slow roll at level 6, then build up to six Bodyguards.',
    when: ['You have good items for Jax.', 'You found the core units early without rolling.', 'You got a strong gold or reroll augment.'],
    levels: reroll, roll: { level: 6, text: 'Slow roll above 50 gold' },
    steps: [
      ['Stages 1 and 2', 'Roll four times before the stage 2 carousel to unlock Seraphine. Build Jax’s items first.'],
      ['Stage 3', 'Go 6 on 3-2. Roll for 2★ units to steady the board, then slow roll above 50 gold for Jax, Nasus and Seraphine.'],
      ['Stage 4', 'Seraphine gets stronger once four of your units are 3★. A 3★ Kennen or Lillia is enough. If neither comes, stop looking and level.'],
      ['Late game', 'Get six Bodyguards in first. Then add Vi to turn on EDM for Jax.'],
    ],
    note: 'Jax was nerfed in patch 19.2b. Games from before that can make this line look stronger than it is now.',
  },
  {
    id: 'draven', title: 'Draven, Kai’Sa and Braum', practice: 'draven', source: 'https://tftacademy.com/tierlist/comps/set-19-draven-kaisa',
    core: [
      ['Draven', ['Infinity Edge', 'Spear of Shojin', 'Deathblade']],
      ["Kai'Sa", ["Guinsoo's Rageblade", "Kraken's Fury", 'Last Whisper']],
      ['Braum', [stone, crown, visage]],
    ],
    others: ['Vayne', 'Illaoi', 'Olaf', 'Swain', 'Twisted Fate'],
    pace: 'Slow roll at level 7 for three 3★ units, all of them 3-costs.',
    when: ['You found an early Draven.', 'You started with Illbeats and can win stage 2.', 'You have attack damage components.'],
    levels: [[4, '2-1'], [5, '2-5'], [6, '3-2'], [7, '3-7'], [8, '5-5'], [9, '6-2']], roll: { level: 7, text: 'Slow roll above 50 gold' },
    steps: [
      ['Stage 2', 'Play for a win streak and build every item you can for Draven or Kai’Sa. Split Decibels between attack damage and health.'],
      ['Stage 3', 'Go 6 on 3-2. Finish one carry’s items and a tank’s before you start on the second carry.'],
      ['Stage 4', 'Aim for a 2★ Draven, Kai’Sa and tank by 4-1. Then save to 50 and slow roll above it at 7. Swain can be the main tank if someone else is taking Braum.'],
      ['Late game', 'Level for four Trickshot. Five different star levels across Rock and Trickshot champions unlock Vayne at 7. Twisted Fate brings anti-heal without an item.'],
    ],
  },
  {
    id: 'kayle', title: 'Kayle and Yorick', practice: 'kayle', source: 'https://tftacademy.com/tierlist/comps/set-19-jazz-pentakill',
    core: [
      ['Kayle', ['Jeweled Gauntlet', "Guinsoo's Rageblade", "Striker's Flail"]],
      ['Yorick', [stone, visage, "Warmog's Armor"]],
    ],
    others: ['Bard', 'Olaf', 'Swain', 'Galio', 'Locke', 'Mel', 'Smeech'],
    pace: 'Go 8 on 4-2, roll for a 2★ Kayle, then push to 9.',
    when: ['You’re winning early with ability power units.', 'You already have some of Kayle’s items.', 'You have plenty of gold or a gold augment.'],
    levels: fastEight, roll: { level: 8, text: 'Roll, then save for 9' },
    steps: [
      ['Stage 2', 'Win streak with any strong ability power board and build Kayle’s items right away.'],
      ['Stage 3', 'Go 6 on 3-2. Hold Jazz units on the bench, and any Pentakill or Swiftstriker champions. Four different ones on the board at level 7 unlock Kayle.'],
      ['Stage 4', 'Go 7 on 4-1 and 8 on 4-2. Roll for a 2★ Kayle and an upgraded front row. Items on Bard help you gain XP. Red Buff works on Kayle too if you can’t make Rageblade.'],
      ['Stage 5', 'Once the board is steady, save for 9 around 5-5. Nine different traits active at level 9 unlock Smeech, or you can add more Swiftstrikers.'],
    ],
  },
  {
    id: 'vayne', title: 'Vayne, Zac and Graves', practice: 'vayne', source: 'https://tftacademy.com/tierlist/comps/set-19-vayne-graves',
    core: [
      ['Vayne', ["Guinsoo's Rageblade", 'Last Whisper', "Kraken's Fury"]],
      ['Zac', [stone, visage, crown]],
      ['Graves', ["Sterak's Gage", 'Hand Of Justice', 'Deathblade']],
    ],
    others: ['Olaf', 'Yorick', 'Taric', 'Pyke', 'Gnar'],
    pace: 'Go 8 on 4-2, roll for a 2★ Vayne, then push to 9.',
    when: ['You opened with Gnar and Juggernauts.', 'Your items are a mix of attack damage and tank.', 'You’re winning stages 2 and 3.'],
    levels: fastEight, roll: { level: 8, text: 'Roll, then save for 9' },
    steps: [
      ['Stage 2', 'Win streak with Juggernauts. The items are flexible, so build any attack damage or tank item that makes sense.'],
      ['Stage 3', 'Go 6 on 3-2. Keep Juggernaut and Rock champions, which make Vayne and Zac easier to unlock. Win now, because the finished board has a lower ceiling than most.'],
      ['Stage 4', 'At 7, field five different star levels across Rock and Trickshot champions to unlock Vayne. Finishing a fight at 7 with 85 gold unlocks Pyke. Then roll at 8 for a 2★ Vayne and Zac.'],
      ['Stage 5', 'Push 9 once your item holders are upgraded. Twisted Fate makes three Trickshot with Vayne and Gnar. For four, add Draven too. Ranked boards that do usually bring Braum and leave out Graves and Taric. Spare attack damage items go on Pyke or Draven.'],
    ],
  },
];
export const guideFor = (line: Line) => guides.find(g => g.practice === line);

export interface Mark { label: string; avg: number; n: number }
export interface GuideStats { n: number; avg: number; rows: { name: string; marks: Mark[] }[] }
/** Too few boards say nothing about a line. */
const ENOUGH = 30;

/** How boards on this line finished, grouped by what the player had. Final boards only, so nothing here is a cause. */
export function guideStats(data: ExplorerData, boards: Board[], guide: Guide): GuideStats | undefined {
  if (data.patch !== '19.2') return;
  const ids = guide.core.map(([name]) => data.units.findIndex(u => u.name === name));
  if (ids.includes(-1)) return;
  const unit = (b: Board, id: number) => b.units.filter(([u]) => u === id).sort((x, y) => y[1] - x[1])[0];
  const fast = guide.roll.level === 8;
  // In a level 8 line the same champions also show up as spare bodies. Count boards where the carry has items.
  const group = boards.filter(b => unit(b, ids[0]) && unit(b, ids[1]) && (!fast || unit(b, ids[0])[2].length >= 2));
  if (group.length < ENOUGH) return;
  const average = (list: Board[]) => list.reduce((sum, b) => sum + b.placement, 0) / list.length;
  const marks = (sets: [string, Board[]][]) => sets.filter(([, list]) => list.length >= ENOUGH)
    .map(([label, list]): Mark => ({ label, avg: average(list), n: list.length }));
  const lobbies = new Map<number, number>();
  for (const b of group) lobbies.set(b.match, (lobbies.get(b.match) ?? 0) + 1);
  const whole = group.filter(b => ids.every(id => unit(b, id)));
  const upgraded = (n: number) => whole.filter(b => ids.filter(id => unit(b, id)[1] >= 3).length === n);
  const rows = [
    { name: 'Level reached', marks: marks((fast ? [8, 9, 10] : [7, 8, 9]).map(l => [`Level ${l}`, group.filter(b => b.level === l)])) },
    ...fast ? [] : [{ name: '3★ core units', marks: marks([['Two', upgraded(2)], ['All three', upgraded(3)]]) }],
    { name: 'Same line in the lobby', marks: marks([
      ['Shared', group.filter(b => lobbies.get(b.match)! > 1)], ['Alone', group.filter(b => lobbies.get(b.match) === 1)],
    ]) },
  ].filter(row => row.marks.length > 1);
  return { n: group.length, avg: average(group), rows };
}
