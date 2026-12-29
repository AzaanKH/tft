import type { ExplorerData } from '../explorer/data';
import type { Board } from '../explorer/engine';
import type { Line } from './journey';
import { comps } from './rosters';

// Ordinary Set 19.2 craftables, keyed by component slot. See docs/learning.md.
export const components = {
  Bow: 'Recurve Bow', Glove: 'Sparring Gloves', Sword: 'B.F. Sword', Rod: 'Needlessly Large Rod',
  Tear: 'Tear Of The Goddess', Vest: 'Chain Vest', Cloak: 'Negatron Cloak', Belt: "Giant's Belt",
};
export type Part = keyof typeof components;
type Recipe = [Part, Part, string];
const recipes: Recipe[] = [
  ['Bow', 'Bow', 'Red Buff'], ['Bow', 'Glove', 'Last Whisper'], ['Bow', 'Sword', 'Giant Slayer'],
  ['Bow', 'Rod', "Guinsoo's Rageblade"], ['Bow', 'Tear', 'Void Staff'], ['Bow', 'Vest', "Titan's Resolve"],
  ['Bow', 'Cloak', "Kraken's Fury"], ['Bow', 'Belt', "Nashor's Tooth"], ['Glove', 'Glove', "Thief's Gloves"],
  ['Glove', 'Sword', 'Infinity Edge'], ['Glove', 'Rod', 'Jeweled Gauntlet'], ['Glove', 'Tear', 'Hand Of Justice'],
  ['Glove', 'Vest', 'Steadfast Heart'], ['Glove', 'Cloak', 'Quicksilver'], ['Glove', 'Belt', "Striker's Flail"],
  ['Sword', 'Sword', 'Deathblade'], ['Sword', 'Rod', 'Hextech Gunblade'], ['Sword', 'Tear', 'Spear of Shojin'],
  ['Sword', 'Vest', 'Edge of Night'], ['Sword', 'Cloak', 'Bloodthirster'], ['Sword', 'Belt', "Sterak's Gage"],
  ['Rod', 'Rod', "Rabadon's Deathcap"], ['Rod', 'Tear', "Archangel's Staff"], ['Rod', 'Vest', 'Crownguard'],
  ['Rod', 'Cloak', 'Ionic Spark'], ['Rod', 'Belt', 'Morellonomicon'], ['Tear', 'Tear', 'Blue Buff'],
  ['Tear', 'Vest', "Protector's Vow"], ['Tear', 'Cloak', 'Adaptive Helm'], ['Tear', 'Belt', 'Spirit Visage'],
  ['Vest', 'Vest', 'Bramble Vest'], ['Vest', 'Cloak', 'Gargoyle Stoneplate'], ['Vest', 'Belt', 'Sunfire Cape'],
  ['Cloak', 'Cloak', "Dragon's Claw"], ['Cloak', 'Belt', 'Evenshroud'], ['Belt', 'Belt', "Warmog's Armor"],
];
/** Every item two components make. */
export const craftables = recipes.map(([, , item]) => item);
/** The components an item is built from, by name. */
export const recipeParts = (item: string) => recipes.filter(([, , made]) => made === item).flatMap(([a, b]) => [components[a], components[b]]);
/** Every item these components make, by name. Those in `lent` sit on units: they join one from the list, never each other. */
export function itemsFrom(loose: string[], lent: string[] = []) {
  const count = (list: string[], part: string) => list.filter((i) => i === part).length;
  return recipes.flatMap(([a, b, item]) => {
    const [x, y] = [components[a], components[b]];
    const ok = x === y ? count(loose, x) + Math.min(1, count(lent, x)) > 1 && count(loose, x) > 0
      : (loose.includes(x) && (loose.includes(y) || lent.includes(y))) || (loose.includes(y) && lent.includes(x));
    return ok ? [item] : [];
  });
}
export function combine(a: Part, b: Part) {
  return recipes.find(([x, y]) => (a === x && b === y) || (a === y && b === x))![2];
}
export function afterDrop(spot: Spot, drop: Part) {
  const parts = [spot.shared, spot.spare, drop];
  const options = parts.map((left, index) => {
    const [a, b] = parts.filter((_, i) => i !== index);
    return { item: combine(a, b), left };
  });
  return options.filter((x, index) => options.findIndex(o => o.item === x.item) === index);
}

export const effects = {
  shred: { label: 'Shred', items: ['Ionic Spark', 'Void Staff'],
    job: 'Reduces magic resist for magic damage.',
    example: '30% Shred takes 100 MR to 70. A 1,000 magic hit deals about 588 instead of 500.',
    apply: 'Spark reaches enemies within two hexes. Void Staff applies Shred for five seconds to enemies the holder damages.' },
  sunder: { label: 'Sunder', items: ['Last Whisper', 'Evenshroud'],
    job: 'Reduces armor for physical damage.',
    example: '30% Sunder takes 100 armor to 70. A 1,000 physical hit deals about 588 instead of 500.',
    apply: 'Last Whisper applies Sunder for three seconds on damage. Evenshroud reaches enemies within two hexes.' },
  wound: { label: 'Anti-heal', items: ['Sunfire Cape', 'Morellonomicon', 'Red Buff'],
    job: 'Wound reduces healing received.',
    example: '33% Wound cuts a 1,000 heal to 670 while active. It does nothing to a shield.',
    apply: 'Sunfire tags a nearby enemy every two seconds. Attacks and abilities spread Wound for ten seconds with Morello or five with Red Buff.' },
};
export type Effect = keyof typeof effects;
export const effectIds = Object.keys(effects) as Effect[];
export function effectFor(item: string) {
  const basic = item.replace(/^Radiant /, '');
  return effectIds.find(k => effects[k].items.includes(basic));
}
export function coverage(data: ExplorerData, b: Board) {
  const sources = { shred: [] as string[], sunder: [] as string[], wound: [] as string[] };
  for (const [id, , held] of b.units) for (const i of held) {
    const item = data.items[i].name;
    const effect = effectFor(item);
    if (effect) sources[effect].push(`${data.units[id].name} · ${item}`);
  }
  return sources;
}

export const lessons = {
  ahri: {
    role: 'Magic carry', priority: 'Give Ahri enough mana to cast again and Garen enough time to hold. Shojin or Blue Buff can fill the mana slot.',
    shred: 'Ahri’s fox-fires deal magic damage. Yuumi and Leona can lower MR on targets they hit. Check which enemy they reach before spending another component.',
    sunder: 'Sunder helps Lucian’s physical damage. It cannot amplify Ahri’s spells. Reconsider it when Lucian has the real damage items.',
    wound: 'If the enemy tank heals between Ahri casts, Wound can make the first cast stick. Against shields, more casts or a stronger Garen may matter more.',
  },
  kayle: {
    role: 'Magic carry', priority: 'Kayle adds magic damage to every attack, so attack speed and ability power both count. Then check that Yorick holds long enough for the next cast.',
    shred: 'Kayle’s attacks and swords are magic damage. So are the spells from Bard, Mel and Locke, so lower MR helps most of this board.',
    sunder: 'Only the units dealing physical damage gain from Sunder. Kayle, Bard, Mel and Locke are all magic, so it does little for them.',
    wound: 'Kayle can apply Wound with Red Buff while attacking. Morello on Mel or Sunfire on Yorick does the job without using one of Kayle’s slots.',
  },
  vayne: {
    role: 'Physical carry', priority: 'Each cast empowers Vayne’s next three attacks, and attack speed gets through them faster. Then check that Zac holds long enough for the next cast.',
    shred: 'Vayne, Graves and Gnar deal physical damage, so lower MR does nothing for them. Zac and Yorick deal magic damage, but their first job is to hold the front.',
    sunder: 'Part of Vayne’s damage is true damage and ignores armor. The rest is physical, like the damage from Graves and Gnar, so all three gain from Sunder on a shared target.',
    wound: 'Vayne can apply Wound with Red Buff while attacking, but that takes a damage slot. Sunfire on Zac does the job from the front.',
  },
  qiyana: {
    role: 'Physical carry', priority: 'Qiyana dashes into the enemy line, so the first items have to help Qiyana survive there as well as hit hard. Edge of Night and Hand of Justice cover both.',
    shred: 'Evelynn’s spell is magic but already ignores 40% of magic resist. Ekko and Aurora gain more from Shred. Qiyana’s strikes are physical.',
    sunder: 'Qiyana’s dash deals physical damage to the target and everyone else in the line. A tank with Evenshroud has to stand close enough to reach them.',
    wound: 'Evelynn hits a half circle of enemies, which can spread Wound from Morello. Sunfire on a tank keeps Evelynn’s slots for damage.',
  },
  jax: {
    role: 'Magic carry', priority: 'Each cast gives Jax 15% attack speed for the rest of the fight. Shojin brings those casts sooner, and Titan’s Resolve or Bloodthirster helps Jax live to use them.',
    shred: 'Jax, Nasus and Seraphine all deal magic damage. Leona’s beams also lower the MR of enemies they hit. Check whether they reach Jax’s target before spending another component.',
    sunder: 'Only K’Sante and Vi deal physical damage with their abilities. Jax, Nasus and Seraphine gain almost nothing from it.',
    wound: 'As a Rising Star, Seraphine also sends notes at nearby enemies, which can spread Wound from Morello. Sunfire on Nasus keeps Seraphine’s slots for damage.',
  },
  ashe: {
    role: 'Physical carry', priority: 'Ashe wants physical damage and a way through armor. If a frontliner already applies Sunder, Ashe can use the slot for damage.',
    shred: 'Shred helps the magic damage from Ziggs and Annie. It leaves the armor facing Ashe’s arrows unchanged.',
    sunder: 'If Ashe switches targets after the first tank falls, will the next one still be close enough to your Evenshroud holder?',
    wound: 'Annie’s cone already applies Wound for four seconds. If she is hitting the healer’s target, another source may add little. Check range and the gaps between casts.',
  },
  draven: {
    role: 'Physical carry', priority: 'Draven needs casts and physical damage. Use a teammate for Sunder when you want to keep his slots for mana and damage.',
    shred: 'Draven’s record and vortex are physical. Shred only earns a slot here if your magic damage dealers are doing real work.',
    sunder: 'Both parts of Draven’s spell benefit from less armor. Braum can carry Evenshroud, but its aura disappears if he dies.',
    wound: 'The vortex can spread Wound to several enemies. On a full Draven, another damage dealer can carry Red Buff instead.',
  },
};

export type Spot = {
  stage: string;
  // Both recipes compete for the first component.
  shared: Part; spare: Part; need: Part; miss: Part;
  now: string; later: string; threat: string; covered: string; trade: string;
};
export const spots: Record<Line, Spot[]> = {
  ahri: [
    { stage: '4-2', shared: 'Rod', spare: 'Cloak', need: 'Glove', miss: 'Tear', now: 'Garen', later: 'Ahri',
      threat: 'Ahri is casting twice, but her spells barely dent their high-MR tank.',
      covered: 'Yuumi’s Void Staff already applies Shred to the tank Ahri is hitting.',
      trade: 'Spark helps every magic hit near Garen. Holding the Rod keeps spell crit open for Ahri, but a Glove alone cannot solve their MR.' },
    { stage: '4-3', shared: 'Rod', spare: 'Belt', need: 'Glove', miss: 'Vest', now: 'Yuumi', later: 'Ahri',
      threat: 'The enemy frontline heals back between Ahri casts. Yuumi is hitting the same target.',
      covered: 'Garen’s Sunfire Cape is already tagging the tank that heals between Ahri casts.',
      trade: 'Morello lets Yuumi cut healing without using an Ahri slot. Greeding keeps the Rod for Ahri’s crit item.' },
  ],
  kayle: [
    { stage: '4-2', shared: 'Bow', spare: 'Tear', need: 'Rod', miss: 'Belt', now: 'Bard', later: 'Kayle',
      threat: 'Kayle is attacking freely, but the magic damage barely dents their high-MR tank.',
      covered: 'Yorick holds Ionic Spark and is fighting the tank Kayle is attacking.',
      trade: 'Void Staff lets Bard apply Shred to the enemies the meeps hit. Holding the Bow keeps Rageblade open for Kayle, but attack speed alone won’t lower their MR.' },
    { stage: '4-5', shared: 'Bow', spare: 'Bow', need: 'Rod', miss: 'Tear', now: 'Kayle', later: 'Kayle',
      threat: 'The enemy tank heals back before Kayle can finish it.',
      covered: 'Yorick’s Sunfire Cape is already tagging the tank that keeps healing.',
      trade: 'Red Buff gives Kayle attack speed and healing reduction today. Rageblade keeps ramping through a long fight, but it needs a Rod and leaves both Bows idle until then.' },
  ],
  vayne: [
    { stage: '4-2', shared: 'Bow', spare: 'Glove', need: 'Rod', miss: 'Vest', now: 'Vayne', later: 'Vayne',
      threat: 'Vayne is free to attack, but their armored tank outlasts the empowered shots.',
      covered: 'Zac’s Evenshroud is already lowering the armor of Vayne’s target.',
      trade: 'Last Whisper helps every physical hit on Vayne’s target once applied. Rageblade keeps ramping through a long fight, but it needs a Rod and leaves that armor up.' },
    { stage: '4-5', shared: 'Vest', spare: 'Belt', need: 'Cloak', miss: 'Sword', now: 'Zac', later: 'Zac',
      threat: 'The enemy tank heals back between Vayne’s casts. Zac is standing next to it.',
      covered: 'Yorick’s Sunfire Cape already reaches the tank that keeps healing.',
      trade: 'Sunfire on Zac cuts the healing now. Holding the Vest keeps Stoneplate open, which rewards Zac for being focused but lets their tank keep healing.' },
  ],
  qiyana: [
    { stage: '3-2', shared: 'Belt', spare: 'Cloak', need: 'Tear', miss: 'Sword', now: 'Gragas', later: 'Gragas',
      threat: 'Qiyana reaches their armored tank but can’t finish it before getting focused.',
      covered: 'Kennen already holds Evenshroud and is fighting right next to Qiyana’s target.',
      trade: 'Evenshroud lowers armor for Qiyana without using a damage slot. Spirit Visage helps Gragas last longer but leaves that armor up.' },
    { stage: '3-3', shared: 'Vest', spare: 'Belt', need: 'Sword', miss: 'Rod', now: 'Gragas', later: 'Qiyana',
      threat: 'Their tank heals back between Qiyana’s dashes. Gragas is standing next to it.',
      covered: 'Kennen’s Sunfire Cape already reaches the tank that keeps healing.',
      trade: 'Sunfire cuts the healing now. Holding the Vest keeps Edge of Night open, which helps Qiyana survive the dive but does nothing about the healing.' },
  ],
  jax: [
    { stage: '3-2', shared: 'Tear', spare: 'Bow', need: 'Sword', miss: 'Belt', now: 'Seraphine', later: 'Jax',
      threat: 'Jax reaches the enemy tank, but the magic damage barely dents its high MR.',
      covered: 'Nasus holds Ionic Spark and is fighting the tank Jax is attacking.',
      trade: 'Void Staff lets Seraphine apply Shred for Jax and Nasus too. Holding the Tear keeps Shojin open for Jax, but more casts won’t lower that MR.' },
    { stage: '3-3', shared: 'Vest', spare: 'Belt', need: 'Bow', miss: 'Rod', now: 'Nasus', later: 'Jax',
      threat: 'Their tank heals back between Jax’s casts. Nasus is standing next to it.',
      covered: 'K’Sante’s Sunfire Cape already reaches the tank that keeps healing.',
      trade: 'Sunfire on Nasus cuts the healing now. Holding the Vest keeps Titan’s Resolve open, which helps Jax through a long fight but does nothing about the healing.' },
  ],
  ashe: [
    { stage: '3-2', shared: 'Glove', spare: 'Bow', need: 'Sword', miss: 'Rod', now: 'Ashe', later: 'Ashe',
      threat: 'The next two frontlines have armor. Ashe has to shoot through them first.',
      covered: 'Taric’s Evenshroud is already reducing the armor of Ashe’s target. He survived the last two fights.',
      trade: 'Last Whisper helps every physical hit on Ashe’s target once applied. Holding for Infinity Edge keeps her crit plan open at the cost of damage now.' },
    { stage: '3-3', shared: 'Vest', spare: 'Belt', need: 'Cloak', miss: 'Rod', now: 'Taric', later: 'Annie',
      threat: 'A second tank is healing outside Annie’s cone. Taric is standing next to it.',
      covered: 'Annie is hitting both tanks with her cone just as they heal. Her spell applies Wound for four seconds.',
      trade: 'Sunfire on Taric can reach that second tank. If Annie already covers the important target, keeping the Vest for her defenses becomes more attractive.' },
  ],
  draven: [
    { stage: '3-5', shared: 'Cloak', spare: 'Belt', need: 'Vest', miss: 'Tear', now: 'Braum', later: 'Braum',
      threat: 'Braum survives the first cast. Draven’s record stalls on an armored tank right in front of him.',
      covered: 'Vayne already holds Last Whisper and is shooting the same target as Draven.',
      trade: 'Evenshroud supports Draven without using his slots. Stoneplate rewards Braum for being focused, but leaves armor reduction for someone else.' },
    { stage: '4-2', shared: 'Bow', spare: 'Bow', need: 'Glove', miss: 'Sword', now: "Kai'Sa", later: 'Draven',
      threat: 'The enemy tank heals between Draven casts. Kai’Sa is hitting the same frontline.',
      covered: 'Braum’s Sunfire Cape already reaches the enemy tank before each heal.',
      trade: 'Red Buff gives Kai’Sa the anti-heal job. Waiting keeps a Bow available for Draven’s armor reduction if the Glove drops.' },
  ],
};

export function evidence(data: ExplorerData, boards: Board[], line: Line) {
  const duo = comps[line].duo.map(n => data.units.findIndex(u => u.name === n));
  const group = boards.filter(b => duo.every(id => b.units.some(([u]) => u === id)));
  const utility = { shred: 0, sunder: 0, wound: 0 };
  const teammateOnly = { ...utility };
  for (const b of group) {
    const sources = coverage(data, b);
    for (const key of effectIds) if (sources[key].length) {
      utility[key]++;
      const onCarry = b.units.some(([u, , items]) =>
        u === duo[0] && items.some(i => effectFor(data.items[i].name) === key));
      if (!onCarry) teammateOnly[key]++;
    }
  }
  // Gloves roll temporary gear. Avoid treating their random rolls as intentional full builds.
  const fullBuilds = (b: Board, id: number) => b.units.filter(([u, , items]) =>
    u === id && items.length === 3 && !items.some(i => data.items[i].name.endsWith("Thief's Gloves")));
  const builds = duo.map(id => {
    const counts = new Map<number, number>();
    let n = 0;
    for (const b of group) {
      const full = fullBuilds(b, id);
      if (!full.length) continue;
      n++;
      const held = new Set(full.flatMap(([, , list]) => list));
      for (const item of held) counts.set(item, (counts.get(item) ?? 0) + 1);
    }
    const items = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { id, n, items };
  });
  const goals = spots[line].map(spot => {
    const name = combine(spot.shared, spot.need);
    const id = data.units.findIndex(u => u.name === spot.later);
    let n = 0, without = 0, top4 = 0;
    let example: { placement: number; items: number[] } | undefined;
    for (const b of group) {
      const full = fullBuilds(b, id);
      if (!full.length) continue;
      n++;
      if (full.some(([, , items]) => items.some(i => data.items[i].name.replace(/^Radiant /, '') === name))) continue;
      without++;
      if (b.placement <= 4) {
        top4++;
        example ??= { placement: b.placement, items: full[0][2] };
      }
    }
    return { n, without, top4, example };
  });
  return { n: group.length, utility, teammateOnly, builds, goals };
}
