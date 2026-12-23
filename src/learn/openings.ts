import type { Line } from './journey';
import { placements, type Piece } from './hexes';
import { combine, components, type Part } from './itemLessons';

const at = (name: string, hex: number, ...items: string[]): Piece => ({ name, hex, ...(items.length && { items }) });

export interface Opener {
  id: string;
  title: string;
  note: string;
  board: Piece[];
  /** Lines it can turn into, in the guide's order. */
  into: Path[];
}

/** How a line goes from a stage 2 board to its final one. */
export interface Destination {
  title: string;
  pace: string;
  stage3: string;
  stage4: string;
  board: Piece[];
  /** Hexline has a guide and a practice run for these. */
  guide?: Line;
}

// Final boards, timing and unlocks from BunnyMuffins and TFT Academy, patch 19.2b, read December 22, 2026. Infernal Idols are left out.
export const destinations = {
  kayle: {
    title: 'Swiftstriker Kayle', pace: 'Roll at level 8', guide: 'kayle',
    stage3: 'Go 7 for Kayle if you’re falling behind. She unlocks once you field four different Pentakill or Swiftstriker champions.',
    stage4: 'Level 8 on 4-2 and roll for Kayle 2 with an upgraded front row.',
    board: placements.kayle,
  },
  vayne: {
    title: 'Juggernaut Vayne', pace: 'Roll at level 8', guide: 'vayne',
    stage3: 'Go 7 when you can keep 30 gold, to unlock Vayne. She needs five star levels of Rock or Trickshot on the board.',
    stage4: 'Roll at 8 for Vayne 2 and an upgraded front row. Then save for Pyke.',
    board: placements.vayne,
  },
  ahri: {
    title: 'Synthwave Ahri', pace: 'Roll at level 8', guide: 'ahri',
    stage3: 'Stay strong with AP items. If you’re losing a lot, keep Heartsteel and Prodigy units so you can switch to Alune.',
    stage4: 'Level 8 on 4-2 and roll for Ahri 2 or Yuumi 2. Then save for 9.',
    board: placements.ahri,
  },
  qiyana: {
    title: 'Qiyana and Evelynn', pace: 'Slow roll at level 6', guide: 'qiyana',
    stage3: 'Go 6 on 3-2 and roll for Qiyana 2. Then slow roll for Qiyana 3 and Gragas 3.',
    stage4: 'Once Qiyana is 3★, go 7 and look for Evelynn 3.',
    board: placements.qiyana,
  },
  jax: {
    title: 'Bodyguard Jax', pace: 'Slow roll at level 6', guide: 'jax',
    stage3: 'Go 6 on 3-2 and steady the board. Seraphine unlocks if you reroll four times before the stage 2 carousel.',
    stage4: 'Keep rolling for your 3★ units. Don’t level until Jax is done.',
    board: placements.jax,
  },
  ashe: {
    title: 'Ashe, Lulu and Annie', pace: 'Slow roll at level 6', guide: 'ashe',
    stage3: 'Roll on 3-2 for Lulu 2, Ashe 2 and Annie 2. If Lulu isn’t unlocked by then, pick another line.',
    stage4: 'Slow roll for all three at 3★, then level for more front row.',
    board: placements.ashe,
  },
  draven: {
    title: 'Draven and Kai’Sa', pace: 'Slow roll at level 7', guide: 'draven',
    stage3: 'If you’re losing, go 7 on 3-5 and roll for Kai’Sa 2 or Draven 2.',
    stage4: 'Steady the board by 4-1, then slow roll.',
    board: placements.draven,
  },
  alune: {
    title: 'Alune', pace: 'Roll at level 8',
    stage3: 'Unlock Alune early if you’re behind. Otherwise hold four different Heartsteel or Prodigy units so she is ready on 4-1.',
    stage4: 'Level 8 and look for Alune, Malzahar, Leona and K’Sante plus one Heartsteel. The rest is flexible.',
    board: [at("K'Sante", 1), at('Sett', 2), at('Leona', 3), at('Dr. Mundo', 4), at('Garen', 5, 'Gargoyle Stoneplate', "Warmog's Armor", "Protector's Vow"),
      at('Nunu & Willump', 20), at('Malzahar', 25), at('Ahri', 26, 'Morellonomicon', 'Blue Buff', 'Jeweled Gauntlet'),
      at('Alune', 27, 'Blue Buff', 'Jeweled Gauntlet', "Striker's Flail")],
  },
  jinx: {
    title: 'Jazz Jinx', pace: 'Roll at level 8',
    stage3: 'Go 7 between 3-2 and 3-5. Jinx unlocks when an Ionic Spark or Hitmaker champion holds three items.',
    stage4: 'Level 8 on 4-2 and roll. Stay there until the units holding items are 2★.',
    board: [at('Shyvana', 2, "Warmog's Armor", 'Crownguard', 'Gargoyle Stoneplate'), at('Braum', 3), at('Annie', 4), at('Galio', 5),
      at('Smeech', 14, "Sterak's Gage", "Titan's Resolve", 'Bloodthirster'), at('Jinx', 21, 'Infinity Edge', 'Last Whisper', "Guinsoo's Rageblade"),
      at('Mel', 23, 'Blue Buff', 'Morellonomicon', 'Void Staff'), at('Yuumi', 25, 'Jeweled Gauntlet', "Rabadon's Deathcap", 'Blue Buff'), at('Lucian', 27)],
  },
  jazzAhri: {
    title: 'Jazz Ahri', pace: 'Roll at level 8',
    stage3: 'Stay strong with AP items. Check how many others are playing Ahri, and take Alune instead if it’s crowded.',
    stage4: 'Level 8 and roll. Play Lucian or Bard in Viego’s place until 9.',
    board: [at('Leona', 1, 'Gargoyle Stoneplate', "Warmog's Armor", 'Crownguard'), at("K'Sante", 2), at('Garen', 3), at('Smeech', 4), at('Galio', 5),
      at('Swain', 6), at('Viego', 14), at('Ahri', 21, 'Blue Buff', 'Jeweled Gauntlet', "Rabadon's Deathcap"),
      at('Mel', 23, 'Morellonomicon', 'Void Staff', 'Blue Buff')],
  },
  classicalJazz: {
    title: 'Classical Jazz', pace: 'Roll at level 8',
    stage3: 'Keep adding Classical units. They have to unlock Thresh before stage 4.',
    stage4: 'Roll on 4-2 for Thresh 2 and Jhin 2. At 8, field one unit in the front two rows to unlock Vladimir.',
    board: [at('Thresh', 2, 'Gargoyle Stoneplate', 'Crownguard', "Warmog's Armor"), at('Galio', 3), at("K'Sante", 4), at('Nasus', 5),
      at('Vladimir', 9, 'Blue Buff', 'Jeweled Gauntlet', "Rabadon's Deathcap"), at('Smeech', 15, "Thief's Gloves"),
      at('Jhin', 21, 'Infinity Edge', 'Last Whisper', 'Deathblade'), at('Mel', 23, 'Morellonomicon', 'Void Staff'), at('Lucian', 27)],
  },
  zeri: {
    title: 'Zeri', pace: 'Save for level 9',
    stage3: 'Only from a win streak or a lot of gold. Keep the streak alive as long as you can.',
    stage4: 'Most players give up some fights here to reach 9 by 5-2. Keep Sett and Gragas to unlock Smeech.',
    board: [at('Leona', 1), at('Galio', 2), at('Jax', 3), at('Vi', 4, "Thief's Gloves"), at('Dr. Mundo', 5, "Warmog's Armor", 'Crownguard', 'Gargoyle Stoneplate'),
      at('Nunu & Willump', 14, 'Morellonomicon'), at('Smeech', 20, "Thief's Gloves"), at('Bard', 21),
      at('Zeri', 27, 'Spear of Shojin', 'Infinity Edge', 'Last Whisper')],
  },
  guFeng: {
    title: 'Gu Feng', pace: 'Save for level 9',
    stage3: 'Only if you find Xayah early and have the health. She unlocks the other Gu Feng champions.',
    stage4: 'Roll on 4-2 for Xayah and a front row. Keep gold for a second roll when Wukong unlocks.',
    board: [at('Wukong', 2, 'Gargoyle Stoneplate', 'Spirit Visage', "Protector's Vow"), at('Illaoi', 3), at('Galio', 4), at('Braum', 5), at('Ekko', 6),
      at('Lee Sin', 15, "Thief's Gloves"), at('Xayah', 21, 'Blue Buff', 'Infinity Edge', 'Last Whisper'),
      at('Janna', 22, 'Morellonomicon', 'Void Staff', 'Spear of Shojin'), at('Lucian', 27)],
  },
  sona: {
    title: 'Sona', pace: 'Save for level 10',
    stage3: 'Only if Collab is in your game. Stay strong and field up to five Collab units for gold.',
    stage4: 'Level 8 and roll a little if you must. The rest of your gold goes toward 10, where Sona unlocks.',
    board: [at("K'Sante", 1), at('Leona', 2), at('Galio', 3), at('Swain', 4), at('Dr. Mundo', 5, "Warmog's Armor", 'Crownguard', 'Gargoyle Stoneplate'),
      at('Smeech', 20, "Thief's Gloves"), at('Bard', 21), at('Zeri', 22, 'Spear of Shojin', 'Infinity Edge', 'Last Whisper'),
      at('Mel', 24, 'Morellonomicon', 'Void Staff'), at('Sona', 27, 'Blue Buff', 'Jeweled Gauntlet', 'Adaptive Helm')],
  },
  hyperpop: {
    title: 'Hyperpop', pace: 'Slow roll at levels 4 and 5',
    stage3: 'Only with an early 2★ Ziggs. Roll on 3-1 and try to finish one 3★ unit.',
    stage4: 'Go 6 after your 1-costs are 3★, and look for Seraphine and Lulu.',
    board: [at('Kobuko', 3, 'Gargoyle Stoneplate', 'Crownguard', "Warmog's Armor"), at('Swain', 17),
      at('Ziggs', 21, 'Jeweled Gauntlet', "Guinsoo's Rageblade", "Striker's Flail"), at('Lulu', 22),
      at('Seraphine', 23, 'Blue Buff', 'Void Staff', 'Morellonomicon'), at('Teemo', 24, "Rabadon's Deathcap", 'Jeweled Gauntlet', 'Spear of Shojin'),
      at('Tristana', 27)],
  },
  beach: {
    title: 'Beach Pop', pace: 'Roll at level 8',
    stage3: 'Commit if you find a Beach Pop Emblem. Otherwise look at another line. Zac unlocks at 7 if you need a tank.',
    stage4: 'Pyke has to be unlocked first, so you often go 8 after 4-2.',
    board: [at('Maracas', 15), at('Ukelele', 10), at('Taric', 17), at('Zoe', 27), at('Renekton', 18), at('Illaoi', 11),
      at('Graves', 14, 'Hand Of Justice', "Sterak's Gage", 'Quicksilver'), at('Zac', 3, "Warmog's Armor", 'Gargoyle Stoneplate', 'Crownguard'),
      at('Yuumi', 22, 'Morellonomicon', 'Void Staff', 'Beach Pop Emblem'), at('Pyke', 16, "Thief's Gloves"),
      at('Taliyah', 21, 'Spear of Shojin', 'Jeweled Gauntlet', "Rabadon's Deathcap")],
  },
  ionic: {
    title: 'Seven Ionic Spark', pace: 'Roll at level 8',
    stage3: 'Stay strong with five or more Ionic Spark. Go 7 for Jinx as soon as you can.',
    stage4: 'Level 8 and look for Jinx 2 and Shyvana 2, then go 9 for Gwen.',
    board: [at('Elise', 2), at('Shyvana', 3, 'Spirit Visage', 'Crownguard', 'Gargoyle Stoneplate'), at('Tibbers', 8),
      at('Gwen', 9, "Rabadon's Deathcap", 'Jeweled Gauntlet', 'Blue Buff'), at('Annie', 10), at('Leona', 17),
      at('Jinx', 21, "Guinsoo's Rageblade", 'Infinity Edge', 'Last Whisper'), at('Miss Fortune', 22, 'Ionic Spark Emblem', 'Red Buff', 'Infinity Edge'),
      at('Mel', 24, 'Void Staff')],
  },
  kdaReroll: {
    title: 'K/DA reroll', pace: 'Slow roll at levels 5 and 6',
    stage3: 'Roll on 3-1 for Neeko and Lillia. Then slow roll at 5.',
    stage4: 'Once a 1-cost is 3★, go 6 for Gragas 3 and Seraphine 3.',
    board: [at('Gragas', 3, 'Crownguard', 'Gargoyle Stoneplate', "Warmog's Armor"), at('Leona', 15),
      at('Evelynn', 16, 'Jeweled Gauntlet', 'Spear of Shojin', "Rabadon's Deathcap"), at('Ekko', 17), at('Lillia', 18),
      at('Neeko', 21, 'Jeweled Gauntlet', "Striker's Flail", 'Spear of Shojin'), at('Seraphine', 22, 'Morellonomicon', 'Void Staff', 'Spear of Shojin'),
      at('Ahri', 26), at('Akali', 27, 'Edge of Night')],
  },
  kda15: {
    title: '15 K/DA', pace: 'Roll at level 8',
    stage3: 'Keep every K/DA copy. Roll a little at 7 if Evelynn or Kai’Sa holds your items.',
    stage4: 'Go 8 for Leona and Ahri 2. A 3★ 3-cost or Akali 2 finishes the board.',
    board: [at('Leona', 3, 'Gargoyle Stoneplate', "Warmog's Armor", "Protector's Vow"), at('Gragas', 9), at('Lillia', 10), at('Garen', 11),
      at('Akali', 14, 'Morellonomicon', 'Edge of Night', 'Void Staff'), at('Evelynn', 15, 'Jeweled Gauntlet', "Rabadon's Deathcap", 'Hand Of Justice'),
      at('Ahri', 21, 'Spear of Shojin', "Rabadon's Deathcap", 'Jeweled Gauntlet'), at('Samira', 23),
      at("Kai'Sa", 27, "Kraken's Fury", 'Last Whisper', 'Infinity Edge')],
  },
  aurora: {
    title: 'Aurora and Locke', pace: 'Roll at level 8',
    stage3: 'Go 7 on 3-5 for Alistar if your front row is weak. He unlocks when a Caster or Marksman holds a Chain Vest item.',
    stage4: 'Unlock Pyke before you level to 8 or roll, even if that takes until 4-5.',
    board: [at('Swain', 2), at('Galio', 3), at('Locke', 4, "Thief's Gloves"), at('Alistar', 5, "Protector's Vow", "Protector's Vow", "Warmog's Armor"),
      at('Pyke', 20, "Thief's Gloves"), at('Mel', 23), at('Bard', 26, 'Morellonomicon', 'Void Staff'),
      at('Aurora', 27, 'Spear of Shojin', "Rabadon's Deathcap", 'Jeweled Gauntlet')],
  },
  dravenViego: {
    title: 'Draven and Viego', pace: 'Slow roll at level 7',
    stage3: 'Go 7 on 3-5 and roll for both at 2★, so Viego starts stacking.',
    stage4: 'Slow roll for 3★ if you saved your health. A weak early game is hard to come back from here.',
    board: [at('Braum', 3, 'Crownguard', "Warmog's Armor", 'Gargoyle Stoneplate'), at('Viego', 14, 'Edge of Night', "Sterak's Gage", 'Infinity Edge'),
      at('Yone', 17), at('Yorick', 20), at('Draven', 21, 'Blue Buff', 'Infinity Edge', 'Last Whisper'), at('Twisted Fate', 22), at('Gnar', 26),
      at("Kai'Sa", 27)],
  },
  slayer: {
    title: 'Slayers', pace: 'Slow roll at level 7',
    stage3: 'Level on 3-5 and roll if you’re weak. Unlock Yasuo and get to six Slayers.',
    stage4: 'Slow roll for Viego 3 and Amumu 3. Briar 3 is a bonus.',
    board: [at('Amumu', 3, 'Gargoyle Stoneplate', 'Spirit Visage', 'Crownguard'), at('Viego', 14, 'Infinity Edge', 'Hand Of Justice', 'Edge of Night'),
      at('Briar', 15, "Titan's Resolve", 'Deathblade', "Kraken's Fury"), at('Yasuo', 16, 'Last Whisper', 'Hand Of Justice', 'Infinity Edge'), at('Yone', 17),
      at('Kayn', 19), at('Camille', 20)],
  },
  ezreal: {
    title: 'Ezreal and Lucian', pace: 'Slow roll at level 6',
    stage3: 'Go 6 and roll for 2★ units. Then slow roll above 50 gold.',
    stage4: 'Finish your 3★ units, then level for more Encores.',
    board: [at('Sett', 17), at('Ezreal', 21, 'Infinity Edge', 'Blue Buff', "Striker's Flail"), at('Lucian', 22, 'Spear of Shojin', 'Red Buff', 'Last Whisper'),
      at('Nasus', 3, 'Gargoyle Stoneplate', 'Crownguard', "Warmog's Armor"), at('Galio', 16), at("K'Sante", 18), at('Jhin', 26), at('Yuumi', 27)],
  },
} satisfies Record<string, Destination>;
export type Path = keyof typeof destinations;
export const destination = (path: Path): Destination => destinations[path];

// From the BunnyMuffins opener guide, except Ionic Spark, whose units and items are from TFT Academy.
export const openers: Opener[] = [
  {
    id: 'slayers', title: 'Two Slayers and a front line',
    note: 'Strong in stage 2, then it falls off. It’s good for about five wins, so know what you want in stage 3. Kayn and Katarina take AD or AP items, so build for whichever is 2★.',
    board: [at('Sett', 2), at('Elise', 4), at('Kayn', 7, 'Infinity Edge', 'Last Whisper', "Sterak's Gage"),
      at('Katarina', 9, 'Jeweled Gauntlet', 'Blue Buff', 'Morellonomicon')],
    into: ['jazzAhri', 'zeri', 'jinx', 'alune', 'classicalJazz', 'vayne', 'kayle', 'dravenViego', 'slayer', 'guFeng', 'sona'],
  },
  {
    id: 'ziggs', title: 'Beach Pop Ziggs',
    note: 'Play it with a 2★ Ziggs and one Renekton. Put AP items on Ziggs or a 2★ Zoe, and AD items on Ashe.',
    board: [at('Kobuko', 8, "Warmog's Armor", 'Spirit Visage', 'Gargoyle Stoneplate'), at('Zoe', 14), at('Maracas', 15), at('Renekton', 16),
      at('Ziggs', 21, "Guinsoo's Rageblade", "Rabadon's Deathcap", 'Jeweled Gauntlet'),
      at('Ashe', 22, "Kraken's Fury", 'Last Whisper', "Guinsoo's Rageblade")],
    into: ['kayle', 'vayne', 'hyperpop', 'alune', 'beach', 'zeri', 'guFeng', 'ashe'],
  },
  {
    id: 'ionic', title: 'Ionic Spark',
    note: 'Easier than Beach Pop if you don’t have a 2★ Ziggs. Yunara gets stronger the longer a fight lasts. Give her the AD items.',
    board: [at('Sett', 2), at('Elise', 3, 'Gargoyle Stoneplate'), at('Annie', 4), at('Yunara', 21, "Guinsoo's Rageblade", 'Infinity Edge')],
    into: ['jinx', 'ionic'],
  },
  {
    id: 'renegade', title: 'Renegades and a front line',
    note: 'Qiyana is great with almost any AD items. Evelynn is guaranteed once you unlock her, and she takes AP. Olaf and Gragas are the best front row early.',
    board: [at('Qiyana', 0, 'Infinity Edge', 'Last Whisper', "Sterak's Gage"), at('Olaf', 1), at('Gragas', 2),
      at('Evelynn', 15, 'Jeweled Gauntlet', 'Spear of Shojin', "Striker's Flail")],
    into: ['qiyana', 'alune', 'kayle', 'vayne', 'hyperpop', 'zeri'],
  },
  {
    id: 'classical', title: 'Classical',
    note: 'It needs a tanky Nasus, and it leads to fewer lines than the others. Its best one is Classical Jazz.',
    board: [at('Nasus', 2, 'Gargoyle Stoneplate', 'Spirit Visage', "Warmog's Armor"), at('Kennen', 8), at('Katarina', 9),
      at('Samira', 21, 'Infinity Edge', 'Last Whisper', 'Giant Slayer'), at('Renata Glasc', 22, 'Spear of Shojin', 'Morellonomicon', 'Blue Buff')],
    into: ['classicalJazz', 'vayne', 'alune', 'zeri', 'guFeng'],
  },
  {
    id: 'trickshot', title: 'Two Trickshots and a front line',
    note: 'Gnar is the best early holder for Attack Speed items, and he counts toward unlocking Vayne. Juggernauts in front help unlock Zac later.',
    board: [at('Taric', 1), at('Olaf', 2), at('Gnar', 21, 'Infinity Edge', "Guinsoo's Rageblade", "Kraken's Fury"), at('Samira', 22, 'Last Whisper')],
    into: ['classicalJazz', 'vayne', 'zeri', 'draven'],
  },
  {
    id: 'viego', title: 'Early Viego',
    note: 'Only if an orb gives you Viego. With AD items he is one of the strongest early melee carries, and he can carry his own line.',
    board: [at('Olaf', 2, 'Evenshroud'), at('Annie', 3), at('Viego', 14, 'Infinity Edge', "Sterak's Gage", 'Hand Of Justice'),
      at('Kayn', 15, "Titan's Resolve", 'Bloodthirster', 'Deathblade'), at('Karthus', 21)],
    into: ['slayer', 'dravenViego', 'vayne', 'zeri'],
  },
  {
    id: 'encores', title: 'Heartsteel Encores',
    note: 'Lucian and Ezreal aren’t great until they’re 2★. Both want mana or Attack Speed so they cast more often.',
    board: [at('Sett', 2), at('Elise', 3), at('Kayn', 14), at('Ezreal', 21, 'Spear of Shojin', 'Last Whisper', 'Infinity Edge'),
      at('Lucian', 22, "Kraken's Fury", 'Deathblade', 'Giant Slayer')],
    into: ['ezreal', 'zeri', 'alune'],
  },
  {
    id: 'karthus', title: 'Karthus and Juggernauts',
    note: 'Karthus is a slow carry, and four Juggernauts give him time. Build a mana item first, ideally Blue Buff.',
    board: [at('Gragas', 0), at('Olaf', 1), at('Taric', 2), at('Annie', 3), at('Karthus', 21, 'Jeweled Gauntlet', 'Blue Buff', "Striker's Flail")],
    into: ['alune', 'kayle', 'beach', 'kda15', 'ahri', 'aurora'],
  },
  {
    id: 'kda', title: 'K/DA',
    note: 'Lots of Lillia and Neeko copies? Reroll them. Evelynn copies and a Qiyana? Play Qiyana instead. If you only have AP items, aim for Alune.',
    board: [at('Gragas', 2), at('Evelynn', 14, 'Jeweled Gauntlet', 'Spear of Shojin', "Rabadon's Deathcap"), at('Lillia', 16), at('Neeko', 21)],
    into: ['kdaReroll', 'qiyana', 'kda15', 'alune', 'ahri', 'aurora'],
  },
  {
    id: 'jax', title: 'Bodyguard Jax',
    note: 'Jax is one of the strongest early AP units, above all with Spear of Shojin. Four Bodyguards are hard to break. Any ranged unit works as the fifth.',
    board: [at('Kennen', 1), at('Nasus', 2), at("K'Sante", 3), at('Jax', 14, 'Spear of Shojin', "Rabadon's Deathcap", 'Jeweled Gauntlet')],
    into: ['jax', 'alune', 'kda15', 'kayle', 'ahri', 'aurora'],
  },
];

const parts = Object.keys(components) as Part[];
/** Two components for each item you can build. */
const recipe = new Map(parts.flatMap((a, i) => parts.slice(i).map(b => [combine(a, b), [a, b]] as const)));

export type Bag = Partial<Record<Part, number>>;
export function canBuild(item: string, bag: Bag) {
  const needs = recipe.get(item);
  if (!needs) return false;
  const [a, b] = needs;
  return a === b ? (bag[a] ?? 0) > 1 : !!bag[a] && !!bag[b];
}

export interface Build { item: string; holder: string }
/**
 * What the units on a board want that you can build right now: the most you can make at once, and what the same
 * components could make instead. Between equal sets, the guide's order decides.
 */
export function buildable(board: Piece[], bag: Bag): { together: Build[]; instead: Build[] } {
  const wanted = board.flatMap(p => (p.items ?? []).filter(item => canBuild(item, bag)).map(item => ({ item, holder: p.name })));
  let together: Build[] = [];
  function pick(from: number, left: Bag, made: Build[]) {
    if (made.length > together.length) together = made;
    for (let i = from; i < wanted.length && made.length + wanted.length - i > together.length; i++) {
      const { item } = wanted[i];
      if (!canBuild(item, left)) continue;
      const next = { ...left };
      for (const part of recipe.get(item)!) next[part]!--;
      pick(i + 1, next, [...made, wanted[i]]);
    }
  }
  pick(0, bag, []);
  return { together, instead: wanted.filter(w => !together.includes(w)) };
}

/** Openers by how much of the board you already have, then by items you can build for it. Ties keep the guide's order. */
export function rank(units: string[], bag: Bag) {
  return openers.map(opener => {
    const have = opener.board.filter(p => units.includes(p.name)).map(p => p.name);
    const size = opener.board.filter(p => p.name !== 'Maracas').length;
    const items = buildable(opener.board, bag).together.length;
    return { opener, have, size, score: have.length / size + Math.min(items, 3) * .08 };
  }).sort((a, b) => b.score - a.score);
}

/** Units you keep all the way, and items that move from an early holder to the unit that wants them at the end. */
export function carryOver(opener: Opener, path: Path) {
  const end = destinations[path].board as Piece[];
  const keep = opener.board.filter(p => p.name !== 'Maracas' && end.some(e => e.name === p.name)).map(p => p.name);
  const moves = opener.board.flatMap(p => (p.items ?? []).flatMap(item => {
    const last = end.find(e => e.items?.includes(item));
    return last ? [{ item, from: p.name, to: last.name }] : [];
  }));
  return { keep, moves: moves.filter((m, i) => moves.findIndex(o => o.item === m.item) === i) };
}
