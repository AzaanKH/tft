import type { Benched } from '../../src/capture/api';
import type { Box } from './glyphs';
import { averages, CELLS, FRAME, level, likeness, type ItemArt } from './items';
import type { Picture } from './png';

/** The column of items you have not given to anyone: ten places, always at the same spot. */
export const ITEM_BENCH: Box = { x: 14, y: 348, w: 60, h: 712 };
const PLACE = { x: 18, y: 352, step: 72, size: 52, count: 10 };
const HALF = 2;

/** Each place as `CELLS` by `CELLS` colours. That is all that is kept of a second until the fights are known. */
export type ItemsLook = Float32Array[];

/** `picture` is the column at half size. */
export function cutItems(picture: Picture): ItemsLook {
  const edge = PLACE.size * FRAME;
  const size = (PLACE.size - 2 * edge) / HALF;
  return Array.from({ length: PLACE.count }, (_, i) => averages(picture,
    (PLACE.x + edge - ITEM_BENCH.x) / HALF, (PLACE.y + i * PLACE.step + edge - ITEM_BENCH.y) / HALF, size, size, CELLS, CELLS));
}

/** The cursor or an overlay such as Discord's can hide part of an icon. What is left can be enough: these parts are tried after the whole. */
const PARTS = ([
  () => true, (x, y) => y < CELLS / 2, (x) => x < CELLS / 2, (x, y) => y >= CELLS / 2, (x) => x >= CELLS / 2, (x, y) => x + y < CELLS - 1,
] as ((x: number, y: number) => boolean)[]).map((has) => Array.from({ length: CELLS * CELLS }, (_, i) => i).filter((i) => has(i % CELLS, Math.floor(i / CELLS))));
const part = (cells: Float32Array, places: number[]) => level(Float32Array.from(places.flatMap((i) => [cells[i * 3], cells[i * 3 + 1], cells[i * 3 + 2]])));

/** The art cut into the same parts, once for a whole game. */
export type PartsArt = { id: string; parts: Float32Array[] }[];
export const partsOf = (art: ItemArt[]): PartsArt => art.map(({ id, cells }) => ({ id, parts: PARTS.map((places) => part(cells, places)) }));

/**
 * In four real games every item scored 0.87 or more as a whole, or 0.84 far ahead of the next one, and the consumables,
 * which there is no art for, at most 0.77 and never far ahead.
 */
const clear = (score: number, lead: number, whole: boolean) => (whole ? (score >= 0.86 && lead >= 0.05) || (score >= 0.75 && lead >= 0.2) : score >= 0.88 && lead >= 0.12);
/** Any part of an icon that is still seen is this much like the item. Of something else, no part was. */
const FITS = 0.8;
/** An empty place is black. Even with a face over it, close to half of it stays so; of an icon it is never a tenth. */
const BLACK = 16;
const EMPTY = 0.25;

/** An item, `''` for an empty place, or undefined for something else: a consumable, or an item that cannot be made out. */
function readPlace(cells: Float32Array, art: PartsArt): string | undefined {
  let black = 0;
  for (let i = 0; i < cells.length; i += 3) if (Math.max(cells[i], cells[i + 1], cells[i + 2]) < BLACK) black += 1;
  const share = black / (CELLS * CELLS);
  if (share > 0.9) return '';
  for (const [i, places] of PARTS.entries()) {
    const seen = part(cells, places);
    let [id, first, second] = ['', 0, 0];
    for (const item of art) {
      const score = likeness(seen, item.parts[i]);
      if (score > first) [id, first, second] = [item.id, score, first];
      else if (score > second) second = score;
    }
    if (clear(first, first - second, i === 0)) return id;
  }
  return share >= EMPTY ? '' : undefined;
}

const fits = (cells: Float32Array, id: string, art: PartsArt) => PARTS.some((places, i) => likeness(part(cells, places), art.find((item) => item.id === id)!.parts[i]) >= FITS);

/**
 * The items on your bench in the first of these looks. The older ones after it only fill in items that are
 * hidden there, as long as nothing else was different. What is still seen of one has to fit: something
 * else can have taken its place.
 */
export function readItemBench(looks: ItemsLook[], art: PartsArt): Benched | undefined {
  if (!looks.length || !art.length) return undefined;
  const now = looks[0].map((cells) => readPlace(cells, art));
  for (const look of looks.slice(1)) {
    if (!now.includes(undefined)) break;
    const before = look.map((cells) => readPlace(cells, art));
    if (now.every((id, i) => id === undefined || !before[i] || id === before[i])) before.forEach((id, i) => { if (id && now[i] === undefined && fits(looks[0][i], id, art)) now[i] = id; });
  }
  // The item removers come first.
  const other = now.filter((id, i) => id === undefined && i > 0).length;
  return { items: now.filter((id) => id) as string[], ...(other ? { other } : {}) };
}
