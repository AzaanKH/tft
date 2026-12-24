/**
 * Follows your units through a game by what they look like. Which champion a unit is does not matter here: this only says
 * that the unit on this hex is the one that stood there last round.
 */

/** A small colour picture of a unit, cut out below its health bar and items: rows of red, green and blue. */
export const PICTURE = 24;
const PIXELS = PICTURE * PICTURE;

export interface Picture {
  rgb: Uint8Array;
  /** How much each pixel says about the unit, 0 to 1. The floor says nothing, and neither does what is far from the middle. */
  weight: Float32Array;
  /** The share of the picture the unit takes up. Small when something covers it. */
  filled: number;
}

const MIDDLE = Float32Array.from({ length: PIXELS }, (_, i) => Math.exp(-((((i % PICTURE) - (PICTURE - 1) / 2) / 5.5) ** 2)));
const ALL = MIDDLE.reduce((a, b) => a + b);
/** Columns at either side that show the floor next to the unit. */
const SIDE = 2;

/** Tells the unit from the floor, whose colour is that of the picture's sides. A shadow is a darker floor. */
export function prepare(rgb: Uint8Array): Picture {
  const floor = [0, 1, 2].map((c) => {
    const values: number[] = [];
    for (let y = 0; y < PICTURE; y += 1) {
      for (let x = 0; x < SIDE; x += 1) values.push(rgb[(y * PICTURE + x) * 3 + c], rgb[(y * PICTURE + PICTURE - 1 - x) * 3 + c]);
    }
    return values.sort((a, b) => a - b)[values.length >> 1];
  });
  const floorSize = Math.hypot(...floor) + 20;
  const floorTop = Math.max(...floor);
  const weight = new Float32Array(PIXELS);
  let sum = 0;
  for (let i = 0; i < PIXELS; i += 1) {
    const [r, g, b] = [rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]];
    const size = Math.sqrt(r * r + g * g + b * b) + 20;
    const hue = Math.sqrt((r / size - floor[0] / floorSize) ** 2 + (g / size - floor[1] / floorSize) ** 2 + (b / size - floor[2] / floorSize) ** 2);
    if (hue > 0.22 || Math.max(r, g, b) - floorTop > 46) { weight[i] = MIDDLE[i]; sum += MIDDLE[i]; }
  }
  return { rgb, weight, filled: sum / ALL };
}

const SHIFTS = [0, -1, 1].flatMap((dy) => [0, -1, 1].map((dx) => [dy, dx]));
/** A colour this far off, summed over red, green and blue, is as wrong as it gets. */
const FAR = 122;

/** How different two pictures are, 0 to 1. The same champion is mostly below 0.6, whatever the arena, and another one above 0.7. */
export function difference(a: Picture, b: Picture): number {
  let best = 1;
  for (const [dy, dx] of SHIFTS) {
    let off = 0;
    let total = 0;
    for (let y = Math.max(0, dy); y < Math.min(PICTURE, PICTURE + dy); y += 1) {
      for (let x = Math.max(0, dx); x < Math.min(PICTURE, PICTURE + dx); x += 1) {
        const i = y * PICTURE + x;
        const j = (y - dy) * PICTURE + x - dx;
        const w = a.weight[i] > b.weight[j] ? a.weight[i] : b.weight[j];
        if (w < 0.02) continue;
        const d = Math.abs(a.rgb[i * 3] - b.rgb[j * 3]) + Math.abs(a.rgb[i * 3 + 1] - b.rgb[j * 3 + 1]) + Math.abs(a.rgb[i * 3 + 2] - b.rgb[j * 3 + 2]);
        off += d < FAR ? w * d : w * FAR;
        total += w;
      }
    }
    if (total > 1) best = Math.min(best, off / total / FAR);
  }
  return best;
}

/** Where a unit can stand: hexes 0 to 27, then the nine places of the bench. */
export const BENCH = 28;

/** What one second of planning shows. */
export interface Look { at: number; units: Seen[] }
/** `x` and `y` are where its bar is on the screen. */
interface Seen { place: number; x: number; y: number; picture: Picture }

/** One unit from when it was first seen until it was sold or combined. */
export interface Unit {
  seen: Sighting[];
  /** What it looked like on the board, a new one whenever it looked different. */
  pictures: (Seen & { at: number; /** The first one in another arena, where everything looks different. */ away?: true })[];
}

export interface Sighting { at: number; place: number }

/** Units face you on the bench and mostly turn their back on the board, so the two are not compared. */
const side = (place: number) => (place < BENCH ? 'board' : 'bench');

/** On its place, a unit may look this different: most of that is the pose. */
const SAME_PLACE = 0.78;
const ELSEWHERE = 0.55;
/** From here on, two pictures look like different units. */
const UNLIKE = 0.72;
/** What being on the same place counts for when two units could be the one. */
const STAYED = 0.22;
/** Something covers the unit. */
const COVERED = 0.06;
const POSES = 7;
/** Dragging a unit takes this long at most. */
const MOVING = 4;
/** From the last look at home to the first one in another arena. */
const TRAVEL = 4;
/** Seconds of planning without a trace of it until a unit is gone. */
const GONE = 10;

interface Followed extends Unit { place: number; poses: { bench: Picture[]; board: Picture[] }; away: number }

/** The best pairs first. With a handful of units that is as good as trying every combination. */
function pair(costs: number[][], limit: (row: number, column: number) => number): [number, number][] {
  const options = costs.flatMap((row, i) => row.map((cost, j) => ({ i, j, cost }))).filter(({ i, j, cost }) => cost < limit(i, j)).sort((a, b) => a.cost - b.cost);
  const [rows, columns] = [new Set<number>(), new Set<number>()];
  return options.flatMap(({ i, j }): [number, number][] => {
    if (rows.has(i) || columns.has(j)) return [];
    rows.add(i);
    columns.add(j);
    return [[i, j]];
  });
}

/** Two units that were taken for one. The pictures before and after such a place have nothing in common. */
function split({ seen, pictures }: Unit): Unit[] {
  const cuts = pictures.flatMap(({ at, away }, i) => {
    if (!i) return [];
    // In another arena everyone looks different. What counts then is whether it is the same one afterwards.
    const before = pictures.slice(0, i).filter((p) => !p.away).slice(-POSES);
    const after = away ? pictures.slice(i + 1).filter((p) => !p.away).slice(0, POSES) : pictures.slice(i, i + POSES);
    if (!before.length || !after.length) return [];
    return before.some((a) => after.some((b) => difference(a.picture, b.picture) < UNLIKE)) ? [] : [at];
  });
  return [-Infinity, ...cuts].map((from, i) => {
    const during = ({ at }: Sighting) => at >= from && at < (cuts[i] ?? Infinity);
    return { seen: seen.filter(during), pictures: pictures.filter(during) };
  });
}

/** `rest` is waited for now and then, so that following a whole game does not hold up everything else. */
export async function follow(looks: Look[], rest: () => Promise<void> = async () => {}): Promise<Unit[]> {
  const all: Followed[] = [];
  let live: Followed[] = [];
  let before = { at: -Infinity, bench: 0 };
  let fighting = false;
  for (const [n, { at, units }] of looks.entries()) {
    if (n % 2 === 0) await rest();
    const now = units.filter((u) => u.picture.filled > COVERED);
    if (!now.length) continue;
    const off = live.map((unit) => now.map((u) => Math.min(1, ...unit.poses[side(u.place)].map((pose) => difference(pose, u.picture)))));
    const found = new Map<number, number>();
    // Once the fight begins the bars over the bench are gone and nobody can be moved. For one away from home everyone goes to
    // another arena, each to the same hex: for three seconds there are no bars at all, and then the light is different.
    const bench = now.filter(({ place }) => place >= BENCH).length;
    const gap = at - before.at;
    fighting = !bench && gap <= TRAVEL && (fighting || before.bench > 1 || (before.bench > 0 && gap === TRAVEL));
    before = { at, bench };
    /** Who stood last on each hex that is taken now, or -1. */
    const stands = now.flatMap(({ place }, j) => {
      if (place >= BENCH) return [];
      const there = live.filter((u) => u.place === place && u.away < MOVING).sort((a, b) => a.away - b.away)[0];
      return [[there ? live.indexOf(there) : -1, j]];
    });
    if (fighting) for (const [i, j] of stands) if (i >= 0) found.set(j, i);
    const placed = new Set(found.values());
    for (const [i, j] of pair(off.map((row, i) => row.map((d, j) => (live[i].place === now[j].place ? (d < SAME_PLACE ? d - STAYED : 1) : d))),
      (i, j) => (placed.has(i) || found.has(j) ? -1 : live[i].place === now[j].place ? SAME_PLACE - STAYED : ELSEWHERE))) found.set(j, i);
    const matched = new Set(found.values());
    // Nobody trades two units within a moment, so if several look like nobody it is the light, unless they traded places.
    const strangers = stands.filter(([i, j]) => i >= 0 && !found.has(j) && !matched.has(i));
    const traded = () => strangers.some(([i, j]) => strangers.some(([k]) => k !== i && off[k][j] < UNLIKE && off[k][j] < off[i][j] - 0.08));
    const moved = fighting || (strangers.length > 1 && gap <= TRAVEL && stands.every(([i]) => i >= 0) && !traded());
    if (moved) for (const [i, j] of strangers) { found.set(j, i); matched.add(i); }
    const lost = live.flatMap((unit, i) => (!matched.has(i) && unit.away < MOVING ? [i] : []));
    const fresh = now.flatMap((_, j) => (found.has(j) ? [] : [j]));
    if (lost.length === 1 && fresh.length === 1) {
      const [[i], [j]] = [lost, fresh];
      const turned = side(live[i].place) !== side(now[j].place);
      if (live[i].place !== now[j].place && (turned ? off[i][j] === 1 || off[i][j] < SAME_PLACE : off[i][j] < UNLIKE)) found.set(j, i);
    } else {
      // Several moved within a second. Then each new one is the one it clearly looks most like.
      for (const j of fresh) {
        const [i, next] = [...lost].sort((a, b) => off[a][j] - off[b][j]);
        if (i === undefined || off[i][j] >= UNLIKE) continue;
        const rival = Math.min(1, next === undefined ? 1 : off[next][j], ...fresh.filter((k) => k !== j).map((k) => off[i][k]));
        if (off[i][j] < rival - 0.08) found.set(j, i);
      }
    }
    for (const unit of live) unit.away += 1;
    for (const [j, i] of found) {
      const unit = live[i];
      Object.assign(unit, { place: now[j].place, away: 0 });
      unit.seen.push({ at, place: now[j].place });
      const way = side(now[j].place);
      if (!unit.poses[way].length || (off[i][j] > 0.3 && (off[i][j] < 0.62 || off[i][j] >= SAME_PLACE))) {
        unit.poses[way] = [...unit.poses[way], now[j].picture].slice(-POSES);
        if (way === 'board') unit.pictures.push({ at, ...now[j], ...(moved && off[i][j] >= UNLIKE ? { away: true } : {}) });
      }
    }
    const born = now.flatMap((u, j): Followed[] => {
      if (found.has(j)) return [];
      const { place, picture } = u;
      return [{
        place, away: 0, seen: [{ at, place }], poses: { bench: [], board: [], [side(place)]: [picture] },
        pictures: place < BENCH ? [{ at, ...u }] : [],
      }];
    });
    all.push(...born);
    live = [...live.filter((unit) => unit.away < (unit.seen.length < 4 ? 3 : GONE)), ...born];
  }
  return all.filter((unit) => unit.seen.length > 1 && unit.pictures.length).flatMap(split);
}
