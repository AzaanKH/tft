import { COLS, ROWS, props, type Piece } from './hexes';
import { destination, destinations, type Path } from './openings';

/** The champion each ready comp is built around. Its boards all field it. */
export const leads: Record<Path, string> = {
  kayle: 'Kayle', vayne: 'Vayne', ahri: 'Ahri', qiyana: 'Qiyana', jax: 'Jax', ashe: 'Ashe', draven: 'Draven', alune: 'Alune', jinx: 'Jinx', jazzAhri: 'Ahri',
  classicalJazz: 'Jhin', zeri: 'Zeri', guFeng: 'Xayah', sona: 'Sona', hyperpop: 'Ziggs', beach: 'Taliyah', ionic: 'Jinx', kdaReroll: 'Neeko', kda15: "Kai'Sa",
  aurora: 'Aurora', dravenViego: 'Draven', slayer: 'Viego', ezreal: 'Ezreal',
};
export const paths = Object.keys(destinations) as Path[];

export interface Comp {
  /** The ready comp it started as. */
  path?: Path;
  lead?: string;
  board: { name: string; hex: number }[];
}
const spots = (board: Piece[]) => board.map(({ name, hex }) => ({ name, hex }));
export const readyComp = (path: Path): Comp => ({ path, lead: leads[path], board: spots(destination(path).board) });
/** Still the ready comp's champions, wherever they stand. */
export const isReady = ({ path, board }: Comp) => {
  if (!path) return false;
  const names = new Set(board.map((p) => p.name));
  const own = destination(path).board;
  return own.length === names.size && own.every((p) => names.has(p.name));
};

/** Where a champion usually stands in the ready comps, or the nearest free hex to it. */
export function addTo(comp: Comp, name: string): Comp {
  if (comp.board.some((p) => p.name === name)) return comp;
  const taken = new Set(comp.board.map((p) => p.hex));
  const home = paths.flatMap((path) => destination(path).board.filter((p) => p.name === name))[0]?.hex ?? COLS * (ROWS - 1);
  const far = (hex: number) => Math.abs(Math.floor(hex / COLS) - Math.floor(home / COLS)) * COLS + Math.abs(hex % COLS - home % COLS);
  const hex = [...Array(COLS * ROWS).keys()].filter((h) => !taken.has(h)).sort((a, b) => far(a) - far(b))[0];
  return hex === undefined ? comp : { ...comp, lead: comp.lead ?? name, board: [...comp.board, { name, hex }] };
}
export function removeFrom(comp: Comp, name: string): Comp {
  const board = comp.board.filter((p) => p.name !== name);
  return { ...comp, board, lead: comp.lead === name ? board.find((p) => !props.has(p.name))?.name : comp.lead };
}
/** Moves a champion, trading places with whoever stands there. */
export function moveIn(comp: Comp, name: string, hex: number): Comp {
  const from = comp.board.find((p) => p.name === name)?.hex;
  if (from === undefined) return comp;
  return { ...comp, board: comp.board.map((p) => p.name === name ? { ...p, hex } : p.hex === hex ? { ...p, hex: from } : p) };
}

const KEY = 'hexline.comp.v1';
export function savedComp(): Comp {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Comp | null;
    const fine = Array.isArray(saved?.board) && saved.board.every((p) => typeof p?.name === 'string' && Number.isInteger(p.hex) && p.hex >= 0 && p.hex < COLS * ROWS);
    if (fine) return { board: spots(saved.board), lead: typeof saved.lead === 'string' ? saved.lead : undefined, path: saved.path && saved.path in destinations ? saved.path : undefined };
  } catch { /* Start from a ready comp. */ }
  return readyComp('kayle');
}
export function saveComp(comp: Comp) {
  try { localStorage.setItem(KEY, JSON.stringify(comp)); } catch { /* It lasts for this session. */ }
}
