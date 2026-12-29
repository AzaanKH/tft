import { basePool, copies as bag, interest, shopOdds } from './rolling';
import { champion, fieldedCarry, fieldsTank } from './rosters';

interface LineConfig {
  label: string; style: string; stages: string[];
  /** Cost of both reroll targets, or 0 for a line that levels to 8. */
  cost: number;
  window: string; goal: string;
  /** The round a leveling line buys level 7. */
  seven?: string;
  /** The 4-cost in the 3-7 loot. Missing when both are still locked at level 6. */
  gift?: 'carry' | 'wall';
  /** Who takes the ninth slot in lines that push to 9 on 5-5. */
  nine?: string;
}
const fastEight = ['3-2', '3-5', '4-2', '4-5', '5-1', '5-3', '5-5', '6-1'];
const twoCost = ['3-2', '3-3', '3-5', '3-6', '4-1', '4-2', '4-3', '4-5', '4-6'];
const configs = {
  ahri: { label: 'Ahri', style: 'Level 8', stages: ['3-2', '3-5', '4-2', '4-5', '5-2'], cost: 0, seven: '3-5', gift: 'carry',
    window: '4-2 to 4-5', goal: 'At 8, look for Ahri and Garen at 2★. Weigh a second upgrade against rebuilding.' },
  kayle: { label: 'Kayle', style: 'Level 8', stages: fastEight, cost: 0, seven: '4-1', gift: 'wall', nine: 'Smeech',
    window: '8 on 4-2, 9 around 5-5', goal: 'Roll at 8 for Kayle and Yorick at 2★, then save for a ninth slot. Olaf, Karthus, Bard and Locke unlock Kayle at level 7.' },
  vayne: { label: 'Vayne', style: 'Level 8', stages: fastEight, cost: 0, seven: '4-1', nine: 'Twisted Fate',
    window: '8 on 4-2, 9 around 5-5', goal: 'Roll at 8 for Vayne and Zac at 2★, then save for a ninth slot. Olaf, Gnar and Samira unlock Vayne at level 7. Graves joins the Juggernauts there to unlock Zac.' },
  qiyana: { label: 'Qiyana', style: '2-cost reroll', stages: twoCost, cost: 2,
    window: '4-1 to 4-5', goal: 'Roll at 6 for Qiyana and Gragas. Once both are 3★, level 7 improves your odds of finding Evelynn.' },
  jax: { label: 'Jax', style: '2-cost reroll', stages: twoCost, cost: 2,
    window: '4-1 to 4-5', goal: 'Roll at 6 for Jax and Nasus. Once both are 3★, finish Seraphine and level for six Bodyguards.' },
  ashe: { label: 'Ashe', style: '2-cost reroll', stages: twoCost, cost: 2,
    window: '4-1 to 4-5', goal: 'Roll at 6 for Ashe and Annie. Look for the first 3★ by the 4-2 level 8 spike and try to finish both by 4-5.' },
  draven: { label: 'Draven', style: '3-cost reroll', stages: ['3-5', '3-6', '4-1', '4-2', '4-3', '4-5', '4-6', '5-1', '5-2'], cost: 3,
    window: '4-5 to 5-1', goal: 'Stay at 7 for Draven and Braum. Aim for a first 3★ around 4-5 and both by 5-1. Level 8 cuts 3-cost odds from 43% to 32%.' },
} satisfies Record<string, LineConfig>;
export type Line = keyof typeof configs;
export const lines: Record<Line, LineConfig> = configs;
export const lineIds = Object.keys(lines) as Line[];
export const xpNeeded = [0, 0, 2, 6, 10, 20, 36, 60, 68, 68];
export const units = {
  tank: { cost: 2, goal: 3 }, holder: { cost: 2, goal: 3 }, support: { cost: 3, goal: 3 },
  carry: { cost: 4, goal: 3 }, wall: { cost: 4, goal: 3 },
  star: { cost: 0, goal: 9 }, guard: { cost: 0, goal: 9 },
};
export type Unit = keyof typeof units;
export type Focus = 'both' | 'carry' | 'tank';
export type Matchup = 'frontline' | 'damage';
export type Rival = Partial<Record<Unit, number>>;
export interface Run {
  line: Line;
  fragile: boolean;
  deal: number;
  turn: number;
  hp: number;
  gold: number;
  level: number;
  xp: number;
  copies: Record<Unit, number>;
  /** Hypothetical board + bench totals by seat. An edited, empty lobby still uses sampled shops. */
  rivals?: Rival[];
  opponent?: Matchup;
}
/** The guides that push to 9 start from a win streak. The other lines start under pressure. */
export function startRun(line: Line, fragile = !lines[line].nine, deal = 0): Run {
  const cost = lines[line].cost;
  return {
    line, fragile, deal, turn: 0, level: cost === 3 ? 7 : 6,
    xp: 2,
    hp: (fragile ? 54 : 83) - (cost === 3 ? 9 : 0),
    gold: cost ? 58 : lines[line].nine ? 52 : 48,
    copies: { tank: cost ? 0 : 2, holder: cost ? 0 : 2, support: cost ? 0 : 2, carry: 0, wall: 0,
      star: cost ? (deal % 2 ? 6 : 4) : 0, guard: cost ? (deal % 2 ? 3 : 5) : 0 },
  };
}
export const stage = (s: Run) => lines[s.line].stages[s.turn];
export const full = (s: Run, u: Unit) => s.copies[u] >= units[u].goal;
export const finished = (s: Run) => !s.hp || s.turn === lines[s.line].stages.length - 1 ||
  (lines[s.line].cost ? full(s, 'star') && full(s, 'guard') :
    !!lines[s.line].nine && s.level >= 9 && full(s, 'carry') && full(s, 'wall'));
export const levelPrice = (s: Run) => Math.ceil((xpNeeded[s.level] - s.xp) / 4) * 4;
export function budget(s: Run, level: number) {
  let xp = -s.xp;
  for (let i = s.level; i < level; i++) xp += xpNeeded[i];
  return s.gold - (s.level >= level ? 0 : Math.ceil(xp / 4) * 4);
}
export function targets(s: Run, level = s.level): Unit[] {
  if (lines[s.line].cost) return ['star', 'guard'];
  if (level >= 8) return ['carry', 'wall'];
  return ['tank', 'holder', 'support'];
}
export function watch(s: Run) {
  return targets(s, s.turn < 2 ? s.level : 8);
}
export function price(s: Run, u: Unit) { return units[u].cost || lines[s.line].cost; }
export const usesSample = (s: Run) => s.deal > 1 || s.rivals !== undefined;

export function poolFor(s: Run, u: Unit) {
  const size = bag[price(s, u) - 1];
  const owned = s.copies[u];
  let held = 0, players = 0;
  for (const seat of s.rivals ?? []) {
    if (seat[u]) { held += seat[u]; players++; }
  }
  const remaining = Math.max(0, size - owned - held);
  const need = units[u].goal - owned;
  return { size, owned, held, players, remaining, need, short: Math.max(0, need - remaining) };
}

export function setHolding(s: Run, seat: number, u: Unit, count: number): Run {
  if (!Number.isInteger(seat) || seat < 0 || seat >= 7 || !Number.isFinite(count)) return s;
  const rivals = [...s.rivals ?? []];
  while (rivals.length <= seat) rivals.push({});
  const current = rivals[seat][u] ?? 0;
  const next = Math.max(0, Math.min(Math.trunc(count), current + poolFor(s, u).remaining));
  rivals[seat] = { ...rivals[seat], [u]: next };
  return { ...s, rivals };
}

export function blocked(s: Run, ids = watch(s)) {
  return ids.filter(id => poolFor(s, id).short > 0);
}

const canBuy = (s: Run, id: Unit) => !full(s, id) && (!s.rivals || !poolFor(s, id).short);
export const targetText = (s: Run, u: Unit) => `${champion(s, u)} ${s.copies[u]}/${units[u].goal}`;
export function matchup(s: Run): Matchup {
  if (s.opponent) return s.opponent;
  const turn = !lines[s.line].cost && s.turn < 2 ? 0 : s.turn;
  return (turn + s.deal) % 2 ? 'damage' : 'frontline';
}

export type Plan = {
  id: 'hold' | 'level' | 'light' | 'deep' | 'all';
  title: string;
  hint: string;
  floor: number;
  cap: number;
  levelUp: boolean;
  stopAt: number;
  focus: Focus;
};
function shoppingList(s: Run, level: number, focus: Focus) {
  const ids = targets(s, level);
  return (ids.length === 2 && focus !== 'both' ? [ids[focus === 'carry' ? 0 : 1]] : ids)
    .filter(u => canBuy(s, u));
}
// In reroll comps the floor limits refreshes. A copy already in the shop is worth
// buying even when its purchase crosses the floor. Always leave room to buy a hit.
function rollLimit(cash: number, floor: number, unitPrice: number, reroll: boolean) {
  const reserve = reroll ? Math.max(floor, unitPrice) : floor + unitPrice;
  return Math.floor((cash - reserve) / 2);
}

export function choices(s: Run, focus: Focus = 'both') {
  if (finished(s)) return [];
  const cost = lines[s.line].cost;
  const early = !cost && s.turn < 2;
  const toEight = !cost && !early && s.level === 7;
  const bank = toEight ? budget(s, 8) : s.gold;
  const list: Plan[] = [];
  function save(title: string, hint: string, levelUp = false) {
    list.push({ id: levelUp ? 'level' : 'hold', title, hint, floor: 0, cap: 0, levelUp, stopAt: 0, focus });
  }
  function roll(id: Plan['id'], title: string, hint: string, floor: number, cap = Infinity, stopAt = 1, levelUp = false) {
    const level = s.level + Number(levelUp);
    const open = shoppingList(s, level, focus);
    if (!open.length) return;
    const cash = s.gold - (levelUp ? levelPrice(s) : 0);
    const max = rollLimit(cash, floor, Math.max(...open.map(u => price(s, u))), !!cost);
    if (max < 1) return;
    list.push({ id, title, hint, floor, cap: Math.min(cap, max), levelUp, stopAt, focus });
  }
  if (cost) {
    const floor = s.gold >= 40 ? 30 : 10;
    const open = shoppingList(s, s.level, focus);
    if (!open.length) {
      save('Wait for copies', 'Recheck after the fight. Change your target if another upgrade is available.');
      return list;
    }
    const both = open.length === 2;
    roll('light', 'Slow roll', 'Spend the excess above 50g. Buy hits even if they dip below.', 50, Infinity, 2);
    roll('deep', `Dig to ${floor}g`, both ? 'Pause at the first 3★ or the refresh limit.' : 'Stop on the missing 3★ or at the limit.', floor);
    roll('all', 'Go all in', both ? 'Keep rolling for both 3★ upgrades.' : `Spend down for ${champion(s, open[0])} 3★.`, 0, Infinity, 2);
    const anotherDecision = s.turn + 2 < lines[s.line].stages.length;
    if (!list.length || (anotherDecision && s.gold < 52 && pressure(s) < s.hp)) {
      const income = 5 + interest(s.gold);
      save(s.gold < 50 ? 'Rebuild economy' : 'Wait one income',
        `No full refresh above 50g. Gain ${income}g before natural buys and loot if you survive.`);
    }
  } else if (early) {
    save('Save for XP', 'Take the next fights as you are.');
    roll('light', 'Try up to 3 rolls', 'Stop on the first upgrade.', 0, 3);
    const floor = s.turn === 0 ? 30 : 15;
    if (s.gold - floor >= 11) roll('deep', `Dig to ${floor}g`, 'Look for up to two upgrades.', floor, Infinity, 2);
  } else {
    const ninth = lines[s.line].nine;
    const pushing = !!ninth && s.level === 8;
    const nine = budget(s, 9);
    if (toEight) save('Delay level 8', 'Build a bigger shop budget.');
    else if (pushing && nine < 0) save('Save for level 9', `${-nine}g short of 9. Only buy natural copies.`);
    else save('Hold the gold', 'Only buy natural copies.');
    if (pushing && nine >= 0) save('Buy level 9', `${nine}g after XP. ${ninth} takes the ninth slot.`, true);
    if (toEight && bank >= 0) save('Buy 8 and hold', `${bank}g after XP. No paid rolls.`, true);
    const floor = bank >= 32 ? 20 : bank >= 18 ? 10 : 0;
    if (floor || bank >= 12)
      roll('light', toEight ? 'Go 8 and find one' : 'Find one', `Stop on one 2★${floor ? ` or at ${floor}g` : ' or after 3 rolls'}.`,
        floor, floor ? Infinity : 3, 1, toEight);
    roll('deep', toEight ? 'Go 8 and commit' : 'Commit', 'Roll for the remaining 2★ upgrades.', 0, Infinity, 2, toEight);
  }
  return list;
}

// Editing the lobby switches even the authored deals to samples. Keep the random draws
// independent of the counts so a rewind can isolate the effect of changing the pool.
function sampled(s: Run, round: string, roll: number) {
  const ids = targets(s);
  const pools = ids.map(id => ({ id, tier: price(s, id) - 1, ...poolFor(s, id) }));
  const weights = pools.map(({ tier, remaining }) => {
    const removed = pools.reduce((k, u) => k + (u.tier === tier ? u.owned + u.held : 0), 0);
    return shopOdds[s.level][tier] / 100 * remaining / (basePool[tier] - removed);
  });
  let seed = (s.deal * 100003 + s.level * 5003 + Number(round.replace('-', '')) * 97 + roll) >>> 0;
  const shop: Unit[] = [];
  for (let slot = 0; slot < 5; slot++) {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n);
    let p = ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    for (let i = 0; i < ids.length; i++) {
      p -= weights[i];
      if (p < 0) {
        if (pools[i].remaining > 0) { shop.push(ids[i]); pools[i].remaining--; }
        break;
      }
    }
  }
  return shop;
}

type Tape = Partial<Record<number, Unit[]>>;
function paidOffers(s: Run): Tape {
  const alt = s.deal === 1;
  if (lines[s.line].cost) {
    const first: Unit = (s.turn + s.deal) % 2 ? 'star' : 'guard';
    const second = first === 'star' ? 'guard' : 'star';
    // Deal 1 reaches 7/9 on both by 3-5, then tests whether to dig through a dry spell.
    if (s.line === 'ashe') {
      if (s.turn === 0) return alt
        ? { 5: ['star'], 8: ['guard'], 13: ['star'], 18: ['star', 'guard'] }
        : { 1: ['guard', 'star'], 7: ['guard'], 10: ['star'], 15: ['guard'], 20: ['star'] };
      if (!alt && stage(s) === '3-3') return { 2: ['star', 'guard'], 7: ['star'], 10: ['guard'], 16: ['star'] };
      if (stage(s) < '4-1') return {
        [!alt || s.turn === 3 ? 6 : 3]: [first], 8: [second], 12: [first], 15: [second], 19: [first, second],
      };
      if (stage(s) === '4-1') return { 3: ['guard'], 7: ['star'], 13: ['star'], 17: ['guard'], 21: ['guard'] };
      return { 2: [second], 6: [first], 11: [second], 14: [first], 19: [first, second] };
    }
    if (s.turn === 0) return alt ? { 3: ['star'], 5: ['guard'], 8: ['star', 'guard'], 12: ['star'], 16: ['guard'] } :
      { 1: ['guard', 'star'], 5: ['guard'], 7: ['star'], 11: ['guard'], 16: ['star'], 21: ['guard'] };
    if (s.turn % 3 === 1) return { 3: [first], 7: [second], 10: [first, second], 14: [first], 18: [second] };
    if (s.turn % 3 === 2) return { 2: [first], 5: [first, second], 8: [second], 14: [first], 17: [second] };
    return { 1: [first], 4: [second], 6: [second], 10: [first], 13: [second], 17: [first] };
  }
  if (s.level >= 8) return (s.turn % 2 === 0) !== alt ?
    { 1: ['wall'], 3: ['carry'], 5: ['carry'], 8: ['wall'], 11: ['wall'] } :
    { 3: ['wall'], 6: ['wall'], 8: ['carry'], 10: ['wall'], 14: ['carry'] };
  if (s.turn === 0) return alt ? { 5: ['support'], 7: ['holder'], 9: ['tank'] } : { 2: ['tank'], 5: ['support'], 8: ['holder'] };
  return alt ? { 1: ['tank'], 4: ['holder'], 9: ['support'] } : { 3: ['holder'], 5: ['tank'], 7: ['support'] };
}

function natural(s: Run, round: string): Unit[] {
  if (usesSample(s)) return sampled(s, round, 0);
  const alt = s.deal === 1;
  if (lines[s.line].cost) {
    if (s.line === 'ashe') {
      if (!alt && round === '3-3') return ['star'];
      if (alt && (round === '4-2' || round === '3-6')) return ['guard'];
      return [];
    }
    const tape: Record<string, Unit[]> = alt ?
      { '3-3': ['guard'], '3-6': ['star'], '4-2': ['guard', 'star'], '4-5': ['guard'], '5-1': ['star'] } :
      { '3-3': ['star'], '3-5': ['guard'], '4-1': ['star', 'guard'], '4-3': ['star'], '4-6': ['guard'], '5-1': ['star'] };
    return tape[round] ?? [];
  }
  if (s.level >= 8) return round === '4-5' ? [alt ? 'carry' : 'wall'] : round === '5-1' && alt ? ['wall'] : [];
  return alt && round === '3-6' ? ['tank'] : [];
}

function gainXP(s: Run, xp: number) {
  s.xp += xp;
  while (s.xp >= xpNeeded[s.level]) {
    s.xp -= xpNeeded[s.level];
    s.level++;
  }
}

export function pressure(s: Run) {
  const round = stage(s);
  const front = matchup(s) === 'frontline';
  if (lines[s.line].cost) {
    const base = (s.fragile ? 5 : 1) + Math.floor(s.turn / 2) + (round.startsWith('3') ? 0 : 2);
    return Math.max(0, base - (full(s, 'star') ? front ? 3 : 7 : 0) -
      (full(s, 'guard') ? front ? 7 : 3 : 0));
  }
  const carry = fieldedCarry(s);
  const spike = round.startsWith('5') ? 6 : round.startsWith('4') ? 4 : 0;
  const mid = Number(full(s, 'tank') && fieldsTank(s)) * (front ? 4 : 2) +
    Number(full(s, 'holder') && carry === 'holder') * (front ? 2 : 4) + Number(full(s, 'support'));
  const late = Number(full(s, 'carry') && carry === 'carry') * (front ? 4 : 6) + Number(full(s, 'wall')) * (front ? 6 : 4);
  return Math.max(0, (s.fragile ? 7 : 2) + spike + s.turn - Math.min(3, s.level - 6) * 2 -
    (s.turn < 2 ? mid : Math.ceil(mid / 2)) - late);
}

export interface Tick { round: string; interest: number; loot: number; damage: number; gold: number }
export interface Outcome {
  before: Run;
  plan: Plan;
  after: Run;
  hits: { roll: number; round: string; unit: Unit; copies: number }[];
  rolls: number;
  purchases: number;
  xpGold: number;
  bankAfterRolls: number;
  ticks: Tick[];
  passive: string[];
  interest: number;
  playedLevel: number;
}
export function playTurn(before: Run, plan: Plan): Outcome {
  const s = { ...before, copies: { ...before.copies } };
  const hits: Outcome['hits'] = [];
  const ticks: Tick[] = [];
  const passive: string[] = [];
  let rolls = 0, purchases = 0, xpGold = 0;
  function level() {
    const amount = levelPrice(s);
    xpGold += amount;
    s.gold -= amount;
    gainXP(s, amount);
  }
  if (plan.levelUp) level();
  const cost = lines[s.line].cost;
  const playedLevel = s.level;
  const shop = usesSample(s) ? undefined : paidOffers(s);
  const open = () => shoppingList(s, s.level, plan.focus);
  let completed = 0;
  function buy(ids: Unit[], round: string, roll: number) {
    // A single refresh can complete both units. Apply the stop condition after the whole shop.
    for (const unit of ids) {
      const unitPrice = price(s, unit);
      if (!open().includes(unit)) continue;
      if (s.gold < unitPrice + (roll && !cost ? plan.floor : 0)) continue;
      s.gold -= unitPrice;
      purchases += unitPrice;
      s.copies[unit]++;
      hits.push({ roll, round, unit, copies: s.copies[unit] });
      if (!canBuy(s, unit)) completed++;
    }
  }
  while (rolls < plan.cap && completed < plan.stopAt && open().length) {
    if (rollLimit(s.gold, plan.floor, Math.max(...open().map(u => price(s, u))), !!cost) < 1) break;
    s.gold -= 2;
    rolls++;
    buy(shop ? shop[rolls] ?? [] : sampled(s, stage(s), rolls), stage(s), rolls);
  }
  const bankAfterRolls = s.gold;
  const next = lines[s.line].stages[s.turn + 1];
  let [major, minor] = stage(s).split('-').map(Number);
  while (`${major}-${minor}` !== next && s.hp > 0) {
    const round = `${major}-${minor}`;
    if (minor !== 4) {
      const loss = minor === 7 ? 0 : Math.min(s.hp, pressure(s));
      const bonus = interest(s.gold);
      const loot = minor === 7 ? 8 : 0;
      s.hp -= loss;
      if (s.hp) {
        s.gold += 5 + bonus + loot;
        gainXP(s, 2);
        const { gift } = lines[s.line];
        if (gift && round === '3-7' && poolFor(s, gift).remaining > 0) {
          s.copies[gift]++;
          passive.push(`3-7 loot included ${champion(s, gift)}.`);
        }
      }
      ticks.push({ round, interest: s.hp ? bonus : 0, loot: s.hp ? loot : 0, damage: loss, gold: s.gold });
    }
    if (++minor > 7) { minor = 1; major++; }
    if (s.hp && minor !== 4) {
      const entering = `${major}-${minor}`;
      buy(natural(s, entering), entering, 0);
      if (entering === lines[s.line].seven && s.level === 6 && s.gold >= levelPrice(s)) {
        level();
        passive.push(`${xpGold}g bought level 7 on ${entering}.`);
      }
    }
  }
  s.turn++;
  delete s.opponent;
  return { before, plan, after: s, hits, rolls, purchases, xpGold, bankAfterRolls, ticks, passive, playedLevel,
    interest: ticks.reduce((sum, tick) => sum + tick.interest, 0) };
}
