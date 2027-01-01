import { expect, it } from 'vitest';
import type { RecordingMeta } from '../capture/api';
import { resultsByComp } from './compResults';

const game = (day: number, placement: number, ...units: string[]) => ({
  id: `2026-12-${day}`, patch: '19.2',
  match: { placement, units: units.map((u) => ({ id: u.replace('*', ''), star: 2, items: u.endsWith('*') ? ['a', 'b', 'c'] : [] })) },
}) as unknown as RecordingMeta;

it('puts games with the same carries together, whatever fills the other slots', () => {
  const games = [
    game(14, 2, 'Kayle*', 'Yorick*', 'Locke', 'Swain', 'Galio'), game(12, 1, 'Kayle*', 'Yorick*', 'Bard', 'Olaf', 'Galio'),
    // Shares three fillers with the first, and none of its carries.
    game(11, 7, 'Aurora*', 'Alistar*', 'Locke', 'Swain', 'Galio'), game(13, 4, 'Kayle*', 'Yorick*', 'Swain', 'Olaf', 'Zeri'),
  ];
  const found = resultsByComp(games);
  expect(found.map((c) => [c.core, c.games.map((g) => g.place)])).toEqual([[['Kayle', 'Yorick'], [1, 4, 2]], [['Aurora', 'Alistar'], [7]]]);
  expect(found[0]).toMatchObject({ top4: 3, average: 7 / 3 });
  expect(resultsByComp([...games].reverse())).toEqual(found);
  expect(resultsByComp([{ id: 'x' } as RecordingMeta])).toEqual([]);
});
