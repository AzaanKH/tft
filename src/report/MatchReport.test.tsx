// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureSnapshot, Lesson, LinkedMatch, RecordingMeta, Timeline } from '../capture/api';
import { fixture } from '../learn/fixture';
import { MatchReport } from './MatchReport';
import { carriers, costliest, fightsHeld } from './report';

const round = (stage: string, start: number, hpStart: number, hpEnd: number, goldEnd = 10, level = 7) => ({ stage, start, end: start + 10, hpStart, hpEnd, goldEnd, levelStart: level, levelEnd: level });
const rounds = [round('2-7', 10, 100, 100), round('3-1', 20, 100, 90, 55), round('3-2', 30, 90, 90), round('3-4', 40, 90, 90), round('3-5', 50, 90, 90), round('4-1', 60, 90, 70), round('4-2', 70, 70, 70), round('5-1', 80, 70, -3)];
/** Nobody to fight in 2-7 (monsters) and 3-4 (carousel). */
const lobby = Array.from({ length: 7 }, (_, seat) => ({ rounds: rounds.map((_r, i) => ({ hp: 60 + seat, level: 8, ...(seat === 0 && i !== 0 && i !== 3 ? { mayFace: true as const } : {}) })) }));
const timeline: Timeline = { rounds, gold: [], hp: [], lobby };

describe('report facts', () => {
  it('names a board after the units that hold its items', () => {
    const unit = (id: string, items: number) => ({ id, star: 2, items: Array(items).fill('x') as string[] });
    expect(carriers([unit('A', 0), unit('B', 3), unit('C', 2), unit('B', 3), unit('D', 3)])).toEqual(['B', 'D']);
    expect(carriers([unit('A', 0), unit('C', 2)])).toEqual(['C']);
    expect(carriers([unit('A', 0)])).toEqual([]);
  });
  it('counts fights without losing health, across carousels but not across a loss', () => {
    expect(fightsHeld(timeline)).toEqual({ fights: 6, held: 3, stretches: [{ from: '3-2', to: '3-5', fights: 2 }, { from: '4-2', to: '4-2', fights: 1 }] });
    expect(fightsHeld({ ...timeline, lobby: undefined })).toBeUndefined();
  });
  it('lists the rounds that cost the most, with what else was true', () => {
    expect(costliest(timeline)).toEqual([
      { index: 7, stage: '5-1', start: 80, lost: 73, left: -3, level: 7, lobbyLevel: 8 },
      { index: 5, stage: '4-1', start: 60, lost: 20, left: 70, level: 7, lobbyLevel: 8 },
      { index: 1, stage: '3-1', start: 20, lost: 10, left: 90, gold: 55, level: 7, lobbyLevel: 8 },
    ]);
  });
});

describe('Match report', () => {
  let push: (snapshot: Partial<CaptureSnapshot>) => void;
  let lessons: Lesson[];
  const [onFilm, onCompare, onCapture] = [vi.fn(), vi.fn(), vi.fn()];
  const data = fixture();
  const match: LinkedMatch = {
    matchId: 'x', queueId: 1100, ranked: true, start: 0, end: 1, placement: 6, level: 9, lastRound: 28, traits: [],
    units: [{ id: data.units[1].id, star: 1, items: [] }, { id: data.units[0].id, star: 2, items: data.items.slice(0, 3).map((i) => i.id) }],
  };
  const game = (more: Partial<RecordingMeta>): RecordingMeta => ({ id: 'a', file: 'a.mp4', startedAt: 0, encoder: 'libx264', monitor: 0, trigger: 'auto', status: 'linked', ...more });
  beforeEach(() => {
    lessons = [];
    onFilm.mockClear();
    vi.stubGlobal('EventSource', class {
      onmessage?: (event: { data: string }) => void;
      constructor() { push = (snapshot) => act(() => this.onmessage?.({ data: JSON.stringify(snapshot) })); }
      close() {}
    });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      url.endsWith('/timeline') ? timeline : url === '/api/lessons' ? lessons : url.endsWith('index.json') ? { patches: ['19.2'] } : data,
    ))));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  const open = async (recordings: RecordingMeta[]) => {
    const view = render(<MatchReport onSelect={() => {}} onFilm={onFilm} onCompare={onCompare} onCapture={onCapture} />);
    push({ recordings });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    return view;
  };

  it('shows how your game ended and opens its rounds in Film room', async () => {
    lessons = [{ id: '1', text: 'Scout first.', recording: 'a' }, { id: '2', text: 'Roll at 4-1.', recording: 'b' }];
    await open([game({ match, read: { status: 'done', version: 4 } })]);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`6th with ${data.units[0].name}`);
    expect(screen.getByText('Ranked, level 9. Knocked out in 5-1.')).toBeTruthy();
    expect(within(screen.getByLabelText('Final board')).getByText(/on average/)).toBeTruthy();
    expect(screen.getByText('3 of 6')).toBeTruthy();
    expect(screen.getByText('90 left, 55 gold unspent, level 7 when most were 8 or higher')).toBeTruthy();
    expect(screen.getByText('Scout first.')).toBeTruthy();
    expect(screen.getByText('From other games')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'See what would have helped' }));
    expect(onCompare).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Review 4-1 with AI' }));
    expect(onFilm).toHaveBeenLastCalledWith({ recording: 'a', second: 60, draft: "Let's go over round 4-1. " });
    // The page stays violet until a round is picked.
    const heat = () => document.documentElement.style.getPropertyValue('--heat');
    const pick = screen.getByRole('button', { name: 'Round 3-1, 90 health left, −10' });
    expect(heat()).toBe('0%');
    expect(screen.queryByLabelText('Lobby after 3-1')).toBeNull();
    fireEvent.click(pick);
    expect(heat()).toBe('10%');
    expect(pick.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('Lobby after 3-1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Watch round 3-1' }));
    expect(onFilm).toHaveBeenLastCalledWith({ recording: 'a', second: 20, draft: undefined });
    fireEvent.click(screen.getByRole('button', { name: 'Review it with AI' }));
    expect(onFilm).toHaveBeenLastCalledWith({ recording: 'a', second: 20, draft: "Let's go over round 3-1. " });
    fireEvent.click(pick);
    expect(heat()).toBe('0%');
  });

  it('picks a round by its name, its loss or the list, however short its strip is', async () => {
    const { container } = await open([game({ read: { status: 'done', version: 4 } })]);
    const list = screen.getByLabelText('Round') as HTMLSelectElement;
    fireEvent.click(within(container.querySelector<HTMLElement>('.map-rounds')!).getByText('\u221220'));
    expect(list.value).toBe('4-1');
    fireEvent.click(within(container.querySelector<HTMLElement>('.land-labels')!).getByText('3-2'));
    expect(list.value).toBe('3-2');
    fireEvent.change(list, { target: { value: '3-5' } });
    expect(screen.getByLabelText('Round 3-5, start to end')).toBeTruthy();
    fireEvent.change(list, { target: { value: '' } });
    expect(screen.queryByLabelText('Round 3-5, start to end')).toBeNull();
  });

  it('says so when no rounds could be read, and offers no review of them', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ rounds: [], gold: [], hp: [] }))));
    await open([game({ read: { status: 'done', version: 4 } })]);
    expect(screen.getByText('No rounds could be read from this video.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /AI/ })).toBeNull();
  });

  it('shows what there is of a game that is not linked or not read', async () => {
    await open([game({ status: 'linking', note: 'Waiting for Riot.', read: { status: 'done', version: 4 } })]);
    expect(screen.getByText(/Waiting for Riot\. Knocked out in 5-1/)).toBeTruthy();
    expect(screen.queryByLabelText('Final board')).toBeNull();
    cleanup();
    // A champion this patch's data lacks is still named.
    await open([game({ match: { ...match, units: [...match.units, { id: 'DA_Newcomer20', star: 2, items: [] }] } })]);
    expect(within(screen.getByLabelText('Final board')).getByText('Newcomer')).toBeTruthy();
    expect(screen.getByText(/once Hexline has read the video/)).toBeTruthy();
    cleanup();
    // Without the ranked games there is nothing to compare with, but the board is Riot's.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    await open([game({ match })]);
    const board = screen.getByLabelText('Final board');
    expect(board.querySelectorAll('.report-unlisted')).toHaveLength(match.units.length);
    expect(within(board).queryByText(/on average/)).toBeNull();
    cleanup();
    await open([]);
    fireEvent.click(screen.getByRole('button', { name: 'Open Capture' }));
    expect(onCapture).toHaveBeenCalled();
  });
});
