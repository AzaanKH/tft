import type { Board } from '../../src/capture/api';
import type { Box, Gray } from './glyphs';

/**
 * Finds your units on your half of the board by their health bars: green for you, red for everyone else, always the
 * same size and always over the unit's head. Which champion it is cannot be told from the bar.
 */

/** Your half of the board, high enough for the bar of a tall unit in the front row. */
export const FIELD: Box = { x: 620, y: 320, w: 1280, h: 540 };
/** The same with your bench below it, and room for whole units around the edges. */
export const GROUND: Box = { x: 440, y: 320, w: 1540, h: 860 };

/** Green less red and blue. It leaves the bars bright and nearly everything else dark, green arenas included. */
export const FIELD_FILTER = 'format=gbrp,colorchannelmixer=rr=-1:rg=1:rb=-1,extractplanes=r';

/** The middle of a bar and its top edge, in screen pixels. */
export interface Bar { x: number; y: number }

/** A full bar is 82 to 88 wide. In a fight it gets shorter, and the unit has left its hex. */
const BAR = { min: 80, max: 90, rows: 3 };
const BRIGHT = 90;
/** The thin lines that divide a bar. */
const TICK = 6;

/** `from` is the top left corner of the image on the screen. */
export function findBars({ data, width, height }: Gray, from: { x: number; y: number } = FIELD): Bar[] {
  const found: { x: number; w: number; top: number; bottom: number; rows: number }[] = [];
  for (let y = 0; y < height; y += 1) {
    let start = -1;
    let last = -TICK;
    const close = () => {
      const w = last - start + 1;
      if (start >= 0 && w >= BAR.min && w <= BAR.max) {
        const bar = found.find((b) => Math.abs(b.x - start) <= 3 && y - b.bottom <= 2);
        if (bar) { bar.bottom = y; bar.rows += 1; } else found.push({ x: start, w, top: y, bottom: y, rows: 1 });
      }
      start = -1;
    };
    for (let x = 0; x < width; x += 1) {
      if (data[y * width + x] <= BRIGHT) continue;
      if (x - last > TICK) close();
      if (start < 0) start = x;
      last = x;
    }
    close();
  }
  return found.filter((b) => b.rows >= BAR.rows).map((b) => ({ x: from.x + b.x + Math.round(b.w / 2), y: from.y + b.top }));
}

/**
 * Where the bars of each row are, front row first. The camera looks from behind your seat, so rows get wider towards you.
 * How high a bar is depends on how tall the unit is, but rows with the same columns are too far apart for that to matter:
 * `top` and `bottom` are halfway to them.
 */
const LATTICE = [
  { middle: 1206, step: 161.3, top: 0, bottom: 555 },
  { middle: 1284, step: 163.7, top: 400, bottom: 650 },
  { middle: 1200, step: 171, top: 555, bottom: 740 },
  { middle: 1285, step: 177, top: 650, bottom: 860 },
];
const COLUMNS = 7;
/** Neighbouring rows are at least 60 apart sideways. */
const NEAR = 24;

/** The hex a bar is over: 0 to 27, seven to a row, front row first, left to right. Undefined for a unit on the move. */
export function hexAt({ x, y }: Bar): number | undefined {
  let best: number | undefined;
  let nearest = NEAR;
  for (const [row, { middle, step, top, bottom }] of LATTICE.entries()) {
    if (y < top || y >= bottom) continue;
    const column = Math.round((x - middle) / step) + 3;
    if (column < 0 || column >= COLUMNS) continue;
    const off = Math.abs(x - middle - (column - 3) * step);
    if (off < nearest) { nearest = off; best = row * COLUMNS + column; }
  }
  return best;
}

/** The nine places of the bench, left to right, by the bars over them. */
const SLOTS = { first: 544, step: 161, top: 880, count: 9 };

/** The place on the bench a bar is over, 0 to 8. */
export function slotAt({ x, y }: Bar): number | undefined {
  const slot = Math.round((x - SLOTS.first) / SLOTS.step);
  return y >= SLOTS.top && slot >= 0 && slot < SLOTS.count && Math.abs(x - SLOTS.first - slot * SLOTS.step) < 30 ? slot : undefined;
}

/** The whole bar is on it. */
const onField = ({ x, y }: Bar) => x - BAR.min / 2 >= FIELD.x && x + BAR.min / 2 <= FIELD.x + FIELD.w && y + BAR.rows <= FIELD.y + FIELD.h;

/** The hexes your units stand on in one frame. Undefined when one of them is between hexes: being dragged, or fighting. */
export function readField(bars: Bar[]): number[] | undefined {
  const hexes = bars.filter(onField).map(hexAt);
  if (hexes.includes(undefined) || new Set(hexes).size < hexes.length) return undefined;
  return (hexes as number[]).sort((a, b) => a - b);
}

/** A description can cover a unit right up to the fight, so a fuller board from this long before counts as well. */
const COVERED_SECONDS = 6;
/** From stage 2 on, no fight starts earlier in a round. A whole board last seen before that is out of date. */
const PLANNING_SECONDS = 18;
/** Levelling up this soon after a board was seen means there was still time to add a unit. */
const LEVEL_SECONDS = 20;

/** What one second of a round shows: the filled hexes, if nothing is between two, and your level. */
export interface Look { hexes?: number[]; level?: number }

/**
 * The board you went into a round's fight with: the last one that stood still for two seconds. During the fight units
 * leave their hexes and lose health, so it is not mistaken for one. A board with fewer units than your level is left
 * out: nearly always something covers one of them, such as the name over your Little Legend.
 */
export function boardOf(looks: Look[]): Board | undefined {
  const key = (t: number) => (looks[t]?.hexes?.length ? looks[t].hexes!.join() : undefined);
  const whole = looks.flatMap(({ hexes, level }, at) => (hexes && level !== undefined && hexes.length >= level
    && (key(at) === key(at - 1) || key(at) === key(at + 1)) ? [{ hexes, at }] : []));
  const last = whole.at(-1);
  if (!last || looks.slice(last.at, last.at + LEVEL_SECONDS).some(({ level }) => level! > looks[last.at].level!)) return undefined;
  return whole.filter((b) => b.at >= last.at - COVERED_SECONDS).reduce((a, b) => (b.hexes.length >= a.hexes.length ? b : a));
}

/** The shared draft: nobody fights, and there is no board on the screen for most of it. */
const isCarousel = (stage: string) => stage[0] !== '1' && stage.endsWith('-4');

/** Your board in each round, where it could be read. `looks` has one entry per second of the video. */
export function findBoards(rounds: { stage: string; start: number; end: number }[], looks: Look[]): (Board | undefined)[] {
  const boards = rounds.map(({ stage, start, end }) => {
    const board = isCarousel(stage) ? undefined : boardOf(looks.slice(start, end));
    return board && (stage[0] === '1' || board.at >= PLANNING_SECONDS) ? { hexes: board.hexes, at: start + board.at } : undefined;
  });
  // Items and some units put more on the board than your level, and then a covered one does not show in the count. It does
  // next to the rounds around it, which had more. Two in a row or longer, up to the end, is a board that did get smaller.
  const extra = boards.map((b) => b && b.hexes.length - looks[b.at].level!);
  return boards.map((board, i) => {
    const earlier = extra.slice(0, i).filter((e) => e !== undefined);
    const later = extra.slice(i + 1).filter((e) => e !== undefined);
    const most = Math.max(0, ...earlier);
    const covered = extra[i]! < most && (later.length ? later.some((e) => e >= most) : earlier.at(-1) === most);
    return covered ? undefined : board;
  });
}
