// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QuickAnswers, RecordingMeta, RosterUnit, Timeline } from '../capture/api';
import { resetPlace, usePlace } from '../place';
import type { LostFight } from './fights';
import { boughtTwice, couldHaveRolled, oneStars, pickFights, rulesFrom } from './quick';
import { QuickReview, ReviewDone } from './QuickReview';

const fight = (stage: string, lost: number, left = 50, more: Partial<LostFight> = {}): LostFight => ({ index: Number(stage.replace('-', '')), stage, lost, left, at: 0, could: [], ...more });
const stagesOf = (list: LostFight[]) => pickFights([...list].sort((a, b) => b.lost - a.lost)).map((f) => f.stage);

describe('which fights to review', () => {
  it('takes one from each part of the game, in order, and not the knock-out', () => {
    expect(stagesOf([fight('2-5', 4), fight('3-3', 9), fight('4-2', 12), fight('4-6', 13), fight('5-2', 15), fight('5-5', 16, -2)])).toEqual(['3-3', '4-6', '5-2']);
  });
  it('fills up with the costliest others, and with the knock-out last', () => {
    expect(stagesOf([fight('4-2', 12), fight('4-6', 13), fight('4-7', 11), fight('5-1', 17, 0)])).toEqual(['4-2', '4-6', '4-7']);
    expect(stagesOf([fight('4-2', 12), fight('5-1', 17, 0)])).toEqual(['4-2', '5-1']);
    expect(stagesOf([])).toEqual([]);
  });
});

it('weighs saving against rolling only in stage 3, with gold and mostly one-star units', () => {
  const held = (stars?: number) => [{ stars, items: [] }];
  const units = [1, 1, 2, undefined].map((stars, i): RosterUnit => ({ rounds: [['3-3', i]], held: held(stars), from: 0 }));
  expect(oneStars(units, '3-3')).toEqual({ n: 2, of: 3 });
  expect(oneStars(units, '3-5')).toBeUndefined();
  expect(couldHaveRolled(fight('3-3', 9, 50, { gold: 60 }), { n: 2, of: 3 })).toBe(true);
  expect(couldHaveRolled(fight('3-3', 9, 50, { gold: 60 }), { n: 1, of: 3 })).toBe(false);
  expect(couldHaveRolled(fight('3-3', 9, 50, { gold: 12 }), { n: 2, of: 3 })).toBe(false);
  expect(couldHaveRolled(fight('4-3', 9, 50, { gold: 60 }), { n: 2, of: 3 })).toBe(false);
  const shops = [{ at: 1, cards: ['Jinx', 'Jinx', 'Zoe'], bought: [[0, 2], [1, 3], [2, 4]] }, { at: 9, cards: ['Zoe'], bought: [[0, 10]] }] as Timeline['shops'];
  expect(boughtTwice({ rounds: [], gold: [], hp: [], shops }, 5)).toEqual(['Jinx']);
  expect(boughtTwice({ rounds: [], gold: [], hp: [], shops }, 20)).toEqual(['Jinx', 'Zoe']);
});

it('offers rules only for what the player would change', () => {
  expect(rulesFrom({ '3-3': { changes: ['roll'] }, '4-2': { changes: ['none'] } }, [fight('3-3', 9), fight('4-2', 9)])).toEqual(['When I keep losing in stage 3, I think about rolling earlier.']);
});

describe('the five-minute review', () => {
  const round = (stage: string, start: number, hpStart: number, hpEnd: number) => ({ stage, start, end: start + 60, hpStart, hpEnd, goldEnd: 60, levelEnd: 6, board: { at: start + 30, hexes: [1] } });
  const timeline: Timeline = { rounds: [round('3-3', 100, 80, 70), round('4-2', 200, 70, 55)], gold: [[105, 60], [205, 60]], hp: [[100, 80], [150, 70], [250, 55]] };
  const game = (more: Partial<RecordingMeta> = {}): RecordingMeta => ({ id: 'a', file: 'a.mp4', startedAt: 0, bytes: 2.7e9, encoder: 'libx264', monitor: 0, trigger: 'auto', status: 'linked', read: { status: 'done' }, ...more });
  let sent: [string, string, unknown][], saved: QuickAnswers, broken: string;
  beforeEach(() => {
    sent = []; saved = {}; broken = '';
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method) sent.push([init.method, url, JSON.parse(String(init.body ?? '{}'))]);
      if (init?.method && broken && url.endsWith(broken)) return new Response(JSON.stringify({ error: 'The file is in use.' }), { status: 400 });
      if (url.endsWith('/quick')) return new Response(JSON.stringify(saved));
      if (url.startsWith('/api')) return new Response(JSON.stringify(url.endsWith('/timeline') ? timeline : null));
      return new Response('', { status: 404 });
    }));
  });
  afterEach(() => { cleanup(); resetPlace(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  function Page({ meta }: { meta: RecordingMeta }) {
    const at = usePlace<number | 'done'>('quick') ?? 0;
    return at === 'done' ? <ReviewDone games={[game({ id: 'b' })]} onReview={() => {}} onReport={() => {}} /> : <QuickReview game={meta} step={at} onFilm={() => {}} />;
  }
  const open = async (meta = game()) => { render(<Page meta={meta} />); await screen.findByRole('heading', { level: 1 }); };
  const press = async (name: string | RegExp) => { fireEvent.click(screen.getByRole('button', { name })); await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

  it('goes from the fights to a lesson, and keeps the video unless told otherwise', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('3-3 cost you 10 health');
    await press('Roll more, or earlier');
    await press('Nothing, I’d play it the same');
    expect(screen.getByRole('button', { name: 'Roll more, or earlier' }).getAttribute('aria-pressed')).toBe('false');
    await press('Roll more, or earlier');
    await press('Next fight');
    await press('On to the lesson');
    await waitFor(() => expect(sent).toContainEqual(['POST', '/api/recordings/a/quick', { answers: { '3-3': { changes: ['roll'] } } }]));
    await press('When I keep losing in stage 3, I think about rolling earlier.');
    await press('On to the video');
    expect((screen.getByRole('radio', { name: /Keep the video/ }) as HTMLInputElement).checked).toBe(true);
    await press('Finish review');
    expect(sent.slice(-2)).toEqual([
      ['POST', '/api/lessons', { recording: 'a', text: 'When I keep losing in stage 3, I think about rolling earlier.' }],
      ['POST', '/api/recordings/a/quick/done', { pictures: false }],
    ]);
    expect(screen.getByText(/1 game is left/)).toBeTruthy();
  });

  it('deletes only what was picked, and stays when that fails', async () => {
    await open();
    await press(/^Keep/);
    fireEvent.click(screen.getByRole('radio', { name: /Delete the whole game/ }));
    broken = 'recordings/a';
    await press('Finish and delete the whole game');
    expect(screen.getByRole('alert').textContent).toBe('The file is in use.');
    broken = '';
    await press('Finish and delete the whole game');
    expect(sent.at(-1)).toEqual(['DELETE', '/api/recordings/a', {}]);
    expect(screen.getByText('Reviewed.')).toBeTruthy();
  });

  it('asks for pictures without waiting for them', async () => {
    await open();
    await press(/^Keep/);
    fireEvent.click(screen.getByRole('radio', { name: /Keep pictures/ }));
    await press('Finish, save pictures, delete video');
    expect(sent).toEqual([['POST', '/api/recordings/a/quick/done', { pictures: true }]]);
  });

  it('offers only what is left of a game with its stats alone', async () => {
    await open(game({ videoGone: true, noPictures: true }));
    expect(screen.getByText(/nothing to watch/)).toBeTruthy();
    await press(/^Keep/);
    expect(within(screen.getByRole('group', { name: 'What should stay?' })).getAllByRole('radio')).toHaveLength(2);
    await press('Finish review');
    expect(sent).toEqual([['POST', '/api/recordings/a/quick/done', { pictures: false }]]);
  });
});
