import { COLS, ROWS, colOf, rowOf } from '../learn/hexes';

/** A hex is 1 wide and this tall. */
const TALL = 2 / Math.sqrt(3);
/** A hex is a little smaller than its place, so that neighbours do not touch. */
export const SIZE = 0.46;
export const HEX_HEIGHT = SIZE * TALL;
/** Your half of the board. */
export const VIEW_BOX = `0 0 ${COLS + 0.5} ${(ROWS * 0.75 + 0.25) * TALL}`;
export const HEXES = Array.from({ length: ROWS * COLS }, (_, hex) => hex);

/** Every second row sits half a hex to the right. */
export const middle = (hex: number) => ({ x: colOf(hex) + (rowOf(hex) % 2) / 2 + 0.5, y: (rowOf(hex) * 0.75 + 0.5) * TALL });

export function outline(hex: number): string {
  const { x, y } = middle(hex);
  return [[0, -1], [1, -0.5], [1, 0.5], [0, 1], [-1, 0.5], [-1, -0.5]].map(([dx, dy]) => `${x + dx * SIZE},${y + dy * HEX_HEIGHT}`).join(' ');
}

export const ROW_NAMES = ['front row', 'second row', 'third row', 'back row'];
const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh'];

/** "the back left corner", "the front row, third from the left" */
export function whereIs(hex: number): string {
  const [row, column] = [rowOf(hex), colOf(hex)];
  if (row === ROWS - 1 && (column === 0 || column === COLS - 1)) return `the back ${column ? 'right' : 'left'} corner`;
  return column === (COLS - 1) / 2 ? `the middle of the ${ROW_NAMES[row]}`
    : `the ${ROW_NAMES[row]}, ${column < COLS / 2 ? `${NTH[column]} from the left` : `${NTH[COLS - 1 - column]} from the right`}`;
}
