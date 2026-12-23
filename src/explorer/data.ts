/**
 * The explorer's snapshot of one patch, written by `npm run kb -- export` and
 * loaded by the app. Boards are packed into arrays of indexes so thousands of
 * games stay one small JSON file, and every query runs in memory.
 */
export interface ExplorerData {
  patch: string;
  generatedAt: number;
  /** Data Dragon image base, e.g. https://ddragon.leagueoflegends.com/cdn/16.24.1/img. Empty when offline. */
  imageBase: string;
  /** Ranked tiers, lowest first; a match's tier is an index into this list. */
  tiers: readonly string[];
  units: { id: string; name: string; cost: number; image?: string }[];
  items: { id: string; name: string; kind: string; image?: string }[];
  traits: { id: string; name: string; image?: string }[];
  /** [tier index or -1 when unknown, game start in ms] per match. */
  matches: [number, number][];
  boards: ExportBoard[];
}

/** Unit on a board: [unit index, star level, item indexes]. */
export type ExportUnit = [number, number, number[]];
/** Active trait: [trait index, units counted, trait tier reached]. */
export type ExportTrait = [number, number, number];
/** One player's final board: [match index, placement, level, units, active traits]. */
export type ExportBoard = [number, number, number, ExportUnit[], ExportTrait[]];
