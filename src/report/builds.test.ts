import { expect, it } from 'vitest';
import type { Held, RosterUnit } from '../capture/api';
import { buildOf } from './builds';

const unit = (name: string | undefined, ...held: [string, number | undefined, string[]][]): RosterUnit => ({
  name, from: 0, rounds: held.map(([stage]) => [stage, 3]), held: held.map(([, stars, items]): Held => ({ ...(stars ? { stars } : {}), items })),
});

it('tells from which round a champion had its stars and items, over several units', () => {
  const units = [
    unit('Jinx', ['2-5', 1, []], ['3-1', 1, ['bow']], ['3-2', undefined, ['rageblade']]),
    unit('Jinx', ['3-3', 2, ['rageblade']], ['3-5', 2, ['rageblade', 'sword']], ['10-1', 1, ['rageblade', 'whisper', 'whisper']]),
    unit('Annie', ['2-5', 3, ['vest']]), unit(undefined, ['2-5', 3, ['tear']]),
  ];
  expect(buildOf(units, 'Jinx')).toEqual({
    stars: [{ stars: 1, from: '2-5' }, { stars: 2, from: '3-3' }],
    items: [{ id: 'bow', from: '3-1', to: '3-1' }, { id: 'rageblade', from: '3-2' }, { id: 'sword', from: '3-5', to: '3-5' }, { id: 'whisper', from: '10-1' }, { id: 'whisper', from: '10-1' }],
  });
});
it('knows nothing about games read before items were', () => {
  expect(buildOf([{ name: 'Jinx', from: 0, rounds: [['2-5', 3]] }], 'Jinx')).toBeUndefined();
  expect(buildOf([], 'Jinx')).toBeUndefined();
});
