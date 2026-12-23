import { blocked, choices, finished, full, playTurn, stage, type Line, type Run } from './journey';

// Coaching checkpoints, not observed hit times. Each one includes that round's paid shops.
const goals: Partial<Record<Line, { first: string; both: string }>> = {
  qiyana: { first: '4-2', both: '4-5' },
  jax: { first: '4-2', both: '4-5' },
  ashe: { first: '4-2', both: '4-5' },
  draven: { first: '4-5', both: '5-1' },
};

export function tempoGoal(s: Run) {
  return goals[s.line];
}

export function tempoHint(s: Run) {
  const goal = tempoGoal(s);
  if (!goal) return;
  if (blocked(s).length) return 'This timing assumes enough copies return. Recheck the lobby before spending.';
  const round = stage(s);
  const one = full(s, 'star') || full(s, 'guard');
  const closest = 9 - Math.max(full(s, 'star') ? 0 : s.copies.star, full(s, 'guard') ? 0 : s.copies.guard);
  const window = round >= goal.both ? 'The lobby is already spiking.' :
    !one && round >= goal.first ? 'Check how hard you’re losing now.' :
    s.gold >= 52 ? 'Gold above 50 earns no extra interest.' : 'Rebuild if you can afford another fight.';
  const cue = closest === 1 ? 'One copy completes an upgrade.' :
    s.line === 'draven' ? 'At level 7, 43% of slots are 3-costs.' : '';
  return `${window} ${cue}`.trim();
}

// Reuse the actual spending rules, level transitions and natural shops. The two authored
// deals never enter the forecast. Ignore damage so this estimates shopping pace conditional
// on surviving, without treating the scripted combat model as evidence about real games.
export function samplePace(start: Run) {
  const goal = tempoGoal(start);
  if (!goal || finished(start)) return;
  const trials = 256;
  const first: string[] = [], both: string[] = [];
  const completions = { star: full(start, 'star') ? trials : 0, guard: full(start, 'guard') ? trials : 0 };
  const hasHit = full(start, 'star') || full(start, 'guard');
  const deadline = stage(start) > goal.both ? stage(start) : goal.both;
  const deeper = choices(start).find(p => p.id === 'deep');
  let slowHits = 0, deepHits = 0;
  for (let i = 0; i < trials; i++) {
    let s = { ...start, deal: i + 2, hp: 1000 };
    let hit = hasHit;
    while (!finished(s) && stage(s) <= deadline) {
      const plans = choices(s);
      const plan = plans.find(p => p.id === 'light') ?? plans.find(p => p.id === 'hold');
      if (!plan) break; // Last decision with no excess gold and no later shop in the window.
      const outcome = playTurn(s, plan);
      if (s.turn === start.turn && deeper && plan.id === 'light') {
        // Free shops arrive after combat and cannot save this fight.
        if (outcome.hits.some(h => h.roll && h.copies === 9)) slowHits++;
        if (playTurn(s, deeper).hits.some(h => h.roll && h.copies === 9)) deepHits++;
      }
      for (const h of outcome.hits) {
        if (h.copies !== 9 || h.round > deadline) continue;
        if (h.unit === 'star' || h.unit === 'guard') completions[h.unit]++;
        (hit ? both : first).push(h.round);
        hit = true;
      }
      s = outcome.after;
    }
  }
  const median = (hits: string[]) => hits.sort()[trials / 2 - 1];
  const now = deeper && start.gold >= 52 ? { slowHits, deepHits, floor: deeper.floor } : undefined;
  return { trials, deadline, first: hasHit ? undefined : median(first), both: median(both), hits: both.length, now, completions };
}
