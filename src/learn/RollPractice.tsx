import { useState } from 'react';
import { Check, Coins, Dices, Heart, Minus, Plus, RefreshCw, RotateCcw, Shield, Sparkles, Swords } from 'lucide-react';
import { CopyButton } from '../CopyButton';
import {
  chances, copies, costs, goalChance, interest, planFor, play, pressure, rollsAbove, scenarios, shopOdds, startTrial,
  type Cost, type Situation, type Trial,
} from './rolling';
import './rolling.css';

function percent(p: number) {
  if (p > 0 && p < 0.005) return '<1%';
  if (p >= 0.995) return '>99%';
  return `${Math.round(p * 100)}%`;
}
const rolls = (n: number) => `${n} roll${n === 1 ? '' : 's'}`;
const goalText = (s: Situation) => s.goal === 1 ? 'one upgrade' : 'two different upgrades';

function timing(s: Situation, plan: ReturnType<typeof planFor>) {
  if (!plan.attainable) return 'There aren’t enough reachable pairs for that goal. Change the level, add another useful pair or lower the target.';
  if (!plan.maxRolls) return 'There isn’t enough gold for a refresh plus the reserved purchases. Try a smaller goal or a bigger bank.';
  if (!plan.cap) return `Holding keeps +${interest(s.gold)} interest. One free shop at this level has a ${percent(chances(plan.targets, 1).any)} chance to show a pair upgrade if the pool stays the same.`;
  const extra = Math.min(5, plan.maxRolls - plan.cap);
  const gain = goalChance(s, plan.cap + extra) - plan.success;
  const margin = extra
    ? `Spending up to ${extra * 2}g more on rolls adds ${gain < 0.01 ? 'less than 1 point' : `${(100 * gain).toFixed(1)} percentage points`} to this plan’s chance.`
    : 'This is the last affordable refresh with purchase gold protected.';
  const median = Array.from({ length: plan.maxRolls }, (_, i) => i + 1).find(n => goalChance(s, n) >= 0.5);
  const threshold = median ? `The first limit with at least even odds of ${goalText(s)} is ${rolls(median)} (${percent(goalChance(s, median))}).`
    : `Even ${rolls(plan.maxRolls)} leaves less than a 50% chance of ${goalText(s)}.`;
  return `${threshold} ${margin}`;
}

function example(s: Situation, cap: number) {
  const n = cap || 1;
  if (s.level === 10) return '';
  const current = goalChance(s, n);
  const higher = goalChance({ ...s, level: s.level + 1 }, n);
  if (percent(current) === percent(higher)) return `At ${rolls(n)}, level ${s.level + 1} offers about the same odds. The extra board slot and XP cost matter more here.`;
  return `With ${rolls(n)} at level ${s.level + 1}, the chance of ${goalText(s)} would be ${percent(higher)} instead of ${percent(current)}. Weigh that against the XP cost and extra board slot.`;
}

function keyPair(s: Situation, plan: ReturnType<typeof planFor>) {
  if (s.pairs.length < 2 || !plan.cap) return '';
  const priority = plan.targets.reduce((best, t) => t.cost > best.cost ? t : best);
  const single = chances([priority], plan.cap).any;
  return `If only Pair ${priority.id + 1}, a ${priority.cost}-cost, mattered, its chance across all ${rolls(plan.cap)} would be ${percent(single)}. Counting all ${s.pairs.length} pairs gives ${percent(plan.any)} for any upgrade.`;
}

function trialSummary(s: Situation, trial: Trial, cap: number) {
  const purchases = trial.hits.reduce((sum, h) => sum + h.cost, 0);
  const left = s.gold - 2 * trial.rolls - purchases;
  const history = trial.hits.map(h => `${h.cost}-cost on roll ${h.roll}`).join(', ');
  const stop = trial.hits.length === s.goal ? 'Goal reached' : trial.rolls === cap ? 'At the limit' : 'Searching';
  return `${stop} · ${rolls(trial.rolls)} · ${history || 'No upgrades'} · ${left}g left (+${interest(left)} interest)`;
}

export function RollPractice({ onComplete }: { onComplete: () => void }) {
  const [scenario, setScenario] = useState(0);
  const [s, setSituation] = useState(scenarios[0].situation);
  const [limit, setLimit] = useState(scenarios[0].cap);
  const [trial, setTrial] = useState(startTrial);
  const [saved, setSaved] = useState(false);
  const plan = planFor(s, limit);
  const held = s.heldByPair ?? s.pairs.map(() => s.contested);
  const { cap, averageRolls, reserve, maxRolls, floor, success, targets } = plan;
  const complete = trial.rolls >= cap || trial.hits.length === s.goal;
  const remaining = targets.filter(t => !trial.hits.some(h => h.id === t.id));
  const next = chances(remaining, 1).any;

  function change(patch: Partial<Situation>, desired = limit) {
    const value = { ...s, ...patch };
    if (value.pairs.length < 2) value.goal = 1;
    setSituation(value);
    setLimit(desired);
    setTrial(startTrial);
    setSaved(false);
  }
  function reset(index: number) {
    setScenario(index);
    change({ heldByPair: undefined, ...scenarios[index].situation }, scenarios[index].cap);
  }
  function pair(cost: Cost, add: boolean) {
    const pairs = [...s.pairs];
    const heldByPair = [...held];
    if (add) { pairs.push(cost); heldByPair.push(0); }
    else {
      const index = pairs.lastIndexOf(cost);
      pairs.splice(index, 1);
      heldByPair.splice(index, 1);
    }
    change({ pairs, heldByPair });
  }
  function run(count: number) {
    setTrial(play(s, plan, trial, count));
    onComplete();
  }
  const checkpoints = [50, 40, 30, 20, 10, 0].map(bank => ({
    bank, n: rollsAbove(s.gold, reserve, bank),
  })).filter(({ n }) => n > 0 && n <= maxRolls);
  const advice = timing(s, plan);
  const priority = keyPair(s, plan);
  const comparison = plan.attainable && maxRolls ? example(s, cap) : '';
  const report = [
    'Coach me through this hypothetical patch 19.2 exercise. Ask which upgrades change a fight, then compare saving, a short search and a deeper roll. Separate probability from strategy.',
    `Level ${s.level}, ${s.gold} gold, ${s.hp} HP, ${s.damage} damage last fight. Distinct pairs by cost [${s.pairs.join(', ')}]. Stop after ${goalText(s)} or ${rolls(cap)}. Reserve ${reserve}g.`,
    `Five independent slots per 2g shop, ${s.wide ? 'expanded' : 'base'} pool, two owned per pair. Rival copies in pair order [${held.join(', ')}]. No guarantees or changing weights.`,
    `Estimated goal chance ${percent(success)}, mean ${averageRolls.toFixed(2)} paid rolls, ${plan.upgrades.toFixed(2)} upgrades. ${advice} ${priority} ${comparison}`,
    trial.rolls ? `One simulation only. ${trialSummary(s, trial, cap)}` : '',
  ].join('\n');

  return <div className="roll-practice">
    <div className="practice-score"><span>Practice · Patch 19.2</span></div>
    <div className="roll-columns"><div>
    <header className="roll-title">
      <h1>Roll or save?</h1>
      <div>
        <select aria-label="Practice scenario" value={scenario} onChange={e => reset(+e.target.value)}>
          {scenarios.map(({ title }, i) => <option key={title} value={i}>{title}</option>)}
        </select>
        <button className="button button--plain" aria-label="Reset scenario" title="Reset scenario" onClick={() => reset(scenario)}><RotateCcw size={16}/></button>
      </div>
    </header>
    <div className="roll-setup">
      <label><span><Shield size={15}/> Level</span>
        <select value={s.level} onChange={e => change({ level: +e.target.value })}>
          {Object.keys(shopOdds).map(level => <option key={level}>{level}</option>)}
        </select>
      </label>
      {([{ key: 'gold', name: 'Gold', Icon: Coins, min: 0, max: 100 },
        { key: 'hp', name: 'HP', Icon: Heart, min: 1, max: 100 },
        { key: 'damage', name: 'Last loss', Icon: Swords, min: 0, max: 30 }] as const)
        .map(({ key, name, Icon, min, max }) => <label key={key}><span><Icon size={15}/>{name}</span>
          <input type="number" min={min} max={max} value={s[key]} onFocus={e => e.target.select()}
            onChange={e => change({ [key]: Math.min(max, Math.max(min, Math.round(+e.target.value))) })}/>
        </label>)}
    </div>
    <div className="pair-heading">
      <h2>Which pairs matter?</h2>
      <span>{s.pairs.length} / 8 pairs</span>
    </div>
    <p>Count a pair only if its next copy would improve the board. Each pair is a different unit.</p>
    <div className="pair-tiers">
      {costs.map(cost => {
        const n = s.pairs.filter(c => c === cost).length;
        return <div key={cost} className={`pair-tier c${cost} ${n ? 'has-pair' : ''}`}>
          <div>{cost}-cost</div>
          <div className="pair-count">
            <button aria-label={`Remove ${cost}-cost pair`} disabled={!n} onClick={() => pair(cost, false)}><Minus size={15}/></button>
            <strong>{n}</strong>
            <button aria-label={`Add ${cost}-cost pair`} disabled={s.pairs.length === 8} onClick={() => pair(cost, true)}><Plus size={15}/></button>
          </div>
        </div>;
      })}
    </div>
    </div><div>
    <div className="roll-plan">
      <div className="roll-goal">
        <span>Stop after</span>
        <div className="pick">{([1, 2] as const).map(goal =>
          <button key={goal} aria-pressed={s.goal === goal} disabled={goal > s.pairs.length && goal === 2}
            onClick={() => change({ goal })}>{goal} upgrade{goal > 1 && 's'}</button>)}</div>
      </div>
      <div className="roll-forecast" aria-live="polite">
        <strong>{percent(success)}</strong>
        <div>{cap ? `chance of ${goalText(s)} within ${rolls(cap)}` : 'No paid rolls'}
          <small>{cap ? `${percent(1 - success)} short of goal · ${averageRolls.toFixed(1)} rolls and ${plan.upgrades.toFixed(2)} upgrades on average` :
            maxRolls ? 'Save the full bank and wait for the next free shop.' : 'Check the available pairs and purchase budget.'}</small>
        </div>
      </div>
      <div className="roll-slider">
        <label htmlFor="roll-cap">Roll limit <b>{cap}</b></label>
        <input type="range" id="roll-cap" min={0} max={maxRolls} value={cap} disabled={!maxRolls}
          onChange={e => change({}, +e.target.value)}/>
        <span>{cap * 2}g max</span>
      </div>
      <div className="roll-options" aria-label="Compare budgets">
        <button aria-label={`Hold ${s.gold}g`} aria-pressed={!cap} onClick={() => change({}, 0)}>Hold<strong>{s.gold}g</strong></button>
        {checkpoints.map(({ bank, n }) => {
          const chance = goalChance(s, n);
          return <button key={bank} aria-pressed={n === cap} onClick={() => change({}, n)}
            aria-label={`${bank ? 'Keep ' + bank + 'g' : 'Go deep'}, ${rolls(n)}, ${percent(chance)}`}>
            {bank ? `Keep ${bank}g` : 'Go deep'}<strong>{percent(chance)}</strong><small>{rolls(n)}</small>
            <i style={{ width: `${100 * chance}%` }}/>
          </button>;
        })}
      </div>
      <p>{cap ? `${s.gold}g − ${cap * 2}g in rolls − up to ${reserve}g for copies leaves at least ${floor}g (+${interest(floor)} interest).` :
        `${s.gold}g held · +${interest(s.gold)} interest`}</p>
    </div>
    <section className="roll-play">
      <div className="roll-play-head">
        <h2>Try the plan</h2>
        <div>
          <button className="button" disabled={!trial.rolls} onClick={() => setTrial(startTrial)}><RefreshCw size={14}/> Reset</button>
          <button className="button" disabled={complete} onClick={() => run(1)}>Roll once</button>
          {cap ? <button className="button button--primary" disabled={complete} onClick={() => run(cap)}><Dices size={17}/> Run to stop</button>
            : <button className="button button--primary" disabled={saved} onClick={() => { setSaved(true); onComplete(); }}><Check size={16}/> {saved ? 'Gold saved' : 'Save gold'}</button>}
        </div>
      </div>
      {cap > 0 && <div className="roll-track" aria-hidden="true">
        {Array.from({ length: cap }, (_, i) => {
          const hit = trial.hits.some(h => h.roll === i + 1);
          return <span key={i} className={hit ? 'hit' : i < trial.rolls ? 'miss' : ''}>{hit ? '★' : i + 1}</span>;
        })}
      </div>}
      <div aria-live="polite">
        {!cap && <p>{saved ? `You held ${s.gold}g for +${interest(s.gold)} interest. Compare another spending limit to see what you passed up.` : 'Hold the gold or choose a roll limit above.'}</p>}
        {trial.rolls > 0 && <strong>{trialSummary(s, trial, cap)}</strong>}
        {!complete && <p>Next shop has a {percent(next)} chance to complete a remaining pair. The simulation buys hits automatically.</p>}
        {trial.rolls > 0 && complete && <p>{trial.hits.length === s.goal
          ? 'The upgrade goal is met. Reassess board strength before spending again.'
          : 'The limit held. A miss doesn’t make the next shop more likely to hit.'} One run is only a sample.</p>}
      </div>
    </section>
    </div></div>
    <section className="roll-read">
      <h2><Sparkles size={17}/> Weigh the tradeoff</h2>
      <p>{pressure(s)}</p>
      <p>{advice}</p>
      {priority && <p>{priority}</p>}
      {comparison && <p>{comparison}</p>}
    </section>
    <details className="roll-method">
      <summary>Adjust the pool and see the math</summary>
      <div>
        <label>Eligible pool <select value={s.wide ? 'wide' : 'base'} onChange={e => change({ wide: e.target.value === 'wide' })}>
          <option value="base">Base units</option><option value="wide">All regular tiers unlocked</option>
        </select></label>
      </div>
      <p>How many copies do rivals hold? Add up boards and benches for each pair. A 2★ counts as three copies.</p>
      <div>{s.pairs.map((cost, i) => <label key={i}>Pair {i + 1} · {cost}-cost
        <select aria-label={`Rival copies for pair ${i + 1}`} value={held[i]}
          onChange={e => change({ heldByPair: held.map((n, j) => i === j ? +e.target.value : n) })}>
          {Array.from({ length: copies[cost - 1] - 1 }, (_, n) => <option key={n}>{n}</option>)}
        </select>
      </label>)}</div>
      <p>For each of five slots, multiply the level’s tier chance by the target’s remaining share of that tier. Remove the two copies you own plus the extra copies above. No other copies are removed.</p>
      <p>{shopOdds[s.level].map((p, i) => `${i + 1}-cost ${p}%`).join(' · ')}</p>
      {targets.length > 0 && <p>Chance per slot · {targets.map(t => `Pair ${t.id + 1} (${(100 * t.chance).toFixed(2)}%)`).join(' · ')}</p>}
      <p>These are estimates for hypothetical standard shops. Slots are independent, weights stay fixed and repeated copies count once. The model excludes special shops, guaranteed unlocks, 7-costs, discounts and fight outcomes. Timing notes are heuristics.</p>
    </details>
    <CopyButton label="Copy for coach" text={report}/>
  </div>;
}
