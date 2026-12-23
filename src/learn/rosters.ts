import type { ExplorerData } from '../explorer/data';
import { lines, type Line, type Run, type Unit } from './journey';

// The named reference lineups were observed in the 19.2 export. Row assignments are illustrative.
// Leveling lines start on three pairs: a carry item holder, a tank and a 3-cost support.
export const comps = {
  ahri: {
    name: 'Synthwave', duo: ['Ahri', 'Garen'], early: ['Lux', 'Illaoi', 'Galio'],
    items: [['Jeweled Gauntlet', 'Spear of Shojin'], ["Sterak's Gage", 'Gargoyle Stoneplate']],
    front: ['Garen', 'Illaoi', "K'Sante", 'Leona', 'Galio'], back: ['Ahri', 'Lucian', 'Yuumi'],
  },
  kayle: {
    name: 'Fast 8 Kayle', duo: ['Kayle', 'Yorick'], early: ['Karthus', 'Renekton', 'Galio'],
    items: [['Jeweled Gauntlet', "Guinsoo's Rageblade"], ['Gargoyle Stoneplate', 'Spirit Visage']],
    front: ['Yorick', 'Olaf', 'Swain', 'Galio', 'Locke'], back: ['Kayle', 'Bard', 'Mel'],
  },
  vayne: {
    name: 'Juggernaut Vayne', duo: ['Vayne', 'Zac'], early: ['Samira', 'Gragas', 'Braum'],
    items: [["Guinsoo's Rageblade", 'Last Whisper'], ['Gargoyle Stoneplate', 'Spirit Visage']],
    front: ['Zac', 'Yorick', 'Olaf', 'Taric', 'Pyke', 'Graves'], back: ['Vayne', 'Gnar'],
  },
  qiyana: {
    name: 'True Damage', duo: ['Qiyana', 'Gragas'], early: [],
    items: [['Edge of Night', 'Hand Of Justice'], ['Gargoyle Stoneplate', 'Spirit Visage']],
    front: ['Gragas', 'Qiyana', 'Ekko', 'Kennen', "K'Sante"], back: ['Evelynn', 'Aurora', 'Graves'],
  },
  jax: {
    name: 'Bodyguard Jax', duo: ['Jax', 'Nasus'], early: [],
    items: [['Spear of Shojin', "Titan's Resolve"], ['Spirit Visage', "Warmog's Armor"]],
    front: ['Nasus', 'Jax', "K'Sante", 'Leona', 'Kennen', 'Lillia', 'Vi'], back: ['Seraphine'],
  },
  ashe: {
    name: 'Beach Pop', duo: ['Ashe', 'Annie'], early: [],
    items: [['Infinity Edge', 'Last Whisper'], ['Gargoyle Stoneplate', 'Crownguard']],
    front: ['Annie', 'Taric', 'Zac', 'Yorick'], back: ['Ashe', 'Lulu', 'Syndra', 'Ziggs'],
  },
  draven: {
    name: 'Illbeats', duo: ['Draven', 'Braum'], early: [],
    items: [['Infinity Edge', 'Spear of Shojin'], ['Gargoyle Stoneplate', 'Spirit Visage']],
    front: ['Braum', 'Illaoi', 'Olaf', 'Swain'], back: ['Draven', "Kai'Sa", 'Vayne', 'Twisted Fate'],
  },
};

export function champion(s: Run, id: Unit) {
  const { duo: [carry, tank], early: [holder, front, support] } = comps[s.line];
  return { holder, tank: front, support, carry, wall: tank, star: carry, guard: tank }[id];
}

/** Who holds the carry items. The first copy of the 4-cost carry takes them. */
export const fieldedCarry = (s: Run) => s.copies.carry ? 'carry' : 'holder';

/** The early tank leaves for the 4-cost one's first copy, except on the line that has room for both. */
export const fieldsTank = (s: Run) => s.line === 'ahri' || !s.copies.wall;

export type Piece = { name: string; stars: number; items: string[]; role?: Unit };
export type Formation = { front: Piece[]; back: Piece[] };

export function board(s: Run): Formation {
  const comp = comps[s.line];
  const piece = (role: Unit, gear?: number): Piece => ({
    role, name: champion(s, role), stars: s.copies[role] >= 9 ? 3 : s.copies[role] >= 3 ? 2 : 1,
    items: gear === undefined ? [] : comp.items[gear],
  });
  const ally = (name: string, stars = 1): Piece => ({ name, stars, items: [] });
  if (lines[s.line].cost) {
    const tank = piece('guard', 1);
    const carry = piece('star', 0);
    if (s.line === 'qiyana') return {
      front: [tank, carry, ally('Ekko', 2), ally('Kennen', 2), ally('Lillia', 2)],
      back: [ally('Evelynn', 2)],
    };
    if (s.line === 'jax') return {
      front: [tank, carry, ally("K'Sante"), ally('Kennen', 2), ally('Lillia', 2), ...(s.level >= 7 ? [ally('Leona')] : [])],
      back: [ally('Seraphine', 2)],
    };
    if (s.line === 'ashe') return {
      front: [tank, ally('Taric', 2), ...(s.level >= 7 ? [ally('Zac')] : [])],
      back: [carry, ally('Lulu'), ally('Syndra'), ally('Ziggs', 2)],
    };
    return {
      front: [tank, ally('Illaoi', 2), ally('Olaf', 2), ally('Swain')],
      back: [carry, ally("Kai'Sa"), ally('Vayne'), ally('Twisted Fate')].slice(0, s.level - 4),
    };
  }
  const carry = piece(fieldedCarry(s), 0);
  if (s.line === 'kayle') {
    // Yorick replaces Renekton on the first copy.
    const front = [piece(fieldsTank(s) ? 'tank' : 'wall', 1), piece('support'), ally('Olaf', 2), ally('Swain')];
    const back = [carry, ally('Bard')];
    if (s.level >= 7) front.push(ally('Locke'));
    if (s.level >= 8) back.push(ally('Mel'));
    if (s.level >= 9) front.push(ally('Smeech'));
    return { front, back };
  }
  if (s.line === 'vayne') {
    // Zac replaces Gragas on the first copy. Pyke needs 85 gold after a fight, so Braum keeps that slot.
    const front = [piece(fieldsTank(s) ? 'tank' : 'wall', 1), piece('support'), ally('Olaf', 2), ally('Taric', 2)];
    const back = [carry, ally('Gnar', 2)];
    if (s.level >= 7) front.push(ally('Graves'));
    if (s.level >= 8) front.push(ally('Yorick'));
    if (s.level >= 9) back.push(ally('Twisted Fate'));
    return { front, back };
  }
  const flex = s.copies.wall ? piece('wall', 1) : ally('Lillia', 2);
  const front = [piece('tank', s.copies.wall ? undefined : 1), piece('support'), ally("K'Sante"), flex];
  const back = [carry, ally('Lucian')];
  if (s.level >= 7) front.push(ally('Leona'));
  if (s.level >= 8) back.push(ally('Yuumi'));
  return { front, back };
}

// Read a real matching board so its item and star combinations remain intact.
// Match by name (export indexes can change) and never attach other patches to a 19.2 example.
export function exampleBoard(data: ExplorerData | undefined, line: Line) {
  const { front, back } = comps[line];
  const names = [...front, ...back];
  const sample = data?.patch === '19.2' ? data : undefined;
  const ids = names.map(n => sample?.units.findIndex(u => u.name === n) ?? -1);
  const matches = sample?.boards.filter(([, , level, units]) => level === names.length &&
    units.length === level && ids.every(id => units.some(([unit]) => unit === id))) ?? [];
  // Prefer an example where the two units the learner is following both hold full builds.
  const duo = comps[line].duo.map(n => ids[names.indexOf(n)]);
  const stars = lines[line].cost ? 3 : 2;
  const geared = matches.find(([, , , units]) =>
    duo.every(id => units.some(([unit, rank, items]) => unit === id && rank >= stars && items.length === 3)));
  const roster = (geared ?? matches[0])?.[3];
  function get(name: string): Piece {
    const unit = roster?.find(([id]) => sample!.units[id].name === name);
    return { name, stars: unit?.[1] ?? 0, items: unit?.[2].map(i => sample!.items[i].name) ?? [] };
  }
  return { front: front.map(get), back: back.map(get), count: matches.length };
}
