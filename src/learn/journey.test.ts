import { board, champion, exampleBoard } from './rosters';
import { assert, describe, expect, it } from 'vitest';
import { choices, finished, levelPrice, lineIds, lines, playTurn, pressure, price, startRun, stage, units, type Plan, type Run } from './journey';
import { compare, laterRolls, lesson, recap, resultText, spot } from './lessons';
import { samplePace, tempoGoal } from './tempo';

function take(s: Run, plan: Plan['id']) {
  const option = choices(s).find(p => p.id === plan);
  if (!option) throw new Error(`Unavailable plan ${plan} at ${stage(s)}`);
  return playTurn(s, option);
}

describe('Kayle', () => {
  it('opens with a Yorick because Kayle is locked until level 7', () => {
    let s = startRun('kayle');
    expect(s).toMatchObject({ level: 6, gold: 52, hp: 83, fragile: false });
    expect(board(s).back[0]).toMatchObject({ name: 'Karthus', items: ['Jeweled Gauntlet', "Guinsoo's Rageblade"] });
    s = take(s, 'hold').after;
    // The guides buy level 7 on 4-1, one round before level 8.
    expect([stage(s), s.level]).toEqual(['3-5', 6]);
    const four = take(s, 'hold');
    expect(four.passive).toEqual(['3-7 loot included Yorick.', '24g bought level 7 on 4-1.']);
    expect(four.after).toMatchObject({ level: 7, copies: { carry: 0, wall: 1 } });
    // Yorick takes the tank items from Renekton, who leaves the board.
    expect(board(four.after).front[0]).toMatchObject({ name: 'Yorick', items: ['Gargoyle Stoneplate', 'Spirit Visage'] });
    expect(board(four.after).front.some(p => p.name === 'Renekton')).toBe(false);
  });

  it('finishes when both upgrades and the ninth slot are in', () => {
    const s: Run = { ...startRun('kayle'), turn: 4, level: 8, xp: 0, gold: 90, copies: { ...startRun('kayle').copies, carry: 3, wall: 3 } };
    expect(finished(s)).toBe(false);
    expect(choices(s).map(p => p.title)).toEqual(['Hold the gold', 'Buy level 9']);
    const nine = take(s, 'level');
    expect(nine.after.level).toBe(9);
    expect(finished(nine.after)).toBe(true);
    expect([...board(nine.after).front, ...board(nine.after).back].map(p => p.name)).toContain('Smeech');
    expect(lesson(nine)).toBe('You bought 9 on 5-1 with 22g left. Smeech joins a board that already has both upgrades.');
    expect(recap([take({ ...s, turn: 3 }, 'hold'), nine])).toContain('Level 9 came on 5-1.');
    expect(choices({ ...s, gold: 40 })[0]).toMatchObject({ title: 'Save for level 9', hint: '28g short of 9. Only buy natural copies.' });
    expect(spot({ ...s, gold: 40 })[1]).toContain('Level 9 is 28g away');
  });

  it('weighs a rolldown at 8 against the level 9 budget on 5-5', () => {
    let s = startRun('kayle');
    for (const plan of ['hold', 'hold', 'level'] as const) s = take(s, plan).after;
    expect([stage(s), s.level]).toEqual(['4-5', 8]);
    const roll = take(s, 'deep');
    const { target, checkpoint, actual, counter } = compare(roll, 'hold')!;
    expect([target, checkpoint]).toEqual([9, '5-5']);
    expect(actual.cash).toBeLessThan(counter.cash);
    expect(laterRolls(compare(roll, 'hold')!)).toContain('level 9');
    // Paid shops at 9 still offer both 4-costs.
    const high = { ...s, level: 9, xp: 0, gold: 60 };
    expect(new Set(take(high, 'deep').hits.map(h => h.unit))).toEqual(new Set(['carry', 'wall']));
  });
});

describe('Vayne', () => {
  it('unlocks both 4-costs at level 7, so nothing arrives before then', () => {
    let s = startRun('vayne');
    expect(s).toMatchObject({ level: 6, gold: 52, hp: 83 });
    const names = (r: Run) => [...board(r).front, ...board(r).back].map(p => p.name);
    expect(names(s)).toEqual(['Gragas', 'Braum', 'Olaf', 'Taric', 'Samira', 'Gnar']);
    s = take(take(s, 'hold').after, 'hold').after;
    expect(s).toMatchObject({ level: 7, copies: { carry: 0, wall: 0 } });
    // Vayne needs five star levels of Rock or Trickshot. Zac needs five different Beach Pop or Juggernaut champions.
    const field = [...board(s).front, ...board(s).back];
    expect(field.filter(p => ['Olaf', 'Gnar', 'Samira'].includes(p.name)).reduce((n, p) => n + p.stars, 0)).toBeGreaterThanOrEqual(5);
    expect(names(s).filter(n => ['Gragas', 'Braum', 'Olaf', 'Taric', 'Graves'].includes(n))).toHaveLength(5);
    const hit = names({ ...s, level: 9, copies: { ...s.copies, carry: 1, wall: 1 } });
    expect(hit).toEqual(expect.arrayContaining(['Vayne', 'Zac', 'Twisted Fate']));
    expect(hit).not.toContain('Samira');
    expect(hit).not.toContain('Gragas');
  });
});

describe('a tank that has left the board', () => {
  it.each(['kayle', 'vayne'] as const)('no longer softens fights on the %s line', line => {
    const s: Run = { ...startRun(line), turn: 3, level: 8 };
    const at = (tank: number, wall: number) => pressure({ ...s, copies: { ...s.copies, tank, wall } });
    expect(at(3, 0)).toBeLessThan(at(2, 0));
    expect(at(3, 1)).toBe(at(2, 1));
  });
});

describe('a run that is over', () => {
  it('is told in the past, with nothing left to buy or roll for', () => {
    const plans: Plan['id'][][] = [['hold', 'level', 'light'], ['deep', 'level', 'hold'], ['light', 'level', 'hold'], ['all', 'deep', 'level', 'hold'], ['level', 'hold']];
    let ended = 0;
    for (const line of lineIds) for (const fragile of [true, false]) for (const deal of [0, 1, 2, 3]) for (const rivals of [undefined, [{ carry: 8, star: 20 }], [{ star: 9, guard: 9 }], [{ star: 5 }]]) for (const wanted of plans) {
      let s: Run = { ...startRun(line, fragile, deal), ...(rivals && { rivals }) };
      const history = [];
      while (!finished(s)) {
        const options = choices(s);
        const next = playTurn(s, wanted.map(id => options.find(p => p.id === id)).find(Boolean) ?? options[0]);
        history.push(next);
        s = next.after;
      }
      ended++;
      expect(`${lesson(history.at(-1)!)} ${recap(history)}`, `${line} ${fragile} ${deal} ${wanted}`)
        .not.toMatch(/keep rolling|can still|you can now|you can start|waiting buys|gold you save now|before the next decision|next chunk|matters more than interest|can you afford|would you spend|your backup|riskier|would hitting|buy you time to/i);
    }
    expect(ended).toBe(lineIds.length * 2 * 4 * 4 * plans.length);
  });
});

describe('roll scenarios', () => {
  it('isolates the purchase price, lost interest and scripted HP saved by 4-2', () => {
    const s = startRun('ahri');
    const hit = take(s, 'light');
    expect(hit).toMatchObject({ rolls: 2, purchases: 2, bankAfterRolls: 42, xpGold: 32, interest: 9 });
    expect(hit.after).toMatchObject({ gold: 29, level: 7, xp: 2, hp: 48 });
    const { actual, counter } = compare(hit)!;
    expect(actual).toMatchObject({ cash: 19, income: 23, end: { hp: 42, gold: 71 } });
    expect(counter).toMatchObject({ cash: 28, income: 26, end: { hp: 22, gold: 80 } });
    expect(take(hit.after, 'hold').after).toEqual(actual.end);
    expect(levelPrice(actual.end)).toBe(52);
    expect(laterRolls(compare(hit)!)).toContain('5 paid rolls instead of 10');
    expect(s.copies.tank).toBe(2);
    const deep = compare(take(s, 'deep'))!;
    expect(deep.actual.cash).toBe(4);
    expect(laterRolls(deep)).toContain('6g more');
    expect(choices(deep.actual.end).map(p => p.id)).toEqual(['hold', 'level']);
  });

  it('changes the coaching with board pressure, independently of a lucky hit', () => {
    const hit = take(startRun('ahri'), 'light');
    const miss = take({ ...startRun('ahri', true, 1), opponent: 'frontline' }, 'light');
    expect(miss).toMatchObject({ hits: [], rolls: 3, purchases: 0 });
    expect(lesson(miss)).toBe(lesson(hit));
    expect(lesson(take(startRun('ahri', false), 'light'))).not.toBe(lesson(hit));
    expect(take(miss.before, 'light')).toEqual(miss);
  });

  it('can buy carry and tank together in paid and natural shops, or focus on one', () => {
    const s = startRun('draven');
    const paid = take(s, 'light');
    expect(paid).toMatchObject({ rolls: 1, purchases: 6, bankAfterRolls: 50, after: { copies: { star: 5, guard: 6 } } });
    expect(paid.hits.map(h => champion(s, h.unit))).toEqual(['Braum', 'Draven']);
    const natural = take(paid.after, 'light');
    expect(natural.hits.filter(h => !h.roll).map(h => h.unit)).toEqual(['star', 'guard']);
    expect(natural.after.copies).toMatchObject({ star: 7, guard: 7 });
    const option = choices(s, 'carry').find(p => p.id === 'light')!;
    const focused = playTurn(s, option);
    expect(focused.after.copies).toMatchObject({ star: 5, guard: 5 });
    expect(focused.purchases).toBe(3);
    expect(compare(focused)!.counter.outcome.plan.focus).toBe('carry');
    const partial = take({ ...s, gold: 55 }, 'light');
    expect(partial.bankAfterRolls).toBe(47);
    expect(partial.hits.length).toBe(2);
    expect(lesson(partial)).toContain('crossed the interest line');
  });

  it('resolves both upgrades in the same shop and never buys duplicate completed targets', () => {
    const s = startRun('ashe');
    s.copies.star = s.copies.guard = 8;
    const both = take(s, 'deep');
    expect(both.rolls).toBe(1);
    expect(resultText(both)).toContain('Annie 3★ · Ashe 3★');
    expect(both.hits).toHaveLength(2);
    expect(finished(both.after)).toBe(true);
    const natural = take({ ...s, deal: 1, gold: 43, turn: 4 }, 'hold');
    expect(resultText(natural)).toContain('Annie 3★ in the 4-2 free shop');
    expect(finished(natural.after)).toBe(false);
    expect(take(natural.after, 'all').hits.every(h => h.unit === 'star')).toBe(true);
  });

  it('keeps shops fixed across opponents and stays at 7 for the second core upgrade', () => {
    const first = take(startRun('draven'), 'light');
    const even = take(first.after, 'light').after;
    const burst = take({ ...even, opponent: 'frontline' }, 'light');
    const tanks = take({ ...even, opponent: 'damage' }, 'light');
    expect(burst.hits).toEqual(tanks.hits);
    expect(burst.after.hp).toBeGreaterThan(tanks.after.hp);
    expect(burst.after.copies).toMatchObject({ star: 8, guard: 9 });
    expect(choices(burst.after).every(p => !p.levelUp && p.cap > 0)).toBe(true);
    const last = take(burst.after, 'light');
    expect(last.after.copies.star).toBe(9);
    expect(lesson(last)).toContain('Both itemized units are 3★');
    expect(recap([first, burst, last])).toContain('Draven 3★ on 4-2');
    const firstCarry = take(startRun('draven', true, 1), 'deep');
    expect(firstCarry.after.copies).toMatchObject({ star: 9, guard: 5 });
    expect(choices(take(firstCarry.after, 'hold').after).every(p => !p.levelUp)).toBe(true);
  });

  it('uses the excess at level six and compares slow rolling against a deeper search', () => {
    const s = startRun('ashe');
    expect(choices(s).map(p => p.id)).toEqual(['light', 'deep', 'all']);
    const slow = take(s, 'light');
    expect(slow.plan.cap).toBe(4);
    expect(slow.bankAfterRolls).toBe(50);
    expect(slow.interest).toBe(5);
    expect(compare(slow)?.counter.outcome.plan.id).toBe('deep');
    const paired = take(slow.after, 'light').after;
    expect(paired).toMatchObject({ gold: 60, hp: 44, copies: { star: 7, guard: 7 } });
    expect(stage(paired)).toBe('3-5');
    expect(samplePace(paired)?.now).toEqual({ slowHits: 29, deepHits: 182, floor: 30 });
    expect(take(paired, 'light').rolls).toBe(5);
    expect(take(paired, 'deep').after.copies.guard).toBe(9);
    expect(take({ ...s, gold: 52 }, 'light').rolls).toBe(1);
    expect(take({ ...s, gold: 51 }, 'hold').rolls).toBe(0);
    expect(choices({ ...s, hp: 1, gold: 40 }).every(p => p.cap > 0)).toBe(true);
  });

  it('estimates pace from current copies without using scripted outcomes or advancing the run', () => {
    for (const line of lineIds.filter(id => lines[id].cost)) {
      const s = startRun(line);
      const result = samplePace(s)!;
      expect(result.deadline).toBe(tempoGoal(s)!.both);
      expect(result.hits).toBeGreaterThan(0);
      expect(result.hits).toBeLessThan(result.trials);
      expect(samplePace({ ...s, deal: 1, hp: 1 })).toEqual(result);
      expect(s).toEqual(startRun(line));
    }
    const near = startRun('ashe');
    near.turn = 7;
    near.copies.star = near.copies.guard = 8;
    expect(samplePace(near)?.deadline).toBe('4-5');
    expect(samplePace(near)?.hits).toBeGreaterThan(0);
    expect(samplePace({ ...near, gold: 50 })?.hits).toBe(0);
  });

  it('preserves a real matching finish and never relabels the wrong patch as evidence', () => {
    const lineup = exampleBoard(undefined, 'ashe');
    const names = [...lineup.front, ...lineup.back].map(p => p.name);
    const example = {
      patch: '19.2', generatedAt: 0, imageBase: '', tiers: [], traits: [], matches: [],
      items: [{ name: 'Crownguard', id: 'a', kind: 'other' }],
      units: names.map(name => ({ name, id: name, cost: 2 })),
      boards: [[0, 2, 8, names.map((_, index) => [index, 3, index === 0 ? [0] : []]), []]],
    } satisfies import('../explorer/data').ExplorerData;
    expect(exampleBoard(example, 'ashe').front[0]).toEqual({ name: 'Annie', stars: 3, items: ['Crownguard'] });
    expect(exampleBoard({ ...example, patch: '19.3' }, 'ashe').count).toBe(0);
    expect(exampleBoard(example, 'kayle').count).toBe(0);
  });

  it('balances the ledger and fields one unit per slot on both scripts and a sampled deal', () => {
    const seen = new Set<string>();
    function check(s: Run) {
      const key = JSON.stringify(s);
      if (seen.has(key)) return;
      seen.add(key);
      const lineup = board(s);
      const field = [...lineup.front, ...lineup.back];
      assert.equal(field.length, s.level);
      assert.equal(new Set(field.map(p => p.name)).size, field.length);
      const options = choices(s);
      assert.equal(options.length === 0, finished(s));
      if (lines[s.line].cost) {
        assert(options.every(p => !p.levelUp));
        if (s.gold >= 52) assert(options.every(p => p.cap > 0));
      }
      for (const p of options) {
        const t = playTurn(s, p);
        const income = t.ticks.reduce((n, tick) => n + tick.interest + tick.loot, 0)
          + 5 * (t.ticks.length - Number(!t.after.hp));
        assert.equal(t.after.gold, s.gold + income - 2 * t.rolls - t.purchases - t.xpGold);
        assert(t.bankAfterRolls >= 0 && t.rolls <= p.cap && t.after.hp >= 0);
        const lastShop = t.hits.filter(h => h.roll === t.rolls && h.roll > 0);
        const lastBuys = lastShop.reduce((sum, h) => sum + price(s, h.unit), 0);
        assert(t.bankAfterRolls + lastBuys >= p.floor);
        assert(t.hits.every(h => h.copies <= units[h.unit].goal));
        assert.equal(t.after.turn, s.turn + 1);
        check(t.after);
      }
    }
    for (const line of lineIds) for (const pressure of [true, false]) for (const deal of [0, 1, 2])
      check(startRun(line, pressure, deal));
    expect(seen.size).toBeGreaterThan(1000);
  });
});
