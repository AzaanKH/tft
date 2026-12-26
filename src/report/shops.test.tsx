// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sameName, type LinkedMatch, type ShopOffer, type Timeline } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { InTheShop } from './InTheShop';
import { boughtByRound, copiesOf, shopsByRound } from './shops';

const shop = (at: number, cards: string[], ...bought: [number, number][]): ShopOffer => ({ at, cards, bought });
const timeline: Timeline = {
  rounds: [{ stage: '4-1', start: 100, end: 200 }, { stage: '4-2', start: 200, end: 300 }], gold: [], hp: [],
  shops: [
    shop(110, ['Jax', 'Zoe', '?yke', 'Olaf', 'Gnar'], [0, 111]),
    // The free shop of 4-2, a moment before the counter moves on.
    shop(197, ['Jax', 'Jax', 'Vi', 'Olaf', 'Gnar'], [1, 210]),
    ...[215, 216, 217, 218].map((at) => shop(at, ['Zoe', 'Vi', 'Olaf', 'Gnar', 'Annie'])),
    shop(220, ['Jax', 'Zoe', 'Vi', 'Olaf', 'Gnar']),
    shop(297, ['Jax', 'Jax', 'Jax', 'Jax', 'Jax']),
  ],
};
const unit = (id: string, star: number) => ({ id, star, items: [] });
const units: LinkedMatch['units'] = [unit('pyke', 1), unit('jax', 2), unit('jax', 1), unit('mel', 1)];
const data = { items: [], traits: [], imageBase: '', units: [['jax', 'Jax'], ['pyke', 'Pyke'], ['mel', 'Mel']].map(([id, name]) => ({ id, name, cost: 1 })) } as unknown as ExplorerData;
afterEach(cleanup);

describe('shops', () => {
  it('counts them for the round they were for, and not the one after the game', () => {
    expect([...shopsByRound(timeline)]).toEqual([['4-1', 1], ['4-2', 6]]);
    expect([...boughtByRound(timeline)]).toEqual([['4-1', ['Jax']], ['4-2', ['Jax']]]);
  });
  it('finds every copy of a champion, two in one shop included, and one with an unknown letter', () => {
    expect(copiesOf(timeline, 'Jax').map(({ stage, bought }) => [stage, bought])).toEqual([['4-1', true], ['4-2', false], ['4-2', true], ['4-2', false]]);
    expect(copiesOf(timeline, 'Pyke')).toEqual([{ at: 110, stage: '4-1', bought: false }]);
  });
  it('does not mix up short names', () => {
    expect([sameName('Vi', 'Vi'), sameName('Lux', 'Lun'), sameName('Dr.Mundo', 'Dr. Mundo'), sameName('Jinx', 'Jhin')]).toEqual([true, false, true, false]);
  });
});

describe('Your champions in the shop', () => {
  it('shows what you bought and opens the moments you let one go', () => {
    const onWatch = vi.fn();
    const { container } = render(<InTheShop timeline={timeline} units={units} data={data} onWatch={onWatch} />);
    expect([...container.querySelectorAll('li p')].map((p) => p.textContent)).toEqual(['Jax bought 2 of 4', 'Pyke bought 0 of 1']);
    expect(container.querySelector('.shops > p')!.textContent).toMatch(/^You saw 7 shops, most of them in 4-2 \(6\)\./);
    expect([...container.querySelectorAll('li:first-child .shops-dots i')].map((i) => i.hasAttribute('data-bought'))).toEqual([true, false, true, false]);
    fireEvent.click(screen.getByRole('button', { name: 'Watch 4-2, 2 let go' }));
    expect(onWatch).toHaveBeenCalledWith(197.4);
  });
  it('is not there for games whose shops were not read', () => {
    const { container } = render(<InTheShop timeline={{ ...timeline, shops: undefined }} units={units} data={data} onWatch={() => {}} />);
    expect(container.innerHTML).toBe('');
  });
});
