// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { resetPlace } from '../place';
import type { Timeline } from '../capture/api';
import { initialFloor } from './GuideVisuals';
import { GuidedReview } from './GuidedReview';
import type { Guide, GuideAction, Step } from './guide';
import { levelOffer, playable, project, rollState, saveForNine, targetOdds } from './trace';

const timeline: Timeline = {
  rounds: [
    { stage: '4-1', start: 10, end: 60, goldEnd: 45, hpEnd: 80, hpStart: 90, levelEnd: 8 },
    { stage: '4-2', start: 60, end: 100, goldEnd: 50, hpEnd: 70 },
    { stage: '4-3', start: 100, end: 160, goldEnd: 10, hpEnd: 60 },
  ],
  gold: [[10, 77], [20, 45]], hp: [[10, 90], [55, 80]], level: [[10, 7], [19, 8]],
};
const step: Step = { index: 0, second: 11, discussion: [], call: { question: 'What will you play?', options: [
  { label: 'Roll now', kind: 'roll', reasons: ['Stabilize both sides'] },
  { label: 'Hold for 9', kind: 'save', reasons: ['Greed 9'] },
] } };
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const type = (name: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); resetPlace(); });

it('keeps outcomes hidden, records two targets and a stop condition, takes a correction, traces and saves a lesson', async () => {
  let guide: Guide | undefined;
  const save = vi.fn();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('chat/apps')) return Response.json([{ id: 'codex' }]);
    if (url.endsWith('lessons')) { save(JSON.parse(String(init?.body))); return Response.json([]); }
    if (init?.method === 'POST') {
      const a: GuideAction = JSON.parse(String(init.body));
      if (a.type === 'start') guide = { app: a.app, version: 'test', steps: [structuredClone(step)] };
      if (a.type === 'answer') Object.assign(guide!.steps[0], { answer: a.answer,
        assessment: { judgment: 'Good stop rule', tradeoff: 'Less cash' },
        lens: { observed: 'Bought XP', alternative: 'Roll', focus: 'Check the extra unit', second: 56 } });
      if (a.type === 'ask') guide!.steps[0].discussion.push({ question: a.question, reply: 'Check carrier stats' });
      if (a.type === 'continue') guide!.trace = { story: 'Leveling early changed the next roll.', strength: 'Tempo', pivot: 0,
        lesson: 'Check level cost', links: [{ index: 0, impact: 'Earlier eighth slot', alternative: 'Keep interest' }] };
    }
    return Response.json({ guide });
  });
  render(<GuidedReview timeline={timeline} id="game" busy={false} onExit={() => {}} />);
  await screen.findByText('Start guided review');
  press('Start guided review');
  await screen.findByText('Roll now');
  expect(screen.getByText('77g')).toBeTruthy();
  expect(screen.queryByText('Recorded')).toBeNull();
  expect(screen.queryByRole('slider')).toBeNull();
  press('Roll now');
  press('Stabilize both sides');
  type('Frontline upgrades', 'Tank');
  type('Backline upgrades', 'Carry');
  type('Frontline pair cost', '3');
  type('Backline pair cost', '4');
  type('Stop rolling after', 'both');
  type('Gold to keep', '30');
  type(/Item plan/, 'Save bow');
  press('Hold for 9');
  expect(screen.queryByDisplayValue('Tank')).toBeNull();
  press('Roll now');
  expect(screen.getByDisplayValue('Tank')).toBeTruthy();
  press('Lock in & reveal');
  await screen.findByText('Bought XP');
  expect(guide?.steps[0].answer).toMatchObject({ reason: 'Stabilize both sides', frontline: 'Tank', backline: 'Carry', stop: 'both', floor: 30, items: 'Save bow' });
  type(/Challenge this read/, 'Is AD redundant?');
  press('Ask the coach');
  await screen.findByText('Check carrier stats');
  press('See game trace');
  await screen.findByText('Where the game turned');
  press('Hold 77g');
  expect(screen.getByText('What if · 83')).toBeTruthy();
  press('Roll to 30g');
  expect(screen.getByText(/finish both targets in 20 rolls/)).toBeTruthy();
  expect(screen.getByText('What if · 34')).toBeTruthy();
  type(/Gold left/, '55');
  expect(screen.getByText('What if · 61')).toBeTruthy();
  type('Practice next game', 'Compare slot value');
  press('Save lesson');
  await screen.findByText('Lesson saved');
  expect(save).toHaveBeenCalledWith({ recording: 'game', text: 'Compare slot value' });
  press('Revisit this decision');
  expect(screen.getByText('Bought XP')).toBeTruthy();
  expect(screen.getByText('Ask the coach')).toBeTruthy();
  expect(screen.queryByText('Pair')).toBeNull();
});

it('lays out every play with the pick open, says what went wrong, and turns it into changes for the next game', async () => {
  const merits = (name: string) => ({ gain: name + ' gain', risk: name + ' risk', when: name + ' when' });
  const answered: Step = { ...step, answer: { choice: 0, reason: 'My own thinking' },
    assessment: { judgment: 'Interest is worth more here', tradeoff: 'A pair in the shop', best: 1,
      plays: [{ choice: 0, ...merits('Roll') }, { choice: 1, ...merits('Hold') }], other: { play: 'Level to 8 and stop', ...merits('Level') } },
    lens: { observed: 'Rolled to 10', alternative: 'Stop at 50', focus: 'Bench', second: 56, played: 'Rolled down', matched: 0, wrong: 'Kept rolling after Jinx hit' } };
  const second: Step = { ...answered, index: 1, second: 61 };
  const guide: Guide = { version: 'one', app: 'codex', steps: [answered, second], trace: { story: 'A short game.', pivot: 0, strength: 'Tempo', lesson: 'Check costs',
    links: [0, 1].map(index => ({ index, impact: 'Less gold', alternative: 'Hold' })),
    improve: [{ index: 0, wrong: 'Rolled past the hit', instead: 'Stop at 50 gold', next: 'When your carry hits, stop rolling.' }],
    think: [{ index: 1, question: 'Was the eighth slot worth 32 gold?' }] } };
  const save = vi.fn();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('lessons')) { save(JSON.parse(String(init?.body))); return Response.json([]); }
    return Response.json({ guide });
  });
  render(<GuidedReview timeline={timeline} id="game" busy={false} onExit={() => {}} />);
  await screen.findByText('What to change next game');
  expect(screen.getByText('Rolled past the hit')).toBeTruthy();
  expect(screen.getByText('Rolled down')).toBeTruthy();
  press('Save to lessons');
  await screen.findByText('Saved to lessons');
  expect(save).toHaveBeenCalledWith({ recording: 'game', text: 'When your carry hits, stop rolling.' });

  press('Open 4-1');
  const pick = screen.getByRole('button', { name: /Hold for 9.*Coach’s pick/ });
  expect(pick.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByText('Hold gain')).toBeTruthy();
  expect(screen.getByText('Kept rolling after Jinx hit')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Roll now.*Your call.*In the game/ }));
  expect(screen.getByText('Roll risk')).toBeTruthy();
  expect(screen.queryByText('Hold gain')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Level to 8 and stop/ }));
  expect(screen.getByText('Level when')).toBeTruthy();
  expect(screen.getByText('Does my reasoning hold up here?')).toBeTruthy();

  // Back to the trace, and into an open question.
  await act(async () => {
    const moved = new Promise(done => window.addEventListener('popstate', done, { once: true }));
    history.back();
    await moved;
  });
  fireEvent.click(screen.getByRole('button', { name: /eighth slot worth/ }));
  expect(screen.getByDisplayValue('Was the eighth slot worth 32 gold?')).toBeTruthy();
});

it('uses the actual XP bar, preserves a purchase reserve and skips unconfirmed odds', () => {
  const pause = { ...timeline.rounds[0], levelStart: 7, goldStart: 77 };
  const xp = { have: 26, need: 58 };
  expect(levelOffer(pause, xp)).toEqual({ level: 8, bank: 45, cost: 32, interestLost: 1 });
  expect(levelOffer(pause, null)).toBeUndefined();
  expect(saveForNine(timeline.rounds, 0, pause, xp)).toEqual({ stage: '4-3', price: 96, bank: 1 });
  expect(targetOdds(pause, { reason: 'Upgrade', floor: 30, frontline: 'Tank' })).toBeUndefined();
  expect(targetOdds(pause, { reason: 'Upgrade', floor: 30, frontline: 'Tank', frontCost: 3, backline: 'Carry', backCost: 4, stop: 'both' }))
    .toMatchObject({ rolls: 20, reserve: 7, goal: 2 });
});

it('stops the scenario at elimination and stops the bank when recorded spending is unaffordable', () => {
  expect(project(timeline.rounds, 0, 45, 4)).toEqual([{ gold: 45, hp: 4 }, { gold: 50, hp: -6 }, {}]);
  expect(project(timeline.rounds, 0, 5, 90)).toEqual([{ gold: 5, hp: 90 }, { gold: 6, hp: 80 }, { hp: 70 }]);
  expect(project(timeline.rounds, 1, 50, 70)).toEqual([{}, { gold: 50, hp: 70 }, { gold: 10, hp: 60 }]);
  const gap = timeline.rounds.map((r, i) => i === 1 ? { ...r, goldEnd: undefined } : r);
  expect(project(gap, 0, 55, 80).map(r => r.gold)).toEqual([55, undefined, 21]);
});

it('removes unaffordable levels even when the option uses a different kind', () => {
  const pause = { ...timeline.rounds[0], levelStart: 8, goldStart: 49 };
  const call = { ...step.call!, xp: { have: 8, need: 66 }, options: [
    { label: 'Buy 40 gold of XP, push for level 9', kind: 'other' as const, reasons: ['Pressure'] },
    { label: 'Buy XP for level 9', kind: 'level' as const, reasons: ['Pressure'] },
    ...step.call!.options,
  ] };
  expect(levelOffer(pause, call.xp)?.cost).toBe(60);
  expect(call.options.map((_, i) => playable(call, pause, i))).toEqual([false, false, true, true]);
  expect(playable(call, { ...pause, goldStart: 70 }, 0)).toBe(false);
  expect(playable(call, { ...pause, goldStart: 70 }, 1)).toBe(true);
});

it('records corrected drops, multiple role targets and a slider floor, then shows coaching together', async () => {
  const current: Step = { ...step, call: { ...step.call!, drops: ['Ziggs'], frontline: ['Briar', 'Tibbers'], backline: ['Jinx'] } };
  const guide = { version: 'one', app: 'codex', steps: [current] };
  vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      current.answer = JSON.parse(String(init.body)).answer;
      current.assessment = { judgment: 'First half', tradeoff: 'Wait' };
    }
    return Response.json({ guide });
  });
  render(<GuidedReview timeline={timeline} id="game" busy={false} onExit={() => {}} />);
  await screen.findByText('Roll now');
  type('Confirm or correct the loot', 'Ziggs, Briar');
  press('Roll now');
  press('Stabilize both sides');
  type('Frontline upgrades', 'Briar');
  type('Frontline upgrades', 'Tibbers');
  type('Backline upgrades', 'Jinx');
  type('Stop rolling after', 'both');
  press('20g');
  expect(screen.getByText(/up to 28 rolls/)).toBeTruthy();
  press('Lock in & reveal');
  await screen.findByText('Your reasoning');
  expect(current.answer).toMatchObject({ loot: 'Ziggs, Briar', frontline: 'Briar, Tibbers', backline: 'Jinx', floor: 20, stop: 'both' });
  expect(screen.queryByText('First half')).toBeNull();
});

it('keeps legal save and roll choices on old reviews even when their labels name a level', () => {
  const call = { ...step.call!, xp: { have: 8, need: 66 }, options: [
    { label: 'Skip shop, save for 9, accept losses', kind: 'level' as const, reasons: ['Economy'] },
    { label: "Buy K'Sante and hold 46 gold at level 8", kind: 'save' as const, reasons: ['Interest'] },
    { label: 'Roll at level 8 to hit 2-star Jinx', kind: 'roll' as const, reasons: ['Power'] },
    { label: 'Buy 2 Annies', kind: 'other' as const, reasons: ['Upgrade'] },
    { label: 'Level to 9 and hold', kind: 'level' as const, reasons: ['Power'] },
  ] };
  expect(call.options.map((_, i) => playable(call, { ...timeline.rounds[0], levelStart: 8, goldStart: 49 }, i)))
    .toEqual([true, true, true, true, false]);
});

it('lets the player identify an unreadable drop and target it without duplicating the double level option', async () => {
  const call = { ...step.call!, question: 'Three new bench units. What is your play?', drops: [], xp: { have: 4, need: 18 },
    frontline: ['Sett'], options: [...step.call!.options, { label: 'Push to 7 if affordable', kind: 'other', reasons: ['Trait'] }] };
  const guide = { version: 'one', app: 'codex', steps: [{ ...step, call }] };
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('index.json')) return Response.json({ patches: ['19.2'] });
    if (url.endsWith('19.2.json')) return Response.json({ units: [{ name: 'Briar', id: 'Briar', cost: 3 }], items: [] });
    return Response.json({ guide });
  });
  render(<GuidedReview timeline={{ ...timeline, level: [[10, 5]] }} id="game" busy={false} onExit={() => {}} />);
  await screen.findByText('Push to 7 if affordable');
  await screen.findByLabelText('Add a reward unit');
  press('Zoom bench');
  expect(screen.getByText('Full board')).toBeTruthy();
  type('Add a reward unit', 'Briar');
  expect(screen.getByDisplayValue('Briar')).toBeTruthy();
  expect(screen.queryByText(/Check level 7/)).toBeNull();
  press('Roll now');
  type('Frontline upgrades', 'Briar');
  expect(screen.getByText(/One Briar away/)).toBeTruthy();
});

it('carries spare XP across adjusted bars and budgets rolls at the new level', () => {
  const at = { ...timeline.rounds[0], levelStart: 5, goldStart: 68 };
  const call = { ...step.call!, xp: { have: 4, need: 18 }, options: [
    { label: 'Level to 6', kind: 'level' as const, targetLevel: 6, xpSpend: 16, reasons: ['Pressure'] },
    { label: 'Push to 7', kind: 'level' as const, targetLevel: 7, xpSpend: 48, reasons: ['Trait'] },
    { label: 'Dump 40 gold into experience', kind: 'other' as const, reasons: ['Soon'] },
  ] };
  expect(initialFloor('Roll down to 50 gold', 68)).toEqual({ floor: 50 });
  expect(levelOffer(at, call.xp, 2)).toMatchObject({ level: 7, cost: 48, bank: 20, interestLost: 3 });
  expect(playable(call, at, 1)).toBe(true);
  expect(playable({ ...call, xp: null }, at, 1)).toBe(false);
  expect(playable(call, at, 2)).toBe(false);
  const answer = { choice: 0, floor: 20, reason: 'Pressure', frontline: 'Tank', frontCost: 4 as const };
  expect(rollState(at, call, answer)).toMatchObject({ levelStart: 6, goldStart: 52 });
  expect(targetOdds(at, answer, call)).toMatchObject({ level: 6, rolls: 14, reserve: 4 });
});

it('carries fight-to-end income into a hold comparison', () => {
  const rounds = [{ ...timeline.rounds[0], goldEnd: 39 }];
  expect(project(rounds, 0, 49, 80, 31)[0].gold).toBe(57);
  expect(project(rounds, 0, 31, 80, 31)[0].gold).toBe(39);
});

it.each([['untouched', undefined], ['confirmed', 'Briar'], ['none', 'None']])('keeps %s orb guesses distinct from player input', async (mode, expected) => {
  const current: Step = { ...step, call: { ...step.call!, drops: ['Briar'] } };
  vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
    if (init?.method === 'POST') current.answer = JSON.parse(String(init.body)).answer;
    return Response.json({ guide: { version: 'one', app: 'codex', steps: [current] } });
  });
  render(<GuidedReview timeline={timeline} id="game" busy={false} onExit={() => {}} />);
  await screen.findByText('Hold for 9');
  if (mode === 'confirmed') press('Confirm');
  if (mode === 'none') press('No drops');
  press('Hold for 9');
  press('Greed 9');
  press('Lock in & reveal');
  await screen.findByText('Your reasoning');
  expect(current.answer?.loot).toBe(expected);
});

it('restores a stopped follow-up as editable text and allows continuing', async () => {
  const current: Step = { ...step, answer: { choice: 0, reason: 'Economy' }, assessment: { judgment: 'Check level', tradeoff: 'Income' },
    lens: { second: 25, observed: 'Held', alternative: 'Roll', focus: 'Bank' },
    discussion: [{ question: 'What about Briar?' }] };
  vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
    if (init?.method === 'POST') current.discussion = [];
    return Response.json({ guide: { version: 'one', app: 'codex', steps: [current] }, doing: current.discussion.length ? 'Checking' : undefined });
  });
  render(<GuidedReview timeline={timeline} id="game" busy={false} onExit={() => {}} />);
  await screen.findByText('Stop');
  press('Stop');
  await screen.findByDisplayValue('What about Briar?');
  expect(screen.getByText('See game trace')).toBeTruthy();
});

it('takes an augment reward and explicitly budgets a custom roll after leveling', async () => {
  const current: Step = { ...step, call: { ...step.call!, question: 'Three new bench units. What now?', xp: { have: 4, need: 18 } } };
  vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
    if (init?.method === 'POST') current.answer = JSON.parse(String(init.body)).answer;
    return Response.json({ guide: { version: 'one', app: 'codex', steps: [current] } });
  });
  render(<GuidedReview timeline={{ ...timeline, level: [[10, 5]], gold: [[10, 68]] }} id="game" busy={false} onExit={() => {}} />);
  await screen.findByText(/Which units did you get/);
  press('Augment');
  type('Confirm or correct the loot', 'Briar');
  expect(screen.getByText(/Check level 7/)).toBeTruthy();
  press('No drops');
  expect(screen.queryByText(/Check level 7/)).toBeNull();
  press('Augment');
  type('Confirm or correct the loot', 'Briar');
  press('My own play');
  type('My own play', 'Level 7 for Jinx then roll to 10');
  type(/driving your decision/, 'Early access');
  type(/Level when you roll/, '7');
  type('Gold to keep', '10');
  expect(screen.getByText(/20g after XP/)).toBeTruthy();
  press('Lock in & reveal');
  await screen.findByText('Your reasoning');
  expect(current.answer).toMatchObject({ lootSource: 'Augment', loot: 'Briar', plannedLevel: 7, floor: 10 });
  const custom = { ...current.answer!, frontline: 'Tank', frontCost: 4 as const };
  const at = { ...timeline.rounds[0], levelStart: 5, goldStart: 68 };
  expect(targetOdds(at, custom, current.call)).toMatchObject({ level: 7, rolls: 3 });
  expect(targetOdds(at, { ...custom, plannedLevel: undefined }, current.call)).toBeUndefined();
});

it('shows the whole newest reply, returns to an unfinished decision and expands without native fullscreen', async () => {
  const reply = 'First check the carry and count the frontline pairs. ' + 'Keep enough to buy the unit. '.repeat(5) + 'Stop here.';
  const finished: Step = { ...step, index: 1, second: 61, answer: { choice: 0, reason: 'Pairs' }, assessment: { judgment: 'Fine', tradeoff: 'Income' },
    lens: { second: 70, observed: 'Held', alternative: 'Roll', focus: 'Bank' }, discussion: [{ question: 'When?', reply }] };
  vi.stubGlobal('fetch', async () => Response.json({ guide: { version: 'one', app: 'codex', steps: [step, finished] },
    replay: { 1: { newWithoutPurchase: ['Briar'], nextBuy: { stage: '4-3', at: 107, name: 'Jinx' } } } }));
  const game = { ...timeline, rounds: timeline.rounds.map((r, i) => i === 2 ? { ...r, board: { at: 122, hexes: [1] } } : r) };
  render(<GuidedReview timeline={game} id="game" busy={false} onExit={() => {}} />);
  await screen.findByText('Roll now');
  press('4-2');
  expect(screen.getByText(reply)).toBeTruthy();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  press('Next board · 4-3 after Jinx');
  expect(document.querySelector('video')?.currentTime).toBe(122.4);
  press('Back to 4-2');
  expect(document.querySelector('video')?.currentTime).toBeLessThan(100);
  vi.restoreAllMocks();
  press('Finish 4-1');
  expect(screen.getByText('Hold for 9')).toBeTruthy();
  press('Toggle full screen');
  expect(document.querySelector('.guide-expanded')).toBeTruthy();
  press('Toggle full screen');
  expect(document.querySelector('.guide-expanded')).toBeNull();
});

it('recovers after a dropped progress read on reconnect without resubmitting work', async () => {
  let reads = 0;
  const fetch = vi.fn(async (url: string) => {
    if (!url.endsWith('guided')) return Response.json({});
    if (++reads === 1) return Response.json({ doing: 'Reviewing', guide: { version: 'one', app: 'codex', steps: [] } });
    if (reads === 2) throw new TypeError('Offline');
    return Response.json({ guide: { version: 'one', app: 'codex', steps: [step] } });
  });
  vi.stubGlobal('fetch', fetch);
  render(<GuidedReview timeline={timeline} id="game" busy={false} onExit={() => {}} />);
  await screen.findByText('Offline');
  fireEvent(window, new Event('online'));
  await screen.findByText('Hold for 9');
  expect(reads).toBe(3);
});

it('lists slams and greeds with the costliest mistake open, and asks for verdicts only on request', async () => {
  const step1: Step = { ...step, answer: { choice: 0, reason: 'Mine' }, assessment: { judgment: 'Fine', tradeoff: 'None' },
    lens: { observed: 'Rolled', alternative: 'Wait', focus: 'Bench', second: 56 } };
  const ledger = { fights: 3, waited: 2, unspent: { index: 2, gold: 24, at: 120 }, decisions: [
    { kind: 'slam' as const, index: 0, until: 0, at: 30, items: ['Deathblade'], could: ['Infinity Edge'], holders: ['Qiyana'], fights: 1, lost: 10 },
    { kind: 'hold' as const, index: 1, until: 2, at: 80, items: ['Chain Vest', 'Tear Of The Goddess'], could: ["Protector's Vow"], fights: 2, lost: 22 },
  ] };
  const guide: Guide = { version: 'one', app: 'codex', steps: [step1], trace: { story: 'Short.', pivot: 0, strength: 'Tempo', lesson: 'Costs', improve: [], think: [],
    links: [{ index: 0, impact: 'Less gold', alternative: 'Hold' }] } };
  const sent: GuideAction[] = [];
  vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      sent.push(JSON.parse(String(init.body)));
      guide.items = { ledger, summary: 'One item came late.', next: 'When two fit, build.', verdicts: [
        { decision: 0, verdict: 'good', why: 'Kept to the end', instead: null },
        { decision: 1, verdict: 'bad', why: 'Both lay there', instead: { item: "Protector's Vow", holder: 'Gragas', stage: '4-2' } }] };
    }
    return Response.json({ guide, items: guide.items ? undefined : ledger });
  });
  render(<GuidedReview timeline={timeline} id="game" busy={false} onExit={() => {}} />);
  await screen.findByText('Slam or greed?');
  expect(screen.getByRole('button', { name: /4-2 to 4-3.*Held/ }).getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByText("Protector's Vow")).toBeTruthy();
  expect(sent).toEqual([]);
  press('Judge them with AI');
  await screen.findByText('Both lay there');
  expect(sent).toEqual([{ type: 'items' }]);
  expect(screen.getByText(/for Gragas at 4-2/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /4-1.*Good slam/ }));
  expect(screen.getByText(/On Qiyana, 10 health lost/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /24 gold unspent/ }));
  expect(screen.getByText(/still in your bank/)).toBeTruthy();
});

it('goes straight to the trace, and opens a skipped decision with its coaching', async () => {
  const sent: GuideAction[] = [];
  let guide: Guide = { app: 'codex', version: 'one', steps: [structuredClone(step)] };
  vi.stubGlobal('fetch', async (_: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      sent.push(JSON.parse(String(init.body)));
      guide = { ...guide, steps: [{ ...step, assessment: { judgment: 'Good', tradeoff: 'Less gold' }, lens: { observed: 'Bought XP', alternative: 'Roll', focus: 'Slot', second: 56 } }],
        trace: { story: 'A short game.', strength: 'Tempo', pivot: 0, lesson: 'Check costs', links: [{ index: 0, impact: 'Earlier slot', alternative: 'Hold' }] } };
    }
    return Response.json({ guide });
  });
  render(<GuidedReview timeline={timeline} id="game" busy={false} onExit={() => {}} />);
  await screen.findByText('Roll now');
  press('Go straight to the trace');
  await screen.findByText('Where the game turned');
  expect(sent).toEqual([{ type: 'trace' }]);
  expect(screen.queryByText(/undefined/)).toBeNull();
  press('Revisit this decision');
  expect(screen.getByText('Bought XP')).toBeTruthy();
  expect(screen.queryByText('Lock in & reveal')).toBeNull();
  expect(screen.queryByText('Your reasoning')).toBeNull();
});
