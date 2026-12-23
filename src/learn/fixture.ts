import type { ExplorerData, ExportBoard, ExportUnit } from '../explorer/data';

/** Synthetic, complete eight-player lobbies. Only tests import this module. */
export function fixture(): ExplorerData {
  const matches = Array.from({ length: 40 }, (): [number, number] => [0, 0]);
  const boards = matches.flatMap((_, match) => Array.from({ length: 8 }, (_, k): ExportBoard => {
    const units: ExportUnit[] = [
      [0, 2, k < 5 ? [0, 1, 2] : [3, 4, 5]], [1, 2, []],
    ];
    if (k < 6) units.push([2, 1, []]);
    if (k < 5) units.push([3, 1, []]);
    if (k < 4) units.push([4, 1, []]);
    return [match, k + 1, k < 4 ? 9 : 8, units, []];
  }));
  return {
    patch: 'test', generatedAt: 1234, imageBase: '', tiers: ['diamond'], matches, boards, traits: [],
    units: ['Anchor', 'Partner', 'Third', 'Fourth', 'Fifth'].map((name, i) => ({ name, cost: i + 1, id: `u${i}` })),
    items: Array.from({ length: 6 }, (_, i) => ({ name: `Item ${i}`, id: `it${i}`, kind: 'other' })),
  };
}
