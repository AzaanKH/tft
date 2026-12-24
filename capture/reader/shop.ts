import { CELL_H, CELL_W, distance, normalize, segment, type Box, type Gray } from './glyphs';
import { LETTERS } from './letters';

/** The names under the five cards in the shop. */
export const SHOP: Box = { x: 644, y: 1394, w: 1340, h: 36 };
const CARDS = 5;
const CARD_STEP = 269.5;
/** The name's part of a card. The price is to the right of it. */
const NAME = { x: 2, y: 2, w: 200, h: 32 };

/** An empty place in the shop is darker than anything drawn on a card. */
const EMPTY = 60;
/** Letters land within 48 of their template, sparkles of the most expensive cards included. */
const MAX_DISTANCE = 52;
/** Two words are further apart than any two letters. */
const SPACE = 5;

const templates = LETTERS.map(({ art, ...rest }) => ({ ...rest, cell: Uint8Array.from(art, (digit) => parseInt(digit, 16) * 17) }));
if (templates.some((t) => t.cell.length !== CELL_W * CELL_H)) throw new Error('A letter template has the wrong size.');

/** The letters of a name, with the dot of an i joined to it. Sparkles behind a name are smaller than any letter. */
function letters(image: Gray, region: Box): Box[] {
  const found: Box[] = [];
  for (const box of segment(image, region, 0.5)) {
    const last = found.at(-1);
    if (last && box.x < last.x + last.w - 1 && (box.y + box.h <= last.y + 2 || last.y + last.h <= box.y + 2)) {
      const x = Math.min(last.x, box.x);
      const y = Math.min(last.y, box.y);
      Object.assign(last, { x, y, w: Math.max(last.x + last.w, box.x + box.w) - x, h: Math.max(last.y + last.h, box.y + box.h) - y });
    } else {
      found.push({ ...box });
    }
  }
  return found.filter((b) => b.w >= 3 && b.h >= 4);
}

/** The name on one card, '' for a place whose card was bought, or undefined when something is in the way. A letter never seen before is a "?". */
function readName(image: Gray, card: number): string | undefined {
  const region = { ...NAME, x: Math.round(card * CARD_STEP) + NAME.x };
  let brightest = 0;
  for (let y = region.y; y < region.y + region.h; y += 1) {
    for (let x = region.x; x < region.x + region.w; x += 1) brightest = Math.max(brightest, image.data[y * image.width + x]);
  }
  if (brightest < EMPTY) return '';
  let name = '';
  let unknown = 0;
  let end = 0;
  for (const box of letters(image, region)) {
    const cell = normalize(image, box);
    let best: { letter: string; off: number } | undefined;
    for (const t of templates) {
      if (Math.abs(t.h - box.h) > 1 || Math.abs(t.y - box.y) > 1) continue;
      const off = distance(cell, t.cell);
      if (off <= MAX_DISTANCE && off < (best?.off ?? Infinity)) best = { letter: t.letter, off };
    }
    // Only a letter as tall as a capital, on the line, can be one that is not known yet. Anything else is not text.
    if (!best && (name || box.h !== 17 || Math.abs(box.y - 8) > 1)) {
      if (box.h < 8) continue;
      return undefined;
    }
    if (!best) unknown += 1;
    if (name && box.x - end > SPACE) name += ' ';
    // The two differ by a few pixels, and no name has a capital I inside a word.
    name += best?.letter === 'I' && /\w$/.test(name) ? 'l' : best?.letter ?? '?';
    end = box.x + box.w;
  }
  return name.length - unknown >= 2 || name === 'Vi' ? name : undefined;
}

/** The five cards, left to right. See `readName`. */
export const readShop = (image: Gray): (string | undefined)[] => Array.from({ length: CARDS }, (_, card) => readName(image, card));

/** A place in the shop that turned empty while the other cards stayed. `shops` has one entry per second; seconds without a shop are left out. */
export function purchases(shops: ((string | undefined)[] | undefined)[]): { at: number; name: string }[] {
  const bought: { at: number; name: string }[] = [];
  let last: string[] | undefined;
  for (const [at, shop] of shops.entries()) {
    if (!shop || !shop.every((name) => name !== undefined) || isDim(shop, last)) continue;
    const changed = last ? shop.flatMap((name, card) => (name === last![card] ? [] : [card])) : [];
    // Anything else is a new shop.
    if (changed.every((card) => shop[card] === '')) bought.push(...changed.map((card) => ({ at, name: last![card] })));
    last = shop as string[];
  }
  return bought;
}

/** The whole shop goes dark when something is laid over the game, which looks like five empty places. */
export const isDim = (shop: (string | undefined)[], before: (string | undefined)[] | undefined) =>
  shop.every((name) => name === '') && (before?.filter(Boolean).length ?? 0) > 1;
