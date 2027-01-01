// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureSnapshot, Lesson, LinkedMatch, RecordingMeta, Timeline } from '../capture/api';
import { fixture } from '../learn/fixture';
import { left } from './GamesChat';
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
    const view = render(<MatchReport onSelect={() => {}} onAcross={() => {}} onFilm={onFilm} onReview={() => {}} onCompare={onCompare} onCapture={onCapture} />);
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

  describe('your last games', () => {
    beforeEach(() => { Object.assign(left, { lens: 'health', open: false, draft: '' }); });
    /** Health, level and gold going into each fight. The others lose 10 in stage 4, and are level 8. */
    const played = (fights: [stage: string, hp: number, level: number, gold: number, waiting: number][]): Timeline => ({
      rounds: [round('3-7', 0, 100, 100), ...fights.map(([stage, hp, level], i) => ({
        ...round(stage, 10 * (i + 1), i ? fights[i - 1][1] : 100, hp, 0, level), board: { hexes: [1], at: 10 * (i + 1) + 8 }, bench: { items: Array(fights[i][4]).fill(data.items.find((x) => x.id.includes('_Component_'))?.id ?? 'X_Component_Bow') as string[] },
      }))],
      gold: fights.map(([, , , gold], i) => [10 * (i + 1) + 5, gold]), hp: [],
      lobby: Array.from({ length: 7 }, () => ({ rounds: [80, ...fights.map((_, i) => (i === fights.length - 1 ? 70 : 80))].map((hp) => ({ hp, level: 8 })) })),
    });
    const games: Record<string, Timeline> = {
      a: played([['4-1', 80, 7, 60, 2], ['4-2', 60, 8, 55, 1]]),
      b: played([['4-1', 90, 8, 20, 0], ['4-2', 70, 8, 50, 0]]),
      c: played([['4-1', 100, 7, 70, 0], ['4-2', 75, 8, 10, 0]]),
    };
    const across = async (ids: string[], onAcross = vi.fn(), onSelect = vi.fn()) => {
      vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        const id = /recordings\/(.)\/timeline/.exec(url)?.[1];
        return id && !games[id] ? new Response('{}', { status: 500 }) : new Response(JSON.stringify(id ? games[id] : url === '/api/lessons' ? [] : url.endsWith('index.json') ? { patches: ['19.2'] } : data));
      }));
      render(<MatchReport across onSelect={onSelect} onAcross={onAcross} onFilm={onFilm} onReview={() => {}} onCompare={onCompare} onCapture={onCapture} />);
      push({ recordings: ids.map((id) => game({ id, match, read: { status: 'done', version: 9 } })) });
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
      return { onAcross, onSelect };
    };
    const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

    it('says what they have in common and opens the round behind it', async () => {
      const { onAcross, onSelect } = await across(['a', 'b', 'c']);
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your last 3 games');
      const found = within(screen.getByRole('group', { name: 'What to compare' })).getAllByRole('button');
      expect(found.map((b) => b.textContent)).toEqual([
        'Stage 4 cost you more health than the others in 3 of 3 games',
        'A component waited on your bench in 2 of 6 fights, 2 of them in one game',
        // 60 and 70 gold at level 7 are saved for the rolls.
        'From level 8 on you kept 50 gold or more in 2 of 4 fights',
        'You were behind the lobby on level in 5 of 9 fights',
      ]);
      const [first] = screen.getAllByRole('region', { name: /^6th with/ });
      expect(within(first).getAllByRole('button').map((b) => b.getAttribute('aria-label')).slice(1)).toEqual(['Watch 3-7', 'Watch 4-1, 20 health lost', 'Watch 4-2, 20 health lost']);
      fireEvent.click(found[2]);
      expect(screen.getByText(/2 of those 2 fights cost you health/)).toBeTruthy();
      fireEvent.click(within(first).getByRole('button', { name: 'Watch 4-2, 55 gold left' }));
      expect(onFilm).toHaveBeenLastCalledWith({ recording: 'a', second: 28.4 });
      fireEvent.click(within(first).getByRole('button', { name: /^Open the report/ }));
      expect([onSelect.mock.calls, onAcross.mock.calls]).toEqual([[['a']], [[false]]]);
    });

    it('goes along a game with the arrow keys', async () => {
      await across(['a', 'b']);
      const cells = within(screen.getAllByRole('region', { name: /^6th with/ })[0]).getAllByRole('button').slice(1);
      expect(cells.map((c) => c.tabIndex)).toEqual([0, -1, -1]);
      cells[0].focus();
      fireEvent.keyDown(cells[0], { key: 'ArrowRight' });
      expect(document.activeElement).toBe(cells[1]);
      fireEvent.keyDown(cells[1], { key: 'ArrowLeft' });
      expect(document.activeElement).toBe(cells[0]);
    });

    it('claims no habit from two games, and says when one is missing', async () => {
      await across(['a', 'b', 'x']);
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your last 2 games');
      expect(screen.getByText(/It takes 3 games/)).toBeTruthy();
      expect(screen.getByRole('alert').textContent).toMatch(/1 game could not be opened/);
      games.x = games.c;
      press('Try again');
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
      delete games.x;
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your last 3 games');
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('talks about them, with rounds that open their own game', async () => {
      const id = '2026-01-02_03-04-05';
      games[id] = games.a;
      const sent: unknown[] = [];
      const answers = (text: string) => ({ messages: [{ from: 'player', text: 'Gold?' }, { from: 'claude-code', text }] });
      let chat: object = { messages: [] };
      vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        const recording = /recordings\/(.+)\/timeline/.exec(url)?.[1];
        if (init?.method === 'POST') { sent.push([url, JSON.parse(init.body as string)]); chat = answers(`Look at [[${id} 4-2]] and **[[${id} 0:25]]**, but not [[2020-01-02_03-04-05 5-1]].\n\nLesson: Spend it.\n\nThen [[${id}`); }
        return new Response(JSON.stringify(recording ? games[recording] : url === '/api/chat/games' ? chat : url === '/api/chat/apps' ? [{ id: 'claude-code' }] : url === '/api/lessons' ? [] : url.endsWith('index.json') ? { patches: ['19.2'] } : data));
      }));
      render(<MatchReport across onSelect={() => {}} onAcross={() => {}} onFilm={onFilm} onReview={() => {}} onCompare={onCompare} onCapture={onCapture} />);
      push({ recordings: [id, 'b'].map((x) => game({ id: x, match, read: { status: 'done', version: 9 } })) });
      const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
      await settle();
      press('Review with AI');
      await settle();
      press(/From level 8 on/);
      press('What did I do with my gold after level 8?');
      await settle();
      expect(sent).toEqual([['/api/chat/games', { app: 'claude-code', text: 'What did I do with my gold after level 8?' }]]);
      const log = within(screen.getByRole('log'));
      // Nothing of an id shows, of a game that is gone or of a link that is still being written.
      expect(screen.getByRole('log').textContent).not.toMatch(/2026|2020|\[/);
      expect(screen.getByRole('log').textContent).toContain('but not 5-1.');
      fireEvent.click(log.getByRole('button', { name: /^Watch 4-2 of 6th with/ }));
      expect(onFilm).toHaveBeenLastCalledWith({ recording: id, second: 28.4 });
      fireEvent.click(log.getByRole('button', { name: /^Watch 0:25 of 6th with/ }));
      expect(onFilm).toHaveBeenLastCalledWith({ recording: id, second: 25 });
      expect(log.getByRole('button', { name: 'Save lesson' })).toBeTruthy();
      // What was being written is still there after a look at Film room.
      fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'I was going' } });
      cleanup();
      render(<MatchReport across onSelect={() => {}} onAcross={() => {}} onFilm={onFilm} onReview={() => {}} onCompare={onCompare} onCapture={onCapture} />);
      push({ recordings: [id, 'b'].map((x) => game({ id: x, match, read: { status: 'done', version: 9 } })) });
      await settle();
      expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('I was going');
      expect(screen.getByRole('button', { name: /^From level 8 on/ }).getAttribute('aria-pressed')).toBe('true');
      press('Close');
      expect(screen.queryByLabelText('Message')).toBeNull();
    });

    it('shows what keeps happening with what to do instead, and opens the rounds behind it', async () => {
      const ids = ['d', 'e', 'f', 'g', 'h', 'i'];
      const stages = ['4-1', '4-2', '4-3', '4-5'];
      ids.forEach((id, i) => { games[id] = played(stages.map((stage, n) => [stage, 95 - 5 * n, 8, i % 2 && n ? 3 : 30, 0])); });
      const sent: unknown[] = [];
      vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        const id = /recordings\/(.)\/timeline/.exec(url)?.[1];
        if (init?.method === 'POST') sent.push([url, JSON.parse(init.body as string)]);
        return new Response(JSON.stringify(id ? games[id] : url === '/api/focus' ? null : url === '/api/corrections' ? [] : url === '/api/chat/games' ? { messages: [] } : url === '/api/chat/apps' ? [{ id: 'claude-code' }] : url === '/api/lessons' ? [] : url.endsWith('index.json') ? { patches: ['19.2'] } : data));
      }));
      render(<MatchReport across="trends" onSelect={() => {}} onAcross={() => {}} onFilm={onFilm} onReview={() => {}} onCompare={onCompare} onCapture={onCapture} />);
      push({ recordings: ids.map((id, i) => game({ id, match: { ...match, placement: i % 2 ? 7 : 2 }, read: { status: 'done', version: 9 } })) });
      const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
      await settle();
      const broke = within(screen.getByRole('region', { name: 'You roll to under 10 gold and stay there' }));
      expect(broke.getByText(/3 of 6 games\. You finished/).textContent).toBe('It happened in 3 of 6 games. You finished 7.0 on average in those, and 2.0 in the others.');
      const tape = broke.getAllByRole('button', { name: /^Watch/ });
      expect(tape.map((b) => b.textContent)).toEqual(['7', '7', '7']);
      fireEvent.click(tape[0]);
      expect(onFilm).toHaveBeenLastCalledWith({ recording: 'e', second: 28 });
      fireEvent.click(broke.getByRole('button', { name: 'Make this my focus' }));
      await settle();
      expect(sent).toEqual([['/api/focus', { pattern: 'broke', rule: expect.stringContaining('stop at 10 gold') }]]);
      fireEvent.click(broke.getByRole('button', { name: 'Ask the coach about my rounds' }));
      await settle();
      expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toContain('You roll to under 10 gold');
      // Nothing is sent before the player does.
      expect(sent).toHaveLength(1);
      ids.forEach((id) => { delete games[id]; });
    });

    it('keeps the patches apart, and shows the other one when asked', async () => {
      // Six games on the old patch, where running out of gold went badly, and two on the new one.
      const ids = ['j', 'k', 'l', 'm', 'n', 'o', 'p', 'q'];
      ids.forEach((id, i) => { games[id] = played(['4-1', '4-2', '4-3', '4-5'].map((stage, n) => [stage, 95 - 5 * n, 8, i % 2 && n ? 3 : 30, 0])); });
      vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        const id = /recordings\/(.)\/timeline/.exec(url)?.[1];
        return new Response(JSON.stringify(id ? games[id] : url === '/api/focus' ? null : url.startsWith('/api/') ? [] : url.endsWith('index.json') ? { patches: ['19.2'] } : data));
      }));
      render(<MatchReport across="trends" onSelect={() => {}} onAcross={() => {}} onFilm={onFilm} onReview={() => {}} onCompare={onCompare} onCapture={onCapture} />);
      push({ recordings: ids.map((id, i) => game({ id, patch: i < 6 ? '19.2' : '19.3', match: { ...match, placement: i % 2 ? 7 : 2 }, read: { status: 'done', version: 9 } })) });
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
      const pressed = () => within(screen.getByRole('group', { name: 'Which games' })).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);
      const title = () => screen.getByRole('heading', { level: 1 }).textContent;
      expect(pressed()).toEqual(['Patch 19.2']);
      expect(screen.getByText('Patch 19.3 has 2 games so far. It takes 6 to compare finishes.')).toBeTruthy();
      expect(screen.getByText(/It happened in/).textContent).toContain('3 of 6 games');
      press('All patches');
      expect(screen.getByText(/It happened in/).textContent).toContain('4 of 8 games');
      press('Patch 19.3');
      expect(title()).toBe('It takes 6 games to compare finishes');
      expect(screen.getByText('Patch 19.3 has 2 so far.')).toBeTruthy();
      // The choice is still there after a look at Film room.
      cleanup();
      render(<MatchReport across="trends" onSelect={() => {}} onAcross={() => {}} onFilm={onFilm} onReview={() => {}} onCompare={onCompare} onCapture={onCapture} />);
      push({ recordings: ids.map((id, i) => game({ id, patch: i < 6 ? '19.2' : '19.3', match, read: { status: 'done', version: 9 } })) });
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
      expect(pressed()).toEqual(['Patch 19.3']);
      press('Patch 19.2');
      ids.forEach((id) => { delete games[id]; });
    });

    it('asks for more games before it speaks of anything that keeps happening', async () => {
      render(<MatchReport across="trends" onSelect={() => {}} onAcross={() => {}} onFilm={onFilm} onReview={() => {}} onCompare={onCompare} onCapture={onCapture} />);
      push({ recordings: ['a', 'b'].map((id) => game({ id, match, read: { status: 'done', version: 9 } })) });
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
      expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^It takes 3 games/);
    });

    it('needs two games', async () => {
      await across(['a']);
      expect(screen.queryByRole('group', { name: 'What to report on' })).toBeNull();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^6th/);
    });
  });
});
