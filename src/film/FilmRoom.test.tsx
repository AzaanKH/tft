// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureSnapshot, RecordingMeta, RosterUnit, Timeline } from '../capture/api';
import { fixture } from '../learn/fixture';
import { resetPlace } from '../place';
import { FilmRoom } from './FilmRoom';
import { groundPath, healthPath, roomyLabels } from './Landscape';
import { leveledTo, placeByHealth, roundAt, standings } from './timeline';
import { boxes } from './useDraft';
import { YourBoard } from './YourBoard';

const timeline: Timeline = {
  rounds: [
    { stage: '2-3', start: 10, end: 50, goldStart: 23, goldEnd: 23, hpStart: 96, hpEnd: 90, levelStart: 4, levelEnd: 4, board: { hexes: [1, 4, 21, 27], at: 40 } },
    { stage: '2-4', start: 50, end: 90, hpStart: 90, hpEnd: 90 },
    { stage: '4-3', start: 90, end: 150, goldStart: 125, goldEnd: 30, hpStart: 90, hpEnd: 90, levelStart: 7, levelEnd: 8 },
    { stage: '5-3', start: 150, end: 200, goldStart: 62, goldEnd: 3, hpStart: 4, hpEnd: -11, levelStart: 8, levelEnd: 9 },
  ],
  gold: [[10, 23], [50, null], [90, 125], [100, 30], [150, 62], [170, 3]],
  hp: [[10, 96], [45, 90], [150, 4], [195, -11]],
};

describe('timeline helpers', () => {
  it('finds the round at a moment', () => {
    expect(roundAt(timeline.rounds, 0).stage).toBe('2-3');
    expect(roundAt(timeline.rounds, 89.9).stage).toBe('4-3');
  });
  it('recognizes a visible level increase without filling gaps', () => {
    expect(leveledTo(timeline.rounds, 1)).toBeUndefined();
    expect(leveledTo(timeline.rounds, 0)).toBeUndefined();
    expect(leveledTo(timeline.rounds, 2)).toBe(8);
    const hidden = { stage: '3-4', start: 0, end: 1 };
    const at = (level: number) => ({ ...hidden, levelStart: level, levelEnd: level });
    expect(leveledTo([at(6), hidden, at(7)], 2)).toBe(7);
  });
});

/** The same game with two opponents: one ahead all along, one knocked out in 5-3. */
const withLobby: Timeline = {
  ...timeline,
  lobby: [
    { rounds: [{ hp: 100, level: 5 }, { hp: 100, level: 5 }, { hp: 93, level: 7 }, { hp: 93, level: 8 }] },
    { rounds: [{ hp: 90, level: 4 }, { hp: 90, level: 4 }, { hp: 20, level: 8 }, { hp: 0, level: 8 }] },
  ],
};

describe('your board', () => {
  it('names the filled hexes from your left, and shows them in the video', () => {
    const onSeek = vi.fn();
    const { container } = render(<YourBoard round={timeline.rounds[0]} onSeek={onSeek} onName={() => {}} />);
    const board = screen.getByRole('button', { name: 'Your board in 2-3, 4 units: front row 2 and 5, back row 1 and 7. See it in the video' });
    expect([...container.querySelectorAll('polygon')].flatMap((p, i) => (p.hasAttribute('data-filled') ? [i] : []))).toEqual([1, 4, 21, 27]);
    fireEvent.click(board);
    expect(onSeek).toHaveBeenCalledWith(40.4);
  });
  it('shows who stood where once units have names, and asks for the rest', () => {
    const [data, onName] = [fixture(), vi.fn()];
    data.units[0].image = 'anchor.png';
    data.imageBase = 'img';
    const units: RosterUnit[] = [{ name: data.units[0].name, by: 'you', rounds: [['2-3', 4], ['2-4', 1]], from: 0 }, { rounds: [['2-3', 27]], from: 0 }];
    const { container } = render(<YourBoard round={timeline.rounds[0]} units={units} data={data} onSeek={() => {}} onName={onName} />);
    expect(screen.getByRole('button', { name: `Your board in 2-3, 4 units: front row 2 and 5 ${data.units[0].name}, back row 1 and 7. See it in the video` })).toBeTruthy();
    expect([...container.querySelectorAll('image')].map((i) => i.getAttribute('href'))).toEqual(['img/anchor.png']);
    fireEvent.click(screen.getByRole('button', { name: 'Name your units' }));
    expect(onName).toHaveBeenCalled();
  });
  it('is left out where it could not be read', () => {
    expect(render(<YourBoard round={timeline.rounds[1]} onSeek={vi.fn()} onName={() => {}} />).container.innerHTML).toBe('');
  });
});

/** The rest of the lobby, knocked out early. */
const five = Array.from({ length: 5 }, () => ({ rounds: timeline.rounds.map(() => ({ hp: 0, level: 3 })) }));

describe('landscape', () => {
  it('leaves gaps in a health line and ends it at a knockout', () => {
    expect(healthPath([100, 80, undefined, 50, -4, 0].map((hp, i) => ({ x: i * 10, hp })))).toBe('M0 0h0C5 0 5 20 10 20M30 50h0C35 50 35 100 40 100');
  });
  it('names the selected round and the stage starts first where rounds are short', () => {
    // The ground passes an edge only when the health there was read.
    expect(groundPath('M0 0h0C5 0 5 20 10 20', true, true)).toBe('M0 0h0C5 0 5 20 10 20H1100V300H-100V0Z');
    expect(groundPath('M20 10h0C25 10 25 20 30 20', false, false)).toBe('M20 10h0C25 10 25 20 30 20V300H20V10Z');
    expect(roomyLabels(timeline.rounds, [0, 20, 40, 70], 1)).toEqual([1, 3]);
    expect(roomyLabels(timeline.rounds, [0, 20, 40, 60])).toEqual([0, 2]);
    expect(roomyLabels(timeline.rounds, [0, 100, 200, 300], 1)).toEqual([0, 1, 2, 3]);
  });
});

describe('standings', () => {
  it('lists everyone by health with what the round cost them', () => {
    expect(standings(withLobby, 2)).toEqual([
      { seat: 1, hp: 93, level: 7, change: -7 },
      { seat: 0, hp: 90, level: 8, change: -0 },
      { seat: 2, hp: 20, level: 8, change: -70 },
    ]);
  });
  it('orders the knocked out by who lasted longer, not by how far below zero they ended', () => {
    const earlier = withLobby.lobby![1].rounds.map((r, i) => (i < 2 ? r : { ...r, hp: 0 }));
    const game = { ...withLobby, lobby: [withLobby.lobby![0], { rounds: earlier }] };
    expect(standings(game, 3).map((p) => [p.seat, p.hp])).toEqual([[1, 93], [0, -11], [2, 0]]);
  });
  it('puts whoever had more health first when two go out in the same round', () => {
    const last = (hp: number) => ({ rounds: timeline.rounds.map((_r, i) => ({ hp: i < 3 ? hp : 0 })) });
    const game = { ...timeline, rounds: timeline.rounds.map((r, i) => (i === 2 ? { ...r, hpEnd: 4 } : r)), lobby: [last(2), last(10)] };
    expect(standings(game, 3).map((p) => p.seat)).toEqual([2, 0, 1]);
  });
  it('does not count a tie as being behind, and gives no place unless everyone was read', () => {
    const game = { ...withLobby, lobby: [...withLobby.lobby!, ...five] };
    expect([0, 2, 3].map((i) => placeByHealth(game, i))).toEqual([2, 2, undefined]);
    expect(placeByHealth(timeline, 0)).toBeUndefined();
    expect(placeByHealth(withLobby, 0)).toBeUndefined();
    const unread = { ...game, lobby: [...game.lobby.slice(0, 6), { rounds: game.rounds.map(() => ({ level: 5 })) }] };
    expect(placeByHealth(unread, 0)).toBeUndefined();
  });
  it('claims no change for two players with the same portrait', () => {
    const game = { ...withLobby, lobby: withLobby.lobby!.map((p) => ({ ...p, twin: true as const })) };
    expect(standings(game, 2).map((p) => p.change)).toEqual([undefined, -0, undefined]);
  });
});

describe('Film room', () => {
  let push: (snapshot: Partial<CaptureSnapshot>) => void;
  let fail: () => void;
  beforeEach(() => {
    boxes.clear();
    vi.stubGlobal('EventSource', class {
      onmessage?: (event: { data: string }) => void;
      onerror?: () => void;
      constructor() {
        push = (snapshot) => act(() => this.onmessage?.({ data: JSON.stringify(snapshot) }));
        fail = () => act(() => this.onerror?.());
      }
      close() {}
    });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    Element.prototype.scrollIntoView = () => {};
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(timeline))));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); resetPlace(); });

  const recording = (read?: RecordingMeta['read']): RecordingMeta => ({
    id: 'a', file: 'a.mp4', startedAt: 0, encoder: 'h264_nvenc', monitor: 0, trigger: 'auto', status: 'unmatched', read,
  });
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const pick = (stage: string) => fireEvent.change(screen.getByRole('combobox', { name: 'Round' }), { target: { value: stage } });
  const heat = () => document.documentElement.style.getPropertyValue('--heat');
  const room = () => render(<FilmRoom onSelect={() => {}} onCapture={() => {}} />);

  it('shows the linked board, carry names and date picker and seeks while previews load', async () => {
    const onSelect = vi.fn();
    const data = fixture();
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => { finish = resolve; });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('/filmstrip')) return pending;
      return new Response(JSON.stringify(url.endsWith('/timeline') ? timeline : url.endsWith('index.json') ? { patches: ['test'] } : data));
    }));
    const linked: RecordingMeta = {
      ...recording({ status: 'done' }), status: 'linked',
      match: {
        matchId: 'x', queueId: 1100, ranked: true, start: 0, end: 1, placement: 6, level: 9, lastRound: 28,
        units: data.units.slice(0, 2).map(({ id }) => ({ id, star: 2, items: ['it0'] })),
        traits: [{ id: 'DA_Bodyguard19', units: 2, tier: 1 }],
      },
    };
    const { container } = render(<FilmRoom onSelect={onSelect} onCapture={() => {}} />);
    push({ recordings: [linked, { ...recording({ status: 'done' }), id: 'b' }] });
    await act(async () => {});
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('6th with Anchor and Partner');
    press('Events');
    fireEvent.click(screen.getByRole('tab', { name: 'Lobby' }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(screen.getByText('2 Bodyguard')).toBeTruthy();
    expect(within(screen.getByLabelText('Final board')).getAllByLabelText(/cost/)).toHaveLength(2);
    const slider = screen.getByRole('slider', { name: 'Seek in recording' }) as HTMLInputElement;
    press('Frames');
    fireEvent.change(slider, { target: { value: '120' } });
    expect(container.querySelector('video')!.currentTime).toBe(120);
    expect(container.querySelector('.frames img')).toBeNull();
    const src = 'data:image/jpeg;base64,AAAA';
    await act(async () => finish(new Response(JSON.stringify({ every: 90, frames: [src, src] }))));
    expect(container.querySelector('.frames img')!.getAttribute('src')).toBe(src);
    // Lined up with the rounds: the second frame stands for the rest of the 200 seconds.
    expect([...container.querySelectorAll<HTMLElement>('.frames img')].map((i) => Number(i.style.flexGrow || 1).toFixed(2))).toEqual(['1.00', '1.22']);
    expect(slider.value).toBe('120');
    fireEvent.change(screen.getByRole('combobox', { name: 'Recording' }), { target: { value: 'b' } });
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('says how to get a game when the recorder is off or nothing has been read', () => {
    room();
    fail();
    expect(screen.getByRole('heading', { name: 'Your games are in the Hexline app' })).toBeTruthy();
    cleanup();
    room();
    push({ recordings: [recording(), recording({ status: 'failed', note: 'x' })] });
    expect(screen.getByRole('heading', { name: 'Record a game to see it here' })).toBeTruthy();
  });

  it('shows the lobby after the selected round, and lights up the line of whoever is picked', async () => {
    const lobby = [...withLobby.lobby!, ...five].map((p, i) => i > 4 ? { ...p, twin: true as const } : p);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ...withLobby, lobby }))));
    const { container } = room();
    push({ recordings: [recording({ status: 'done', version: 2 })] });
    await act(async () => {});
    pick('5-3');
    const list = () => within(screen.getByRole('region', { name: 'Lobby after 5-3' }));
    expect(list().getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Lv 893', 'YouOut', 'Lv 8Out', ...Array(5).fill('Lv 3Out')]);

    const lit = () => [...container.querySelectorAll('.land-lines path')].findIndex((path) => path.hasAttribute('data-lit'));
    const second = () => screen.getByRole('button', { name: 'Opponent 2' });
    fireEvent.pointerEnter(second());
    expect(lit()).toBe(2);
    fireEvent.pointerLeave(second());
    expect(lit()).toBe(-1);
    fireEvent.click(second());
    expect(lit()).toBe(2);
    expect(second().getAttribute('aria-pressed')).toBe('true');
    // Two players who look the same can't be told apart, so neither is offered.
    expect(screen.queryByRole('button', { name: 'Opponent 6' })).toBeNull();

    press('Lobby after 5-3');
    expect(list().getByText("You're out")).toBeTruthy();
    expect(list().getAllByRole('listitem').slice(0, 3).map((li) => li.textContent)).toEqual(['Lv 893', 'You, Lv 9\u221215Out', 'Lv 8\u221220Out']);
  });

  it('opens a read game, jumps the video to a round and says what could not be read', async () => {
    const { container } = room();
    push({ recordings: [recording({ status: 'done' })] });
    await act(async () => {});
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Unlinked recording');
    expect(within(screen.getByLabelText('Round 2-3, start to end')).getByText('6 health lost')).toBeTruthy();
    expect(screen.getByText(/weren't readable/)).toBeTruthy();
    press('Gold');
    press(/^Round 4-3, gold 125 to 30/);
    const video = container.querySelector('video')!;
    expect(video.currentTime).toBe(90);
    expect(within(screen.getByLabelText('Round 4-3, start to end')).getByText(/125/).textContent).toBe('125 → 30');

    video.currentTime = 55;
    fireEvent.timeUpdate(video);
    expect(screen.getByRole('button', { name: /^Round 2-4, gold unknown to unknown/ }).getAttribute('aria-current')).toBe('true');
    expect(screen.getAllByText('Not readable')).toHaveLength(2);

    pick('5-3');
    const facts = within(screen.getByLabelText('Round 5-3, start to end'));
    expect(facts.getByText('Out')).toBeTruthy();
    expect(facts.getByText('15 health lost')).toBeTruthy();
  });

  it('warms the page by the health lost, without a fade while dragging, and cools it on the way out', async () => {
    const { unmount } = room();
    push({ recordings: [recording({ status: 'done' })] });
    await act(async () => {});
    expect(heat()).toBe('10%');
    const slider = screen.getByRole('slider', { name: 'Seek in recording' });
    fireEvent.pointerDown(slider);
    expect(document.documentElement.hasAttribute('data-still')).toBe(true);
    fireEvent.change(slider, { target: { value: '180' } });
    fireEvent.pointerUp(slider);
    expect(document.documentElement.hasAttribute('data-still')).toBe(false);
    expect(heat()).toBe('100%');
    unmount();
    expect(heat()).toBe('');
  });

  it('opens Events on the rounds that cost health, with every round one press away', async () => {
    const { container } = room();
    push({ recordings: [recording({ status: 'done' })] });
    await act(async () => {});
    expect(screen.queryByRole('tab')).toBeNull();
    press('Events');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Events' }));
    const events = () => [...container.querySelectorAll('.event')].map((b) => b.getAttribute('aria-label'));
    expect(events()).toEqual([
      'Round 2-3, 6 health lost, 23 gold, 90 HP',
      'Round 5-3, 15 health lost, 3 gold, -11 HP',
      'Knocked out in round 5-3, 3 gold, -11 HP',
    ]);
    press('All 4 rounds');
    expect(events()).toContain('Round 4-3, No health lost, 30 gold, 90 HP');
    expect(screen.getByText('90 left, 30 gold, 1:00 long')).toBeTruthy();
    expect(screen.queryByText(/win/i)).toBeNull();
    const video = container.querySelector('video')!;
    press('Level 8 in round 4-3, 30 gold, 90 HP');
    expect(video.currentTime).toBe(90);
    press(/^Knocked out/);
    expect(video.currentTime).toBe(195);
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Events' }), { key: 'Escape' });
    expect(screen.queryByRole('tab')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Events' }));
  });

  it('keeps a knockout among the costly rounds when starting health was unreadable', async () => {
    const rounds = [{ ...timeline.rounds.at(-1)!, hpStart: undefined }];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ...timeline, rounds }))));
    const { container } = room();
    push({ recordings: [recording({ status: 'done' })] });
    await act(async () => {});
    press('Events');
    expect(container.querySelectorAll('.event')).toHaveLength(1);
    press('Knocked out in round 5-3, 3 gold, -11 HP');
    expect(container.querySelector('video')!.currentTime).toBe(195);
    press('All rounds');
    expect(screen.getByRole('button', { name: 'Round 5-3, Health not read, 3 gold, -11 HP' })).toBeTruthy();
  });

  it('seeks in the video\'s own time, by round and by keyboard, even without frames', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/timeline')
      ? new Response(JSON.stringify(timeline)) : new Response(null, { status: 503 })));
    const { container } = room();
    push({ recordings: [recording({ status: 'done' })] });
    await act(async () => {});
    const slider = screen.getByRole('slider', { name: 'Seek in recording' }) as HTMLInputElement;
    const video = container.querySelector('video')!;
    expect(slider.max).toBe('200');
    Object.defineProperty(video, 'duration', { value: 250 });
    fireEvent.loadedMetadata(video);
    expect(slider.max).toBe('250');
    press('Frames');
    // 4-3 is the third of four rounds and starts at 90 of 250 seconds.
    expect(container.querySelectorAll<HTMLElement>('.frames i')[2].style.left).toBe('36%');
    fireEvent.change(slider, { target: { value: '105' } });
    expect(video.currentTime).toBe(105);
    expect(slider.getAttribute('aria-valuetext')).toBe('1:45 of 4:10, round 4-3');
    // The marker sits where the round ends, the playhead where the video is.
    expect(container.querySelector<HTMLElement>('.land-marker')!.style.left).toBe('60%');
    expect(container.querySelector<HTMLElement>('.playhead')!.style.left).toBe('42%');
    fireEvent.keyDown(slider, { key: 'PageUp' });
    expect(video.currentTime).toBe(150);
    press('Previous round');
    expect(video.currentTime).toBe(90);
    pick('2-4');
    expect(video.currentTime).toBe(50);
    video.currentTime = 150;
    fireEvent.timeUpdate(video);
    expect(slider.value).toBe('150');
  });

  it('asks who your units are, and only about rounds that are not hidden', async () => {
    const units: RosterUnit[] = [{ rounds: [['2-3', 4]], from: 12 }, { rounds: [['4-3', 9], ['5-3', 9]], from: 95 }];
    const posted: unknown[] = [];
    let name = '';
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { posted.push([url, JSON.parse(String(init.body))]); name = 'Annie'; }
      // The service leaves out what is hidden, and is told what that is.
      const [, until] = /\/units(?:\/until\/(\d+))?$/.exec(url) ?? [];
      return new Response(JSON.stringify(url.endsWith('/timeline') ? timeline : /\/units(\/until\/\d+)?$/.test(url)
        ? [{ ...units[0], ...(name ? { name, by: 'you' } : {}) }, ...(until ? [] : [units[1]])] : url.includes('/units/') ? { picture: 'data:,' } : {}));
    }));
    room();
    push({ recordings: [recording({ status: 'done' })] });
    await act(async () => {});
    pick('4-3');
    press('Hide what happens next');
    await act(async () => {});
    press('Events');
    fireEvent.click(screen.getByRole('tab', { name: 'Units' }));
    await act(async () => {});
    // The other unit first stood on the board in the round that is hidden.
    expect(screen.getByRole('button', { name: 'In 2-3. See it in the video' })).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Annie' } });
    fireEvent.submit(screen.getByRole('searchbox'));
    await act(async () => {});
    expect(posted).toEqual([['/api/recordings/a/units/until/91', { round: '2-3', hex: 4, name: 'Annie' }]]);
    // No picture, name or suggestion was asked for that could know more.
    const asked = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(asked.slice(asked.findIndex((url) => url.includes('until'))).filter((url) => url.includes('/units') && !url.endsWith('/until/91'))).toEqual([]);
    expect(screen.getByText('Every unit that could be followed has a name.')).toBeTruthy();
    press('Hide what happens next');
    await act(async () => {});
    expect(screen.getByRole('button', { name: '2 rounds, 4-3 to 5-3. See it in the video' })).toBeTruthy();
  });

  it('opens the review beside the video with a message about the round, and keeps it while looking at the rounds', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      url.endsWith('/timeline') ? timeline : url.endsWith('/apps') ? [{ id: 'codex' }] : url.endsWith('/lessons') ? [] : { messages: [] },
    ))));
    room();
    push({ recordings: [recording({ status: 'done' })] });
    await act(async () => {});
    expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith('/api'))).toEqual(['/api/recordings/a/timeline', '/api/recordings/a/filmstrip', '/api/recordings/a/units', '/api/recordings/a/notes']);
    pick('4-3');
    press('Events');
    press(/^Review .* with AI$/);
    await act(async () => {});
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe("Let's go over round 4-3. ");
    expect(screen.getByText('At 1:30, round 4-3')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Events' }));
    fireEvent.click(screen.getByRole('button', { name: /^Round 5-3, 15 health lost/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Review with AI' }));
    const message = screen.getByLabelText('Message') as HTMLTextAreaElement;
    expect(message.value).toBe("Let's go over round 4-3. ");
    const again = () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Events' }));
      press(/^Review .* with AI$/);
    };
    again();
    expect(message.value).toBe("Let's go over round 5-3. ");
    fireEvent.change(message, { target: { value: 'My own words' } });
    again();
    expect(message.value).toBe('My own words');
  });

  it('opens at the moment another page asked for, with its message ready', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
      url.endsWith('/timeline') ? timeline : url.endsWith('/apps') ? [{ id: 'codex' }] : url.endsWith('/lessons') ? [] : { messages: [] },
    ))));
    render(<FilmRoom onSelect={() => {}} onCapture={() => {}} start={{ recording: 'a', second: 90, draft: 'About 4-3' }} />);
    push({ recordings: [recording({ status: 'done' })] });
    await act(async () => {});
    expect(screen.getByLabelText('Round 4-3, start to end')).toBeTruthy();
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe('About 4-3');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Review with AI' }));
    press('Close panel');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Events' }));
    // Hexline wrote that message, so it follows the player to another round.
    pick('5-3');
    press('Events');
    press(/^Review .* with AI$/);
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe("Let's go over round 5-3. ");
  });

  it('gives focus back to whatever opened the panel', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(withLobby))));
    room();
    push({ recordings: [recording({ status: 'done' })] });
    await act(async () => {});
    for (const name of ['Lobby after 2-3', 'Events']) {
      press(name);
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(document.activeElement).toBe(screen.getByRole('button', { name }));
    }
  });

  it('keeps its volume and speed in step with the browser controls of full screen', async () => {
    const { container } = room();
    push({ recordings: [recording({ status: 'done' })] });
    await act(async () => {});
    const video = container.querySelector('video')!;
    const [volume, speed] = [screen.getByLabelText('Volume') as HTMLInputElement, screen.getByLabelText('Speed') as HTMLSelectElement];
    video.volume = 0.6;
    video.playbackRate = 1.25;
    fireEvent(video, new Event('volumechange'));
    fireEvent(video, new Event('ratechange'));
    expect([volume.value, speed.value]).toEqual(['0.6', '1.25']);
    fireEvent.change(speed, { target: { value: '2' } });
    expect([video.volume, video.playbackRate]).toEqual([0.6, 2]);
    press('Mute');
    fireEvent(video, new Event('volumechange'));
    expect(volume.value).toBe('0');
    press('Unmute');
    expect([video.volume, video.muted]).toEqual([0.6, false]);
  });
});
