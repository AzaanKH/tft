// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureSnapshot, RecordingMeta, Timeline } from '../capture/api';
import { fixture } from '../learn/fixture';
import { resetPlace } from '../place';
import { FilmRoom } from './FilmRoom';
import { boxes } from './useDraft';
import { queues } from './useNotes';

/** Every value from 4-3's outcome on is a number found nowhere else, so that a leak can be searched for. */
const timeline: Timeline = {
  rounds: [
    { stage: '4-2', start: 10, end: 50, goldStart: 23, goldEnd: 24, hpStart: 96, hpEnd: 90, levelStart: 7, levelEnd: 7 },
    { stage: '4-3', start: 50, end: 90, goldStart: 25, goldEnd: 731, hpStart: 90, hpEnd: 77, levelStart: 7, levelEnd: 8 },
    { stage: '4-5', start: 90, end: 150, goldStart: 732, goldEnd: 733, hpStart: 77, hpEnd: 66, levelStart: 8, levelEnd: 8 },
    { stage: '5-3', start: 150, end: 200, goldStart: 734, goldEnd: 735, hpStart: 66, hpEnd: -11, levelStart: 8, levelEnd: 9 },
  ],
  gold: [[10, 23], [45, 24], [50, 25], [60, 731], [90, 732], [140, 733], [150, 734], [180, 735]],
  hp: [[10, 96], [45, 90], [85, 77], [140, 66], [195, -11]],
  lobby: [{ rounds: [{ hp: 95, level: 7 }, { hp: 741, level: 8 }, { hp: 742, level: 8 }, { hp: 743, level: 8 }] }],
};
const SPOILER = /73\d|74\d|\b77\b|\b66\b|11|5-3|6th|Anchor|Out\b|Bodyguard|3:20|2:30/;

describe('hiding what happens next in the Film room', () => {
  let push: (snapshot: Partial<CaptureSnapshot>) => void;
  let posted: [url: string, body: unknown][];
  let notes: Record<string, string>;
  const data = fixture();
  const games: RecordingMeta[] = ['a', 'b'].map((id) => ({
    id, file: `${id}.mp4`, startedAt: Date.UTC(2026, 0, 2, 3, 4), encoder: 'h264_nvenc', monitor: 0, trigger: 'auto', status: 'linked', read: { status: 'done' },
    match: {
      matchId: 'x', queueId: 1100, ranked: true, start: 0, end: 1, placement: 6, level: 9, lastRound: 28,
      units: data.units.slice(0, 2).map((u) => ({ id: u.id, star: 2, items: ['it0'] })), traits: [{ id: 'DA_Bodyguard19', units: 2, tier: 1 }],
    },
  }));
  const copied = vi.fn(async (_text: string) => {});

  beforeEach(() => {
    [posted, notes] = [[], {}];
    queues.clear();
    boxes.clear();
    copied.mockClear();
    localStorage.clear();
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: copied } }));
    vi.stubGlobal('EventSource', class {
      onmessage?: (event: { data: string }) => void;
      constructor() { push = (snapshot) => act(() => this.onmessage?.({ data: JSON.stringify(snapshot) })); }
      close() {}
    });
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') posted.push([url, JSON.parse(init.body as string)]);
      return new Response(JSON.stringify(url.endsWith('/timeline') ? timeline : url.endsWith('index.json') ? { patches: ['test'] }
        : url.endsWith('/filmstrip') ? { every: 50, frames: ['0', '1', '2', '3'].map((n) => `data:${n}`) } : url.endsWith('/notes') ? notes
        : url.endsWith('/apps') ? [{ id: 'codex' }] : url.endsWith('/lessons') ? [] : url.endsWith('/chat') ? { messages: [] } : data));
    }));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); resetPlace(); });
  /** The chat opens from the events. */
  const chat = () => { press('Events'); press(/^Review .* with AI$/); };

  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }), { detail: 1 });
  /** Both the playback controls and the question have one. */
  const next = () => fireEvent.click(within(screen.getByRole('region', { name: 'What happens next' })).getByRole('button', { name: 'Next round' }), { detail: 1 });
  /** Reveals a round and goes on. */
  const revealAndGo = (stage: string) => { press(`Reveal ${stage}`); next(); };
  const pick = (stage: string) => fireEvent.change(screen.getByRole('combobox', { name: 'Round' }), { target: { value: stage } });
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  const heat = () => document.documentElement.style.getPropertyValue('--heat');
  /** Text, labels, tooltips, values and drawings: everything a person or a screen reader could get at. The generic list of rounds is not from the game. */
  const page = (container: HTMLElement) => {
    const copy = container.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('select[aria-label="Round"], svg.lucide').forEach((el) => el.remove());
    // Positions have long decimals with any digits in them.
    return copy.innerHTML.replace(/\.\d+/g, '');
  };
  /** What a pattern finds on the page, with a little around it. */
  const leaks = (container: HTMLElement, pattern = SPOILER) => page(container).match(new RegExp(`.{0,40}(?:${pattern.source}).{0,20}`, 'g')) ?? [];
  async function open(second = 50, hide = true) {
    if (hide) localStorage.setItem('hexline.film.hide', 'true');
    const view = render(<FilmRoom onSelect={() => {}} onCapture={() => {}} start={{ recording: 'a', second }} />);
    push({ recordings: games });
    await settle();
    await settle();
    return { ...view, video: view.container.querySelector('video')! };
  }

  it('is off until asked for, and remembered', async () => {
    const { video } = await open(120, false);
    const toggle = () => screen.getByRole('button', { name: 'Hide what happens next' });
    expect([toggle().getAttribute('aria-pressed'), screen.queryByRole('region', { name: 'What happens next' })]).toEqual(['false', null]);
    press('Hide what happens next');
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    // Partway through 4-5, so it goes back to the start of that round.
    expect(video.currentTime).toBe(91);
    expect(screen.getByRole('heading', { name: 'What would you do in 4-5?' })).toBeTruthy();
    expect(localStorage.getItem('hexline.film.hide')).toBe('true');
    press('Hide what happens next');
    expect(screen.getByLabelText('Round 4-5, start to end')).toBeTruthy();
    expect(localStorage.getItem('hexline.film.hide')).toBe('false');
  });

  it('opens a game at the first round of stage 2', async () => {
    const stageOne = { stage: '1-4', start: 2, end: 10, hpStart: 100, hpEnd: 96 };
    const usual = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => (String(url).endsWith('/timeline')
      ? new Response(JSON.stringify({ ...timeline, lobby: undefined, rounds: [stageOne, ...timeline.rounds] })) : usual(url, init)));
    localStorage.setItem('hexline.film.hide', 'true');
    render(<FilmRoom onSelect={() => {}} onCapture={() => {}} />);
    push({ recordings: games });
    await settle();
    expect(screen.getByRole('heading', { name: 'What would you do in 4-2?' })).toBeTruthy();
  });

  it('gives nothing away in any view, label or drawing', async () => {
    const { container } = await open();
    const facts = within(screen.getByLabelText('Start of round 4-3'));
    expect(facts.getByText('Health going into 4-3').previousSibling!.textContent).toBe('90');
    expect(facts.getByText('25')).toBeTruthy();
    expect(facts.queryByText(/lost/)).toBeNull();
    expect(screen.getByRole('region', { name: 'Lobby after 4-2' })).toBeTruthy();
    expect(heat()).toBe('10%');
    expect(leaks(container)).toEqual([]);

    press('Frames');
    // The four frames are from seconds 25, 75, 125 and 175.
    expect([...container.querySelectorAll('.frames img')].map((i) => i.getAttribute('src'))).toEqual(['data:0']);
    // No width of its own: only the last one of a whole game has one.
    expect(container.querySelector('.frames img[style]')).toBeNull();
    const slider = screen.getByRole('slider', { name: 'Seek in recording' }) as HTMLInputElement;
    expect([slider.max, slider.getAttribute('aria-valuetext')]).toEqual(['51', '0:51, round 4-3']);
    expect(container.querySelectorAll('.land-lines path')).toHaveLength(3);
    // Both lines end where 4-2 does.
    for (const path of container.querySelectorAll('.land-lines path:not(.land-ground)')) expect(path.getAttribute('d')).toMatch(/(?:C[\d. ]+ |M)980\.4 [\d.]+(?:h0)?$/);
    expect(leaks(container)).toEqual([]);

    press('Gold');
    expect(container.querySelectorAll('.chart-round')).toHaveLength(1);
    expect(leaks(container)).toEqual([]);

    press('Events');
    press('All so far');
    expect(container.querySelectorAll('.event')).toHaveLength(1);
    expect(leaks(container)).toEqual([]);
    fireEvent.click(screen.getByRole('tab', { name: 'Lobby' }));
    expect(screen.getByText(/final board shows up here once/)).toBeTruthy();
    expect(leaks(container)).toEqual([]);
    fireEvent.click(screen.getByRole('tab', { name: 'Review with AI' }));
    await settle();
    expect(leaks(container)).toEqual([]);
  });

  it('reveals one round at a time, and the result with the last one', async () => {
    const { container, video } = await open();
    press('Reveal 4-3');
    expect(screen.getByRole('heading', { name: '4-3: 13 health lost' })).toBeTruthy();
    expect(within(screen.getByLabelText('Round 4-3, start to end')).getByText('77')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Lobby after 4-3' })).toBeTruthy();
    expect(heat()).toBe('23%');
    expect(leaks(container, /733|734|735|742|743|\b66\b|11|5-3|6th/)).toEqual([]);
    next();
    expect(video.currentTime).toBe(91);
    expect(screen.getByRole('heading', { name: 'What would you do in 4-5?' })).toBeTruthy();
    // Looking back keeps what has been shown, and hides no more.
    press('Previous round');
    expect(screen.getByRole('heading', { name: '4-3: 13 health lost' })).toBeTruthy();
    next();
    press('Reveal 4-5');
    next();
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toMatch(/6th/);
    press('Reveal 5-3');
    expect(screen.getByRole('heading', { name: 'You went out in 5-3' })).toBeTruthy();
    expect(screen.getByText('You finished 6th')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^6th/);
    // The other games stay hidden.
    expect([...screen.getByRole('combobox', { name: 'Recording' }).children].map((o) => /6th/.test(o.textContent!))).toEqual([true, false]);
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'What happens next' }));
    press('Hide 5-3 again');
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toMatch(/6th/);
    expect(container.textContent).not.toMatch(/6th|Out/);
  });

  it('does not reveal on the second click of a double click', async () => {
    await open();
    press('Reveal 4-3');
    next();
    fireEvent.click(screen.getByRole('button', { name: 'Reveal 4-5' }), { detail: 2 });
    expect(screen.getByRole('heading', { name: 'What would you do in 4-5?' })).toBeTruthy();
  });

  it('does not run through the rounds while Enter is held', async () => {
    await open();
    const button = screen.getByRole('button', { name: 'Reveal 4-3' });
    expect([fireEvent.keyDown(button, { key: 'Enter' }), fireEvent.keyDown(button, { key: 'Enter', repeat: true })]).toEqual([true, false]);
    // New lines in the answer are not affected.
    expect(fireEvent.keyDown(screen.getByRole('textbox', { name: 'What you would do in 4-3' }), { key: 'Enter', repeat: true })).toBe(true);
  });

  it('takes the time under the pointer away when the cut moves', async () => {
    const { container } = await open(100);
    const slider = screen.getByRole('slider', { name: 'Seek in recording' });
    slider.getBoundingClientRect = () => ({ left: 0, width: 92 }) as DOMRect;
    fireEvent.pointerMove(slider, { clientX: 88 });
    expect(container.querySelector('.seek-hover')!.textContent).toMatch(/^4-3 at/);
    pick('4-2');
    press('Hide 4-2 again');
    expect(container.querySelector('.seek-hover')).toBeNull();
  });

  it('keeps the message to the AI in step with what is hidden', async () => {
    const { container } = await open();
    const note = (stage: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name: `What you would do in ${stage}` }), { target: { value } });
    const message = () => screen.getByLabelText('Message') as HTMLTextAreaElement;
    note('4-3', 'Roll to 50.');
    chat();
    await settle();
    note('4-3', 'Level first.');
    expect(message().value).toMatch(/“Level first\.” $/);
    press('Reveal 4-3');
    pick('4-2');
    press('Hide 4-2 again');
    expect(message().value).toBe("Let's go over round 4-2. ");
    expect(container.innerHTML).not.toMatch(/Level first/);

    // The player's own words wait until everything they could mention is shown again.
    revealAndGo('4-2');
    press('Reveal 4-3');
    fireEvent.change(message(), { target: { value: 'I lost 13 in 4-3.' } });
    pick('4-2');
    press('Hide 4-2 again');
    expect(message().value).toBe("Let's go over round 4-2. ");
    expect(container.innerHTML).not.toMatch(/I lost 13/);
    expect(screen.getByText(/The message you started is kept/)).toBeTruthy();
    revealAndGo('4-2');
    revealAndGo('4-3');
    expect(message().value).toBe('I lost 13 in 4-3.');
    expect(screen.queryByText(/The message you started is kept/)).toBeNull();
  });

  it('keeps each message with the rounds it could mention, the last one too', async () => {
    const { container } = await open();
    const message = () => screen.getByLabelText('Message') as HTMLTextAreaElement;
    const type = (value: string) => fireEvent.change(message(), { target: { value } });
    chat();
    await settle();
    revealAndGo('4-3');
    revealAndGo('4-5');
    press('Reveal 5-3');
    type('Why did I die?');
    // The question about the last round is not the same as having seen it.
    press('Hide 5-3 again');
    expect(message().value).toBe("Let's go over round 5-3. ");
    type('Written before 5-3.');
    pick('4-3');
    press('Hide 4-3 again');
    expect(message().value).toBe("Let's go over round 4-3. ");
    expect(container.innerHTML).not.toMatch(/Why did I die|Written before/);
    revealAndGo('4-3');
    expect(message().value).not.toMatch(/Written before/);
    revealAndGo('4-5');
    expect(message().value).toBe('Written before 5-3.');
    press('Reveal 5-3');
    expect(message().value).toBe('Written before 5-3.');
    expect(screen.getByText(/Another message you started is kept/)).toBeTruthy();
    type('');
    expect(message().value).toBe('Why did I die?');
    expect(screen.queryByText(/you started is kept/)).toBeNull();
  });

  it('takes away only the message that was sent', async () => {
    await open();
    chat();
    await settle();
    const usual = vi.mocked(fetch).getMockImplementation()!;
    const answers: (() => void)[] = [];
    vi.mocked(fetch).mockImplementation((url, init) => (init?.method === 'POST' && String(url).endsWith('/chat')
      ? new Promise((resolve) => answers.push(() => resolve(new Response('{"messages":[]}')))) : usual(url, init)));
    const message = () => screen.getByLabelText('Message') as HTMLTextAreaElement;
    const type = (value: string) => fireEvent.change(message(), { target: { value } });
    type('First.');
    press('Send');
    type('Second.');
    await act(async () => { answers[0](); });
    await settle();
    expect(message().value).toBe('Second.');
    // Put aside while it was on its way.
    press('Reveal 4-3');
    type('Third.');
    press('Send');
    press('Hide 4-3 again');
    await act(async () => { answers[1](); });
    await settle();
    expect(screen.queryByText(/you started is kept/)).toBeNull();
    press('Reveal 4-3');
    expect(message().value).not.toBe('Third.');
  });

  it('saves notes in order across visits, and the others when one fails', async () => {
    const answers: ((ok: boolean) => void)[] = [];
    const usual = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((url, init) => {
      if (init?.method !== 'POST') return usual(url, init);
      const { round, text } = JSON.parse(init.body as string);
      posted.push([round, text]);
      return new Promise((resolve) => answers.push((ok) => { if (ok) notes = { ...notes, [round]: text }; resolve(new Response('{}', { status: ok ? 200 : 503 })); }));
    });
    const answer = (i: number, ok: boolean) => act(async () => { answers[i](ok); await new Promise((resolve) => setTimeout(resolve, 0)); });
    const note = (stage: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name: `What you would do in ${stage}` }), { target: { value } });
    const first = await open();
    note('4-3', 'One.');
    press('Reveal 4-3');
    press('Hide 4-3 again');
    note('4-3', 'Two.');
    first.unmount();
    await open();
    expect((screen.getByRole('textbox', { name: 'What you would do in 4-3' }) as HTMLTextAreaElement).value).toBe('Two.');
    note('4-3', 'Three.');
    press('Reveal 4-3');
    expect(posted.map(([, text]) => text)).toEqual(['One.']);
    await answer(0, true);
    await answer(1, false);
    expect(posted.map(([, text]) => text)).toEqual(['One.', 'Three.']);
    expect(screen.getByRole('alert').textContent).toContain('Some of your notes aren\'t saved yet.');
    // The next round's save tries it again, and is not held up when it fails once more.
    next();
    expect(screen.getByRole('alert').textContent).toContain('Some of your notes');
    note('4-5', 'Level.');
    press('Reveal 4-5');
    await answer(2, false);
    await answer(3, false);
    expect(posted.slice(2).map(([round]) => round).sort()).toEqual(['4-3', '4-5']);
    // Leaving the page sends all that is left at once.
    fireEvent(window, new Event('pagehide'));
    expect(posted).toHaveLength(6);
    await answer(4, true);
    await answer(5, true);
    expect(notes).toEqual({ '4-3': 'Three.', '4-5': 'Level.' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('never saves an older text over a newer one', async () => {
    await open();
    const answers: ((ok: boolean) => void)[] = [];
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((resolve) => {
      posted.push(['', JSON.parse(init!.body as string).text]);
      answers.push((ok) => resolve(new Response('{}', { status: ok ? 200 : 500 })));
    })));
    const box = () => screen.getByRole('textbox', { name: 'What you would do in 4-3' });
    vi.useFakeTimers();
    try {
      const type = async (value: string) => { fireEvent.change(box(), { target: { value } }); await act(async () => { await vi.advanceTimersByTimeAsync(700); }); };
      const answer = (i: number, ok: boolean) => act(async () => { answers[i](ok); await vi.advanceTimersByTimeAsync(0); });
      await type('Old.');
      await type('New.');
      // The second waits for the first.
      expect(posted.map(([, text]) => text)).toEqual(['Old.']);
      await answer(0, false);
      expect(posted.map(([, text]) => text)).toEqual(['Old.', 'New.']);
      await answer(1, true);
      expect(screen.queryByRole('alert')).toBeNull();
      press('Reveal 4-3');
      await act(async () => { await vi.advanceTimersByTimeAsync(700); });
      expect(posted).toHaveLength(2);
    } finally { vi.useRealTimers(); }
  });

  it('holds the video at the hidden round, however it gets there', async () => {
    const { video } = await open();
    const [pause, play] = [vi.fn(), vi.fn(async () => {})];
    Object.assign(video, { pause, play });
    pick('4-2');
    press('Play');
    expect(play).toHaveBeenCalledOnce();
    video.currentTime = 53;
    fireEvent.timeUpdate(video);
    expect([video.currentTime, pause.mock.calls.length]).toEqual([51, 1]);
    // From a keyboard's media keys, say.
    video.currentTime = 180;
    fireEvent.seeking(video);
    expect(video.currentTime).toBe(51);
    // Playing on is answered with the question.
    press('Play');
    expect(play).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'What you would do in 4-3' }));
    expect((screen.getByRole('button', { name: 'Next round' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Seek in recording' }), { key: 'PageUp' });
    expect(video.currentTime).toBe(51);
    press('Reveal 4-3');
    video.currentTime = 70;
    fireEvent.timeUpdate(video);
    expect(video.currentTime).toBe(70);
    video.currentTime = 92;
    fireEvent.timeUpdate(video);
    expect(video.currentTime).toBe(91);
  });

  it('seeks second by second from the hidden round, and covers the picture until a hidden one is gone', async () => {
    const { video } = await open(100);
    const slider = screen.getByRole('slider', { name: 'Seek in recording' }) as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '90' } });
    expect(video.currentTime).toBe(90);
    fireEvent.change(slider, { target: { value: '89' } });
    expect(video.currentTime).toBe(89);
    fireEvent.click(within(screen.getByRole('group', { name: 'Playback' })).getByRole('button', { name: 'Next round' }));
    expect(video.currentTime).toBe(91);

    Object.defineProperty(video, 'readyState', { value: 4 });
    const seeking = (value: boolean) => Object.defineProperty(video, 'seeking', { value, configurable: true });
    pick('4-2');
    // Still on its way there from 4-5.
    seeking(true);
    press('Hide 4-2 again');
    expect(video.dataset.covered).toBe('true');
    fireEvent.seeked(video);
    expect(video.dataset.covered).toBe('true');
    seeking(false);
    fireEvent.seeked(video);
    expect(video.dataset.covered).toBeUndefined();
  });

  it('shows the newest gold after skipping ahead', async () => {
    const { container } = await open(10);
    press('Reveal 4-2');
    next();
    press('Gold');
    const columns = container.querySelector('.chart-columns')!;
    Object.defineProperty(columns, 'scrollWidth', { value: 900 });
    pick('5-1');
    press('Go to 5-1');
    expect(columns.scrollLeft).toBe(900);
  });

  it('asks before skipping ahead, without saying how long the game was', async () => {
    const { video } = await open(10);
    const listed = () => within(screen.getByRole('combobox', { name: 'Round' })).getAllByRole('option').map((o) => o.textContent);
    expect([listed()[0], listed().at(-1)]).toEqual(['4-2', '7-7']);
    pick('4-5');
    expect(screen.getByRole('heading', { name: 'Skip ahead to 4-5?' })).toBeTruthy();
    expect(video.currentTime).toBe(0);
    press('Stay at 4-2');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reveal 4-2' }));
    pick('4-5');
    press('Go to 4-5');
    expect(video.currentTime).toBe(91);
    expect(screen.getByRole('heading', { name: 'What would you do in 4-5?' })).toBeTruthy();
    // The game never got to 7-1.
    pick('7-1');
    press('Go to 7-1');
    expect(screen.getByRole('heading', { name: 'What would you do in 5-3?' })).toBeTruthy();
  });

  it('keeps what the player wrote with its round and puts it in the review, with a request not to spoil', async () => {
    notes = { '4-2': 'Save.' };
    const { unmount } = await open();
    fireEvent.change(screen.getByRole('textbox', { name: 'What you would do in 4-3' }), { target: { value: 'Roll to 50.' } });
    expect(posted).toEqual([]);
    press('Copy request');
    await settle();
    expect(copied.mock.calls[0][0]).toBe('Review my TFT recording a with the Hexline tools. Start with round 4-3, 0:50 into the video. '
      + 'My own reasoning, written before I revealed it: “Roll to 50.” I am rethinking the game with everything after 0:51 hidden, so do not tell or hint at anything after that: how this round or a later one went, how long the game lasted or how it ended.');
    press('Reveal 4-3');
    expect(posted).toEqual([['/api/recordings/a/notes', { round: '4-3', text: 'Roll to 50.', at: expect.any(Number) }]]);
    expect(document.querySelector('.next q')!.textContent).toBe('Roll to 50.');
    press('Previous round');
    expect(document.querySelector('.next q')!.textContent).toBe('Save.');
    pick('4-3');
    chat();
    await settle();
    expect((screen.getByLabelText('Message') as HTMLTextAreaElement).value).toBe("Let's go over round 4-3. My own reasoning, written before I revealed it: “Roll to 50.” ");
    next();
    fireEvent.change(screen.getByRole('textbox', { name: 'What you would do in 4-5' }), { target: { value: 'Level.' } });
    unmount();
    expect(posted.at(-1)).toEqual(['/api/recordings/a/notes', { round: '4-5', text: 'Level.', at: expect.any(Number) }]);
  });

  it('sends a waiting note when the window closes on another page, marked as the newer one', async () => {
    const { unmount } = await open();
    const sent: { text: string; at: number }[] = [];
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => { sent.push(JSON.parse(init!.body as string)); return new Promise(() => {}); }));
    const note = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'What you would do in 4-3' }), { target: { value } });
    note('Old.');
    press('Reveal 4-3');
    press('Hide 4-3 again');
    note('New.');
    unmount();
    expect(sent.map((n) => n.text)).toEqual(['Old.']);
    fireEvent(window, new Event('pagehide'));
    expect(sent.map((n) => n.text)).toEqual(['Old.', 'New.']);
    expect(sent[1].at).toBeGreaterThan(sent[0].at);
  });

  it('does not take a failed read for an empty note', async () => {
    notes = { '4-3': 'My plan.' };
    const usual = vi.mocked(fetch).getMockImplementation()!;
    let down = true;
    vi.mocked(fetch).mockImplementation(async (url, init) => (down && !init && String(url).endsWith('/notes') ? new Response('{}', { status: 503 }) : usual(url, init)));
    await open();
    const box = () => screen.getByRole('textbox', { name: 'What you would do in 4-3' }) as HTMLTextAreaElement;
    expect(screen.queryByRole('textbox', { name: 'What you would do in 4-3' })).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain("Your saved notes couldn't be opened");
    down = false;
    press('Try again');
    await settle();
    expect([box().value, box().readOnly]).toEqual(['My plan.', false]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps messages and what they could mention while the player is on another page', async () => {
    const first = await open();
    const message = () => screen.getByLabelText('Message') as HTMLTextAreaElement;
    chat();
    await settle();
    press('Reveal 4-3');
    fireEvent.change(message(), { target: { value: 'I lost 13.' } });
    press('Hide 4-3 again');
    fireEvent.change(message(), { target: { value: 'Should I roll?' } });
    first.unmount();
    const { container } = await open();
    chat();
    await settle();
    expect(message().value).toBe('Should I roll?');
    expect(container.innerHTML).not.toMatch(/I lost 13/);
    fireEvent.change(message(), { target: { value: '' } });
    press('Reveal 4-3');
    expect(message().value).toBe('I lost 13.');
  });

  it('covers what was written next to earlier talk together with that talk', async () => {
    const usual = vi.mocked(fetch).getMockImplementation()!;
    let messages: object[] = [{ from: 'player', text: 'How did it end?' }, { from: 'codex', text: 'You went out sixth.' }];
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (!String(url).endsWith('/chat')) return usual(url, init);
      if (init?.method === 'POST') messages = [...messages, { from: 'player', ...JSON.parse(init.body as string) }, { from: 'codex', text: 'Sixth because you greeded.' }];
      return new Response(JSON.stringify({ messages }));
    });
    const message = () => screen.getByLabelText('Message') as HTMLTextAreaElement;
    const type = (value: string) => fireEvent.change(message(), { target: { value } });
    const visit = async () => { const view = await open(); chat(); await settle(); return view; };

    let view = await visit();
    press('Show it anyway');
    type('Why did I finish sixth?');
    view.unmount();
    view = await visit();
    expect(message().value).not.toContain('sixth');
    expect(page(view.container)).not.toMatch(/sixth/i);
    press('Show it anyway');
    expect(message().value).toBe('Why did I finish sixth?');
    press('Send');
    await settle();
    expect(posted.length + messages.length).toBe(4);
    expect(messages[2]).toMatchObject({ text: 'Why did I finish sixth?', uncovered: true });
    view.unmount();
    view = await visit();
    expect(page(view.container)).not.toMatch(/sixth/i);
    // With the whole game shown there is nothing left to give away.
    press('Hide what happens next');
    expect(screen.getByText('Sixth because you greeded.')).toBeTruthy();
  });

  it('keeps saying that a note is not saved after going on', async () => {
    await open();
    const usual = vi.mocked(fetch).getMockImplementation()!;
    let answer = (_ok: boolean) => {};
    vi.mocked(fetch).mockImplementation((url, init) => (init?.method === 'POST' ? new Promise((resolve) => { answer = (ok) => resolve(new Response('{}', { status: ok ? 200 : 503 })); }) : usual(url, init)));
    fireEvent.change(screen.getByRole('textbox', { name: 'What you would do in 4-3' }), { target: { value: 'Roll.' } });
    revealAndGo('4-3');
    expect(screen.queryByRole('alert')).toBeNull();
    answer(false);
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('Some of your notes aren\'t saved yet.');
    press('Try again');
    answer(true);
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('stops asking for a note to be saved once its game is deleted', async () => {
    const usual = vi.mocked(fetch).getMockImplementation()!;
    let status = 503;
    vi.mocked(fetch).mockImplementation(async (url, init) => (init?.method === 'POST' ? new Response('{}', { status }) : usual(url, init)));
    const first = await open();
    fireEvent.change(screen.getByRole('textbox', { name: 'What you would do in 4-3' }), { target: { value: 'Roll.' } });
    press('Reveal 4-3');
    await settle();
    first.unmount();
    await settle();
    status = 404;
    render(<FilmRoom onSelect={() => {}} onCapture={() => {}} recordingId="b" />);
    push({ recordings: games.slice(1) });
    await settle();
    await settle();
    press('Try again');
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([503, 200])('says that a review leaves out notes it could not read (answer %i)', async (status) => {
    notes = { '4-3': 'My plan.' };
    const usual = vi.mocked(fetch).getMockImplementation()!;
    let down = true;
    vi.mocked(fetch).mockImplementation(async (url, init) => (down && !init && String(url).endsWith('/notes') ? new Response('{"4-3":19}', { status }) : usual(url, init)));
    await open(50, false);
    expect(screen.getByRole('alert').textContent).toContain('a review leaves them out');
    chat();
    await settle();
    const message = () => screen.getByLabelText('Message') as HTMLTextAreaElement;
    expect(message().value).not.toContain('My plan.');
    down = false;
    press('Try again');
    expect((document.activeElement as HTMLElement).className).toBe('film-game');
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(message().value).toContain('My plan.');
  });

  it('says once that notes are neither opened nor saved, tries both again and passes on what the service said', async () => {
    queues.set('b', { written: { '4-3': 'Roll.' }, at: { '4-3': 1 }, waiting: new Set(), failed: new Set(['4-3']), sending: false });
    const usual = vi.mocked(fetch).getMockImplementation()!;
    let down = true;
    vi.mocked(fetch).mockImplementation(async (url, init) => (down && String(url).endsWith('/notes') ? new Response('{"error":"Move a.notes.json away."}', { status: 400 }) : usual(url, init)));
    await open();
    const [alert, ...more] = screen.getAllByRole('alert');
    expect(more).toEqual([]);
    expect(alert.textContent).toContain('couldn\'t be opened, and some new ones aren\'t saved yet');
    expect(alert.querySelector('details')!.textContent).toContain('Move a.notes.json away.');
    down = false;
    press('Try again');
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(posted).toEqual([['/api/recordings/b/notes', { round: '4-3', text: 'Roll.', at: 1 }]]);
  });

  it('takes away the message that was sent, not another with the same words', async () => {
    await open();
    chat();
    await settle();
    const message = () => screen.getByLabelText('Message') as HTMLTextAreaElement;
    const type = (value: string) => fireEvent.change(message(), { target: { value } });
    press('Reveal 4-3');
    type('What would you do?');
    press('Hide 4-3 again');
    type('What would you do?');
    press('Send');
    await settle();
    expect(message().value).toBe('');
    press('Reveal 4-3');
    expect(message().value).toBe('What would you do?');
  });

  it('says when a note could not be saved', async () => {
    await open();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"Another program is using it."}', { status: 400 })));
    fireEvent.change(screen.getByRole('textbox', { name: 'What you would do in 4-3' }), { target: { value: 'Roll.' } });
    press('Reveal 4-3');
    await settle();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Some of your notes aren\'t saved yet.');
    // The reason lies over the controls, so it goes away with the focus.
    const why = alert.querySelector('details')!;
    expect(why.textContent).toContain('Another program is using it.');
    const summary = why.querySelector('summary')!;
    for (const leave of [() => fireEvent.keyDown(why, { key: 'Escape' }), () => screen.getByRole('button', { name: 'Try again' }).focus()]) {
      why.open = true;
      summary.focus();
      leave();
      expect(why.open).toBe(false);
    }
  });
});
