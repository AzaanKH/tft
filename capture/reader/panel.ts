import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ExplorerData } from '../../src/explorer/data';
import { UNKNOWN, type FoughtUnit, type RoundReading } from '../../src/capture/api';
import type { Box } from './glyphs';
import { averages, level, likeness } from './items';
import { decodePng, type Picture } from './png';

/**
 * After a fight the game lists your units with the damage they did, for about five seconds: a portrait and a frame in the
 * colour of its stars. This is the only place where it says who is on your board without a click.
 */
export const PANEL: Box = { x: 2328, y: 336, w: 160, h: 704 };
const HALF = 2;
/** The portraits, without their frames. */
const ROW = { x: 2343, y: 449, step: 65.2, size: 37, count: 9 };
/** The stars cover the lower end of a portrait. */
const CUT = { columns: 12, rows: 9, share: 0.75 };
/** The name of the player whose units these are. */
const TITLE = { x: 2331, y: 339, w: 150, h: 28, columns: 50, rows: 9 };

/** A champion as the game draws it in lists. */
export interface ChampionArt { id: string; name: string; cells: Float32Array }

/** The portraits of the newest patch `npm run kb -- export` has fetched. */
export function loadChampions(dir: string): ChampionArt[] {
  try {
    const { patches: [patch] } = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8')) as { patches: string[] };
    const { units } = JSON.parse(readFileSync(path.join(dir, `${path.basename(patch)}.json`), 'utf8')) as ExplorerData;
    return units.flatMap(({ id, name, image }): ChampionArt[] => {
      try {
        const picture = image ? decodePng(readFileSync(path.join(dir, 'img', image))) : undefined;
        return picture ? [{ id, name, cells: level(averages(picture, 0, 0, picture.width, picture.height * CUT.share, CUT.columns, CUT.rows)) }] : [];
      } catch { return []; }
    });
  } catch { return []; }
}

/** One second of the panel, at half size. */
export interface PanelLook { at: number; picture: Picture }

const mean = ({ width, rgb }: Picture, x: number, y: number, w: number, h: number) => {
  const sum = [0, 0, 0];
  for (let row = 0; row < h; row += 1) for (let column = 0; column < w; column += 1) for (let c = 0; c < 3; c += 1) sum[c] += rgb[((y + row) * width + x + column) * 3 + c];
  return sum.map((s) => s / (w * h));
};
/** The panel is the same dark green everywhere. */
const DARK = [18, 31, 31];
const isDark = (colour: number[]) => colour.every((v, c) => Math.abs(v - DARK[c]) < 9);

/** Whether the panel is there: dark left of the first portraits and between them. */
export const isOpen = (picture: Picture) => [0, 1, 2].every((row) => {
  const y = Math.round((ROW.y + row * ROW.step - PANEL.y) / HALF);
  return isDark(mean(picture, 1, y, 3, 14)) && isDark(mean(picture, 9, y + 24, 16, 2));
});

/** In four real games every portrait scored 0.86 or more, and what is no champion, such as the sign of a trait, at most 0.62. */
const SURE = 0.8;
const LEAD = 0.15;

/** Bronze, silver or gold, seen left of the portrait. */
function starsOf(picture: Picture, y: number): number | undefined {
  const [r, g, b] = mean(picture, 6, Math.round(y) + 3, 1, 11);
  return b > r + 12 ? 2 : r < b + 30 ? undefined : g < r * 0.7 ? 1 : g > r * 0.8 ? 3 : undefined;
}

/** A row of the list. `unknown` is what it shows if that is no champion there is a portrait of: a summoned unit, or a champion that changed its looks. */
interface Row { name?: string; unknown?: Float32Array; stars?: number }

/** Signs of traits are white on dark, and below the last row there is nothing at all. */
const COLOURFUL = 12;
const isColourful = (cells: Float32Array) => {
  let sum = 0;
  for (let i = 0; i < cells.length; i += 3) sum += Math.max(cells[i], cells[i + 1], cells[i + 2]) - Math.min(cells[i], cells[i + 1], cells[i + 2]);
  return sum / (cells.length / 3) > DARK[2] - DARK[0] + COLOURFUL;
};

export function readPanel(picture: Picture, art: ChampionArt[]): Row[] {
  return Array.from({ length: ROW.count }, (_, i) => i).flatMap((i): Row[] => {
    const [x, y] = [(ROW.x - PANEL.x) / HALF, (ROW.y + i * ROW.step - PANEL.y) / HALF];
    const best = new Map<string, number>();
    for (const dy of [-0.5, 0, 0.5]) {
      for (const dx of [-0.5, 0, 0.5]) {
        const seen = level(averages(picture, x + dx, y + dy, ROW.size / HALF, (ROW.size * CUT.share) / HALF, CUT.columns, CUT.rows));
        for (const { name, cells } of art) best.set(name, Math.max(best.get(name) ?? 0, likeness(seen, cells)));
      }
    }
    const [[name, first] = ['', 0], [, second] = ['', 0]] = [...best].sort((a, b) => b[1] - a[1]);
    const stars = starsOf(picture, y);
    if (first >= SURE && first >= second + LEAD) return [{ name, stars }];
    const seen = averages(picture, x, y, ROW.size / HALF, (ROW.size * CUT.share) / HALF, CUT.columns, CUT.rows);
    return isColourful(seen) ? [{ unknown: level(seen), stars }] : [];
  });
}

const titleOf = (picture: Picture) => level(averages(picture, (TITLE.x - PANEL.x) / HALF, (TITLE.y - PANEL.y) / HALF, TITLE.w / HALF, TITLE.h / HALF, TITLE.columns, TITLE.rows));
/** The same name written in the same place, or the same portrait. */
const SAME = 0.9;

/**
 * Who fought for you in each round. The panel shows somebody else's units while you look at their board. Yours opens after
 * each of your fights, so the name that is over it most often is yours.
 */
export function readFights(looks: PanelLook[], rounds: RoundReading[], art: ChampionArt[]): { at: number; units: FoughtUnit[] }[] {
  const open = looks.map((look) => ({ ...look, title: titleOf(look.picture) }));
  const alike = open.map((a) => open.filter((b) => likeness(a.title, b.title) > SAME));
  const yours = alike.reduce((most, some) => (some.length > most.length ? some : most), []);
  /** Pictures of no known champion get a number, the same one whenever they come back. */
  const unknown: Float32Array[] = [];
  const nameOf = (row: Row) => {
    if (row.name) return row.name;
    let i = unknown.findIndex((cells) => likeness(cells, row.unknown!) > SAME);
    if (i < 0) i = unknown.push(row.unknown!) - 1;
    return `${UNKNOWN}${i + 1}`;
  };
  return rounds.flatMap(({ board }, i) => {
    if (!board) return [];
    const next = rounds.slice(i + 1).find((r) => r.board)?.board!.at ?? Infinity;
    // It can stay open for a moment into the next round.
    const read = yours.filter(({ at }) => at > board.at && at < next && at < (rounds[i + 1]?.start ?? Infinity) + 6)
      .map(({ at, picture }) => ({ at, units: readPanel(picture, art).map((row): FoughtUnit => (row.stars ? [nameOf(row), row.stars] : [nameOf(row)])) })).filter(({ units }) => units.length);
    // While it opens some are still missing, so what was seen most often counts.
    const key = ({ units }: { units: FoughtUnit[] }) => units.map((u) => u.join()).sort().join(' ');
    const often = (look: typeof read[number]) => read.filter((other) => key(other) === key(look)).length;
    const [best] = read.map((look) => ({ look, often: often(look) })).sort((a, b) => b.often - a.often || b.look.units.length - a.look.units.length);
    return best ? [best.look] : [];
  });
}
