import { distance, normalize, segment, type Box, type Gray } from './glyphs';
import { SMALL_TEMPLATES, SWORDS, TEMPLATES, type GlyphName, type Template } from './templates';

/** What one video frame says. A field is missing when that part of the HUD is hidden or unreadable, never guessed. */
export interface HudReading {
  /** "3-2" */
  stage?: string;
  level?: number;
  gold?: number;
  hp?: number;
  /** Your row on the scoreboard, 0 at the top. It is sorted by health. Missing when the scoreboard is not on screen. */
  place?: number;
  /** The other seven players, top of the scoreboard first. Missing when the scoreboard is not on screen. */
  others?: ScoreboardRow[];
  /** The hexes your units stand on. Missing while one of them is between two. */
  field?: number[];
}

export interface ScoreboardRow {
  hp?: number;
  level?: number;
  /** Crossed swords under the health: you could fight this player next. Shown while planning. */
  mayFace?: true;
  /** A small picture of the portrait. Rows change places and names get covered, so this is what tells players apart. */
  face: Uint8Array;
}

/** The HUD scales with the screen, so every position is written for this size and other 16:9 videos are scaled to it. */
export const SCREEN = { width: 2560, height: 1440 };

/** The parts of the screen the reader needs, with even coordinates because the video stores colour at half size. */
export const REGIONS = {
  stage: { x: 1016, y: 4, w: 160, h: 44 },
  level: { x: 364, y: 1172, w: 92, h: 42 },
  gold: { x: 1220, y: 1178, w: 102, h: 36 },
  /** All eight players: health, portrait and level. */
  scoreboard: { x: 2360, y: 200, w: 200, h: 960 },
} as const satisfies Record<string, Box>;

/**
 * The scoreboard is read from the blue channel alone. Win streaks set portraits
 * on fire over the last digit of health; the flames are yellow, so in blue they
 * disappear while white text stays. Knocked-out players' greyed portraits also
 * look the same as before.
 */
export const BLUE_REGION = 'scoreboard';

/** The regions are stacked into one narrow image per frame, in the order above. */
export const STRIP = {
  width: 200,
  height: Object.values(REGIONS).reduce((sum, r) => sum + r.h, 0),
};

const inStrip = (name: keyof typeof REGIONS): Box => {
  let y = 0;
  for (const [key, r] of Object.entries(REGIONS)) {
    if (key === name) return { x: 0, y, w: r.w, h: r.h };
    y += r.h;
  }
  throw new Error(name);
};
const STAGE = inStrip('stage');
const LEVEL = inStrip('level');
const GOLD = inStrip('gold');
const SCOREBOARD = inStrip('scoreboard');

/** Real glyphs land within 10 of their template and the next-best digit is 60 or more away; anything unclear is rejected. */
const MAX_DISTANCE = 40;

/** The crossed swords land within 40 of their template all game; anything else there is 65 or more away. */
const MAX_SWORDS_DISTANCE = 45;

const tall = (b: Box) => b.h >= 18 && b.h <= 24;
const small = (b: Box) => b.h >= 10 && b.h <= 16;

/** HUD text never touches the edge of its region; frames, portraits and scenery do. */
const inside = (b: Box, region: Box) => b.y > region.y && b.y + b.h < region.y + region.h;

function identify(image: Gray, box: Box, templates: Template[] = TEMPLATES): GlyphName | undefined {
  let best: GlyphName | undefined;
  let bestDistance = MAX_DISTANCE;
  // Video compression can smear a glyph into one extra row, which would shift the whole comparison.
  const { x, y, w, h } = box;
  for (const b of [box, { x, y: y + 1, w, h: h - 1 }, { x, y, w, h: h - 1 }]) {
    const cell = normalize(image, b);
    for (const t of templates) {
      const d = distance(cell, t.cell);
      if (d < bestDistance) { best = t.name; bestDistance = d; }
    }
  }
  return best;
}

const isDigit = (name: GlyphName | undefined): name is GlyphName => name !== undefined && /^\d$/.test(name);

/**
 * Shapes standing next to each other, as a number. One unknown shape rejects
 * the whole number: dropping it would turn 56 into 6.
 */
function number(image: Gray, boxes: Box[], templates?: Template[]): number | undefined {
  if (!boxes.length || boxes.length > 3) return undefined;
  let text = '';
  for (const [i, box] of boxes.entries()) {
    const name = identify(image, box, templates);
    if (!isDigit(name) || (i && box.x - (boxes[i - 1].x + boxes[i - 1].w) > 10)) return undefined;
    text += name;
  }
  return text.length > 1 && text[0] === '0' ? undefined : Number(text);
}

/** "3-2": two digits with a dash between them. The bar is narrower in stage 1, so the text is searched for, not assumed. */
function readStage(image: Gray): string | undefined {
  const shapes = segment(image, STAGE);
  for (let i = 0; i + 2 < shapes.length; i += 1) {
    const [a, dash, b] = shapes.slice(i, i + 3);
    if (!tall(a) || !tall(b) || dash.h > 6 || dash.w > 14 || b.x - (a.x + a.w) > 20) continue;
    const [stage, round] = [identify(image, a), identify(image, b)];
    if (isDigit(stage) && isDigit(round) && stage !== '0' && round !== '0') return `${stage}-${round}`;
  }
  return undefined;
}

/** "Lvl. 7": the number after the L, so a card or menu covering the bar cannot be mistaken for a level. */
function readLevel(image: Gray): number | undefined {
  const shapes = segment(image, LEVEL).filter(tall);
  const label = shapes.findIndex((s) => identify(image, s) === 'L');
  if (label < 0) return undefined;
  const level = number(image, shapes.slice(label + 1).filter((s) => s.x > shapes[label].x + 45));
  return level !== undefined && level >= 1 && level <= 12 ? level : undefined;
}

function readGold(image: Gray): number | undefined {
  const shapes = segment(image, GOLD).filter(tall);
  const coin = shapes.findIndex((s) => identify(image, s) === 'coin');
  return coin < 0 ? undefined : number(image, shapes.slice(coin + 1));
}

/** A number with its minus sign, if any: knocked-out players go below zero. */
function health(image: Gray, region: Box, size: (b: Box) => boolean, templates?: Template[]): number | undefined {
  const all = segment(image, region);
  const shapes = all.filter((s) => inside(s, region));
  const digits = shapes.filter(size);
  const hp = number(image, digits, templates);
  if (hp === undefined) return undefined;
  const [{ x, y, h }] = digits;
  const last = digits[digits.length - 1];
  // Something as tall as a digit right beside the number may be one that was not recognized: 100 must not become 10.
  if (all.some((s) => !digits.includes(s) && s.h > h / 2 && s.x + s.w > x - h / 2 && s.x < last.x + last.w + h / 2)) return undefined;
  const minus = shapes.some((s) => s.h <= h / 3 && s.w >= h / 5 && s.w <= h * 0.6 && s.x < x && x - (s.x + s.w) < h / 2
    && Math.abs(s.y + s.h / 2 - (y + h / 2)) < h / 4);
  return minus ? -hp : hp;
}

/** Whether the crossed swords are at this spot, give or take a pixel. */
function hasSwords(image: Gray, x: number, y: number): boolean {
  return [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) =>
    distance(normalize(image, { x: x + dx, y: y + dy, w: 14, h: 14 }), SWORDS) < MAX_SWORDS_DISTANCE));
}

/** Rows are this far apart. Yours is drawn larger, which pushes the rows below it down. */
const ROW = 106.7;
const OWN_ROW_EXTRA = 14;
const FACE = 12;

/** The middle of a portrait averaged down to 12×12, stretched to full contrast so a dimmed screen looks the same. */
function face(image: Gray, centerX: number, centerY: number): Uint8Array {
  const step = 3;
  const sums: number[] = [];
  for (let fy = 0; fy < FACE; fy += 1) {
    for (let fx = 0; fx < FACE; fx += 1) {
      let sum = 0;
      for (let dy = 0; dy < step; dy += 1) {
        for (let dx = 0; dx < step; dx += 1) {
          sum += image.data[(centerY + (fy - FACE / 2) * step + dy) * image.width + centerX + (fx - FACE / 2) * step + dx];
        }
      }
      sums.push(sum);
    }
  }
  const min = Math.min(...sums);
  const range = Math.max(1, Math.max(...sums) - min);
  return Uint8Array.from(sums, (v) => Math.round(((v - min) / range) * 255));
}

/**
 * Everyone's health and level. The scoreboard is sorted by health, so rows
 * move, but only yours is drawn large: find it, and the other seven sit at
 * fixed places around it. Each row is read on its own, so a bright background
 * behind one does not wash out another.
 */
function readScoreboard(image: Gray): Pick<HudReading, 'hp' | 'level' | 'place' | 'others'> {
  const level = (x: number, y: number) => {
    const region = { x, y, w: 24, h: 22 };
    const read = (brightest?: number) => number(image, segment(image, region, brightest).filter((s) => inside(s, region) && small(s)), SMALL_TEMPLATES);
    // Streak flames reach this digit too, and leave it only a little brighter than its surroundings.
    const value = read() ?? read(0.8);
    return value !== undefined && value >= 1 && value <= 12 ? value : undefined;
  };
  for (let place = 0; place < 8; place += 1) {
    const hp = health(image, { x: 2, y: SCOREBOARD.y + Math.round(55 + place * ROW), w: 84, h: 34 }, tall);
    if (hp === undefined) continue;
    const others = Array.from({ length: 8 }, (_, i) => i).filter((i) => i !== place).map((i): ScoreboardRow => {
      const y = SCOREBOARD.y + Math.round(64 + i * ROW) + (i > place ? OWN_ROW_EXTRA : 0);
      return {
        hp: health(image, { x: 74, y: y - 10, w: 34, h: 20 }, small, SMALL_TEMPLATES),
        level: level(163, y + 26),
        ...(hasSwords(image, 87, y + 19) ? { mayFace: true } : {}),
        face: face(image, 146, y),
      };
    });
    return { hp, place, level: level(164, SCOREBOARD.y + Math.round(72 + place * ROW) + 34), others };
  }
  return {};
}

/** Where the portrait in a row is on the screen, as a square. */
export function portraitBox(row: number, ownRow: number): Box {
  const { x, y } = REGIONS.scoreboard;
  const [centerX, centerY, half] = row === ownRow ? [132, Math.round(72 + row * ROW), 38]
    : [147, Math.round(64 + row * ROW) + (row > ownRow ? OWN_ROW_EXTRA : 0), 26];
  return { x: x + centerX - half, y: y + centerY - half, w: 2 * half, h: 2 * half };
}

export function readHud(strip: Gray): HudReading {
  const board = readScoreboard(strip);
  // Your level is also on your portrait, which stays visible when the shop bar is hidden.
  return { stage: readStage(strip), gold: readGold(strip), ...board, level: readLevel(strip) ?? board.level };
}
