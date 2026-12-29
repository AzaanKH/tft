// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { resetPlace, visit } from '../place';
import type { ExplorerData } from './data';
import { boardsOf } from './engine';
import { ExplorerView, itemsOn } from './ExplorerView';
import { RankLobby } from './RankLobby';

afterEach(() => { cleanup(); resetPlace(); });

// One complete lobby: placement p holds p-dependent units so filters have something to bite on.
const data: ExplorerData = {
  patch: '19.2', generatedAt: 0, imageBase: '',
  tiers: ['iron', 'bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'challenger'],
  units: [{ id: 'jinx', name: 'Jinx', cost: 4 }, { id: 'vi', name: 'Vi', cost: 2 }, { id: 'aphelios', name: 'Aphelios', cost: 5 }],
  items: [{ id: 'rb', name: 'Rageblade', kind: 'other' }, { id: 'ie', name: 'Infinity Edge', kind: 'other' }, { id: 'lw', name: 'Last Whisper', kind: 'other' }],
  traits: [{ id: 'sniper', name: 'Sniper' }],
  matches: [[7, 0]],
  boards: [1, 2, 3, 4, 5, 6, 7, 8].map((p) => [
    0, p, p <= 4 ? 9 : 8,
    [[0, p <= 2 ? 2 : 1, p <= 4 ? [0, 1, 2] : []], [1, 2, []], ...(p === 1 ? [[2, 2, []] as [number, number, number[]]] : [])],
    [[0, 2, 1]],
  ]),
};
const boards = boardsOf(data);

describe('Rank the lobby', () => {
  it('reveals placements, a score and evidence once all eight boards are ranked', () => {
    render(<RankLobby data={data} boards={boards} />);
    const cards = screen.getAllByRole('button', { pressed: false }).filter((b) => b.classList.contains('lobby-card'));
    expect(cards).toHaveLength(8);
    const lock = screen.getByRole('button', { name: 'Lock in ranking' });
    expect(lock).toHaveProperty('disabled', true);

    cards.forEach((c) => fireEvent.click(c));
    expect(screen.getByText('8 of 8 ranked')).toBeTruthy();
    fireEvent.click(lock);

    expect(document.activeElement?.textContent).toBe('of 28 pairs in the right order');
    expect(screen.getAllByText(/you said/)).toHaveLength(8);
    // Evidence is a population figure for the board's own feature, e.g. its level.
    expect(screen.getAllByText('Level 9').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/boards like this average/).length).toBeGreaterThanOrEqual(8);
    expect(screen.getByText('1 five-cost at 2 stars or more')).toBeTruthy();
  });

  it('leaves out lobbies where someone has no units, as there is nothing to judge', () => {
    const empty = boards.map((b) => (b.placement === 3 ? { ...b, units: [] } : b));
    render(<RankLobby data={data} boards={empty} />);
    expect(screen.getByText('No complete lobbies in this snapshot yet.')).toBeTruthy();
  });

  it('lets a pick be undone before locking in', () => {
    render(<RankLobby data={data} boards={boards} />);
    const card = document.querySelector('.lobby-card') as HTMLElement;
    fireEvent.click(card);
    expect(within(card).getByText('1st')).toBeTruthy();
    fireEvent.click(card);
    expect(within(card).getByText('Pick')).toBeTruthy();
  });
});

describe('Explorer', () => {
  it('adds a clicked unit as a filter and shows its item spread among full builds', () => {
    render(<ExplorerView data={data} boards={boards} />);
    // The fixture has eight boards, under the table's default minimum.
    fireEvent.click(screen.getByLabelText(/Show rows under/));
    expect(screen.getByText('No filters: showing every board.')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /Jinx/ })[0]);
    expect(document.querySelector('.chip')?.textContent).toContain('Jinx');

    fireEvent.click(screen.getByRole('tab', { name: 'Items' }));
    expect(screen.getByLabelText('Only copies holding 3 items')).toHaveProperty('checked', true);
    expect(screen.getByRole('heading', { name: 'Jinx' })).toBeTruthy();
    expect(screen.getByText(/4 boards with every slot filled/)).toBeTruthy();
  });

  it('lists the items of the unit it names, also after that unit is filtered out or everyone is asked for', () => {
    render(<ExplorerView data={data} boards={boards} />);
    fireEvent.click(screen.getByLabelText(/Show rows under/));
    fireEvent.click(screen.getAllByRole('button', { name: /Aphelios/ })[0]);
    fireEvent.click(screen.getByRole('tab', { name: 'Items' }));
    const focus = screen.getByLabelText('Items on') as HTMLSelectElement;
    expect(focus.selectedOptions[0].text).toBe('Aphelios');
    fireEvent.change(focus, { target: { value: '' } });
    expect(focus.selectedOptions[0].text).toBe('any unit');
    expect(screen.getByText(/Items held by any unit/)).toBeTruthy();
    fireEvent.change(focus, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Exclude instead' }));
    expect(focus.selectedOptions[0].text).toBe('any unit');
    expect(screen.getByText(/Items held by any unit/)).toBeTruthy();
    expect(document.querySelectorAll('.lab-table tbody tr')).toHaveLength(3);
  });

  it('picks a search result with the arrow keys, and closes the list when focus leaves', () => {
    render(<ExplorerView data={data} boards={boards} />);
    const search = screen.getByRole('combobox', { name: 'Add a unit, trait or item' });
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: 'i' } });
    const chosen = () => within(screen.getByRole('listbox', { name: 'Matches' })).getByRole('option', { selected: true });
    const first = chosen().textContent;
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    expect(chosen().textContent).not.toBe(first);
    expect(search.getAttribute('aria-activedescendant')).toBe(chosen().id);
    fireEvent.blur(search);
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.keyDown(search, { key: 'ArrowDown' });
    const name = chosen().querySelector('span:not([class])')!.textContent!;
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(document.querySelector('.chip')?.textContent).toContain(name);
  });

  it('shows who holds an item and adds the holder with it as a filter', () => {
    render(<ExplorerView data={data} boards={boards} />);
    fireEvent.click(screen.getByLabelText(/Show rows under/));
    fireEvent.click(screen.getByRole('tab', { name: 'Item holders' }));
    fireEvent.change(screen.getByLabelText('Who holds'), { target: { value: '1' } });
    const rows = document.querySelectorAll('.lab-table tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toMatch(/Jinx.*100%/);
    fireEvent.click(within(rows[0] as HTMLElement).getByRole('button'));
    expect(document.querySelector('.chip')?.textContent).toContain('Jinx');
    expect(document.querySelector('.summary')?.textContent).toContain('4 of 8');
  });

  it('opens on what goes on a champion, and fills the slots one item at a time', () => {
    const many = { ...data, matches: Array.from({ length: 20 }, () => [7, 0] as [number, number]) };
    many.boards = many.matches.flatMap((_, m) => data.boards.map(([, ...rest]) => [m, ...rest] as typeof data.boards[number]));
    render(<ExplorerView data={many} boards={boardsOf(many)} />);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Items on a champion' })).getByRole('button', { name: 'Items on Jinx' }));
    expect(screen.getByRole('heading', { name: 'Jinx' })).toBeTruthy();
    expect(screen.getAllByLabelText('Open slot')).toHaveLength(3);
    expect(screen.getByText(/80 boards with every slot filled/)).toBeTruthy();
    const table = () => [...document.querySelectorAll('.lab-table')[0].querySelectorAll('tbody tr')].map((r) => r.querySelector('td')!.textContent);
    fireEvent.click(within(document.querySelector('.lab-table') as HTMLElement).getByRole('button', { name: /Infinity Edge/ }));
    expect(screen.getAllByLabelText('Open slot')).toHaveLength(2);
    expect(document.querySelector('.chip')?.textContent).toContain('Infinity Edge');
    // What is already on is no longer offered.
    expect(table()).toEqual([expect.stringContaining('Rageblade'), expect.stringContaining('Last Whisper')]);
    fireEvent.click(screen.getByRole('button', { name: 'Take Infinity Edge off' }));
    expect(screen.getAllByLabelText('Open slot')).toHaveLength(3);
  });

  it('goes back out of a comparison, and to the level before', async () => {
    render(<ExplorerView data={data} boards={boards} />);
    const back = async () => { history.back(); await new Promise((done) => setTimeout(done, 20)); };
    const pause = () => new Promise((done) => setTimeout(done, 5));
    fireEvent.change(screen.getByLabelText('Level'), { target: { value: '9' } });
    await pause();
    fireEvent.click(screen.getByRole('button', { name: /Compare two choices/ }));
    expect(screen.getByRole('tab', { name: 'Choice B' }).getAttribute('aria-selected')).toBe('true');
    await act(back);
    expect(screen.queryByRole('tab', { name: 'Choice B' })).toBeNull();
    expect(screen.getByLabelText('Level')).toHaveProperty('value', '9');
    await act(back);
    expect(screen.getByLabelText('Level')).toHaveProperty('value', 'any');
  });

  it('has nothing left to offer once the build is full, and says so by leaving the table out', () => {
    render(<ExplorerView data={data} boards={boards} />);
    act(() => visit({ explore: itemsOn(0, [0, 1, 2]) }));
    expect(screen.getByText(/4 boards with every slot filled/)).toBeTruthy();
    expect(screen.queryByText(/No boards match/)).toBeNull();
    act(() => visit({ explore: itemsOn(0, [0, 0, 0]) }));
    expect(screen.getByText(/No boards match/)).toBeTruthy();
  });

  it('goes to the search with a slash', () => {
    render(<ExplorerView data={data} boards={boards} />);
    fireEvent.keyDown(document.body, { key: '/' });
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Add a unit, trait or item' }));
  });

  it('compares two choices and warns when one side reached a higher level', () => {
    render(<ExplorerView data={data} boards={boards} />);
    // The fixture has eight boards, under the table's default minimum.
    fireEvent.click(screen.getByLabelText(/Show rows under/));
    fireEvent.click(screen.getAllByRole('button', { name: /Jinx/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Compare two choices/ }));
    fireEvent.change(screen.getByLabelText('Star level'), { target: { value: '2' } });
    expect(screen.getByText(/Choice B's boards also reached a higher level/)).toBeTruthy();
    expect(screen.getByText('Jinx 2★+')).toBeTruthy();
  });
});
