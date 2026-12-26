// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Benched, RoundReading, Timeline } from '../capture/api';
import { RoundBench } from '../film/RoundBoard';
import type { ExplorerData } from '../explorer/data';
import { waitsOf } from './waits';
import { WhatWaited } from './WhatWaited';

const [VEST, TEAR, BLADE, HORN] = ['DA_Component_ChainVest', 'DA_Component_Tear', 'DA_Deathblade', 'DA_Bard19_UniqueItem'];
const data = {
  units: [], traits: [], imageBase: '',
  items: [{ id: VEST, name: 'Chain Vest', kind: 'other' }, { id: TEAR, name: 'Tear', kind: 'other' }, { id: BLADE, name: 'Deathblade', kind: 'other' }],
} as unknown as ExplorerData;
const round = (stage: string, start: number, items?: string[], other?: number): RoundReading => {
  const bench: Benched | undefined = items && { items, ...(other ? { other } : {}) };
  return { stage, start, end: start + 50, ...(bench ? { bench, board: { hexes: [0], at: start + 20 } } : {}) };
};

const rounds = [
  round('1-3', 0, [TEAR]), round('2-1', 100, [TEAR, VEST]), round('2-2', 200, [VEST, VEST, HORN]), round('2-3', 300, [VEST, VEST, HORN]),
  round('2-4', 400), round('2-5', 500, [VEST, BLADE, HORN]), round('2-6', 600, [BLADE]), round('3-1', 700, []),
];
afterEach(cleanup);

describe('waitsOf', () => {
  it('counts fights in a row, from 2-1 on, and passes over rounds without a fight', () => {
    const { withComponent, rounds: read, waits } = waitsOf(rounds)!;
    expect(read.map((r) => r.stage)).toEqual(['2-1', '2-2', '2-3', '2-5', '2-6', '3-1']);
    expect(withComponent).toBe(4);
    // The second vest lay there for two fights. The tear only counts from 2-1, and only Bard can hold the horn.
    expect(waits).toEqual([{ id: VEST, from: 0, to: 3, fights: 4 }, { id: VEST, from: 1, to: 2, fights: 2 }, { id: BLADE, from: 3, to: 4, fights: 2 }]);
  });
  it('keeps two stretches of the same item apart', () => {
    const of = (...items: string[][]) => waitsOf(items.map((list, i) => round(`3-${i + 1}`, i * 100, list)))!.waits.map(({ from, to }) => [from, to]);
    expect(of([VEST], [VEST], [], [VEST], [VEST], [VEST])).toEqual([[3, 5], [0, 1]]);
  });
  it('has nothing to say about games read before there was a bench', () => {
    expect(waitsOf([round('2-1', 0), round('1-2', 0, [VEST])])).toBeUndefined();
  });
});

describe('What waited on your item bench', () => {
  const timeline = (list: RoundReading[]): Timeline => ({ rounds: list, gold: [], hp: [] });
  it('lists the longest first and opens the video where it began', () => {
    const onWatch = vi.fn();
    render(<WhatWaited timeline={timeline(rounds)} data={data} onWatch={onWatch} />);
    expect(screen.getByText('4 of 6')).toBeTruthy();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Chain Vest, 4 fights, 2-1 to 2-5. Watch 2-1', 'Chain Vest, 2 fights, 2-2 to 2-3. Watch 2-2', 'Deathblade, 2 fights, 2-5 to 2-6. Watch 2-5',
    ]);
    fireEvent.click(screen.getAllByRole('button')[2]);
    expect(onWatch).toHaveBeenCalledWith(520.4);
  });
  it('gives two of the same item a line each', () => {
    const warned = vi.spyOn(console, 'error');
    render(<WhatWaited timeline={timeline([round('2-1', 0, [VEST, VEST]), round('2-2', 100, [VEST, VEST])])} data={data} onWatch={() => {}} />);
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(warned).not.toHaveBeenCalled();
    warned.mockRestore();
  });
  it('says when nothing waited, and is not there for games without a bench', () => {
    const view = render(<WhatWaited timeline={timeline([round('2-1', 0, [VEST]), round('2-2', 100, [])])} data={data} onWatch={() => {}} />);
    expect(screen.getByText(/Nothing sat out two fights in a row/)).toBeTruthy();
    view.rerender(<WhatWaited timeline={timeline([round('2-1', 0)])} data={data} onWatch={() => {}} />);
    expect(view.container.innerHTML).toBe('');
  });
});

describe('Your item bench in Film room', () => {
  it('names the items and says how much could not be named', () => {
    const view = render(<RoundBench round={round('2-1', 0, [VEST, VEST], 1)} data={data} />);
    expect(within(screen.getByRole('list')).getAllByRole('listitem').map((li) => li.lastChild!.textContent)).toEqual(['Chain Vest', 'Chain Vest']);
    expect(screen.getByText(/One more thing lay there/)).toBeTruthy();
    view.rerender(<RoundBench round={round('2-1', 0, [], 2)} data={data} />);
    expect(screen.getByText(/No item could be made out\. 2 more things/)).toBeTruthy();
    view.rerender(<RoundBench round={round('2-1', 0, [])} data={data} />);
    expect(screen.getByText('No items were left.')).toBeTruthy();
    view.rerender(<RoundBench round={round('2-1', 0)} data={data} />);
    expect(view.container.innerHTML).toBe('');
  });
});
