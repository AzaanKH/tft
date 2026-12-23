/** Standard 19.2 shops. Sources and approximation boundaries in docs/learning.md. */
export const costs = [1, 2, 3, 4, 5] as const;
export type Cost = typeof costs[number];
export const copies = [30, 25, 18, 10, 9];
export const basePool = [420, 325, 252, 130, 72];
const widePool = [450, 450, 288, 220, 171];
export const shopOdds: Record<number, number[]> = {
  4: [55, 30, 15, 0, 0],
  5: [45, 33, 20, 2, 0],
  6: [30, 40, 25, 5, 0],
  7: [16, 30, 43, 10, 1],
  8: [15, 20, 32, 30, 3],
  9: [10, 17, 25, 33, 15],
  10: [5, 10, 20, 40, 25],
};

export interface Situation {
  level: number;
  gold: number;
  hp: number;
  damage: number;
  pairs: Cost[];
  goal: 1 | 2;
  wide: boolean;
  contested: number;
  /** Per-pair rival totals override the older uniform estimate. */
  heldByPair?: number[];
}

type Shop = Omit<Situation, 'hp' | 'damage'>;

export const scenarios: { title: string; situation: Situation; cap: number }[] = [
  { title: '4-1 · Losing fights', cap: 7, situation: {
    level: 7, gold: 48, hp: 43, damage: 11, pairs: [3, 3, 4], goal: 1, wide: false, contested: 0,
  } },
  { title: '3-2 · Stable board', cap: 3, situation: {
    level: 6, gold: 52, hp: 82, damage: 4, pairs: [2, 2, 3], goal: 1, wide: false, contested: 0,
  } },
  { title: '4-2 · One carry pair', cap: 5, situation: {
    level: 7, gold: 54, hp: 58, damage: 8, pairs: [4], goal: 1, wide: false, contested: 0,
  } },
  { title: '4-5 · Two lives left', cap: 9, situation: {
    level: 8, gold: 38, hp: 21, damage: 12, pairs: [3, 4, 4, 4], goal: 2, wide: false, contested: 0,
  } },
];

export interface Target { cost: Cost; id: number; chance: number }

/** Each pair is a different unit, with two copies already owned. */
export function targetsFor(s: Shop): Target[] {
  const removed = s.pairs.map((_, id) => 2 + (s.heldByPair?.[id] ?? s.contested));
  return s.pairs.map((cost, id) => {
    const i = cost - 1;
    const available = Math.max(0, copies[i] - removed[id]);
    const pool = s.pairs.reduce((left, c, j) => c === cost ? left - removed[j] : left, (s.wide ? widePool : basePool)[i]);
    const chance = pool > 0 ? shopOdds[s.level][i] / 100 * available / pool : 0;
    return { cost, id, chance };
  });
}

export const interest = (gold: number) => Math.min(5, Math.floor(gold / 10));
export const rollsAbove = (gold: number, reserve: number, floor: number) =>
  Math.max(0, Math.floor((gold - reserve - floor) / 2));

/** Fixed per-slot probabilities. Exactly one distinct pair i means every slot was i or a miss,
 * excluding the all-miss case. Repeated copies of i never count as two upgrades. */
export function chances(targets: Target[], rolls: number) {
  const slots = 5 * rolls;
  const miss = 1 - targets.reduce((sum, t) => sum + t.chance, 0);
  const none = miss ** slots;
  const one = targets.reduce((sum, t) => sum + ((miss + t.chance) ** slots - none), 0);
  const any = 1 - none;
  const two = targets.filter(t => t.chance > 0).length < 2 ? 0 : Math.max(0, any - one);
  return { any, two };
}

export function planFor(s: Shop, requested: number) {
  const targets = targetsFor(s);
  const live = targets.filter(t => t.chance > 0);
  const reserve = live.map(t => t.cost).sort((a, b) => b - a).slice(0, s.goal).reduce((a, b) => a + b, 0);
  const attainable = live.length >= s.goal;
  const maxRolls = attainable ? rollsAbove(s.gold, reserve, 0) : 0;
  const cap = Math.max(0, Math.min(maxRolls, Math.floor(requested)));
  const { any, two } = chances(targets, cap);
  const success = s.goal === 1 ? any : two;
  // A shop is paid for only if the previous shops did not meet the goal.
  let averageRolls = 0;
  for (let i = 0; i < cap; i++) {
    const p = chances(targets, i);
    averageRolls += 1 - (s.goal === 1 ? p.any : p.two);
  }
  const upgrades = any + (s.goal === 2 ? two : 0);
  const floor = cap ? s.gold - cap * 2 - reserve : s.gold;
  return { targets, reserve, attainable, maxRolls, cap, any, two, success, averageRolls, upgrades, floor };
}

export function goalChance(s: Situation, rolls: number) {
  const p = chances(targetsFor(s), rolls);
  return s.goal === 1 ? p.any : p.two;
}

export function pressure(s: Situation) {
  const losses = s.damage ? Math.ceil(s.hp / s.damage) : Infinity;
  if (!s.damage) return 'No HP lost last fight. Compare saving for XP with paying for a small upgrade now.';
  const risk = losses === 1 ? 'One more loss like that would be lethal.' :
    `${losses} more losses of ${s.damage} HP would be lethal.`;
  if (losses <= 2) return `${risk} A deeper search can be worth lost interest if a hit actually changes the next fight.`;
  if (losses <= 4) return `${risk} A short search for a frontline or carry upgrade can leave gold for a second attempt.`;
  return `${risk} There’s room to take a free shop and save for XP, especially if only one pair matters.`;
}

export interface Trial { rolls: number; hits: { id: number; cost: Cost; roll: number }[] }
export const startTrial: Trial = { rolls: 0, hits: [] };

/** Sample the same categorical distribution as chances(), buying once per target in slot order. */
export function play(s: Situation, plan: ReturnType<typeof planFor>, trial: Trial, count: number, random = Math.random): Trial {
  const hits = [...trial.hits];
  let rolls = trial.rolls;
  const end = Math.min(plan.cap, rolls + count);
  while (rolls < end && hits.length < s.goal) {
    rolls++;
    for (let slot = 0; slot < 5 && hits.length < s.goal; slot++) {
      let draw = random();
      for (const t of plan.targets) {
        draw -= t.chance;
        if (draw >= 0) continue;
        if (!hits.some(h => h.id === t.id)) hits.push({ id: t.id, cost: t.cost, roll: rolls });
        break;
      }
    }
  }
  return { rolls, hits };
}
