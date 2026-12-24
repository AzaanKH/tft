import { createHash } from 'node:crypto';
import type { NamedUnit, ReadUnit, ReadUnits, RosterUnit, RoundReading } from '../src/capture/api';
import type { RecordingStore } from './store';
import { cutsOf, isUnknown, NOBODY, unmask, whoFits, type Lineup } from './fought';
import { difference, prepare, type Picture } from './reader/units';

/** None of 785 pairs of units known to be different came below this, and one below 0.6. */
const SAME = 0.55;
/** Pictures of one unit in different poses. */
const AGREE = 0.6;
/** Another champion that looks nearly as much like it makes it a guess. */
const CLEAR = 0.06;
/** When the game's lists leave a few champions, all of them seen elsewhere, it only has to be clear which one it looks like. */
const NEAREST = 0.65;
const APART = 0.12;
/**
 * From one round to the next, a unit that looks more different than this may be another one. In four real games that was so
 * for 3 of the 7 links above it that could be checked, and for none below. Where the lists do not add up, the second is tried.
 */
const LINKS = [0.75, 0.6];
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
/** How many pictures an answer keeps. */
const KEPT = 6;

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

/** The part of a unit from some of its rounds. Its pictures were taken in the last seconds before their fights. */
function part(unit: ReadUnit, timeline: RoundReading[], from: number, to = unit.rounds.length): ReadUnit {
  if (!from && to >= unit.rounds.length) return unit;
  const { rounds, held, apart, pictures } = unit;
  const start = from ? timeline[rounds[from - 1][0]].board!.at : -Infinity;
  const end = to < rounds.length ? timeline[rounds[to - 1][0]].board!.at : Infinity;
  return {
    from: from ? timeline[rounds[from][0]].start : unit.from,
    rounds: rounds.slice(from, to),
    ...(held ? { held: held.slice(from, to) } : {}),
    ...(apart ? { apart: apart.slice(from, to) } : {}),
    pictures: pictures.filter((p) => p.at > start && p.at <= end),
  };
}

/** The part of a unit that had been seen by a second of the video. */
function seenBy(unit: ReadUnit, timeline: RoundReading[], until: number): ReadUnit | undefined {
  const rounds = unit.rounds.filter(([round]) => timeline[round].board!.at <= until).length;
  const pictures = unit.pictures.filter((p) => p.at <= until);
  return rounds && pictures.length ? { ...part(unit, timeline, 0, rounds), pictures } : undefined;
}

export interface FinalUnit { name: string; stars: number; items: string[] }

interface Naming {
  /** Leaves out everything after this second, also what it would have told about the time before. */
  until?: number;
  /** The board the game ended with, from Riot. */
  final?: FinalUnit[];
  rest?: () => Promise<void>;
}

/** The game's lists of who fought, and Riot's of the last board, each with the round it is about. */
function lineupsOf(read: ReadUnits, timeline: RoundReading[], until: number, final?: FinalUnit[]): Lineup[] {
  const boards = timeline.flatMap(({ board }, round) => (board ? [{ round, at: board.at, count: board.hexes.length }] : []));
  const lists = (read.fought ?? []).filter(({ at }) => at <= until).flatMap(({ at, units }): Lineup[] => {
    const board = boards.filter((b) => b.at < at).at(-1);
    return board ? [{ round: board.round, count: board.count, units: units.map(([name, stars]) => ({ name, stars })) }] : [];
  });
  const last = boards.at(-1);
  return [...lists, ...(lists.length && final?.length && last && until === Infinity ? [{ round: last.round, count: last.count, units: final, final: true as const }] : [])];
}

/** One unit, or the part of one until it may have become another. `whole` is its place among the units that were read. */
interface Piece { unit: ReadUnit; whole: number; /** Names you gave it, and names you gave the rest of the whole. */ own: string[]; rest: string[]; never: Set<string> }

/**
 * Who the units of one recording are. What you said comes first. Then the game's own lists of who fought, which often leave
 * one champion only. Last comes what a unit looks like: like one you named, here or in another game, or like one of the few
 * the lists leave. A unit that this does not settle has no name.
 */
export async function nameUnits(recording: string, read: ReadUnits, timeline: RoundReading[], named: NamedUnit[], { until = Infinity, final, rest = async () => {} }: Naming = {}): Promise<RosterUnit[]> {
  const placesOf = (unit: ReadUnit) => new Set(unit.rounds.map(([round, hex]) => `${timeline[round].stage} ${hex}`));
  const answers = (places: Set<string>) => named.filter((n) => n.recording === recording && places.has(`${n.round} ${n.hex}`));
  const yes = (all: NamedUnit[]) => [...new Set(all.filter((n) => !n.not).map((n) => n.name))];
  const lineups = unmask(lineupsOf(read, timeline, until, final));

  const cut = (most: number): Piece[] => read.units.flatMap((read, whole) => {
    const unit = seenBy(read, timeline, until);
    if (!unit) return [];
    const cuts = lineups.length ? cutsOf(unit, lineups, unit.apart, most) : [];
    // An answer about a round that is hidden still is about this unit.
    const all = answers(placesOf(read));
    return [0, ...cuts].map((from, i): Piece => {
      const piece = part(unit, timeline, from, cuts[i]);
      const mine = cuts.length ? all.filter((n) => placesOf(piece).has(`${n.round} ${n.hex}`)) : all;
      return { unit: piece, whole, own: yes(mine), rest: yes(all), never: new Set(all.filter((n) => n.not).map((n) => n.name)) };
    });
  });
  /** What you said about a unit goes for all of it, as long as the lists do not say that a part is somebody else. */
  const tell = (pieces: Piece[]) => {
    const told = pieces.map(({ own, never }) => ({ never, ...(own.length === 1 ? { name: own[0] } : {}) }));
    const can = whoFits(pieces.map((p) => p.unit), lineups, told);
    for (const [i, { own, rest }] of pieces.entries()) if (!own.length && rest.length === 1 && can[i]?.has(rest[0])) told[i].name = rest[0];
    return { pieces, told, can: whoFits(pieces.map((p) => p.unit), lineups, told) };
  };
  const solve = () => LINKS.map((most) => () => tell(cut(most))).reduce<ReturnType<typeof tell> | undefined>((best, next) => (best && !best.can.includes(undefined) ? best : next()), undefined)!;
  const { pieces, told, can: first } = solve();
  let can = first;
  const units = pieces.map((p) => p.unit);
  await rest();

  const yours = pieces.map((_, i) => told[i].name !== undefined);
  const together = units.map((unit) => new Set(unit.rounds.map(([round]) => round)));
  const meets = (i: number, j: number) => i !== j && [...together[i]].some((round) => together[j].has(round));
  // An answer about a round that is hidden can only be used for the unit it was given to.
  const shown = new Set(timeline.filter((r) => r.board && r.board.at <= until).map((r) => r.stage));
  const known = named.filter((n) => n.recording !== recording || shown.has(n.round)).map((n) => ({ ...n, id: idOf(n.pictures) }));
  const ids = units.map((unit) => idOf(looks(unit)));
  const listed = new Set(lineups.flatMap((l) => l.units.map((u) => u.name)));
  /** The one it has to be: you said so, or the lists do. */
  const settled = (i: number) => (told[i].name ?? (can[i]?.size === 1 ? [...can[i]!][0] : undefined)) || undefined;
  const allowed = (i: number, name: string) => !can[i] || can[i]!.has(name) || (can[i]!.has(NOBODY) && !listed.has(name));
  const likenessOf = (i: number, certain: (string | undefined)[]) => {
    const [like, notLike] = [new Map<string, number>(), new Map<string, number>()];
    const note = (best: Map<string, number>, name: string, off: number) => { if (off < (best.get(name) ?? Infinity)) best.set(name, off); };
    for (const n of known) if (n.pictures.length) note(n.not ? notLike : like, n.name, unlike(looks(units[i]), n.pictures, ids[i] + n.id));
    for (const [j, name] of certain.entries()) if (name && !yours[j] && units[j].pictures.length) note(like, name, unlike(looks(units[i]), looks(units[j]), ids[i] + ids[j]));
    // You said of a unit that it is not this champion. That goes for those that look more like it than like the champion.
    return new Map([...like].filter(([name, off]) => allowed(i, name) && !pieces[i].never.has(name) && off < (notLike.get(name) ?? Infinity)));
  };

  const byLooks = new Map<number, { name: string; few: boolean }>();
  const likeness = units.map(() => new Map<string, number>());
  for (let certain = units.map((_, i) => settled(i)); ;) {
    const found: { i: number; name: string; off: number; lead: number; few: boolean }[] = [];
    for (const i of units.keys()) {
      if (certain[i] || byLooks.has(i) || pieces[i].own.length || !units[i].pictures.length) continue;
      likeness[i] = likenessOf(i, certain);
      await rest();
      const [first, second] = [...likeness[i]].sort((a, b) => a[1] - b[1]);
      if (!first) continue;
      const lead = (second?.[1] ?? 1) - first[1];
      const few = !!can[i] && !can[i]!.has(NOBODY) && [...can[i]!].every((name) => likeness[i].has(name));
      // The same champion twice on one board is rare enough that the one that looks less like it is more likely somebody else.
      const twin = !few && units.some((_, j) => (certain[j] ?? byLooks.get(j)?.name) === first[0] && meets(i, j));
      if (!twin && ((first[1] < SAME && lead > CLEAR) || (few && first[1] < NEAREST && lead > APART))) found.push({ i, name: first[0], off: first[1], lead, few });
    }
    // The clearest one first: who it is can settle the others.
    const [best] = found.sort((a, b) => a.off - a.lead - (b.off - b.lead));
    if (!best) break;
    byLooks.set(best.i, best);
    const next = whoFits(units, lineups, told.map((t, i) => (byLooks.has(i) ? { ...t, name: byLooks.get(i)!.name } : t)));
    // If it does not fit in with the lists after all, it stays a guess.
    if (next.filter((c) => !c).length > can.filter((c) => !c).length) { byLooks.delete(best.i); pieces[best.i].never.add(best.name); continue; }
    can = next;
    certain = units.map((_, i) => (byLooks.has(i) ? undefined : settled(i)));
  }

  const names = units.map((_, i) => byLooks.get(i)?.name ?? settled(i));
  const roster = units.map((unit, i): RosterUnit & { whole: number } => {
    const base = { rounds: unit.rounds.map(([round, hex]): [string, number] => [timeline[round].stage, hex]), ...(unit.held ? { held: unit.held } : {}), from: unit.from, whole: pieces[i].whole };
    const name = names[i];
    if (name && isUnknown(name)) return { unlisted: true, ...base };
    if (name) return { name, by: yours[i] ? 'you' : byLooks.has(i) && !byLooks.get(i)!.few ? 'looks' : 'list', ...base };
    const taken = new Set(names.filter((n, j) => n && meets(i, j)));
    const near = new Set(units.flatMap((_, j) => (names[j] && !meets(i, j) && [...together[i]].some((round) => together[j].has(round - 1) || together[j].has(round + 1)) ? [names[j]] : [])));
    const alike = [...likeness[i]].map(([name, off]) => ({ name, off: taken.has(name) ? off + STAYED : near.has(name) ? off - STAYED : off })).sort((a, b) => a.off - b.off);
    const { own, rest, never } = pieces[i];
    const left = [...can[i] ?? []].filter((name) => !isUnknown(name));
    if (left.length && left.length === can[i]!.size && !left.includes(NOBODY)) {
      const order = [...own, ...rest, ...alike.map((a) => a.name), ...left];
      return { offered: [...new Set(order)].filter((name) => left.includes(name)).slice(0, OFFERED), only: true, ...base };
    }
    const likely = alike.filter(({ off }) => off < HARDLY).slice(0, LOOKALIKES);
    const namesOf = (sure: boolean) => likely.filter(({ off }) => off < LIKELY === sure).map(({ name }) => name);
    // What was bought last before it showed up comes first.
    const cards = read.bought.filter(([at, name]) => at <= Math.min(until, unit.from + LATE) && !name.includes('?') && !taken.has(name)).map(([, name]) => name).reverse();
    const offered = [...new Set([...own, ...rest, ...namesOf(true), ...(left.length < OFFERED ? left.filter((n) => n !== NOBODY) : []), ...cards, ...namesOf(false)])].filter((name) => !never.has(name) && (own.includes(name) || allowed(i, name)));
    return { offered: offered.slice(0, OFFERED), ...base };
  });
  // Parts of one unit that turned out to be the same one are put together again.
  return roster.reduce<typeof roster>((all, unit) => {
    const last = all.at(-1);
    const same = last && last.whole === unit.whole && last.name === unit.name && last.unlisted === unit.unlisted && last.offered?.join() === unit.offered?.join();
    if (!same) return [...all, unit];
    return [...all.slice(0, -1), { ...last, ...(last.by === 'you' || unit.by === 'you' ? { by: 'you' as const } : {}), rounds: [...last.rounds, ...unit.rounds], ...(last.held && unit.held ? { held: [...last.held, ...unit.held] } : {}) }];
  }, []).map(({ whole: _, ...unit }) => unit);
}

/** The unit that was read, cut down to the rounds of one in the roster. */
export function readOf(read: ReadUnits, timeline: RoundReading[], stage: string, hex: number, count: number): ReadUnit | undefined {
  const at = (unit: ReadUnit) => unit.rounds.findIndex(([round, h]) => h === hex && timeline[round]?.stage === stage);
  const unit = read.units.find((u) => at(u) >= 0);
  return unit && part(unit, timeline, at(unit), at(unit) + count);
}

/** What the lists of one game settle without any help. */
export async function settle(read: ReadUnits, timeline: RoundReading[], rest?: () => Promise<void>): Promise<ReadUnits> {
  if (!read.fought?.length) return read;
  const roster = await nameUnits('', read, timeline, [], { rest });
  return { ...read, settled: roster.flatMap(({ name, by, rounds }) => (name && by === 'list' ? [[name, ...rounds[0], rounds.length] as const] : [])).map((s) => [...s]) };
}

/** Your last games are enough to know what champions look like, and champions change with every set. */
const GAMES = 8;

/** The units of a recording, named with everything that is known: your answers, your other games and Riot's board at the end. `championOf` says the name of a champion by Riot's id. */
export async function nameRecording(store: RecordingStore, id: string, championOf: (id: string) => string | undefined, options: Omit<Naming, 'final'> = {}): Promise<RosterUnit[] | undefined> {
  const [read, timeline] = [store.units(id), store.timeline(id)];
  if (!read || !timeline) return undefined;
  const named = store.named();
  const others = store.list().filter((meta) => meta.id !== id && meta.read?.status === 'done').slice(0, GAMES).flatMap(({ id: recording }): NamedUnit[] => {
    const [other, rounds] = [store.units(recording), store.timeline(recording)?.rounds];
    if (!other?.settled || !rounds) return [];
    const said = new Set(named.filter((n) => n.recording === recording).map((n) => `${n.round} ${n.hex}`));
    return other.settled.flatMap(([name, round, hex, count]) => {
      const unit = readOf(other, rounds, round, hex, count);
      // Where you said something, that counts.
      if (!unit?.pictures.length || unit.rounds.some(([r, h]) => said.has(`${rounds[r].stage} ${h}`))) return [];
      return [{ name, recording, round, hex, pictures: lookOf(unit) }];
    });
  });
  const units = store.get(id)?.match?.units.map(({ id: unit, star, items }) => ({ name: championOf(unit), stars: star, items }));
  const final = units?.every((u): u is FinalUnit => u.name !== undefined) ? units : undefined;
  return nameUnits(id, read, timeline.rounds, [...named, ...others], { ...options, final });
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
  const same = unit.pictures.map((p) => p.rgb).filter((rgb) => rgb === shown || difference(pictureOf(shown), pictureOf(rgb)) < AGREE);
  return same.length <= KEPT ? same : Array.from({ length: KEPT }, (_, i) => same[Math.round((i * (same.length - 1)) / (KEPT - 1))]);
}
