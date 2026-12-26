// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RecordingMeta, RosterUnit, RoundReading } from '../capture/api';
import { whereIs } from '../film/hexmap';
import { placesOf } from './places';
import { WhereTheyStood } from './WhereTheyStood';

const stages = ['2-1', '2-2', '2-3', '2-5'];
/** Nothing could be read in 2-3. */
const rounds: RoundReading[] = stages.map((stage, i) => ({ stage, start: i * 30, end: i * 30 + 30, ...(stage === '2-3' ? {} : { board: { hexes: [], at: i * 30 + 20 } }) }));
const unit = (name: string | undefined, ...at: [string, number][]): RosterUnit => ({ name, rounds: at, from: 0 });

it('says where a hex is as you see the board', () => {
  expect([21, 27, 24, 0, 6, 9].map(whereIs)).toEqual(['the back left corner', 'the back right corner', 'the middle of the back row', 'the front row, first from the left', 'the front row, first from the right', 'the second row, third from the left']);
});

describe('placesOf', () => {
  it('adds up a champion over tracks and games, and notes when it moved', () => {
    const one = { id: 'a', rounds, units: [unit('Jinx', ['2-1', 21], ['2-2', 21]), unit('Jinx', ['2-5', 27]), unit(undefined, ['2-1', 3]), unit('Annie', ['2-2', 3])] };
    const two = { id: 'b', rounds, units: [unit('Jinx', ['2-1', 21], ['2-2', 22])] };
    expect(placesOf([one, two])).toEqual([
      { name: 'Jinx', fights: 5, hexes: [{ hex: 21, fights: 3 }, { hex: 22, fights: 1 }, { hex: 27, fights: 1 }], compared: 2, moved: [{ game: 'b', stage: '2-2', at: 50 }] },
      { name: 'Annie', fights: 1, hexes: [{ hex: 3, fights: 1 }], compared: 0, moved: [] },
    ]);
  });
  it('looks past a carousel, but not past a fight that could not be read', () => {
    const more = [...rounds, { stage: '3-4', start: 120, end: 150 }, { stage: '3-5', start: 150, end: 180, board: { hexes: [], at: 170 } }];
    const [jinx] = placesOf([{ id: 'a', rounds: more, units: [unit('Jinx', ['2-2', 21], ['2-5', 27], ['3-5', 21])] }]);
    expect(jinx).toMatchObject({ fights: 3, compared: 1, moved: [{ stage: '3-5' }] });
  });
  it('does not guess which of two copies moved', () => {
    const [jinx] = placesOf([{ id: 'a', rounds, units: [unit('Jinx', ['2-1', 21], ['2-2', 21]), unit('Jinx', ['2-2', 27], ['2-5', 20])] }]);
    expect(jinx).toMatchObject({ fights: 3, compared: 0, moved: [] });
  });
});

describe('where your units stood', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  const game = (id: string) => ({ id }) as RecordingMeta;
  const show = async (units: Record<string, RosterUnit[]>, broken?: { on: boolean }) => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const id = url.split('/')[3];
      if (broken?.on) return new Response('{"error":"The names you gave your units could not be read."}', { status: 400 });
      return url.endsWith('/units') && !units[id] ? new Response('{"error":""}', { status: 404 }) : new Response(JSON.stringify(url.endsWith('/units') ? units[id] : { rounds }));
    }));
    const [onWatch, onName] = [vi.fn(), vi.fn()];
    const { container } = render(<WhereTheyStood game={game('a')} games={[game('a'), game('b'), game('c')]} first={['Jinx']} onWatch={onWatch} onName={onName} />);
    await act(async () => {});
    return { onWatch, onName, container };
  };
  const press = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await act(async () => {}); };
  const text = () => document.querySelector('.stood-most')!.textContent;

  it('starts with the unit the board was built around, and counts every game when asked', async () => {
    const a = [unit('Annie', ['2-1', 3], ['2-2', 3], ['2-5', 3]), unit('Jinx', ['2-1', 21], ['2-5', 27]), unit(undefined, ['2-1', 9])];
    const { onWatch, onName } = await show({ a, b: [unit('Jinx', ['2-1', 27], ['2-2', 27])] });
    expect(text()).toBe('Jinx stood in the back left corner in 1 of 2 fights, and on one other hex.');
    await press('Annie');
    expect(text()).toBe('Annie stood in the front row, fourth from the left in 3 of 3 fights, and nowhere else.'.replace('the front row, fourth from the left', 'the middle of the front row'));
    expect(screen.getByText('You never moved it from one fight to the next.')).toBeTruthy();
    await press('Name them in Film room');
    expect(onName).toHaveBeenCalled();
    await press('All your games');
    await press('Jinx');
    // The third game has no units, which is no reason to leave out the others.
    expect(text()).toBe('Jinx stood in the back right corner in 3 of 4 fights, and on one other hex.');
    expect(onWatch).not.toHaveBeenCalled();
  });
  it('shows the rounds a unit was moved in', async () => {
    const { onWatch } = await show({ a: [unit('Jinx', ['2-1', 21], ['2-2', 27])] });
    expect(screen.getByText('You moved it before 1 of 1 fights.')).toBeTruthy();
    await press('Watch 2-2');
    expect(onWatch).toHaveBeenCalledWith(50.4);
  });
  it('keeps every champion in reach', async () => {
    const names = Array.from({ length: 14 }, (_, i) => `Champion ${String(i).padStart(2, '0')}`);
    await show({ a: names.map((name) => unit(name, ['2-1', 3])) });
    expect(screen.queryByRole('button', { name: 'Champion 13' })).toBeNull();
    await press('2 more');
    await press('Champion 13');
    expect(text()).toContain('Champion 13');
  });
  it('shows your other games when this one has no names', async () => {
    await show({ a: [unit(undefined, ['2-1', 21])], b: [unit('Annie', ['2-1', 3])] });
    await press('All your games');
    expect(text()).toContain('Annie stood in the middle of the front row in 1 of 1');
  });
  it('says why units are missing and tries again', async () => {
    const broken = { on: true };
    await show({ a: [unit('Annie', ['2-1', 3])] }, broken);
    expect(screen.getByRole('alert').textContent).toContain('The names you gave your units could not be read.');
    broken.on = false;
    await press('Try again');
    expect(text()).toContain('Annie');
  });
  it('asks for names when there are none, and is left out when units were not read', async () => {
    const { onName } = await show({ a: [unit(undefined, ['2-1', 21])] });
    await press('Name your units');
    expect(onName).toHaveBeenCalled();
    cleanup();
    expect((await show({})).container.innerHTML).toBe('');
  });
});
