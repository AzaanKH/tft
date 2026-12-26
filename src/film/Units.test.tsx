// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RosterUnit } from '../capture/api';
import { fixture } from '../learn/fixture';
import { RoundBoard } from './RoundBoard';
import { Units } from './Units';
import type { Said } from './useUnits';

const unit = (hex: number, rounds: string[], more: Partial<RosterUnit> = {}): RosterUnit => ({ rounds: rounds.map((r) => [r, hex]), from: hex, ...more });
const data = fixture();
const [anchor, partner] = data.units;

describe('the board of a round', () => {
  afterEach(cleanup);
  const round = { stage: '4-1', start: 0, end: 9, board: { hexes: [3, 9], at: 5 } };
  it('lists stars and items, with or without a name, and says when some can be missing', () => {
    const [bow, sword] = data.items;
    const units = [unit(9, ['3-7', '4-1'], { held: [{ stars: 1, items: [] }, { items: [sword.id], unsure: true }] }), unit(3, ['4-1'], { name: anchor.name, held: [{ stars: 2, items: [bow.id, sword.id] }] })];
    render(<RoundBoard round={round} units={units} data={data} />);
    expect(screen.getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))).toEqual([`${anchor.name}, 2 stars, ${bow.name}, ${sword.name}`, `A unit without a name, ${sword.name}`]);
    expect(screen.getByText(/some can be missing/)).toBeTruthy();
  });
  it('is left out for a round without a board and for games read before', () => {
    expect(render(<RoundBoard round={{ ...round, board: undefined }} units={[unit(3, ['4-1'], { held: [{ items: [] }] })]} data={data} />).container.innerHTML).toBe('');
    expect(render(<RoundBoard round={round} units={[unit(3, ['4-1'])]} data={data} />).container.innerHTML).toBe('');
  });
});

describe('naming units', () => {
  beforeEach(() => { Element.prototype.scrollIntoView = () => {}; vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ picture: 'data:image/jpeg;base64,AA' })))); });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  const show = async (units: RosterUnit[], props: Partial<Parameters<typeof Units>[0]> = {}) => {
    const onSay = vi.fn(async (_unit: RosterUnit, _said: Said) => true);
    const onAgain = vi.fn();
    const onSeek = vi.fn();
    const view = (list: RosterUnit[]) => <Units recording="a" units={list} spots={20} data={data} saving={false} onSay={onSay} onAgain={onAgain} onSeek={onSeek} {...props} />;
    const { rerender } = render(view(units));
    await act(async () => {});
    return { onSay, onSeek, onAgain, update: async (list: RosterUnit[]) => { rerender(view(list)); await act(async () => {}); } };
  };
  /** What a button says, without the initials that stand in for a portrait. */
  const own = (button: HTMLElement) => [...button.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('');
  const press = async (name: string | RegExp) => { fireEvent.click(screen.getByRole('button', { name })); await act(async () => {}); };
  const offered = () => within(screen.getByRole('group', { name: 'Champions it could be' })).getAllByRole('button').map(own);

  it('asks about the unit with the most rounds first, then goes on to the next', async () => {
    const [few, many] = [unit(3, ['2-1'], { offered: ['Fifth'] }), unit(9, ['2-1', '2-2', '2-3'], { offered: [partner.name, 'Third'] })];
    const t = await show([few, many]);
    expect(screen.getByText('0 of 20 places on your boards have a name.')).toBeTruthy();
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual(['/api/recordings/a/units/2-1/9']);
    expect(offered()).toEqual([partner.name, 'Third']);
    await press('3 rounds, 2-1 to 2-3. See it in the video');
    expect(t.onSeek).toHaveBeenCalledWith('2-1');
    await press(new RegExp(partner.name));
    expect(t.onSay).toHaveBeenCalledWith(many, { name: partner.name });
    await t.update([few, { ...many, name: partner.name, by: 'you' }]);
    expect(screen.getByText('3 of 20 places on your boards have a name.')).toBeTruthy();
    expect(offered()).toEqual(['Fifth']);
  });

  it('finds a champion by a few letters and takes the first with Enter', async () => {
    const t = await show([unit(3, ['2-1'], { offered: ['Fifth'] })]);
    const box = screen.getByRole('searchbox');
    fireEvent.change(box, { target: { value: anchor.name.slice(0, 3).toLowerCase() } });
    expect(within(screen.getByRole('group', { name: 'Champions found' })).getAllByRole('button', { name: anchor.name })).toHaveLength(1);
    fireEvent.submit(box);
    await act(async () => {});
    expect(t.onSay.mock.calls[0][1]).toEqual({ name: anchor.name });
  });

  it('takes a name it does not know as you typed it', async () => {
    const t = await show([unit(3, ['2-1'])]);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: ' Zyzzyx ' } });
    expect(screen.getByText(/No champion has this name/)).toBeTruthy();
    fireEvent.submit(screen.getByRole('searchbox'));
    await act(async () => {});
    expect(t.onSay.mock.calls[0][1]).toEqual({ name: 'Zyzzyx' });
  });

  it('offers the final board for a unit that made it there', async () => {
    const units = [unit(3, ['2-1', '6-1'], { offered: ['Fifth', partner.name] })];
    await show(units, { finalUnits: [anchor, partner].map(({ id }) => ({ id, star: 2, items: [] })) });
    expect(offered()).toEqual([partner.name, anchor.name, 'Fifth']);
    cleanup();
    // Nothing of it while the end of the game is hidden.
    await show(units);
    expect(offered()).toEqual(['Fifth', partner.name]);
  });

  it('offers nobody else when the game’s lists leave only a few', async () => {
    await show([unit(3, ['2-1', '6-1'], { offered: ['Fifth', partner.name], only: true })], { finalUnits: [{ id: anchor.id, star: 2, items: [] }] });
    expect(offered()).toEqual(['Fifth', partner.name]);
    expect(screen.getByText(/listed only these/)).toBeTruthy();
  });

  it('does not ask about a summoned unit, but lets you name it', async () => {
    await show([unit(3, ['4-1', '4-2'], { unlisted: true }), unit(9, ['4-1'], { name: anchor.name, by: 'list' })]);
    expect(screen.getByText('1 of 18 places on your boards have a name.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Who is this?' })).toBeNull();
    await press(/Most likely summoned.*2 rounds/);
    expect(screen.getByText(/needs no name/)).toBeTruthy();
    await press('Cancel');
    await press(new RegExp(`${anchor.name}.*4-1`));
    expect(screen.getByRole('button', { name: 'No, someone else' })).toBeTruthy();
  });

  it('lets you skip, come back, correct a name and take it back', async () => {
    const [a, b] = [unit(3, ['2-1']), unit(9, ['2-1', '2-2'], { name: anchor.name, by: 'you' })];
    const t = await show([a, b]);
    await press('Skip');
    expect(screen.getByText(/You skipped one unit/)).toBeTruthy();
    await press('Go through them again');
    expect(screen.getByRole('heading', { name: 'Who is this?' })).toBeTruthy();
    await press(new RegExp(`${anchor.name}.*2 rounds`));
    expect(screen.getByRole('heading', { name: `Is this ${anchor.name}?` })).toBeTruthy();
    await press('Take the name back');
    expect(t.onSay).toHaveBeenCalledWith(b, { name: '' });
  });

  it('lists each champion once, with every time it was there', async () => {
    const late = unit(3, ['4-1', '4-2'], { name: anchor.name, by: 'looks', from: 50 });
    await show([late, unit(9, ['2-1'], { name: anchor.name, by: 'list' }), unit(12, ['2-1'], { name: partner.name, by: 'list' })]);
    const rows = within(screen.getByRole('region', { name: 'Named' })).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    const row = rows.find((li) => li.textContent!.includes(anchor.name))!;
    expect(within(row).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([`${anchor.name}, In 2-1`, `${anchor.name}, 2 rounds, 4-1 to 4-2, looks the same`]);
    fireEvent.click(within(row).getAllByRole('button')[1]);
    expect(screen.getByRole('button', { name: '2 rounds, 4-1 to 4-2. See it in the video' })).toBeTruthy();
  });

  it('lets you say that it is somebody else without knowing who', async () => {
    const u = unit(9, ['2-1', '2-2'], { name: anchor.name, by: 'looks' });
    const t = await show([u]);
    await press(new RegExp(`${anchor.name}.*2 rounds`));
    await press('No, someone else');
    expect(t.onSay).toHaveBeenCalledWith(u, { not: anchor.name });
  });

  it('does not carry what you typed over to another unit', async () => {
    const [a, b] = [unit(3, ['2-1', '2-2']), unit(9, ['2-1'])];
    const t = await show([a, b]);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Renekton' } });
    // Hiding the rest of the game takes the question away.
    await t.update([b]);
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
  });

  it('brings the next question into view and puts you in its box, but leaves the first one alone', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    await show([unit(3, ['2-1', '2-2']), unit(9, ['2-1'])]);
    expect([scroll.mock.calls.length, document.activeElement]).toEqual([0, document.body]);
    await press('Skip');
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
    expect(screen.getByRole('status').textContent).toContain('0 of 20');
  });

  it('says when a name could not be saved and keeps asking', async () => {
    const onSay = vi.fn(async () => false);
    const t = await show([unit(3, ['2-1'], { offered: ['Fifth'] })], { onSay, problem: 'Another program is using named-units.json.' });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'fif' } });
    await press('Fifth');
    expect(screen.getByRole('alert').textContent).toContain('Another program is using named-units.json.');
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('fif');
    await press('Try again');
    expect(t.onAgain).toHaveBeenCalled();
  });

  it('explains itself when there is nothing to ask', async () => {
    await show([], { until: 30 });
    expect(screen.getByText(/once a round they fought in is no longer hidden/)).toBeTruthy();
    cleanup();
    await show([], { problem: 'The names you gave your units could not be read.' });
    expect(screen.queryByText(/No units/)).toBeNull();
  });
});
