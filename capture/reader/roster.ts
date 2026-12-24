import type { ReadUnit, RoundReading } from '../../src/capture/api';
import { hexAt, slotAt, type Bar, GROUND } from './board';
import type { Gray } from './glyphs';
import { readHeld, STRIP_BOX, type ItemArt, type Strip } from './items';
import { isDim } from './shop';
import { BENCH, difference, follow, PICTURE, prepare, type Look, type Picture, type Unit } from './units';

/** Your board and bench in colour at half size: red, green and blue. */
export interface Colours { planes: [Gray, Gray, Gray] }
/** What a second shows of your units: where each bar is, with a small picture of the unit under it and the bar itself, and the shop. */
export interface Second { units: (Bar & { rgb: Uint8Array; strip?: Strip })[]; shop?: (string | undefined)[] }

/** A unit is drawn bigger the closer it is to you. */
const sizeAt = (y: number) => 1 + 0.045 * Math.max(0, Math.min(4, (y - 480) / 110));

/** The unit under a bar, without the items below the bar, as a box on the screen. */
export function unitBox({ x, y }: Bar) {
  const size = sizeAt(y);
  const tall = 14 + 168 * size;
  return { x: x - 64 * size, y: y - 14 + tall * (32 / 136), w: 128 * size, h: tall * (96 / 136) };
}

export function cutOut({ planes }: Colours, bar: Bar): Uint8Array {
  const box = unitBox(bar);
  const [{ width, height }] = planes;
  const scale = GROUND.w / width;
  const rgb = new Uint8Array(PICTURE * PICTURE * 3);
  const span = (from: number, size: number, i: number, limit: number) => {
    const start = Math.min(limit - 1, Math.max(0, Math.floor((from + (size * i) / PICTURE) / scale)));
    return [start, Math.min(limit, Math.max(start + 1, Math.round((from + (size * (i + 1)) / PICTURE) / scale)))];
  };
  for (let row = 0; row < PICTURE; row += 1) {
    const [top, bottom] = span(box.y - GROUND.y, box.h, row, height);
    for (let column = 0; column < PICTURE; column += 1) {
      const [left, right] = span(box.x - GROUND.x, box.w, column, width);
      for (const [c, { data }] of planes.entries()) {
        let sum = 0;
        for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) sum += data[y * width + x];
        rgb[(row * PICTURE + column) * 3 + c] = Math.round(sum / ((bottom - top) * (right - left)));
      }
    }
  }
  return rgb;
}

/** A bar with its star emblem and the items under it. */
export function cutStrip({ planes }: Colours, bar: Bar): Strip {
  const [{ width, height }] = planes;
  const scale = GROUND.w / width;
  const x = Math.min(width - STRIP_BOX.w / scale, Math.max(0, Math.floor((bar.x + STRIP_BOX.x - GROUND.x) / scale)));
  const y = Math.min(height - STRIP_BOX.h / scale, Math.max(0, Math.floor((bar.y + STRIP_BOX.y - GROUND.y) / scale)));
  const [w, h] = [STRIP_BOX.w / scale, STRIP_BOX.h / scale];
  const rgb = new Uint8Array(w * h * 3);
  for (let row = 0; row < h; row += 1) {
    for (let column = 0; column < w; column += 1) {
      for (const [c, { data }] of planes.entries()) rgb[(row * w + column) * 3 + c] = data[(y + row) * width + x + column];
    }
  }
  return { width: w, height: h, rgb, left: GROUND.x + x * scale, top: GROUND.y + y * scale };
}

/** The first moments of a round still show the last one, and how long planning lasts without a board to tell. */
const SETTLED = 2;
const PLANNING = 22;
/** From one second to the next, a unit that stays where it is changes its pose by less than this. */
const STILL = 0.55;
/** Everything about a unit going into a fight is read from this many seconds, the newest first, as something can be in the way. */
export const LOOKS = 4;

/** The units on your boards, each followed for as long as it can be told that it is the same one, and what they held. */
export async function findUnits(rounds: RoundReading[], seconds: Second[], art: ItemArt[] = [], rest: () => Promise<void> = async () => {}): Promise<ReadUnit[]> {
  const looks: Look[] = [];
  let shop: Second['shop'];
  const dim = seconds.map((second) => {
    if (!second.shop?.every((name) => name !== undefined)) return false;
    if (isDim(second.shop, shop)) return true;
    shop = second.shop;
    return false;
  });
  for (const { stage, start, board } of rounds) {
    if (stage[0] !== '1' && stage.endsWith('-4')) continue;
    for (let at = start + SETTLED; at <= (board?.at ?? start + PLANNING); at += 1) {
      if (dim[at] || !seconds[at]?.units.length) continue;
      const units = seconds[at].units.map((unit) => {
        const slot = slotAt(unit);
        return { ...unit, place: slot === undefined ? hexAt(unit) : BENCH + slot };
      });
      const places = units.map((u) => u.place);
      // One is being dragged, or something looks like a bar.
      if (places.includes(undefined) || new Set(places).size < places.length) continue;
      looks.push({ at, units: units.map(({ rgb, x, y, place }) => ({ place: place!, x, y, picture: prepare(rgb) })) });
    }
  }
  const found = await follow(looks, rest);
  const shown = new Map(looks.flatMap(({ at, units }) => units.map((u): [string, Picture] => [`${at} ${u.place}`, u.picture])));
  const steady = ({ at, place, picture }: Unit['pictures'][number]) => [at - 1, at + 1].every((second) => {
    const other = shown.get(`${second} ${place}`);
    return other && difference(picture, other) < STILL;
  });
  const at = new Map<string, Unit>();
  for (const unit of found) for (const s of unit.seen) at.set(`${s.at} ${s.place}`, unit);
  const boards = new Map<Unit, [number, number][]>();
  for (const [i, { board }] of rounds.entries()) {
    // A unit that is covered just then was seen a moment before, but by now somebody who was still on that hex can stand on another.
    const placed = new Set<Unit>();
    const left = new Set(board?.hexes);
    for (const ago of [0, 1, 2, 3]) {
      for (const hex of left) {
        const unit = at.get(`${board!.at - ago} ${hex}`);
        if (!unit || placed.has(unit)) continue;
        placed.add(unit);
        left.delete(hex);
        boards.set(unit, [...boards.get(unit) ?? [], [i, hex]]);
      }
    }
  }
  const held = new Map<string, ReturnType<typeof readHeld>>();
  const faces = new Map<string, Unit['pictures']>();
  for (const [i, { board }] of rounds.entries()) {
    for (const hex of board?.hexes ?? []) {
      await rest();
      const bars = Array.from({ length: LOOKS }, (_, ago) => seconds[board!.at - ago]?.units.find((u) => slotAt(u) === undefined && hexAt(u) === hex));
      const look = bars.flatMap((u) => (u?.strip ? [{ strip: u.strip, bar: u }] : []));
      if (look.length) held.set(`${i} ${hex}`, readHeld(look, art));
      faces.set(`${i} ${hex}`, bars.flatMap((u, ago) => (u ? [{ at: board!.at - ago, place: hex, x: u.x, y: u.y, picture: prepare(u.rgb) }] : [])));
    }
  }
  return [...boards].map(([unit, rounds]): ReadUnit => {
    const looks = rounds.map(([round, hex]) => faces.get(`${round} ${hex}`) ?? []);
    return {
      from: unit.seen[0].at, rounds, held: rounds.map(([round, hex]) => held.get(`${round} ${hex}`) ?? { items: [] }),
      apart: looks.map((now, i) => (i ? Math.round(Math.min(1, ...now.flatMap((a) => looks[i - 1].map((b) => difference(a.picture, b.picture)))) * 100) / 100 : 0)),
      pictures: looks.flatMap((all) => {
        const best = all.find(steady) ?? all[0];
        return best ? [{ at: best.at, x: best.x, y: best.y, rgb: Buffer.from(best.picture.rgb).toString('base64'), ...(steady(best) ? { steady: true as const } : {}) }] : [];
      }),
    };
  });
}
