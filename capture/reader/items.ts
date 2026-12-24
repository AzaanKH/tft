import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Held } from '../../src/capture/api';
import type { ExplorerData } from '../../src/explorer/data';
import type { Bar } from './board';
import { decodePng, type Picture } from './png';

/** The part of the screen with a unit's star emblem, health bar and items, at half size. `left` and `top` are its corner on the screen. */
export interface Strip extends Picture { left: number; top: number }
/** Where that is, from the middle and the top of the bar. */
export const STRIP_BOX = { x: -66, y: -8, w: 120, h: 60 };
const HALF = 2;

/** Pictures are compared as this many cells each way, with brightness and contrast taken out. */
export const CELLS = 12;

/** The mean colour of every cell of a part of a picture. */
export function averages(picture: Picture, x: number, y: number, w: number, h: number, columns: number, rows: number): Float32Array {
  const { width, height, rgb } = picture;
  const out = new Float32Array(columns * rows * 3);
  for (let row = 0; row < rows; row += 1) {
    const [y0, y1] = [y + (h * row) / rows, y + (h * (row + 1)) / rows];
    for (let column = 0; column < columns; column += 1) {
      const [x0, x1] = [x + (w * column) / columns, x + (w * (column + 1)) / columns];
      let area = 0;
      const at = (row * columns + column) * 3;
      for (let py = Math.max(0, Math.floor(y0)); py < Math.min(height, Math.ceil(y1)); py += 1) {
        for (let px = Math.max(0, Math.floor(x0)); px < Math.min(width, Math.ceil(x1)); px += 1) {
          const share = (Math.min(py + 1, y1) - Math.max(py, y0)) * (Math.min(px + 1, x1) - Math.max(px, x0));
          area += share;
          for (let c = 0; c < 3; c += 1) out[at + c] += share * rgb[(py * width + px) * 3 + c];
        }
      }
      if (area) for (let c = 0; c < 3; c += 1) out[at + c] /= area;
    }
  }
  return out;
}

const cells = (picture: Picture, x: number, y: number, w: number, h: number, columns = CELLS, rows = CELLS) => level(averages(picture, x, y, w, h, columns, rows));

export function level(values: Float32Array): Float32Array {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const size = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0)) || 1;
  return values.map((v) => (v - mean) / size);
}

/** 1 for the same picture, around 0 for unrelated ones. */
export function likeness(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum;
}

/** An item as the game draws it, by its id. */
export interface ItemArt { id: string; cells: Float32Array }

/** The frame around an icon differs between the game and Riot's files. */
export const FRAME = 0.06;

/** The item icons of the newest patch `npm run kb -- export` has fetched. Without them, items are not read. */
export function loadItems(dir: string): ItemArt[] {
  try {
    const { patches: [patch] } = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8')) as { patches: string[] };
    const { items } = JSON.parse(readFileSync(path.join(dir, `${path.basename(patch)}.json`), 'utf8')) as ExplorerData;
    return items.flatMap(({ id, image }): ItemArt[] => {
      try {
        const picture = image ? decodePng(readFileSync(path.join(dir, 'img', image))) : undefined;
        if (!picture) return [];
        const { width: w, height: h } = picture;
        return [{ id, cells: cells(picture, w * FRAME, h * FRAME, w * (1 - 2 * FRAME), h * (1 - 2 * FRAME)) }];
      } catch { return []; }
    });
  } catch { return []; }
}

/** The three places for items under a bar. */
const SLOT = { x: -53, y: 17.5, step: 34.3, size: 27, count: 3 };
/**
 * No floor came closer to an item than 0.84 in 23 rounds of real games. An icon in its dark frame is one from 0.75 on, and
 * between that and 0.62 something is in the way.
 */
const SURE = 0.86;
const ITEM = 0.75;
const NOTHING = 0.62;
/** Some items share a picture but for their colour. */
const LEAD = 0.05;

/** The line above an icon is part of its dark frame, though a few icons are light up to the edge. A dark floor is no lighter below that line. */
const DARK = 70;
const LIGHTER = 20;

function isFramed({ rgb, width, height, left, top }: Strip, x: number, y: number): boolean {
  const light = (sx: number, sy: number) => {
    const [px, py] = [Math.round((sx - left) / HALF), Math.round((sy - top) / HALF)];
    const i = (py * width + px) * 3;
    return px >= 0 && px < width && py >= 0 && py < height ? Math.max(rgb[i], rgb[i + 1], rgb[i + 2]) : 255;
  };
  const along = Array.from({ length: 13 }, (_, i) => x + 4 + i * HALF);
  const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const edge = mean(along.map((sx) => Math.min(light(sx, y - 1), light(sx, y + 1))));
  return edge < DARK && mean(along.flatMap((sx) => [8, 12, 16, 20, 24].map((down) => light(sx, y + down)))) > edge + LIGHTER;
}

/** What a unit has in each place: an item, nothing, or undefined when that cannot be told. */
function readSlots(strip: Strip, bar: Bar, art: ItemArt[]): (string | '' | undefined)[] {
  const slots: (string | '' | undefined)[] = [];
  // Items fill up from the left, so left of one there is always another. That is why the last place is read first.
  for (let slot = SLOT.count - 1; slot >= 0; slot -= 1) {
    const best = new Map<string, number>();
    for (const dy of [-1, 0, 1]) {
      for (const dx of [-1, 0, 1]) {
        const seen = cells(strip, (bar.x + SLOT.x + slot * SLOT.step + dx - strip.left) / HALF, (bar.y + SLOT.y + dy - strip.top) / HALF, SLOT.size / HALF, SLOT.size / HALF);
        for (const item of art) best.set(item.id, Math.max(best.get(item.id) ?? 0, likeness(seen, item.cells)));
      }
    }
    const [[id, first] = ['', 0], [, second] = ['', 0]] = [...best].sort((x, y) => y[1] - x[1]);
    const filled = slots.some(Boolean);
    const framed = filled || first >= SURE || isFramed(strip, bar.x + SLOT.x - 3 + slot * SLOT.step, bar.y + SLOT.y - 3);
    slots.unshift(framed && first >= ITEM && first > second + LEAD ? id : filled || (framed && first >= NOTHING) ? undefined : '');
  }
  return slots;
}

/** The emblem at the left end of a bar, 9 by 10 cells of red, green and blue: bronze, silver and gold. Averaged from real recordings. */
const EMBLEM = { x: -62, y: -4, w: 18, h: 20, columns: 9, rows: 10 };
const EMBLEMS = [
  '37a56737a56638a265286c4f1d49391e463a1e453a1d453a1e463a38a56638a065235046081623071122081121031123071122041020338a6010352a031622714c319b602968451f04122496632e2c0a090720200a1424886650c7864e9d5f25272021041224a66b3a2e09000b16215b524b9e7458996a48161019041121041225c18a542e09000615213233397c533f7f584330211e041123041224a37358270900143f2e0314212c30357a4c3b7b49373e2624041123805c47200a0031985f1d613d0e1d222f26295939303c27270412246043381b0c1137a56737a164317758162e2e03122204112202112304112203102137a56637a46636a36631825a2a5a4b2b594b2b594c2a594b2b5849',
  '0d1d2808172736495a8fb6c593bbca3d55660211230e262c24583bb2dbeb81a8b80014274153679cc6d3415b6b011124011324011222b0deeda9d6e587afbd263b4f3b5262445e6e5970807393a40114240218293a4d60b1d9e47fa4af011523021325627b8cb3e3f00014240212230212243145579cbdc66b85910214245c7583a7cdd50114230111220212223141518aa7af607a83021323556b778caeb401132110212f263a476d848e526a740415240313233d505e6e87910113235a666e5a6770515f680615252535432c3e4a31414f55646f021223505d673c49530e1d2927344258646d263541041224111f2e021122041424041223202d3b58636a59646b24303d021122051521061b19',
  'fbd55359542c202526dccf60fad551b39b4b817c53807c53817c52483d16212729baa154d7b8488e85540e1a1e0a17264f4b2f0c111e071322cebb56d3b2462628120a12201111232c2d30d0b04e1a1118baab74d9b54a716a4a071121211a0f524b302d342ec8aa491a111aad90454f45211f22217b724fb69c495e502a282c2cac923d16101ca18031554e2e0b131f4a4d469c7e3a54462321262692783314101e646843886924573e1916181a4542312c2c282223287f612616101d0c0f174a3b248a68255c451c12141f0a1321151d25695021141018583d1415191c584a2b906b24523e240b13190311230512230311236850243c331f041121584c36876625886122865e2082612182611f',
].map((digits) => level(Float32Array.from({ length: digits.length / 2 }, (_, i) => parseInt(digits.slice(i * 2, i * 2 + 2), 16))));

function readStars(strip: Strip, bar: Bar): number | undefined {
  const seen = cells(strip, (bar.x + EMBLEM.x - strip.left) / HALF, (bar.y + EMBLEM.y - strip.top) / HALF, EMBLEM.w / HALF, EMBLEM.h / HALF, EMBLEM.columns, EMBLEM.rows);
  const [first, second] = EMBLEMS.map((emblem, i) => ({ stars: i + 1, off: likeness(seen, emblem) })).sort((a, b) => b.off - a.off);
  return first.off > 0.5 && first.off > second.off + 0.2 ? first.stars : undefined;
}

/** Reads a unit from the last seconds before a fight, newest first. An older look only counts for what a newer one could not tell. */
export function readHeld(looks: { strip: Strip; bar: Bar }[], art: ItemArt[]): Held {
  const slots: (string | '' | undefined)[] = Array(SLOT.count).fill(undefined);
  let stars: number | undefined;
  for (const { strip, bar } of looks) {
    stars ??= readStars(strip, bar);
    if (slots.includes(undefined)) readSlots(strip, bar, art).forEach((found, i) => { slots[i] ??= found; });
    if (stars && !slots.includes(undefined)) break;
  }
  return { ...(stars ? { stars } : {}), items: slots.filter((s) => s) as string[], ...(slots.includes(undefined) ? { unsure: true } : {}) };
}
