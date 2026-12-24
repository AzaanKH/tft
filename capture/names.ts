import { createHash } from 'node:crypto';
import type { NamedUnit, ReadUnit, ReadUnits, RosterUnit, RoundReading } from '../src/capture/api';
import { difference, prepare, type Picture } from './reader/units';

/** None of 785 pairs of units known to be different came below this, and one below 0.6. */
const SAME = 0.55;
/** Pictures of one unit in different poses. */
const AGREE = 0.6;
/** Another champion that looks nearly as much like it makes it a guess. */
const CLEAR = 0.06;
/** Up to here a likeness is worth more than having bought a champion, and from there on nothing at all. */
const LIKELY = 0.7;
const HARDLY = 0.85;
/** What standing on the board a round earlier or later counts for in a suggestion, as most units stay for more than one, and against it on the same board, as two copies are rare. */
const STAYED = 0.12;
/** How many names to offer for a unit, and how many of them for its looks. */
const OFFERED = 8;
const LOOKALIKES = 4;
/** A unit can be seen a moment before its card is seen to be gone. */
const LATE = 3;

/** Each answer has its pictures along, so they are only taken apart once. */
const prepared = new Map<string, Picture>();
const pictureOf = (rgb: string) => {
  let picture = prepared.get(rgb);
  if (!picture) prepared.set(rgb, picture = prepare(Buffer.from(rgb, 'base64')));
  return picture;
};
const cached = new Map<string, number>();

const idOf = (pictures: string[]) => createHash('sha1').update(pictures.join()).digest('base64');

/** How different two units look, 0 to 1: how far the pictures of one are on average from the nearest one of the other. */
function unlike(a: string[], b: string[], key: string): number {
  const known = cached.get(key);
  if (known !== undefined) return known;
  const all = a.map((p) => b.map((q) => difference(pictureOf(p), pictureOf(q))));
  const mean = (rows: number[][]) => rows.reduce((sum, row) => sum + Math.min(...row), 0) / rows.length;
  const result = Math.min(mean(all), mean(b.map((_, j) => all.map((row) => row[j]))));
  cached.set(key, result);
  return result;
}

const looks = (unit: ReadUnit) => unit.pictures.map((p) => p.rgb);

/** The part of a unit that had been seen by a second of the video. */
function seenBy({ rounds, held, pictures, ...unit }: ReadUnit, timeline: RoundReading[], until: number): ReadUnit | undefined {
  const shown = rounds.map(([round]) => timeline[round].board!.at <= until);
  const cut = { ...unit, rounds: rounds.filter((_, i) => shown[i]), ...(held ? { held: held.filter((_, i) => shown[i]) } : {}), pictures: pictures.filter((p) => p.at <= until) };
  return cut.rounds.length && cut.pictures.length ? cut : undefined;
}

interface Naming {
  /** Leaves out everything after this second, also what it would have told about the time before. */
  until?: number;
  rest?: () => Promise<void>;
}

/**
 * Who the units of one recording are: as you named them, or like one you named, here or in another game. A unit that looks
 * like nobody, or like two champions, has no name.
 */
export async function nameUnits(recording: string, read: ReadUnits, timeline: RoundReading[], named: NamedUnit[], { until = Infinity, rest = async () => {} }: Naming = {}): Promise<RosterUnit[]> {
  const places = (unit: ReadUnit) => new Set(unit.rounds.map(([round, hex]) => `${timeline[round].stage} ${hex}`));
  const seen = read.units.flatMap((unit) => {
    const cut = seenBy(unit, timeline, until);
    if (!cut) return [];
    const all = places(unit);
    const own = named.filter((n) => n.recording === recording && all.has(`${n.round} ${n.hex}`));
    return [{ unit: cut, own: [...new Set(own.filter((n) => !n.not).map((n) => n.name))], never: new Set(own.filter((n) => n.not).map((n) => n.name)) }];
  });
  const units = seen.map((s) => s.unit);
  // An answer about a round that is hidden can only be used for the unit it was given to.
  const shown = new Set(timeline.filter((r) => r.board && r.board.at <= until).map((r) => r.stage));
  const known = named.filter((n) => n.recording !== recording || shown.has(n.round)).map((n) => ({ ...n, id: idOf(n.pictures) }));
  // Two answers for one unit: when it was read before, it was two. Which one is right is for you to say.
  const names = seen.map(({ own }): { name: string; off: number } | undefined => (own.length === 1 ? { name: own[0], off: -1 } : undefined));
  const together = units.map((unit) => new Set(unit.rounds.map(([round]) => round)));
  const meets = (i: number, j: number) => i !== j && [...together[i]].some((round) => together[j].has(round));

  const likeness = units.map(() => new Map<string, number>());
  for (const [i, unit] of units.entries()) {
    if (seen[i].own.length) continue;
    const id = idOf(looks(unit));
    const [like, notLike] = [new Map<string, number>(), new Map<string, number>()];
    for (const n of known) {
      const off = unlike(looks(unit), n.pictures, id + n.id);
      const best = n.not ? notLike : like;
      if (off < (best.get(n.name) ?? Infinity)) best.set(n.name, off);
    }
    await rest();
    // You said of a unit that it is not this champion. That goes for those that look more like it than like the champion.
    for (const [name, off] of like) if (!seen[i].never.has(name) && off < (notLike.get(name) ?? Infinity)) likeness[i].set(name, off);
    const [first, second] = [...likeness[i]].sort((a, b) => a[1] - b[1]);
    if (first && first[1] < SAME && (!second || second[1] > first[1] + CLEAR)) names[i] = { name: first[0], off: first[1] };
  }
  // The same champion twice on one board is rare enough that the one that looks less like it is more likely somebody else.
  const sure = names.map((n, i) => (n && !(n.off >= 0 && names.some((other, j) => other?.name === n.name && other.off < n.off && meets(i, j))) ? n : undefined));

  return units.map((unit, i): RosterUnit => {
    const taken = new Set(sure.filter((n, j) => n && meets(i, j)).map((n) => n!.name));
    const near = new Set(units.flatMap((_, j) => (sure[j] && !meets(i, j) && [...together[i]].some((round) => together[j].has(round - 1) || together[j].has(round + 1)) ? [sure[j]!.name] : [])));
    const alike = [...likeness[i]].map(([name, off]) => ({ name, off: taken.has(name) ? off + STAYED : near.has(name) ? off - STAYED : off }))
      .filter(({ off }) => off < HARDLY).sort((a, b) => a.off - b.off).slice(0, LOOKALIKES);
    const namesOf = (likely: boolean) => alike.filter(({ off }) => off < LIKELY === likely).map(({ name }) => name);
    // What was bought last before it showed up comes first.
    const cards = read.bought.filter(([at, name]) => at <= Math.min(until, unit.from + LATE) && !name.includes('?') && !taken.has(name)).map(([, name]) => name).reverse();
    const offered = [...new Set([...seen[i].own, ...namesOf(true), ...cards, ...namesOf(false)])].filter((name) => !seen[i].never.has(name));
    return {
      ...(sure[i] ? { name: sure[i].name, by: sure[i].off < 0 ? 'you' : 'looks' } : { offered: offered.slice(0, OFFERED) }),
      rounds: unit.rounds.map(([round, hex]) => [timeline[round].stage, hex]),
      ...(unit.held ? { held: unit.held } : {}),
      from: unit.from,
    };
  });
}

/** The picture that looks most like the others: the unit as it mostly is, not in the middle of a leap or of a move to another arena. */
export function typical(unit: ReadUnit, until = Infinity) {
  const seen = unit.pictures.filter((p) => p.at <= until);
  const steady = seen.filter((p) => p.steady);
  const pictures = steady.length ? steady : seen;
  const sums = pictures.map((a) => pictures.reduce((sum, b) => sum + (a === b ? 0 : difference(pictureOf(a.rgb), pictureOf(b.rgb))), 0));
  return pictures[sums.indexOf(Math.min(...sums))];
}

/**
 * What to remember a unit by once it has a name: the picture the name was given to and those that look the same. In rare
 * cases two units were followed as one, and then the others show somebody else.
 */
export function lookOf(unit: ReadUnit): string[] {
  const shown = typical(unit).rgb;
  return unit.pictures.map((p) => p.rgb).filter((rgb) => rgb === shown || difference(pictureOf(shown), pictureOf(rgb)) < AGREE);
}
