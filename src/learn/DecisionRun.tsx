import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowRight, ArrowUpCircle, BookOpen, ChevronDown, Dices, Flag, History,
  PiggyBank, RotateCcw, Shuffle, Swords, Undo2, Zap,
} from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import { healthPath } from '../film/Landscape';
import { CopyButton } from '../CopyButton';
import {
  blocked, choices, finished, full, levelPrice, lineIds, lines, matchup, playTurn, poolFor, pressure, price, stage, startRun, targets, targetText, units, usesSample, watch,
  type Focus, type Line, type Matchup, type Outcome, type Plan, type Run,
} from './journey';
import { compare, laterRolls, lesson, recap, resultText, spot } from './lessons';
import { samplePace, tempoGoal, tempoHint } from './tempo';
import { board, champion, comps } from './rosters';
import { guideFor } from './guides';
import { TrainingBoard } from './TrainingBoard';
import { ScoutPanel } from './ScoutPanel';
import { rivalSummary } from './scouting';
import './decision.css';

const planIcons = { hold: PiggyBank, level: ArrowUpCircle, light: Dices, deep: Zap, all: Zap };
const numRolls = (n: number) => `${n} roll${n === 1 ? '' : 's'}`;
const bank = (n: number) => n < 0 ? `${-n}g short` : `${n}g`;
const delta = (n: number) => `${n > 0 ? '+' : ''}${n}`;
const focusLabel = (s: Run, focus: Focus) => focus === 'both' ? 'Both' : `${comps[s.line].duo[focus === 'carry' ? 0 : 1]} only`;
const planLabel = (o: Outcome) => o.plan.title + (o.plan.focus === 'both' ? '' : ' · ' + focusLabel(o.before, o.plan.focus));

function PaceCheck({ s }: { s: Run }) {
  const [open, setOpen] = useState(false);
  const pace = useMemo(() => open ? samplePace(s) : undefined, [open, s]);
  const baseline = useMemo(() => open && watch(s).some(id => poolFor(s, id).held)
    ? samplePace({ ...s, rivals: [] }) : undefined, [open, s]);
  const goal = tempoGoal(s);
  if (!goal) return null;
  const upgraded = full(s, 'star') || full(s, 'guard');
  return <div className="run-pace">
    <div>
      <b><Flag size={14}/>{upgraded ? 'One 3★ in' : `First 3★ ~${goal.first}`} · Both by {goal.both}</b>
      <span>{tempoHint(s)}</span>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>Can I slow roll?<ChevronDown size={14}/></button>
    </div>
    {pace && <div className="pace-sample">
      {pace.now && <p><b>Before this fight</b> · In {pace.trials} trials, slow rolling hit a new 3★ {pace.now.slowHits} times. Digging to {pace.now.floor}g hit {pace.now.deepHits} times.</p>}
      <p>{!upgraded && (pace.first ? `Half the runs hit a first 3★ by ${pace.first}. ` : `Fewer than half hit a first 3★ by ${pace.deadline}. `)}
        <b>{pace.hits} of {pace.trials} finished both by {pace.deadline}.</b> {pace.both && pace.both < pace.deadline && `Half finished both by ${pace.both}.`}</p>
      {baseline && <div className="pace-versus">
        <b>3★ by {pace.deadline}</b><b>With rivals</b><b>Uncontested</b>
        {(['star', 'guard', 'both'] as const).map(id => {
          const hits = (sample: typeof pace) => id === 'both' ? sample.hits : sample.completions[id];
          return <div key={id}><span>{id === 'both' ? 'Both' : champion(s, id)}</span>
            {[pace, baseline].map((sample, i) => <span key={i}>
              <i style={{ width: `${hits(sample) / sample.trials * 100}%` }}/>
              {hits(sample)} / {sample.trials}
            </span>)}
          </div>;
        })}
      </div>}
      <p>{blocked(s).length ? 'A blocked upgrade stays out of reach at any budget. Try removing a rival and compare the same draws.' :
        pressure(s) * 2 >= s.hp ? 'You may have only two fights left. A later hit won’t save you if you’re out.' :
        pace.both ? 'If fights stay close, you have room to protect interest. Recheck after the next shop.' :
          'Slow rolling alone often misses this timing. If the lobby is beating you, consider spending past 50g.'}</p>
      <small>Same 256 draws per scenario, buying both reachable upgrades. Assumes you survive, slow roll above 50g and take free shops. Rival counts stay fixed. Unseen holdings and special shops are omitted.</small>
    </div>}
  </div>;
}

/** Gold, the thing you are about to spend, in very large type. Health has the horizon below. */
function Vitals({ s, children }: { s: Run; children?: ReactNode }) {
  return <div className="run-vitals">
    <strong>{s.gold}</strong>
    <b>gold</b>
    {children ?? <span>Stage {stage(s)}</span>}
    <span>Level {s.level}</span>
    <span>{s.hp} health</span>
  </div>;
}

/** The run as a landscape of your health, with a checkpoint for every decision. */
function Horizon({ s, history, shown, rewind }: { s: Run; history: Outcome[]; shown: number; rewind: (turn: number) => void }) {
  const { stages } = lines[s.line];
  const health = [...history.map(o => o.before.hp), s.hp];
  const now = history.length;
  const at = (i: number) => i / (stages.length - 1) * 1000;
  // A lethal fight comes between two decisions, so the line ends there and the next one is never reached.
  const out = s.hp ? undefined : history.at(-1)?.ticks.at(-1)?.round;
  const end = out ? now - .5 : now;
  const place = (i: number, hp: number) => ({ left: `${at(i) / 10}%`, '--at': at(i) / 1000, '--fall': 1 - hp / 100 }) as CSSProperties;
  const played = healthPath(health.map((hp, i) => ({ x: at(Math.min(i, end)), hp })));
  return <div className="run-horizon" role="group" aria-label="Decision timeline">
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
      <linearGradient id="run-ground" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="160">
        <stop stopColor="var(--accent)" stopOpacity=".3"/><stop offset="1" stopColor="var(--accent)" stopOpacity="0"/>
      </linearGradient>
      <path className="run-horizon__ground" d={`${played}H${out ? at(end) : 1100}V400H-100V${100 - health[0]}Z`}/>
      {!out && <path className="run-horizon__ahead" d={`M${at(now)} ${100 - s.hp}H1000`}/>}
      <path d={played}/>
    </svg>
    {stages.map((round, i) => {
      const hp = health[Math.min(i, now)];
      return <button key={round} disabled={i >= now} aria-current={i === shown ? 'step' : undefined}
        aria-label={i < now ? `Replay ${round}` : round} aria-description={i <= end ? `${hp} health` : undefined}
        style={place(i, hp)} onClick={() => rewind(i)}>
        {i <= end && <em>{hp}</em>}<i/><span>{round}</span>
      </button>;
    })}
    {out && <p className="run-horizon__out" style={place(end, 0)}><i/><span>Out {out}</span></p>}
  </div>;
}

function Scene({ initial, choose, update, data, children }: { initial: Run; choose: (s: Run, p: Plan) => void; update: (s: Run) => void; data?: ExplorerData; children: ReactNode }) {
  const [focus, setFocus] = useState<Focus>('both');
  const [opponent, setOpponent] = useState(matchup(initial));
  const s = useMemo(() => ({ ...initial, opponent }), [initial, opponent]);
  const [title, story] = spot(s);
  const cost = lines[s.line].cost;
  const next = lines[s.line].stages[s.turn + 1];
  const canFocus = !!cost && !full(s, 'star') && !full(s, 'guard') && !blocked(s).length;
  const plans = choices(s, canFocus ? focus : 'both');
  const risk = pressure(s);
  const fights = playTurn(s, plans[0]).ticks.filter(t => !t.round.endsWith('-7')).length;
  return <>
    <section className="run-scene">
      <Vitals s={s}/>
      <h1>{title}</h1><p>{story}</p>
      <TrainingBoard s={s} data={data}/>
      <div className="run-pressure">
        <label><Swords size={16}/> Facing
          <select aria-label="Opponent this round" value={opponent} onChange={e => setOpponent(e.target.value as Matchup)}>
            <option value="frontline">Burst damage</option>
            <option value="damage">Heavy tanks</option>
          </select>
        </label>
        <span>{risk ? `~${risk} HP at risk per fight` : 'Favored'} · {s.hp <= risk * fights ? 'At risk of elimination' : `${fights} fight${fights === 1 ? '' : 's'} until ${next}`}</span>
      </div>
    </section>
    {!!cost && <PaceCheck s={s}/>}
    <div className="run-call">
      <h2>What’s your play?</h2>
      {canFocus ?
        <div className="run-focus">
          <span>Buy</span>
          <div className="pick" role="group" aria-label="Shop for this round">
            {(['both','carry','tank'] as const).map(id => <button key={id} aria-pressed={focus === id}
              onClick={() => setFocus(id)}>{focusLabel(s, id)}</button>)}
          </div>
        </div> :
        <span>{!cost && !s.turn ? `All plans buy level 7 on ${lines[s.line].seven}` : `Next checkpoint · ${next}`}</span>}
    </div>
    <div className="run-plans">
      {plans.map(plan => {
        const Icon = planIcons[plan.id];
        const spend = plan.id === 'light' && !cost && s.turn < 2 ? 'Up to 6g + units' : `Up to ${numRolls(plan.cap)}`;
        return <button key={plan.id} aria-label={plan.title} onClick={() => choose(s, plan)}>
          <span><Icon size={18}/><b>{plan.title}</b></span>
          <small>{plan.hint}</small>
          <em>{plan.cap ? spend : plan.levelUp ? `${levelPrice(s)}g for XP` : 'No rolls'} <ArrowRight size={15}/></em>
        </button>;
      })}
    </div>
    <ScoutPanel s={s} update={update} data={data}/>
    {children}
  </>;
}

function Comparison({ outcome }: { outcome: Outcome }) {
  const [other, setOther] = useState<Plan['id']>();
  const comparison = compare(outcome, other);
  if (!comparison) return null;
  const { actual, counter, target, projected, checkpoint, options } = comparison;
  const survived = actual.end.hp && counter.end.hp;
  const diff = actual.cash - counter.cash;
  const earn = actual.income - counter.income;
  const life = actual.end.hp - counter.end.hp;
  const rolls = laterRolls(comparison);
  const differentLevels = !target && actual.end.level !== counter.end.level;
  const sameSearch = lines[outcome.before.line].cost > 0 && actual.outcome.rolls === counter.outcome.rolls &&
    actual.outcome.purchases === counter.outcome.purchases;
  return <section className="run-comparison">
    <div className="run-compare-heading">
      <h2>{checkpoint} {target ? `· budget after XP to ${target}` : '· next checkpoint'}</h2>
      {options.length > 1 && <label>Compare with <select value={counter.outcome.plan.id}
        onChange={e => setOther(e.target.value as Plan['id'])}>
        {options.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
      </select></label>}
    </div>
    {projected && <small>Assuming you save from here</small>}
    {[actual, counter].map(({ outcome: path, end, cash }, i) =>
      <div className="run-branch" key={i}>
        <span>{i ? 'Instead' : 'You'} · {path.plan.title}
          {!target && end.hp > 0 && <small>Lv {end.level} · {numRolls(path.rolls)} · {targets(end).map(id => targetText(end, id)).join(' · ')}</small>}
        </span>
        {end.hp ? <>
          <b>{bank(cash)}</b><span className="run-hp"><i style={{ width: `${end.hp}%` }}/></span><b>{end.hp} HP</b>
        </> : <b className="run-out">Eliminated before {checkpoint}</b>}
      </div>)}
    <p>{!survived ? 'A lethal fight ends that path before the next chance to spend.' :
      differentLevels ? `The boards are at different levels. One bank still includes the ${levelPrice(outcome.before)}g XP cost. Compare the upgrades and HP before comparing gold.` :
      sameSearch ? 'Both plans stopped at the same shop. A deeper limit only changes the play if you need more rolls to hit.' :
      <>Your choice leaves <b>{diff === 0 ? 'the same gold' : `${Math.abs(diff)}g ${diff < 0 ? 'less' : 'more'}`}</b> and <b>{life === 0 ? 'the same HP' : `${Math.abs(life)} ${life < 0 ? 'less' : 'more'} HP`}</b>.
        {' '}{earn ? `You earn ${Math.abs(earn)}g ${earn < 0 ? 'less' : 'more'} interest over this stretch.` : 'Both paths earn the same interest.'}</>
    }</p>
    {rolls && <p>{rolls}</p>}
  </section>;
}

function hitsText(o: Outcome) {
  return o.hits.map(h => `${h.roll ? 'Roll ' + h.roll : h.round + ' free shop'} · ${champion(o.after, h.unit)} ${h.copies}/${units[h.unit].goal}`).join('  /  ');
}

const paidUnits = (o: Outcome) => o.hits.reduce((sum, h) => sum + (h.roll ? price(o.before, h.unit) : 0), 0);

function Ledger({ o }: { o: Outcome }) {
  const buys = paidUnits(o);
  return <details className="run-ledger"><summary>Review shops and income</summary>
    {o.hits.length > 0 && <p>{hitsText(o)}</p>}
    <p>{o.before.gold}g − {o.rolls * 2}g refreshes − {buys}g units − {o.plan.levelUp ? o.xpGold : 0}g XP = {o.bankAfterRolls}g before income.</p>
    <ol>{o.ticks.map(t => <li key={t.round}><b>{t.round}</b>
      <span>{t.damage ? `−${t.damage} HP` : t.round.endsWith('7') ? 'PvE' : 'No loss'}</span>
      <span>{!o.after.hp && t === o.ticks.at(-1) ? 'Eliminated' : `+5g base · +${t.interest}g interest${t.loot ? ` · +${t.loot}g loot` : ''}`}</span>
      <b>{t.gold}g</b></li>)}</ol>
    {buys < o.purchases && <p>Natural purchases cost {o.purchases - buys}g between rounds, after the income shown.</p>}
    <p>{o.passive.join(' ')} {o.after.hp ? `You enter ${stage(o.after)} with ${o.after.gold}g and ${o.after.xp} XP toward level ${o.after.level + 1}.` : ''}</p>
  </details>;
}

function coachText(history: Outcome[]) {
  const initial = history[0].before;
  return [`Hexline · hypothetical Set 19.2 ${comps[initial.line].name} practice. Deal ${initial.deal + 1}. Damage is illustrative.`,
    lines[initial.line].goal,
    ...history.map(o => {
      const s = o.before;
      const alt = compare(o);
      const formation = board(s);
      return [
        `${stage(s)} · Lv ${s.level} · ${s.hp} HP · ${s.gold}g · ${pressure(s)} HP at risk/fight against ${matchup(s) === 'frontline' ? 'burst' : 'heavy tanks'}. ${spot(s)[1]}`,
        `Uses ${usesSample(s) ? 'sampled' : 'scripted'} shops. Assumed holdings · ${rivalSummary(s).join(' / ') || 'none'}. ${watch(s).map(id => `${champion(s, id)} ${poolFor(s, id).remaining} left`).join(', ')}.`,
        [...formation.front, ...formation.back].map(p => `${p.name} ${p.stars}★${p.items.length ? ' (' + p.items.join(', ') + ')' : ''}`).join(', '),
        `${watch(s).map(u => targetText(s, u)).join(', ')}. ${planLabel(o)}. ${resultText(o)}. ${hitsText(o)}`,
        `${o.rolls} rolls, ${o.purchases}g units, ${o.xpGold}g XP, +${o.interest}g interest. End ${o.after.gold}g, ${o.after.hp} HP.`,
        alt ? `Alternative this stretch · ${alt.counter.outcome.plan.title}, ${alt.counter.outcome.after.gold}g and ${alt.counter.outcome.after.hp} HP.` : '',
      ].join('\n');
    }), lines[initial.line].cost
      ? 'Compare slow rolling with digging deeper for the carry and tank. Ask how my copies, HP and lobby pace affect my stopping point.'
      : 'Give the case for saving and spending using only what was known then. Which matchup, item holder or copy count would change your decision?'].join('\n');
}

export function DecisionRun({ onComplete, data, start, onGuide }: {
  onComplete: () => void; data?: ExplorerData;
  /** A line picked in its guide. Each pick is a new object. */
  start?: { line: Line };
  onGuide?: (id: string) => void;
}) {
  const [s, setRun] = useState(() => startRun(start?.line ?? 'ahri'));
  const [history, setHistory] = useState<Outcome[]>([]);
  const [review, setReview] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const last = history.at(-1);
  const config = lines[s.line];
  const current = review && last ? last.before : s;
  const done = finished(s);
  function focus() {
    const node = top.current;
    node?.focus({ preventScroll: true });
    if (node && node.getBoundingClientRect().top < (node.closest('main')?.getBoundingClientRect().top ?? 0)) node.scrollIntoView({ block: 'start' });
  }
  function rewind(turn: number, run = history[turn]?.before ?? s) {
    setRun(run);
    setHistory(history.slice(0, turn));
    setReview(false);
    focus();
  }
  function change(line: Line, fragile?: boolean, deal = 0) {
    rewind(0, startRun(line, fragile, deal));
  }
  function choose(before: Run, plan: Plan) {
    const outcome = playTurn(before, plan);
    setRun(outcome.after);
    setHistory([...history, outcome]);
    setReview(true);
    if (finished(outcome.after)) onComplete();
    focus();
  }
  // Coming from a guide keeps a run that is already on that line.
  useEffect(() => { if (start && start.line !== s.line) change(start.line); }, [start]);
  const guide = guideFor(s.line);
  const horizon = <Horizon s={s} history={history} shown={current.turn} rewind={rewind}/>;
  return <div className="run" ref={top} tabIndex={-1}>
    <div className="run-tools">
      <div className="pick" role="group" aria-label="Choose a line">
        {lineIds.map(id => <button key={id} aria-pressed={s.line === id} onClick={() => {
          if (s.line !== id) change(id);
        }}>{lines[id].label}</button>)}
      </div>
      <div className="run-actions">
        <label><select aria-label="Lobby pressure" value={s.fragile ? 'weak' : 'safe'}
          onChange={e => change(s.line, e.target.value === 'weak', s.deal)}>
          <option value="weak">Under pressure</option><option value="safe">Healthy</option>
        </select><ChevronDown size={14}/></label>
        <button className="button button--plain" title="Restart this line" aria-label="Restart this line" onClick={() => change(s.line, s.fragile, s.deal)}><RotateCcw size={16}/></button>
      </div>
    </div>
    <div aria-live="polite">
      {last && review ? <div className="run-reveal">
        <section className="run-scene">
          <Vitals s={s}><span>{stage(last.before)} · {planLabel(last)}</span></Vitals>
          <h1>{resultText(last)}</h1>
          <p>{numRolls(last.rolls)} · {last.rolls * 2}g refreshes · {paidUnits(last)}g paid-shop units
            {last.purchases > paidUnits(last) && ` · ${last.purchases - paidUnits(last)}g natural copies`}
            {last.xpGold > 0 && ` · ${last.xpGold}g XP`} · +{last.interest}g interest</p>
          {!!s.hp && <p>{last.bankAfterRolls}g after your play → {s.gold}g on {stage(s)}{last.xpGold > 0 && !last.plan.levelUp ? ' after buying level 7' : ''}.</p>}
          <TrainingBoard s={s} data={data} before={last.before}/>
          {last.before.rivals && <p>Sampled shops · {rivalSummary(last.before).join(' / ') || 'No rival copies'}</p>}
          <p className="run-lesson">{lesson(last)}</p>
        </section>
        {done && <div className="run-recap">
          <h2>Run review · {stage(history[0].before)} to {s.hp ? stage(s) : last.ticks.at(-1)?.round}</h2>
          <p>{recap(history)}</p>
        </div>}
        <div className="run-controls">
          <button className="button button--primary" onClick={() => {
            if (done) change(s.line, s.fragile, s.deal + 1);
            else { setReview(false); focus(); }
          }}>{done ? <>Play different shops <Shuffle size={16}/></> : <>Continue to {stage(s)} <ArrowRight size={16}/></>}</button>
          <button className="button" onClick={() => rewind(last.before.turn)}><Undo2 size={15}/> Try another play</button>
          <CopyButton label="Copy for coach" text={coachText(history)}/>
        </div>
        {horizon}
        <Comparison outcome={last}/>
        <Ledger key={s.turn} o={last}/>
      </div> : <Scene key={`${s.line}-${s.turn}-${s.deal}-${s.fragile}`} initial={s} data={data} choose={choose} update={setRun}>{horizon}</Scene>}
    </div>
    <div className="run-window"><Flag size={16}/><p><b>{config.style} · {config.window}</b> {config.goal}
      {guide && onGuide && <> <button className="text-button" onClick={() => onGuide(guide.id)}><BookOpen size={14}/> Read the {config.label} guide</button></>}</p></div>
    <div className="run-foot">
      <span>Set 19.2 · {usesSample(s) ? 'Sampled' : 'Scripted'} shops · Illustrative fights · Deal {s.deal + 1}</span>
      {s.deal > 0 && <button className="text-button" onClick={() => change(s.line, s.fragile, 0)}>First deal</button>}
      <button className="text-button" onClick={() => change(s.line, s.fragile, s.deal + 1)}><Shuffle size={14}/> Switch shops</button>
    </div>
    {!!history.length && <details className="run-ledger"><summary><History size={15}/> Your decisions · {history.length}</summary>
      {history.map(o => <p key={o.before.turn}><b>{stage(o.before)} · {planLabel(o)}</b> — {resultText(o)} · {o.after.gold}g ({delta(o.after.gold - o.before.gold)}) · {o.after.hp} HP</p>)}
      <p>Pick a played round on the timeline to rewind with the same shops.</p>
    </details>}
    <details className="run-ledger"><summary>How this practice works</summary>
      <p>Each refresh costs 2g. On reroll lines, choose both units or just one for this round, including natural shops before the next decision. The floor limits refreshes. We buy selected copies in shop order if affordable, even if that costs an interest breakpoint. After both core units hit 3★ the run ends.</p>
      <p>The first two deals are scripted until you edit rival counts. Sampled shops use Set 19.2 level odds and remove your tracked copies and the rival copies you enter from each champion and tier pool. Clearing rivals keeps the same random draws. Special shops, unlock weights and untracked units are omitted.</p>
      <p>The exercise skips blocked upgrades. Use Scout the lobby to update counts each round or rewind to compare a different assumption.</p>
      <p>Surviving a counted round adds 5g, interest of 1g per 10g up to 5g, and 2 XP. Buying 4 XP costs 4g. We skip carousel, add fixed loot and omit win gold, streaks, augments and sales. Untracked supporting units come from an assumed bench and items transfer automatically.</p>
      <p>Damage depends on the scripted matchup, level and completed upgrades. Rows illustrate roles. Only the ranked example’s roster, stars and items come from a recorded finish. The practice windows are flexible Set 19 guide benchmarks.</p>
    </details>
  </div>;
}
