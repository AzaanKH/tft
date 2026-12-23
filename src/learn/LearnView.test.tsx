// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boardsOf } from '../explorer/engine';
import { fixture } from './fixture';
import { LearnView } from './LearnView';
import { spots } from './itemLessons';
import { comps } from './rosters';

const data = fixture();
const boards = boardsOf(data);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
/** Feedback sits in a popover, which jsdom cannot open. */
const clickHidden = (name: string) => fireEvent.click(screen.getByRole('button', { name, hidden: true }));
const writeText = vi.fn(async (_text: string) => {});

beforeEach(() => {
  localStorage.clear();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Learn', () => {
  it('keeps rival counts with each decision and can replay without their holdings', async () => {
    render(<LearnView boards={[]}/>);
    click('Ashe');
    click('Scout the lobby');
    click('Try a rival');
    click('Rival 2');
    click('Add 2 star Ashe');
    expect(screen.getByText('8 held by 2 rivals')).toBeTruthy();
    expect(screen.getByText('3 held by 1 rival')).toBeTruthy();
    click('Can I slow roll?');
    expect(screen.getByText('Uncontested')).toBeTruthy();
    click('Slow roll');
    await act(async () => click('Copy for coach'));
    expect(writeText.mock.calls[0][0]).toContain('Rival 1 · Ashe ×5, Annie ×3 / Rival 2 · Ashe ×3');
    click('Continue to 3-3');
    click('Scout the lobby');
    click('Rival 1 out');
    expect(screen.queryByText('8 held by 2 rivals')).toBeNull();
    click('Replay 3-2');
    click('Scout the lobby');
    expect(screen.getByLabelText('Rival 1 Ashe copies')).toHaveProperty('value', '5');
    click('Clear all rivals');
    expect(screen.getByText(/Sampled shops · Illustrative/)).toBeTruthy();
    click('Restore script');
    expect(screen.getByText(/Scripted shops · Illustrative/)).toBeTruthy();
  });

  it('keeps holds with their own pair when other pairs are removed', () => {
    render(<LearnView boards={[]}/>);
    click('Open odds lab');
    fireEvent.change(screen.getByLabelText('Rival copies for pair 3'), { target: { value: '5' } });
    click('Remove 3-cost pair');
    expect(screen.getByLabelText('Rival copies for pair 2')).toHaveProperty('value', '5');
    click('Reset scenario');
    expect(screen.getByLabelText('Rival copies for pair 2')).toHaveProperty('value', '0');
  });

  it('keeps a hidden component fixed on replay and shows the other branch without grading the player', async () => {
    const sample = fixture();
    sample.patch = '19.2';
    const names = new Set([...Object.values(comps).flatMap(c => c.duo), ...Object.values(spots).flat().map(s => s.now)]);
    sample.units = [...names].map((name, i) => ({ name, cost: 2, id: `u${i}` }));
    const duo = comps.ashe.duo.map(name => sample.units.findIndex(u => u.name === name));
    sample.boards = [[0, 1, 8, [[duo[0], 3, [0, 1, 2]], [duo[1], 3, []]], []]];
    render(<LearnView data={sample} boards={boardsOf(sample)}/>);
    click('Item bench');
    click('Already covered');
    expect(screen.getByText(/Taric’s Evenshroud/)).toBeTruthy();
    expect(screen.queryByText(/Next drop/)).toBeNull();
    click(/Slam Last Whisper/);
    const first = screen.getByText(/Next drop/).textContent;
    expect(screen.getByText(/Can Ashe skip Infinity Edge/)).toBeTruthy();
    click('Build quiz');
    click('Slam or greed');
    click('Replay same drop');
    click(/Greed Infinity Edge/);
    expect(screen.getByText(/Next drop/).textContent).toEqual(first);
    click('Try the other drop');
    expect(screen.getByText(/Next drop/).textContent).not.toEqual(first);
    click('Hold all three');
    expect(screen.getByText(/You kept every recipe open/)).toBeTruthy();
    click(/Last Whisper.*Leaves/);
    await act(async () => click('Copy for coach'));
    expect(writeText.mock.calls[0][0]).toContain('waiting branch I built Last Whisper');
    click('Next spot');
    expect(screen.getByText(/Annie is hitting both tanks/)).toBeTruthy();
    click('Shred');
    expect(screen.getByText(/Shred helps the magic damage/)).toBeTruthy();
    expect(screen.queryByText(/correct/)).toBeNull();
  });

  it('starts with a decision and lets you replay the same shops or change the deal', async () => {
    render(<LearnView boards={[]}/>);
    expect(screen.getByText('Three pairs. Roll or save?')).toBeTruthy();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByText(/Illaoi 2★/)).toBeNull();
    click(/Illaoi · 1★/);
    expect(screen.getByText(/Illaoi · 1★ · Sterak/)).toBeTruthy();
    click('Example lineup');
    expect(screen.getByText('Garen')).toBeTruthy();
    click('Your board');
    click('Try up to 3 rolls');
    expect(screen.getByText('Illaoi 2★ on roll 2')).toBeTruthy();
    expect(screen.getByText('9g less')).toBeTruthy();
    // The timeline carries the health at each decision.
    expect(screen.getByRole('button', { name: 'Replay 3-2' }).textContent).toBe('543-2');
    expect(screen.getByRole('button', { name: '4-2' }).textContent).toBe('4-2');
    await act(async () => click('Copy for coach'));
    expect(writeText.mock.calls[0][0]).toMatch(/scripted[\s\S]*Try up to 3 rolls[\s\S]*Alternative/);
    click('Continue to 3-5');
    click('Open odds lab');
    click('Back to scenarios');
    expect(screen.getByText('Stage 3-5')).toBeTruthy();
    click('Replay 3-2');
    click('Try up to 3 rolls');
    expect(screen.getByText('Illaoi 2★ on roll 2')).toBeTruthy();
    click('Switch shops');
    click('Try up to 3 rolls');
    expect(screen.getByText('No hit in 3 rolls')).toBeTruthy();
    click('Draven');
    click('Draven only');
    click('Slow roll');
    expect(screen.getByText('Draven 5/9')).toBeTruthy();
    click('Try another play');
    click('Both');
    click('Slow roll');
    expect(screen.getByText('Braum 6/9 · Draven 5/9')).toBeTruthy();
    click('Continue to 3-6');
    click('Slow roll');
    click('Continue to 4-1');
    fireEvent.change(screen.getByLabelText('Opponent this round'), { target: { value: 'damage' } });
    click('Slow roll');
    expect(screen.getByRole('heading', { name: 'Braum 3★ on roll 5' })).toBeTruthy();
    click('Try another play');
    expect(screen.getByLabelText('Opponent this round')).toHaveProperty('value', 'damage');
    click('Slow roll');
    click('Continue to 4-2');
    expect(screen.queryByRole('button', { name: 'Level to 8' })).toBeNull();
    click('Slow roll');
    expect(screen.getByText(/Draven 3★ on 4-2/)).toBeTruthy();
    expect(screen.getByText('1 of 4 tried this session')).toBeTruthy();
  }, 20_000);

  it('ends the timeline at the fight that eliminated you', () => {
    render(<LearnView boards={[]}/>);
    fireEvent.change(screen.getByLabelText('Lobby pressure'), { target: { value: 'weak' } });
    const save = () => fireEvent.click(document.querySelector('.run-plans button')!);
    save(); click('Continue to 3-5'); save(); click('Continue to 4-2'); save();
    expect(screen.getByRole('heading', { name: 'Eliminated on 4-3' })).toBeTruthy();
    expect(screen.getByText('Out 4-3')).toBeTruthy();
    // 4-5 was never reached, so it has no health.
    expect(screen.getByRole('button', { name: '4-5' }).textContent).toBe('4-5');
  });

  it('compares roll depth with both 2-cost targets and explains the shop sample', () => {
    render(<LearnView boards={[]}/>);
    click('Ashe');
    expect(screen.getByText(/First 3★ ~4-2/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Hold the gold' })).toBeNull();
    click('Can I slow roll?');
    expect(screen.getByText(/of 256 finished both by 4-5/)).toBeTruthy();
    click('Slow roll');
    expect(screen.getByText(/Instead · Dig to 30g/)).toBeTruthy();
    click('Kayle');
    expect(screen.getByText('All plans buy level 7 on 4-1')).toBeTruthy();
    click('Save for XP');
    expect(screen.getByText('4-2 · budget after XP to 8')).toBeTruthy();
    click('Continue to 3-5');
    click('Save for XP');
    click('Continue to 4-2');
    click('Buy 8 and hold');
    expect(screen.getByText('5-5 · budget after XP to 9')).toBeTruthy();
    click('Continue to 4-5');
    click('Commit');
    expect(screen.getByText(/On 5-5, you/)).toBeTruthy();
  });

  it('moves between a guide and its practice run without losing the run', () => {
    render(<LearnView boards={[]}/>);
    // Ahri has no guide yet.
    expect(screen.queryByRole('button', { name: /Read the/ })).toBeNull();
    click('Kayle');
    click('Save for XP');
    click('Read the Kayle guide');
    expect(screen.getByRole('heading', { name: 'Kayle and Yorick' })).toBeTruthy();
    expect(screen.getByLabelText('Level 8 on 4-2')).toBeTruthy();
    // Reading is not an exercise, so there is nothing to rate.
    expect(screen.queryByRole('button', { name: 'Feedback' })).toBeNull();
    expect(screen.getByText('0 of 4 tried this session')).toBeTruthy();
    click('Practice this line');
    expect(screen.getByRole('button', { name: 'Continue to 3-5' })).toBeTruthy();
    click('Line guides');
    click('Jax');
    expect(screen.queryByRole('button', { name: 'Practice this line' })).toBeNull();
    click('Qiyana');
    click('Practice this line');
    expect(screen.getByRole('heading', { name: /Qiyana and Gragas/ })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Qiyana and Evelynn' })).toBeNull();
  });

  it('keeps progress through switches, grades once, and separates feedback from coach evidence', async () => {
    render(<LearnView data={data} boards={boards}/>);
    click('Board duel');
    clickHidden('Keep it');
    fireEvent.change(screen.getByLabelText('Notes on Board duel'), { target: { value: 'Personal note' } });
    click(/Pick board A/);
    expect(screen.getByRole('button', { name: /Pick board B/ })).toHaveProperty('disabled', true);
    await act(async () => click('Copy for coach'));
    expect(writeText.mock.calls[0][0]).toContain('boardId');
    expect(writeText.mock.calls[0][0]).not.toContain('Personal note');
    click(/Find the third/);
    clickHidden('Maybe');
    const options = document.querySelector('.practice-choices')!;
    fireEvent.click(options.querySelector('button')!);
    expect(screen.getByText(/appeared with this pair/)).toBeTruthy();
    click(/Board duel/);
    expect(screen.getByRole('button', { name: /Pick board B/ })).toHaveProperty('disabled', true);
    expect(screen.getByText('2 of 4 tried this session')).toBeTruthy();
    click('Next round');
    expect(screen.getByRole('button', { name: /Pick board B/ })).toHaveProperty('disabled', false);
    await act(async () => clickHidden('Copy all feedback'));
    expect(writeText.mock.calls[1][0]).toMatch(/Keep it Personal note[\s\S]*Maybe/);
    cleanup();
    render(<LearnView data={data} boards={boards}/>);
    click('Board duel');
    expect(screen.getByLabelText('Notes on Board duel')).toHaveProperty('value', 'Personal note');
  });

  it('requires three distinct picks and shows the observed count after checking', () => {
    render(<LearnView data={data} boards={boards}/>);
    click(/Item bench/);
    click('Item 2');
    click('Item 1');
    expect(screen.getByRole('button', { name: 'Check build' })).toHaveProperty('disabled', true);
    click('Item 0');
    expect(screen.getByRole('button', { name: 'Item 3' })).toHaveProperty('disabled', true);
    click('Check build');
    expect(screen.getByText(/200 of 320 boards/)).toBeTruthy();
    click('Next round');
    expect(screen.getByText('0 of 3 slots filled')).toBeTruthy();
  });

  it('keeps the odds lab available offline and carries its trial into coach context', async () => {
    render(<LearnView boards={[]}/>);
    expect(screen.queryByRole('button', { name: 'Level check' })).toBeNull();
    click('Open odds lab');
    expect(screen.getByText(/chance of one upgrade within 7 rolls/)).toBeTruthy();
    click('2 upgrades');
    expect(screen.getByText(/at least 27g/)).toBeTruthy();
    click('Remove 4-cost pair');
    expect(screen.getByText(/at least 28g/)).toBeTruthy();
    click('Run to stop');
    expect(screen.getByRole('button', { name: 'Roll once' })).toHaveProperty('disabled', true);
    writeText.mockRejectedValueOnce(new Error('clipboard unavailable'));
    await act(async () => click('Copy for coach'));
    expect(screen.getByLabelText(/Copy manually/)).toHaveProperty('value', expect.stringContaining('One simulation only'));
    click('Reset');
    expect(screen.getByRole('button', { name: 'Roll once' })).toHaveProperty('disabled', false);
    click(/Hold 48g/);
    click('Save gold');
    expect(screen.getByText(/You held 48g/)).toBeTruthy();
  });

  it('explains timing, caps unaffordable plans and resets the scenario', () => {
    render(<LearnView boards={[]}/>);
    click('Open odds lab');
    fireEvent.change(screen.getByLabelText('HP'), { target: { value: '4' } });
    expect(screen.getByText(/One more loss/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Gold'), { target: { value: '2' } });
    expect(screen.getByText(/enough gold for a refresh/)).toBeTruthy();
    click('Reset scenario');
    expect(screen.getByRole('slider')).toHaveProperty('value', '7');
    fireEvent.change(screen.getByLabelText('Practice scenario'), { target: { value: '2' } });
    click('Remove 4-cost pair');
    expect(screen.getByText(/enough reachable pairs/)).toBeTruthy();
  });
});
