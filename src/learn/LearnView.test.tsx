// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetPlace } from '../place';
import { boardsOf } from '../explorer/engine';
import { fixture } from './fixture';
import { HexBoard } from './HexBoard';
import { LearnView } from './LearnView';
import { spots } from './itemLessons';
import { comps } from './rosters';
import type { LinkedMatch } from '../capture/api';
import type { StrengthModel } from './strength';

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
  resetPlace();
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
beforeEach(() => { vi.stubGlobal('EventSource', class { close() {} }); });

describe('Learn', () => {
  it('waits while a game is played, except for the guides, and keeps what was open', async () => {
    let push = (_: boolean) => {};
    vi.stubGlobal('EventSource', class {
      onmessage?: (event: { data: string }) => void;
      constructor() { push = gameRunning => act(() => this.onmessage?.({ data: JSON.stringify({ state: { gameRunning }, recordings: [] }) })); }
      close() {}
    });
    render(<LearnView data={data} boards={boards}/>);
    click('Ashe');
    click('Scout the lobby');
    push(true);
    for (const name of ['Roll budget', 'Positioning', 'Openers', 'Who wins?', 'Item bench']) {
      click(name);
      expect(screen.getByRole('heading', { name: 'Practice waits for your game' })).toBeTruthy();
      expect(screen.getAllByRole('heading')).toHaveLength(1);
    }
    click('Open the team planner');
    expect(screen.queryByText('Practice waits for your game')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Swiftstriker Kayle' })).toBeTruthy();
    click('Item bench');
    click('Read the line guides');
    expect(screen.queryByText('Practice waits for your game')).toBeNull();
    expect(screen.getAllByRole('heading').length).toBeGreaterThan(1);
    click('Roll budget');
    expect(screen.queryByRole('button', { name: 'Try a rival' })).toBeNull();
    push(false);
    expect(screen.getByRole('button', { name: 'Try a rival' })).toBeTruthy();
  });

  it('goes from emblems to a comp in the planner, also during a game', async () => {
    let push = (_: boolean) => {}, drop = () => {};
    vi.stubGlobal('EventSource', class {
      onmessage?: (event: { data: string }) => void;
      onerror?: () => void;
      constructor() {
        push = gameRunning => act(() => this.onmessage?.({ data: JSON.stringify({ state: { gameRunning }, recordings: [] }) }));
        drop = () => act(() => this.onerror?.());
      }
      close() {}
    });
    const rock = { ...data, traits: [{ id: 'rock', name: 'Rock' }], units: ['Archer', 'Tank', 'Filler'].map((name, i) => ({ id: name, name, cost: i + 1 })),
      items: [{ id: 'd', name: 'Deathblade', kind: 'other' }, { id: 'r', name: 'Rock Emblem', kind: 'emblem' }],
      boards: Array.from({ length: 30 }, (_, i): typeof data.boards[number] => [0, i % 8 + 1, 8, [[0, 2, [0, 0, 0]], [1, 2, [1]], [2, 1, []]], [[0, 2, 1]]]) };
    // Two of each trait are needed. The team has one Jazz champion, and no Pop.
    const extra = { ...rock, traits: ['Rock', 'Jazz', 'Pop'].map(name => ({ id: name, name })), items: [...rock.items, { id: 'j', name: 'Jazz Emblem', kind: 'emblem' }, { id: 'p', name: 'Pop Emblem', kind: 'emblem' }],
      units: [...rock.units, { id: 'Popper', name: 'Popper', cost: 1 }], boards: Array.from({ length: 7 }, () => rock.boards).flat() };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ traits: [{ name: 'Rock', units: ['Tank'], steps: [2] }, { name: 'Jazz', units: ['Filler'], steps: [2] }, { name: 'Pop', units: ['Popper'], steps: [2] }] }) })));
    const { unmount } = render(<LearnView data={extra} boards={boardsOf(extra)}/>);
    click('Emblems');
    fireEvent.click(await screen.findByRole('button', { name: 'By comp' }));
    expect([...screen.getByRole('list', { name: 'Emblems Archer’s comp has room for' }).children].map(li => li.textContent)).toEqual(['Jazz', 'Rock']);
    for (const name of ['Rock', 'Jazz', 'Pop']) click(`Add ${name} Emblem`);
    expect(screen.getByRole('heading', { name: 'Comps with the most room for all three' })).toBeTruthy();
    expect(screen.getByText('2 Jazz')).toBeTruthy();
    expect(screen.getByText('2 Pop with one more champion').nextSibling?.textContent).toBe('Popper');
    unmount();
    resetPlace();

    render(<LearnView data={rock} boards={boardsOf(rock)}/>);
    click('Emblems');
    expect(screen.getByRole('heading', { name: 'Who plays each emblem' })).toBeTruthy();
    push(true);
    click('Add Rock Emblem');
    expect(screen.getByRole('heading', { name: 'Comps that use a Rock Emblem' })).toBeTruthy();
    expect(screen.getByText('on Tank')).toBeTruthy();
    // The practice pages still wait, also when the capture service is lost during the game.
    click('Roll budget');
    expect(screen.getByRole('heading', { name: 'Practice waits for your game' })).toBeTruthy();
    drop();
    expect(screen.getByRole('heading', { name: 'Practice waits for your game' })).toBeTruthy();
    click('Emblems');
    click('Open in team planner');
    expect(await screen.findByRole('heading', { name: 'Archer comp' })).toBeTruthy();
  });

  it('plans a comp of your own from ranked boards, and opens one champion in Explorer', async () => {
    const wide = { ...data, matches: Array.from({ length: 80 }, (): [number, number] => [0, 0]) };
    wide.boards = [...data.boards, ...data.boards.map(([m, ...rest]) => [m + 40, ...rest] as typeof data.boards[number])];
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ patch: 'test', version: '1', augments: [
      { id: 'DA_Gift', name: 'A gift', text: 'Gain an Item 1.', gifts: [{ what: 'item', name: 'Item 1', count: 1 }] },
      { id: 'DA_Gold', name: 'Just gold', text: 'Gain gold.', gifts: [] }] }) })));
    const { unmount } = render(<LearnView data={wide} boards={boardsOf(wide)}/>);
    click('Team planner');
    click('Your own');
    expect(screen.getByRole('heading', { name: 'Build your comp' })).toBeTruthy();
    const add = (name: string) => {
      const box = screen.getByRole('combobox', { name: 'Add a champion' });
      fireEvent.change(box, { target: { value: name } });
      fireEvent.keyDown(box, { key: 'Enter' });
    };
    add('anchor');
    add('partner');
    await screen.findByRole('heading', { name: 'Anchor comp' });
    expect(screen.getByText('Counted from 640 ranked boards with Anchor and all 2 of these champions.')).toBeTruthy();
    expect([...screen.getByRole('list', { name: 'Usual items on Anchor' }).children].map(li => li.getAttribute('aria-label'))).toEqual(['Item 0', 'Item 1', 'Item 2']);
    expect(await screen.findByText('A gift')).toBeTruthy();
    expect(screen.queryByText('Just gold')).toBeNull();
    click(/^Add Third/);
    expect(await screen.findByText(/all 3 of these champions/)).toBeTruthy();
    click(/: Partner$/);
    click('Take Partner off');
    expect(await screen.findByText(/all 2 of these champions/)).toBeTruthy();
    click('All items in Explorer');
    expect(history.state).toMatchObject({ page: { section: 'explorer' }, explore: { tab: 'items', A: [{ kind: 'unit', id: 0 }] } });
    // The comp is still there the next time.
    unmount();
    resetPlace();
    render(<LearnView data={wide} boards={boardsOf(wide)}/>);
    click('Team planner');
    expect(screen.getByRole('heading', { name: 'Anchor comp' })).toBeTruthy();
  });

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

  it('teaches one fix at a time and works without ranked games', () => {
    render(<LearnView boards={[]}/>);
    click('Positioning');
    expect(screen.getByRole('heading', { name: /Thresh wants/ })).toBeTruthy();
    click('Check my fix');
    expect(screen.getByText('Vayne is the furthest unit from Thresh.')).toBeTruthy();
    click(/^Back row, hex 7: Vayne/);
    click(/^Back row, hex 1: Gnar/);
    // They trade places, and the old verdict goes away.
    expect(screen.getByRole('button', { name: /^Back row, hex 7: Gnar/ })).toBeTruthy();
    expect(screen.queryByText('Vayne is the furthest unit from Thresh.')).toBeNull();
    click('Check my fix');
    expect(screen.getByText('That works')).toBeTruthy();
    click('Next board');
    click('Check my fix');
    click('Show me an answer');
    expect(screen.getByRole('region', { name: 'One way to do it' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Solved' })).toBeNull();
    expect(screen.getByText('One way to do it')).toBeTruthy();
    // Seeing an answer is not solving it.
    expect(screen.getByRole('button', { name: /^Board 1.*solved$/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Board 2.*solved$/ })).toBeNull();
  });

  it('checks a placed board against the reasons and shows the guide’s own', () => {
    render(<LearnView boards={[]}/>);
    click('Positioning');
    click('Place your board');
    click('Draven and Kai’Sa');
    expect(screen.getByRole('button', { name: 'Check my board' })).toHaveProperty('disabled', true);
    const tray = screen.getByRole('list', { name: 'Units to place' });
    const names = [...tray.querySelectorAll('button')].map(b => b.textContent);
    fireEvent.click(tray.querySelector('button')!);
    // The next unit is handed over after each hex. Draven goes to the front, which is wrong.
    names.forEach((_, i) => click(new RegExp(`^${['Front row', 'Back row'][i < 4 ? 0 : 1]}, hex ${i % 7 + 1}: empty`)));
    click('Check my board');
    expect(screen.getByText(/of 5 in place/)).toBeTruthy();
    expect(screen.getAllByLabelText('Not yet').length).toBeGreaterThan(0);
    click('Guide’s board');
    expect(screen.getByRole('button', { name: /^Back row, hex 6: Draven/ })).toHaveProperty('disabled', true);
  });

  it('reads the other board out from your side, with the right portrait', () => {
    const units = [{ id: 'DA_Akali_TrueDamage19', name: 'Akali', cost: 1, img: 'true.png' }, { id: 'DA_AkaliKDA19', name: 'Akali', cost: 5, img: 'kda.png' }];
    render(<HexBoard data={{ ...data, units }} you={[]} them={[{ name: 'Akali', hex: 0 }]}/>);
    // Their left end stands across from your right end.
    const theirs = screen.getByRole('img', { name: 'Their front row, hex 7: Akali' });
    expect(theirs.querySelector('.hex-art')!.className).toContain('5');
  });

  it('leads from what you opened with to a final board, its guide and its practice run', () => {
    render(<LearnView boards={[]}/>);
    click('Openers');
    for (const name of ['Gnar', 'Olaf', 'Recurve Bow, 0', 'Needlessly Large Rod, 0']) click(name);
    expect(screen.getByRole('button', { name: /Two Trickshots/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/You have Olaf and Gnar\. You can build Guinsoo's Rageblade for Gnar/)).toBeTruthy();
    click('Juggernaut Vayne');
    expect(screen.getByText(/Taric, Olaf and Gnar stay to the end/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Items that move on' }).parentElement!.textContent).toContain('Gnar, then Vayne');
    click('Open its guide');
    expect(screen.getByRole('heading', { level: 1, name: /Vayne/ })).toBeTruthy();
    // Coming back keeps the hand.
    click('Openers');
    expect(screen.getByRole('button', { name: 'Recurve Bow, 1' })).toBeTruthy();
    click('Practice this line');
    expect(screen.getByRole('button', { name: 'Roll budget' }).getAttribute('aria-pressed')).toBe('true');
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

  it('compares two late boards and shows how far each change moves the chance', async () => {
    const sample = fixture();
    sample.units = ['Kayle', 'Ahri', 'Mel', 'Bard', 'Olaf', 'Swain', 'Galio', 'Leona'].map(name => ({ id: name, name, cost: 4 }));
    sample.items = [{ id: 'cap', name: "Rabadon's Deathcap", kind: 'other' }];
    // Ranked boards field everyone but Leona, and 1st place always has the 2★ Kayle.
    sample.boards = sample.boards.map(([m, place, level]) => [m, place, level, [0, 1, 2, 3, 4, 5, 6].map(u => [u, u || place > 1 ? 1 : 2, u ? [] : [0]]), []]);
    const model: StrengthModel = {
      patch: 'test', games: 40, boards: 160, traits: [], scale: 1, typical: [0, 0, 0, 0], close: .7,
      weights: { 'u:Kayle': .2, '+u:Kayle:1': 1.2, '+i:Rabadon\'s Deathcap': .5 },
      checks: [{ from: .5, said: .55, was: .56, pairs: 10 }, { from: .7, said: .75, was: .76, pairs: 10 }],
    };
    const load = vi.fn(async (_url: string) => ({ ok: true, json: async () => model }));
    vi.stubGlobal('fetch', load);
    render(<LearnView data={sample} boards={boardsOf(sample)}/>);
    await act(async () => click('Who wins?'));
    expect(load).toHaveBeenCalledWith('./data/strength-test.json');
    // The guides' boards are mostly units this patch doesn't have.
    expect(screen.getByText(/Not enough units yet/)).toBeTruthy();

    click('Load a ranked game');
    const verdict = screen.getByRole('region', { name: 'Verdict' });
    expect(verdict.textContent).toMatch(/77%[AB] finishes higher.*right 76%/);
    expect(verdict.textContent).toMatch(/A finished (1st and B finished 2nd|2nd and B finished 1st)/);
    const winner = verdict.dataset.lead!;
    const loser = winner === 'A' ? 'B' : 'A';
    const kayles = () => screen.getAllByRole('button', { name: /^Kayle, / });

    fireEvent.click(kayles()[loser === 'A' ? 0 : 1]);
    click('2 star');
    expect(verdict.textContent).toMatch(/Dead even.*no difference/);
    expect(verdict.textContent).toContain(`helped ${loser} by 27 points`);
    expect(verdict.textContent).not.toContain('In that game');
    click('Take off Rabadon\'s Deathcap');
    expect(verdict.textContent).toContain(`${winner} finishes higher`);
    click('Rabadon\'s Deathcap');
    expect(verdict.textContent).toContain('Dead even');
    expect(screen.getByRole('button', { name: '3 star' })).toHaveProperty('disabled', true);

    click('Remove');
    expect(verdict.textContent).toContain(`Add 1 more to ${loser}`);
    click(`Add a unit to ${loser}`);
    expect(screen.getByRole('group', { name: 'Champions' }).textContent).toContain('Kayle');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'leo' } });
    fireEvent.click(screen.getByRole('group', { name: 'Champions' }).querySelector('button')!);
    expect(verdict.textContent).toMatch(new RegExp(`${winner} finishes higher`));
    click('Done');
    expect(screen.getByRole('heading', { name: 'Who finishes higher?' })).toBeTruthy();
    expect(screen.getByText('Kayle 2★ with one item')).toBeTruthy();
    click('Undo');
    expect(verdict.textContent).toContain(`Add 1 more to ${loser}`);
  });

  it('loads your own game, says what would have helped, and tries augments on it', async () => {
    const sample = fixture();
    const names = ['Kayle', 'Ahri', 'Mel', 'Bard', 'Olaf', 'Swain', 'Galio', 'Leona'];
    sample.units = names.map(name => ({ id: name, name, cost: 4 }));
    sample.items = [{ id: 'bt', name: 'Bloodthirster', kind: 'other' }, { id: 'rock', name: 'Rock Emblem', kind: 'emblem' }];
    sample.boards = sample.boards.map(([m, place, level]) => [m, place, level, [0, 1, 2, 3, 4, 5, 6, 7].map(u => [u, 2, u ? [] : [0, 1]]), []]);
    const model: StrengthModel = {
      patch: 'test', games: 40, boards: 160, traits: [], scale: 1, typical: [0, 0, 0, 0], close: .7,
      weights: { '+u:Kayle:1': 1, '+i:Bloodthirster': .5, '+i:Rock Emblem': .8, 'u:Leona': .4 },
      checks: [{ from: .5, said: .55, was: .56, pairs: 10 }],
      lower: { both: [{ from: .5, said: .7, was: .61, pairs: 10 }], one: [{ from: .5, said: .7, was: .62, pairs: 10 }] },
    };
    const augments = { patch: 'test', version: '1', augments: [
      { id: 'crown', name: 'Rock Crown', text: 'Gain a Rock Emblem.', gifts: [{ what: 'item', name: 'Rock Emblem', count: 1 }] },
      { id: 'forge', name: 'Forge', text: 'Gain a random Emblem.', gifts: [{ what: 'emblem', count: 1 }] },
      { id: 'glass', name: 'Glass Cannon', text: 'Allies in the back row gain 16% Damage Amp.', gifts: [] },
    ] };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => url.includes('augments') ? augments : model })));
    let push = (_: object) => {};
    vi.stubGlobal('EventSource', class {
      onmessage?: (event: { data: string }) => void;
      constructor() { push = snapshot => act(() => this.onmessage?.({ data: JSON.stringify({ state: {}, ...snapshot }) })); }
      close() {}
    });
    const team = (stars: number) => names.slice(0, 7).map(id => ({ id, star: id === 'Kayle' ? stars : 1, items: [] }));
    const game: LinkedMatch = { matchId: 'x', queueId: 1100, ranked: true, start: 0, end: 1, placement: 3, level: 8, lastRound: 30, traits: [], units: team(1),
      lobby: [{ placement: 1, level: 9, units: team(2) }, { placement: 2, level: 8, units: team(2) }, { placement: 4, level: 8, units: team(1).slice(0, 2) }] };
    const compare = { recording: 'g' };
    const page = (active: boolean) => <LearnView data={sample} boards={boardsOf(sample)} compare={compare} active={active}/>;
    const view = render(page(true));
    await act(async () => {});
    const meta = { id: 'g', file: 'g.mp4', startedAt: 0, encoder: 'libx264', monitor: 0, trigger: 'auto', status: 'linked', match: game };
    push({ recordings: [meta, { ...meta, id: 'old', match: { ...game, placement: 6, lobby: undefined } }, { ...meta, id: 'low', match: { ...game, placement: 6, lobby: [{ placement: 5, level: 8, units: team(2) }] } }] });

    // It faces the board that finished one place higher.
    const verdict = screen.getByRole('region', { name: 'Verdict' });
    expect(verdict.textContent).toContain('You finished 3rd. B finished 2nd.');
    const [a, b] = ['A', 'B'].map(side => screen.getByLabelText(`Start board ${side} from`) as HTMLSelectElement);
    expect([a.value, b.value]).toEqual(['seat:3', 'seat:2']);
    expect(b.textContent).toContain('4th place, 2 units left');
    expect(screen.getByRole('region', { name: 'What would have helped A most' }).textContent).toMatch(/Best upgradeKayle 2★/);
    click('Try Kayle 2★');
    expect(verdict.textContent).toContain('Your last change helped A by');
    click('Undo');
    expect(verdict.textContent).toContain('You finished 3rd');
    fireEvent.change(b, { target: { value: 'seat:1' } });
    expect(b.value).toBe('seat:1');
    fireEvent.change(b, { target: { value: 'seat:3' } });
    expect(verdict.textContent).toContain('Dead even');
    fireEvent.change(b, { target: { value: 'seat:1' } });

    await act(async () => click('Try augments'));
    click('Rock Crown');
    const panel = screen.getByRole('region', { name: 'Try augments' });
    expect(panel.textContent).toMatch(/Rock Crown\+\d+.*Counts Rock Emblem\. Best spot: Rock Emblem on /);
    expect(screen.queryByRole('button', { name: 'Glass Cannon' })).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'glass' } });
    click('Glass Cannon');
    expect(panel.textContent).toContain('It can’t judge this one.');
    // A random gift that can only turn out one way is still a gain, not nothing.
    click('Remove Glass Cannon');
    click('Forge');
    expect(panel.textContent).toMatch(/Forge\+\d+.*Whatever you get, A is at about \d+%\./);
    const emblems = () => screen.getByRole('region', { name: 'Board A' }).querySelectorAll('[aria-label*="Rock Emblem"]').length;
    click('Put it on A');
    expect(emblems()).toBe(1);
    // It gives its emblem once, until that is undone.
    expect(panel.textContent).toContain('This one is on A now.');
    expect(screen.queryByRole('button', { name: 'Put it on A' })).toBeNull();
    click('Undo');
    expect(emblems()).toBe(0);
    expect(screen.getByRole('button', { name: 'Put it on A' })).toBeTruthy();

    // Film room may be hiding how this game went, so nothing of it stays in the page. What was set up does.
    view.rerender(page(false));
    expect(view.container.textContent).not.toMatch(/3rd place|You finished|Rock Crown/);
    await act(async () => view.rerender(page(true)));
    expect(screen.getByRole('region', { name: 'Try augments' }).textContent).toContain('Rock Crown');
    click('Done');
    expect(screen.getByRole('heading', { name: 'Who finishes higher?' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Try augments' }));
    fireEvent.click(screen.getByRole('region', { name: 'Board A' }).querySelector('[data-spot="0-6"]')!);
    // A search under way is still there after a look at another page, and gone with the unit it was for.
    click('Swap');
    fireEvent.change(screen.getByLabelText('Find a champion'), { target: { value: 'leo' } });
    await act(async () => view.rerender(page(false)));
    await act(async () => view.rerender(page(true)));
    expect((screen.getByLabelText('Find a champion') as HTMLInputElement).value).toBe('leo');
    click('Done');
    fireEvent.click(screen.getByRole('region', { name: 'Board A' }).querySelector('[data-spot="0-6"]')!);
    expect((screen.getByLabelText('Find an item') as HTMLInputElement).value).toBe('');
    click('Remove');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add a unit to A' }));

    // A game whose other boards were never saved must not borrow the last one's opponent.
    const load = (id: string) => fireEvent.change(screen.getByLabelText('Load one of your games'), { target: { value: id } });
    const call = () => screen.getByRole('region', { name: 'Verdict' }).textContent;
    load('old');
    expect(call()).toMatch(/Not enough units yet.*The other boards of this game aren’t saved/);
    expect((screen.getByLabelText('Start board B from') as HTMLSelectElement).value).toBe('empty');
    load('low');
    expect(call()).toContain('For two boards that finished 5th or lower, it was right 61% of the time');
  });

  it('says when a chance is as high as it can show, not that a change was small', async () => {
    const sample = fixture();
    const names = ['Kayle', 'Ahri', 'Mel', 'Bard', 'Olaf', 'Swain', 'Galio', 'Leona'];
    sample.units = names.map(name => ({ id: name, name, cost: 4 }));
    // The two best boards are the same. The others show that every unit can be 2★.
    sample.boards = sample.boards.map(([m, place, level]) => [m, place, level, names.slice(0, 7).map((_, u) => [u, place > 2 ? 2 : 1, []]), []]);
    const model: StrengthModel = {
      patch: 'test', games: 40, boards: 160, traits: [], scale: 1, typical: [0, 0, 0, 0], close: .5,
      weights: { '+u:Kayle:1': 9, '+u:Ahri:1': 2 }, checks: [{ from: .5, said: .55, was: .56, pairs: 10 }],
    };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => model })));
    render(<LearnView data={sample} boards={boardsOf(sample)}/>);
    await act(async () => click('Who wins?'));
    click('Load a ranked game');
    const verdict = screen.getByRole('region', { name: 'Verdict' });
    const star = (name: string) => { fireEvent.click(screen.getAllByRole('button', { name: new RegExp(`^${name}, `) })[0]); click('2 star'); };
    star('Kayle');
    expect(verdict.textContent).toContain('helped A by 49 points');
    star('Ahri');
    expect(verdict.textContent).toContain('Your last change kept it at 99%, the most this shows.');
    star('Mel');
    expect(verdict.textContent).not.toContain('less than a point');
  });

  it('says what to run when the calculator has nothing to read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    render(<LearnView data={data} boards={boards}/>);
    await act(async () => click('Who wins?'));
    expect(screen.getByText('npm run kb -- strength')).toBeTruthy();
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
    expect(screen.getByText('1 of 5 tried this session')).toBeTruthy();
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
    expect(screen.getByText('0 of 5 tried this session')).toBeTruthy();
    click('Practice this line');
    expect(screen.getByRole('button', { name: 'Continue to 3-5' })).toBeTruthy();
    click('Line guides');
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
    expect(screen.getByText('2 of 5 tried this session')).toBeTruthy();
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
