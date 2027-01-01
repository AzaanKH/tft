// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RecordingMeta, Timeline } from '../capture/api';

const gold = (broke: boolean): Timeline => ({
  rounds: ['4-1', '4-2', '4-3', '4-5', '4-6'].map((stage, n) => ({ stage, start: n * 60, end: n * 60 + 60, hpStart: 90 - n * 5, hpEnd: 85 - n * 5, goldStart: 50, goldEnd: 50, levelEnd: 8, board: { at: n * 60 + 30, hexes: [3] } })),
  gold: [50, broke ? 0 : 30, 4, 9, 20].map((g, n) => [n * 60 + 20, g]), hp: [],
});
const game = (id: string, startedAt: number): RecordingMeta => ({ id, file: `${id}.mp4`, startedAt, encoder: 'libx264', monitor: 0, trigger: 'auto', status: 'linked', read: { status: 'done', version: 99 } });
let asked: { method: string; url: string; body?: Record<string, unknown> }[];
let answers: Record<string, unknown>;

beforeEach(() => {
  vi.resetModules();
  asked = [];
  answers = {};
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    asked.push({ method, url, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
    const found = answers[`${method} ${url}`];
    return found === undefined ? new Response('{"error":"nothing here"}', { status: 404 }) : new Response(JSON.stringify(found));
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const sent = (method: string) => asked.filter((a) => a.method === method);

it('takes back a claim the player says is wrong, and brings it back on undo', async () => {
  const { Claim } = await import('./told');
  const said = { id: '7', recording: 'a', stage: '4-2', claim: 'Items sat on the bench.', text: 'I equip in the fight', always: true };
  answers = { 'GET /api/corrections': [], 'POST /api/corrections': [said], 'DELETE /api/corrections/7': [] };
  render(<Claim recording="a" stage="4-2" text={said.claim}><p>{said.claim}</p></Claim>);
  fireEvent.click(screen.getByRole('button', { name: 'That’s wrong' }));
  const send = screen.getByRole('button', { name: 'Tell the coach' }) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('What is true instead?'), { target: { value: ' I equip in the fight ' } });
  fireEvent.click(send);
  await settle();
  expect(sent('POST')[0].body).toEqual({ recording: 'a', stage: '4-2', claim: said.claim, text: said.text, always: true });
  expect(screen.queryByText(said.claim)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await settle();
  expect(screen.getByText(said.claim)).toBeTruthy();
});

it('checks the focus against every game since, and takes the word of the player over the reading', async () => {
  const focus = { rule: 'Stop rolling at 10 gold.', pattern: 'broke', since: '2026-01-01' };
  answers = {
    'GET /api/focus': focus, 'POST /api/focus': { ...focus, said: { '2026-01-03': true } },
    'GET /api/recordings/2026-01-02/timeline': gold(false), 'GET /api/recordings/2026-01-03/timeline': gold(true),
  };
  const { FocusCard } = await import('./Focus');
  const watch = vi.fn();
  render(<FocusCard games={[game('2026-01-03', 3), game('2026-01-02', 2), game('2026-01-01', 1)]} onWatch={watch} />);
  await settle();
  expect(screen.getByRole('heading').textContent).toBe(focus.rule);
  expect(screen.getByText(/Not in your last game: under 10 gold/).textContent).toContain('Kept in 1 of 2 games');
  // The game it was chosen after does not count.
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Watch 4-2' }));
  expect(watch).toHaveBeenCalledWith('2026-01-03', 90);
  fireEvent.click(screen.getByRole('button', { name: 'I did keep to it' }));
  await settle();
  expect(sent('POST')[0].body).toEqual({ recording: '2026-01-03', kept: true });
  expect(screen.getByText(/Kept in your last game\./)).toBeTruthy();
});

it('sends a lost fight to the app that is ready, and shows who beat the player', async () => {
  const at = '/api/recordings/a/fights';
  const review = { enemy: [{ name: 'Jinx', stars: 2, items: [] }], survivors: 3, reason: 'stars', why: 'Their Jinx had two stars.', change: 'Roll to 50 gold.', sure: 'likely', second: 43 };
  answers = { [`GET ${at}`]: { reviews: {} }, 'GET /api/chat/apps': [{ id: 'codex', problem: 'missing' }, { id: 'claude-code' }], [`POST ${at}`]: { reviews: { '4-1': review } }, 'GET /api/corrections': [] };
  const { LostFights } = await import('./LostFights');
  const watch = vi.fn();
  render(<LostFights game={game('a', 1)} timeline={gold(false)} onWatch={watch} />);
  await settle();
  expect(screen.getByText(/Going in, you had/).parentElement?.textContent).toContain('50 gold in the bank');
  fireEvent.click(screen.getByRole('button', { name: 'Find out why' }));
  await settle();
  expect(sent('POST')[0].body).toEqual({ app: 'claude-code', round: '4-1' });
  expect(screen.getByRole('heading', { name: 'Their units had more stars' })).toBeTruthy();
  expect(screen.getByText('Likely, going by stars and items.')).toBeTruthy();
  expect(screen.getByText(/roll to 50 gold/)).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Their board, 3 left standing' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Watch the fight in 4-1' }));
  expect(watch).toHaveBeenCalledWith(31);
});

it('shows a kept picture, and never one from after the moment', async () => {
  const { Stills } = await import('../film/Stills');
  const later = () => act(async () => { await new Promise((r) => setTimeout(r, 200)); });
  answers = { 'GET /api/recordings/a/picture/50.0': { picture: 'data:image/jpeg;base64,QQ==', second: 40 } };
  const { rerender } = render(<Stills id="a" second={50} />);
  await later();
  expect(screen.getByRole('img')).toBeTruthy();
  expect(screen.getByText('Picture from 0:40')).toBeTruthy();
  rerender(<Stills id="a" second={30} />);
  expect(screen.queryByRole('img')).toBeNull();
  await later();
  expect(screen.getByText('No picture of this moment.')).toBeTruthy();
});

it('shows the augments read from the video, and lets the player write over one', async () => {
  const { TellCoach } = await import('./TellCoach');
  answers = { 'GET /api/recordings/a/facts': {}, 'GET /api/corrections': [], 'POST /api/recordings/a/facts': {} };
  const read = { art: '19.2', seen: [{ round: '2-1', names: ['Cheat Code II'] }, { round: '3-2', names: ['Gold Destiny', 'Gold Destiny+'] }, { round: '3-2', names: ['Team Building'] }, { round: '4-2', names: [] }] };
  render(<TellCoach recording="a" patch="19.2" read={read} />);
  await settle();
  const field = (round: string) => screen.getByLabelText(`Augment at ${round}`) as HTMLInputElement;
  expect(['2-1', '3-2', '4-2'].map((r) => field(r).placeholder)).toEqual(['Cheat Code II', 'Gold Destiny or +', 'Could not be read']);
  expect(screen.getByText('You also had Team Building (3-2).')).toBeTruthy();
  fireEvent.change(field('3-2'), { target: { value: 'Gold Destiny+' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save for the coach' }));
  await settle();
  expect(sent('POST')[0].body).toEqual({ augments: ['', 'Gold Destiny+', ''] });
});
