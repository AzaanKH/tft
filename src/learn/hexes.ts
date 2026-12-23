import type { Line } from './journey';

/**
 * Hexes are numbered 0 to 27 from the player's own seat: seven to a row, front row first, left to right.
 * Every second row sits half a hex to the right.
 */
export const COLS = 7;
export const ROWS = 4;
export const rowOf = (hex: number) => Math.floor(hex / COLS);
export const colOf = (hex: number) => hex % COLS;

export interface Piece { name: string; hex: number; items?: string[] }
export type Point = { x: number; y: number };
type Side = 'you' | 'them';

/** Both boards as one field of eight rows. Your opponent sits across from you, so their half is turned around. */
export function spot(hex: number, side: Side = 'you'): Point {
  const x = colOf(hex) + (rowOf(hex) % 2) / 2;
  return side === 'you' ? { x, y: ROWS + rowOf(hex) } : { x: COLS - .5 - x, y: ROWS - 1 - rowOf(hex) };
}

export function gap(a: Point, b: Point) {
  const down = Math.abs(a.y - b.y);
  return down + Math.max(0, Math.abs(a.x - b.x) - down / 2);
}

/** How far a point lies from the straight path between two others, and how far along that path it is. */
export function offPath(from: Point, to: Point, point: Point) {
  const height = Math.sqrt(3) / 2;
  const [px, py] = [to.x - from.x, (to.y - from.y) * height];
  const [qx, qy] = [point.x - from.x, (point.y - from.y) * height];
  const length = Math.hypot(px, py) || 1;
  return { off: Math.abs(qx * py - qy * px) / length, along: (qx * px + qy * py) / length };
}

const visage = 'Spirit Visage', stone = 'Gargoyle Stoneplate', crown = 'Crownguard', shojin = 'Spear of Shojin';
const gauntlet = 'Jeweled Gauntlet', edge = 'Infinity Edge', whisper = 'Last Whisper', vow = "Protector's Vow";
const cap = "Rabadon's Deathcap", justice = 'Hand Of Justice', rage = "Guinsoo's Rageblade", kraken = "Kraken's Fury";

const at = (name: string, hex: number, ...items: string[]): Piece => ({ name, hex, ...(items.length && { items }) });

// Final boards from TFT Academy, patch 19.2b, read December 22, 2026. Infernal Idols are left out.
export const placements = {
  ahri: [at('Garen', 4, stone, "Sterak's Gage", "Sterak's Gage"), at('Ahri', 27, shojin, cap, gauntlet), at('Yuumi', 26, 'Void Staff', 'Morellonomicon'),
    at('Leona', 20), at('Illaoi', 21), at('Lucian', 22), at('Galio', 23), at("K'Sante", 24), at('Smeech', 25)],
  kayle: [at('Yorick', 3, stone, stone, vow), at('Kayle', 21, gauntlet, "Striker's Flail", 'Red Buff'), at('Mel', 22, 'Void Staff', shojin),
    at('Locke', 9, "Thief's Gloves"), at('Swain', 10), at('Bard', 23), at('Galio', 20), at('Olaf', 27)],
  vayne: [at('Zac', 5, vow, stone, 'Sunfire Cape'), at('Vayne', 27, rage, kraken, whisper), at('Graves', 19, "Sterak's Gage", justice, "Striker's Flail"),
    at('Yorick', 4), at('Olaf', 10), at('Taric', 12), at('Pyke', 18), at('Gnar', 21), at('Maracas', 11)],
  qiyana: [at('Gragas', 1, stone, visage, crown), at('Qiyana', 0, justice, 'Edge of Night', 'Deathblade'), at('Evelynn', 14, gauntlet, cap, justice),
    at('Aurora', 22, 'Morellonomicon'), at('Graves', 21, "Thief's Gloves"), at('Ekko', 6), at('Kennen', 13), at('Leona', 27)],
  jax: [at('Nasus', 1, "Warmog's Armor", visage, crown), at('Jax', 7, "Titan's Resolve", 'Bloodthirster', shojin), at('Seraphine', 21, 'Morellonomicon', 'Void Staff', shojin),
    at('Vi', 4, "Thief's Gloves"), at("K'Sante", 3), at('Leona', 15), at('Lillia', 5), at('Kennen', 6)],
  ashe: [at('Annie', 3, stone, crown, stone), at('Ashe', 21, 'Deathblade', whisper, edge), at('Lulu', 22, shojin, "Archangel's Staff", 'Blue Buff'),
    at('Taric', 8), at('Syndra', 14), at('Ziggs', 27), at('Maracas', 15)],
  draven: [at('Braum', 4, stone, crown, vow), at('Draven', 26, edge, shojin, 'Deathblade'), at("Kai'Sa", 25, rage, kraken, whisper),
    at('Olaf', 3), at('Swain', 2), at('Illaoi', 1), at('Vayne', 21), at('Twisted Fate', 27)],
} satisfies Record<Line, Piece[]>;

const others = {
  locke: [at('Alistar', 1, vow, vow, visage), at('Locke', 2, "Thief's Gloves"), at('Galio', 3), at('Swain', 4), at('Aurora', 26, gauntlet, "Striker's Flail", shojin),
    at('Pyke', 27, 'Edge of Night'), at('Mel', 25), at('Bard', 21, 'Void Staff', 'Morellonomicon')],
  zoe: [at('Zac', 3, "Warmog's Armor", stone, crown), at('Illaoi', 11), at('Taliyah', 21, shojin, gauntlet, cap), at('Yuumi', 22, 'Morellonomicon', 'Void Staff', 'Beach Pop Emblem'),
    at('Graves', 14, justice, "Sterak's Gage", 'Quicksilver'), at('Pyke', 16, "Thief's Gloves"), at('Taric', 17), at('Renekton', 18), at('Zoe', 27)],
  thresh: [at('Thresh', 4, visage, crown, stone), at('Jhin', 27, 'Deathblade', edge, whisper), at('Vladimir', 17, 'Blue Buff', 'Morellonomicon'),
    at("K'Sante", 15), at('Nasus', 16), at('Galio', 18), at('Mel', 21), at('Lucian', 25)],
  mordekaiser: [at('Garen', 2, crown, "Sterak's Gage", vow), at('Yorick', 3), at('Viego', 4, "Thief's Gloves"), at('Olaf', 6), at('Mordekaiser', 14, 'Edge of Night', rage, 'Bloodthirster'),
    at('Nidalee', 21, 'Morellonomicon', 'Void Staff', gauntlet), at('Karthus', 24), at('Mel', 27)],
  malzahar: [at('Amumu', 3, stone, visage, "Warmog's Armor"), at('Malzahar', 27, cap, gauntlet, "Striker's Flail"), at('Alune', 26, 'Morellonomicon', 'Blue Buff'),
    at('Dr. Mundo', 16), at('Ekko', 17), at('Braum', 18), at('Neeko', 24), at('Lux', 25)],
  janna: [at('Wukong', 4, "Warmog's Armor", 'Bramble Vest', "Dragon's Claw"), at('Xayah', 27, whisper, edge, 'Blue Buff'), at('Janna', 26, shojin, 'Morellonomicon'),
    at('Lee Sin', 3, "Sterak's Gage", 'Edge of Night', 'Scroll of The Beast'), at('Dr. Mundo', 2), at('Leona', 1), at("K'Sante", 0), at('Alune', 25), at('Miss Fortune', 21)],
};

/** Things you place that do not fight. Nothing targets them. */
export const props = new Set(['Maracas', 'Ukelele']);
export const fighters = (board: Piece[]) => board.filter(p => !props.has(p.name));
const ranged = new Set(['Ahri', 'Yuumi', 'Lucian', 'Kayle', 'Mel', 'Bard', 'Vayne', 'Gnar', 'Aurora', 'Seraphine', 'Ashe', 'Lulu', 'Syndra', 'Ziggs', 'Draven', "Kai'Sa", 'Twisted Fate',
  'Malzahar', 'Alune', 'Neeko', 'Lux', 'Xayah', 'Janna', 'Miss Fortune']);
const tanks = new Set(['Garen', 'Leona', 'Illaoi', 'Galio', "K'Sante", 'Yorick', 'Swain', 'Olaf', 'Zac', 'Taric', 'Gragas', 'Ekko', 'Kennen', 'Nasus', 'Lillia', 'Annie', 'Braum',
  'Dr. Mundo', 'Amumu', 'Wukong']);

const find = (board: Piece[], name: string) => board.find(p => p.name === name)!;
const between = (board: Piece[], a: string, b: string) => gap(spot(find(board, a).hex), spot(find(board, b).hex));
const list = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

export interface Rule {
  text: string;
  /** Why it matters, in the words of a source or as a fact about the hexes. */
  why: string;
  /** The units it is about, to light up on the board. */
  units: string[];
  test: (board: Piece[]) => boolean;
}

/** What to aim for with one comp. A guide's own board always passes, and so do many others. */
export interface Setup { line: Line; title: string; carry: string; tank: string; rules: Rule[] }

function shared(line: Line, carry: string, tank: string): Rule[] {
  const back = placements[line].map(p => p.name).filter(name => ranged.has(name));
  return [
    {
      text: `${tank} in the front two rows`, units: [tank],
      why: `${tank} holds the tank items, so ${tank} should be hit first.`,
      test: b => rowOf(find(b, tank).hex) < 2,
    },
    {
      text: back.length > 1 ? 'Ranged units in the back two rows' : `${back[0]} in the back two rows`, units: back,
      why: `${list(back)} ${back.length > 1 ? 'attack' : 'attacks'} from range. The rows ahead buy time to do it.`,
      test: b => back.every(name => rowOf(find(b, name).hex) > 1),
    },
    {
      text: `${carry} near the left or right edge`, units: [carry],
      why: 'All seven guide boards here do this. A hex at the edge has fewer hexes around it, so fewer melee units can surround the carry.',
      test: b => Math.abs(colOf(find(b, carry).hex) - 3) > 1,
    },
    {
      text: `${tank} on ${carry}’s side or in the middle`, units: [tank, carry],
      why: 'Put your strongest tank on the side your main carry is on, so it protects the unit that matters most.',
      test: b => Math.abs(colOf(find(b, tank).hex) - colOf(find(b, carry).hex)) <= 3,
    },
  ];
}

const instruments = (names: string[]): Rule => ({
  text: `Maracas touching ${list(names)}`, units: ['Maracas', ...names],
  why: 'Beach Pop instruments heal the allies next to them over time, and give Beach Pop champions Attack Speed and Mana.',
  test: b => names.every(name => between(b, 'Maracas', name) === 1),
});

function setup(line: Line, title: string, carry: string, tank: string, own: Rule[], drop: number[] = []): Setup {
  return { line, title, carry, tank, rules: [...shared(line, carry, tank).filter((_, i) => !drop.includes(i)), ...own] };
}

export const setups: Setup[] = [
  setup('ahri', 'Synthwave Ahri', 'Ahri', 'Garen', [{
    text: 'A tank next to Ahri', units: ['Ahri', 'Leona'],
    why: 'Evelynn starts the fight by teleporting behind her target. With a tank beside her, Ahri isn’t alone when that happens.',
    test: b => b.some(p => tanks.has(p.name) && gap(spot(p.hex), spot(find(b, 'Ahri').hex)) === 1),
  }]),
  setup('kayle', 'Swiftstriker Kayle', 'Kayle', 'Yorick', []),
  setup('vayne', 'Juggernaut Vayne', 'Vayne', 'Zac', [instruments(['Zac'])]),
  setup('qiyana', 'Qiyana and Evelynn', 'Qiyana', 'Gragas', [
    {
      text: 'Gragas next to Qiyana', units: ['Gragas', 'Qiyana'],
      why: 'Both guides start these two side by side at the end of the front row.',
      test: b => between(b, 'Gragas', 'Qiyana') === 1,
    },
    {
      text: 'Evelynn behind, on Qiyana’s side', units: ['Evelynn', 'Qiyana'],
      why: 'Both guides keep the two carries on one side, with Evelynn two rows back.',
      test: b => rowOf(find(b, 'Evelynn').hex) > rowOf(find(b, 'Qiyana').hex) && Math.abs(colOf(find(b, 'Evelynn').hex) - colOf(find(b, 'Qiyana').hex)) <= 2,
    },
    {
      text: 'The middle of the front two rows left open', units: ['Ekko', 'Kennen', 'Leona'],
      why: 'BunnyMuffins calls this splitting the sea. Ekko, Kennen and Leona go to the far side, and the gap lets Qiyana slip into the backline.',
      test: b => !b.some(p => rowOf(p.hex) < 2 && Math.abs(colOf(p.hex) - 3) < 2),
    },
  ], [3]),
  setup('jax', 'Bodyguard Jax', 'Jax', 'Nasus', [
    {
      text: 'Jax in the second row', units: ['Jax'],
      why: 'A melee carry starts one row back, so the tanks reach the fight first and take the first hits.',
      test: b => rowOf(find(b, 'Jax').hex) === 1,
    },
    {
      text: 'Nasus next to Jax', units: ['Nasus', 'Jax'],
      why: 'Nasus heals allies within his field, which reaches 2 hexes.',
      test: b => between(b, 'Nasus', 'Jax') === 1,
    },
  ]),
  setup('ashe', 'Ashe, Lulu and Annie', 'Ashe', 'Annie', [instruments(['Ashe', 'Lulu'])]),
  setup('draven', 'Draven and Kai’Sa', 'Draven', 'Braum', [{
    text: 'Draven is the closest ally to Twisted Fate', units: ['Draven', 'Twisted Fate'],
    why: 'Twisted Fate’s Tango gives his nearest ally 15% Attack Speed and makes their damage Burn and Wound.',
    test: b => partner(b) === 'Draven',
  }]),
];

/** Who Twisted Fate picks from: his nearest ally, or everyone tied for it. */
function partners(board: Piece[]) {
  const fate = spot(find(board, 'Twisted Fate').hex);
  return closest(fate, board.filter(p => p.name !== 'Twisted Fate'));
}
const partner = (board: Piece[]) => partners(board).length === 1 ? partners(board)[0].name : undefined;

export interface Goal {
  text: string;
  /** What is wrong right now, naming the units, so a miss teaches something. */
  test: (you: Piece[]) => true | string;
}

export interface Puzzle {
  id: string;
  title: string;
  /** What the other board does and why it hurts here. */
  story: string;
  threat: { name: string; side: Side };
  /** Other units the puzzle is about. They show their names. */
  focus: string[];
  you: Piece[];
  them: Piece[];
  goals: Goal[];
  /** One way to solve it: which unit goes to which hex. Trades places with whoever is there. */
  answer: [string, number][];
  lesson: string;
  /** The same as `reach`, in words. A tie is told as one, since the game does not say who wins it. */
  says: (you: Piece[]) => string;
  /** What the threat does to this board: hexes it covers, units it lands on, and where it flies. Hidden until the first check. */
  reach: (you: Piece[]) => { hexes: number[]; hits: Piece[]; lines: [Point, Point][] };
}

/** Puts a unit on a hex. Whoever stands there takes its place. */
export function move(board: Piece[], name: string, hex: number): Piece[] {
  const from = find(board, name).hex;
  return board.map(p => p.name === name ? { ...p, hex } : p.hex === hex ? { ...p, hex: from } : p);
}
export const moved = (before: Piece[], after: Piece[]) => after.filter(p => find(before, p.name).hex !== p.hex).map(p => p.name);

const arrange = (board: Piece[], ...moves: [string, number][]) => moves.reduce((b, [name, hex]) => move(b, name, hex), board);
const hexes = [...Array(COLS * ROWS).keys()];
const from = (them: Piece[], name: string) => spot(find(them, name).hex, 'them');
const distance = (eye: Point) => (p: Piece) => gap(eye, spot(p.hex));

/** Everyone tied for furthest, since the game does not say who wins a tie. */
export function furthest(eye: Point, you: Piece[], within = Infinity) {
  const seen = fighters(you).filter(p => distance(eye)(p) <= within);
  const far = Math.max(...seen.map(distance(eye)));
  return seen.filter(p => distance(eye)(p) === far);
}
export function closest(eye: Point, you: Piece[], count = 1) {
  const near = fighters(you).map(distance(eye)).sort((a, b) => a - b)[count - 1];
  return fighters(you).filter(p => distance(eye)(p) <= near);
}
/** The first of your units on the straight path to a target. */
export function firstHit(eye: Point, you: Piece[], target: Piece) {
  return fighters(you).map(p => ({ p, ...offPath(eye, spot(target.hex), spot(p.hex)) }))
    .filter(hit => hit.off < .5 && hit.along > 0).sort((a, b) => a.along - b.along)[0].p;
}

const strike = (eye: Point, hits: Piece[], area: number[] = []) => ({ hexes: area, hits, lines: hits.map(p => [eye, spot(p.hex)] as [Point, Point]) });
const names = (pieces: Piece[]) => list(pieces.map(p => p.name));
const tied = (pieces: Piece[], one: string, more: string, none = '') => pieces.length ? `${names(pieces)} ${pieces.length > 1 ? more : one}.` : none;
const beside = (you: Piece[], name: string) =>
  tied(you.filter(p => p.name !== name && between(you, p.name, name) === 1), `stands next to ${name}`, `stand next to ${name}`, `Nobody stands next to ${name}.`);
const stay = (carry: string): Goal => ({
  text: `${carry} still in the back two rows`,
  test: you => rowOf(find(you, carry).hex) > 1 || `${carry} is too far forward.`,
});
const wall = (tank: string): Goal => ({
  text: `${tank} still in the front two rows`,
  test: you => rowOf(find(you, tank).hex) < 2 || `${tank} is too far back to be hit first.`,
});
const near = (them: Piece[], name: string, radius: number) => hexes.filter(hex => gap(from(them, name), spot(hex)) <= radius);
const around = (hex: number, radius: number) => hexes.filter(h => gap(spot(hex), spot(h)) <= radius);

/** Who Kayle starts on and who her swords hit with them. When several are equally close, the one that goes worst for you. */
function swords(you: Piece[]) {
  return closest(from(placements.kayle, 'Kayle'), you)
    .map(target => ({ target, along: fighters(you).filter(p => p.name !== target.name && between(you, p.name, target.name) <= 2) }))
    .sort((a, b) => b.along.length - a.along.length)[0];
}

/** Who Mordekaiser pulls for sure, and who he picks the rest from when they are equally close. */
function pulled(you: Piece[]) {
  const eye = from(others.mordekaiser, 'Mordekaiser');
  const near = closest(eye, you, 4);
  const last = Math.max(...near.map(distance(eye)));
  const tied = near.length > 4 ? near.filter(p => distance(eye)(p) === last) : [];
  const sure = near.filter(p => !tied.includes(p));
  return { sure, tied, open: 4 - sure.length };
}

export const puzzles: Puzzle[] = [
  {
    id: 'thresh', title: 'Thresh wants whoever is furthest away', threat: { name: 'Thresh', side: 'them' }, focus: ['Vayne', 'Zac'],
    story: 'Every 6 seconds Thresh Captivates your furthest unit that isn’t Captivated yet, which powers up his Classical team. Give him someone other than Vayne.',
    you: placements.vayne, them: others.thresh, answer: [['Vayne', 21]],
    goals: [
      { text: 'Vayne isn’t your furthest unit from Thresh', test: you => {
        const far = furthest(from(others.thresh, 'Thresh'), you);
        return !far.some(p => p.name === 'Vayne') || (far.length > 1 ? `${names(far)} are equally far, so Thresh could still take Vayne first.` : 'Vayne is the furthest unit from Thresh.');
      } },
      stay('Vayne'), wall('Zac'),
    ],
    lesson: 'Put a unit you can spare furthest from Thresh.',
    says: you => tied(furthest(from(others.thresh, 'Thresh'), you), 'is your furthest unit from Thresh', 'are equally far from Thresh'),
    reach: you => strike(from(others.thresh, 'Thresh'), furthest(from(others.thresh, 'Thresh'), you)),
  },
  {
    id: 'locke', title: 'Keep Vayne away from Locke', threat: { name: 'Locke', side: 'them' }, focus: ['Vayne', 'Zac'],
    story: 'Locke throws his nails at the furthest enemy within 4 hexes, then teleports to them. Right now that is Vayne.',
    you: placements.vayne, them: others.locke, answer: [['Vayne', 21]],
    goals: [
      { text: 'Locke’s first target isn’t Vayne', test: you => {
        const far = furthest(from(others.locke, 'Locke'), you, 4);
        return !far.some(p => p.name === 'Vayne') || (far.length > 1 ? `${names(far)} are equally far inside his range, so Vayne can still be picked.` : 'Vayne is the furthest unit inside his range.');
      } },
      stay('Vayne'), wall('Zac'),
    ],
    lesson: 'Keep your carry outside Locke’s 4 hexes, or put a sturdier unit further away inside them.',
    says: you => tied(furthest(from(others.locke, 'Locke'), you, 4), 'is the furthest unit inside Locke’s range', 'are equally far inside Locke’s range', 'Nobody is inside Locke’s range.'),
    reach: you => strike(from(others.locke, 'Locke'), furthest(from(others.locke, 'Locke'), you, 4), near(others.locke, 'Locke', 4)),
  },
  {
    id: 'evelynn', title: 'Ahri has no tank beside her', threat: { name: 'Evelynn', side: 'them' }, focus: ['Ahri', 'Garen'],
    story: 'Evelynn starts the fight by teleporting behind her target, and attacks can’t target her while she is enshrouded. Make sure a tank stands next to Ahri.',
    you: arrange(placements.ahri, ['Leona', 3]), them: placements.qiyana, answer: [['Leona', 20]],
    goals: [
      { text: 'A tank next to Ahri', test: you => you.some(p => tanks.has(p.name) && between(you, p.name, 'Ahri') === 1) || 'No tank is touching Ahri.' },
      stay('Ahri'), wall('Garen'),
    ],
    lesson: 'Against Evelynn, keep a tank near your carry instead of leaving the carry in a corner without one.',
    says: you => beside(you, 'Ahri'),
    reach: you => ({ hexes: around(find(you, 'Ahri').hex, 1), hits: [], lines: [] }),
  },
  {
    id: 'zoe', title: 'Block Zoe’s ball', threat: { name: 'Zoe', side: 'them' }, focus: ['Draven', 'Braum'],
    story: 'Zoe’s ball flies at your furthest unit but hits the first unit in its path. Nobody is standing in the way of Draven.',
    you: arrange(placements.draven, ['Draven', 27], ['Illaoi', 0], ['Swain', 1], ['Olaf', 2], ['Braum', 5]), them: others.zoe, answer: [['Olaf', 4]],
    goals: [
      { text: 'A tank takes the ball before it reaches Draven', test: you => {
        const eye = from(others.zoe, 'Zoe');
        const hit = furthest(eye, you).map(target => firstHit(eye, you, target));
        const soft = hit.filter(p => !tanks.has(p.name));
        return !soft.length || `The ball hits ${names(soft)} first.`;
      } },
      stay('Draven'), wall('Braum'),
    ],
    lesson: 'Find the line from Zoe to your furthest unit and put a tank on it.',
    says: you => {
      const eye = from(others.zoe, 'Zoe');
      return tied([...new Set(furthest(eye, you).map(target => firstHit(eye, you, target)))], 'is hit by the ball first', 'could each be hit by the ball first, as her target is a tie');
    },
    reach: you => {
      const eye = from(others.zoe, 'Zoe');
      const targets = furthest(eye, you);
      return { hexes: [], hits: targets.map(target => firstHit(eye, you, target)), lines: targets.map(target => [eye, spot(target.hex)]) };
    },
  },
  {
    id: 'swords', title: 'Kayle hits everyone standing together', threat: { name: 'Kayle', side: 'them' }, focus: ['Draven', 'Braum'],
    story: 'Kayle’s swords damage every unit within 2 hexes of her target. She starts on the unit closest to her, and your front row stands close together.',
    you: placements.draven, them: placements.kayle, answer: [['Swain', 0]],
    goals: [
      { text: 'At most one other unit within 2 hexes of her first target', test: you => {
        const { target, along } = swords(you);
        return along.length < 2 || `${names(along)} would be hit along with ${target.name}.`;
      } },
      stay('Draven'), wall('Braum'),
    ],
    lesson: 'Against big area damage, leave gaps. Losing one unit is much better than losing three.',
    says: you => {
      const { target, along } = swords(you);
      return `Kayle can start on ${target.name}${along.length ? `, and her swords would also hit ${names(along)}` : ' and hit nobody else'}.`;
    },
    reach: you => {
      const { target, along } = swords(you);
      return { hexes: around(target.hex, 2), hits: [target, ...along], lines: [[from(placements.kayle, 'Kayle'), spot(target.hex)]] };
    },
  },
  {
    id: 'weak', title: 'Aim Kayle at the weaker side', threat: { name: 'Braum', side: 'them' }, focus: ['Kayle', 'Yorick'],
    story: 'Kayle starts across from Braum, who holds three tank items. The other end of their front row has none.',
    you: placements.kayle, them: placements.draven, answer: [['Kayle', 27]],
    goals: [
      { text: 'Kayle’s closest enemy isn’t Braum', test: you => {
        const eye = spot(find(you, 'Kayle').hex);
        const front = placements.draven.map(p => ({ p, far: gap(eye, spot(p.hex, 'them')) })).sort((a, b) => a.far - b.far);
        return !front.filter(f => f.far === front[0].far).some(f => f.p.name === 'Braum') || 'Braum is still the closest enemy to Kayle.';
      } },
      { text: 'Yorick still on Kayle’s side or in the middle', test: you => Math.abs(colOf(find(you, 'Yorick').hex) - colOf(find(you, 'Kayle').hex)) <= 3 || 'Yorick is on the far side from Kayle.' },
      stay('Kayle'), wall('Yorick'),
    ],
    lesson: 'Start your carry across from their weakest tank. Which front row breaks first often decides the fight.',
    says: you => {
      const eye = spot(find(you, 'Kayle').hex);
      const far = (p: Piece) => gap(eye, spot(p.hex, 'them'));
      const first = Math.min(...placements.draven.map(far));
      return tied(placements.draven.filter(p => far(p) === first), 'is the closest enemy to Kayle', 'are equally close to Kayle');
    },
    reach: you => {
      const eye = spot(find(you, 'Kayle').hex);
      const ends = placements.draven.map(p => spot(p.hex, 'them'));
      const first = Math.min(...ends.map(end => gap(eye, end)));
      return { hexes: [], hits: [], lines: ends.filter(end => gap(eye, end) === first).map(end => [eye, end]) };
    },
  },
  {
    id: 'mordekaiser', title: 'Don’t get Jax pulled in', threat: { name: 'Mordekaiser', side: 'them' }, focus: ['Jax', 'Nasus'],
    story: 'Mordekaiser pulls the four closest enemies toward him, and they take 25% more damage from the claw. Jax is one of the four.',
    you: [at('Kennen', 0), at('Lillia', 1), at('Vi', 2), at("K'Sante", 3), at('Nasus', 5, "Warmog's Armor", visage, crown), at('Jax', 13, "Titan's Resolve", 'Bloodthirster', shojin), at('Leona', 19),
      at('Seraphine', 27, 'Morellonomicon', 'Void Staff', shojin)],
    them: others.mordekaiser, answer: [['Jax', 7]],
    goals: [
      { text: 'Jax isn’t one of the four closest to Mordekaiser', test: you => {
        const { sure, tied } = pulled(you);
        return tied.some(p => p.name === 'Jax') ? 'Jax ties for the fourth closest, so he can still be pulled.' :
          !sure.some(p => p.name === 'Jax') || (tied.length ? `${sure.length > 1 ? `${names(sure)} are` : 'Jax is'} the closest, so Jax is always pulled.` : `The four closest are ${names(sure)}.`);
      } },
      { text: 'Jax still in the second row', test: you => rowOf(find(you, 'Jax').hex) === 1 || 'Jax has left the second row.' },
      { text: 'A tank next to Jax', test: you => you.some(p => tanks.has(p.name) && between(you, p.name, 'Jax') === 1) || 'No tank is next to Jax.' },
    ],
    lesson: 'Mordekaiser takes the four closest units. Start your carry on the other side and let four others stand nearer.',
    says: you => {
      const { sure, tied, open } = pulled(you);
      return tied.length ? `Mordekaiser pulls ${sure.length ? `${names(sure)}, and ` : ''}${open} of ${names(tied)}, who are equally close.` : `Mordekaiser pulls ${names(sure)}.`;
    },
    reach: you => strike(from(others.mordekaiser, 'Mordekaiser'), closest(from(others.mordekaiser, 'Mordekaiser'), you, 4)),
  },
  {
    id: 'fate', title: 'Give Twisted Fate the right partner', threat: { name: 'Twisted Fate', side: 'you' }, focus: ['Draven', 'Thresh'],
    story: 'Twisted Fate gives his nearest ally 15% Attack Speed and makes their damage Burn and Wound. He is standing by himself, and Thresh is across from you.',
    you: arrange(placements.draven, ['Twisted Fate', 21]), them: others.thresh, answer: [['Twisted Fate', 27]],
    goals: [
      { text: 'Draven is Twisted Fate’s closest ally', test: you => partner(you) === 'Draven' || tied(partners(you), 'is his closest ally', 'are equally close to him') },
      { text: 'Draven isn’t your furthest unit from Thresh', test: you => !furthest(from(others.thresh, 'Thresh'), you).some(p => p.name === 'Draven') || 'Thresh would Captivate Draven first.' },
      stay('Draven'), wall('Braum'),
    ],
    lesson: 'Twisted Fate in the corner beside Draven does two jobs: Draven gets the buff, and Thresh gets Twisted Fate.',
    says: you => tied(partners(you), 'is Twisted Fate’s closest ally', 'are equally close to Twisted Fate'),
    reach: you => strike(spot(find(you, 'Twisted Fate').hex), fighters(you).filter(p => p.name === partner(you))),
  },
  {
    id: 'amumu', title: 'Give Amumu some room', threat: { name: 'Amumu', side: 'you' }, focus: ['Malzahar'],
    story: 'Amumu’s Emo trait gives him bonus Armor and Magic Resist, but only if he starts the fight with no allies next to him.',
    you: arrange(others.malzahar, ['Dr. Mundo', 2], ['Ekko', 10]), them: placements.jax, answer: [['Dr. Mundo', 16], ['Ekko', 17]],
    goals: [
      { text: 'Nobody next to Amumu', test: you => {
        const near = you.filter(p => p.name !== 'Amumu' && between(you, p.name, 'Amumu') === 1);
        return !near.length || `${names(near)} ${near.length > 1 ? 'are' : 'is'} next to him.`;
      } },
      { text: 'Nobody ahead of Amumu', test: you => !you.some(p => p.name !== 'Amumu' && rowOf(p.hex) < rowOf(find(you, 'Amumu').hex)) || 'Someone stands ahead of Amumu.' },
      stay('Malzahar'), wall('Amumu'),
    ],
    lesson: 'The guide board starts Amumu alone in front, with the other tanks two rows back.',
    says: you => beside(you, 'Amumu'),
    reach: you => ({ hexes: around(find(you, 'Amumu').hex, 1), hits: you.filter(p => p.name !== 'Amumu' && between(you, p.name, 'Amumu') === 1), lines: [] }),
  },
  {
    id: 'janna', title: 'Point Janna’s tornado', threat: { name: 'Janna', side: 'you' }, focus: ['Ahri', 'Xayah'],
    story: 'At the start of the fight, Janna’s tornado travels forward and knocks up the enemies in its path. Ahri is their carry.',
    you: others.janna, them: placements.ahri, answer: [['Janna', 21]],
    goals: [
      { text: 'Janna straight across from Ahri', test: you => Math.abs(spot(find(you, 'Janna').hex).x - from(placements.ahri, 'Ahri').x) <= .5 || 'The tornado would miss Ahri.' },
      stay('Janna'), stay('Xayah'), wall('Wukong'),
    ],
    lesson: 'Scout for their carry, then put Janna in the same column on your side.',
    says: you => {
      const path = spot(find(you, 'Janna').hex).x;
      const caught = placements.ahri.filter(p => Math.abs(spot(p.hex, 'them').x - path) <= .5);
      return caught.length ? `The tornado’s path crosses ${names(caught)}.` : 'The tornado’s path crosses nobody.';
    },
    reach: you => ({ hexes: [], hits: [], lines: [[spot(find(you, 'Janna').hex), { ...spot(find(you, 'Janna').hex), y: 0 }]] }),
  },
];

export const solved = (puzzle: Puzzle, you: Piece[]) => puzzle.goals.every(g => g.test(you) === true);
export const solve = (puzzle: Puzzle) => arrange(puzzle.you, ...puzzle.answer);
