import { useState, type ReactNode } from 'react';
import { ArrowRight, Bookmark, Check } from 'lucide-react';
import type { Timeline } from '../capture/api';
import { interest } from '../learn/rolling';
import type { Guide, GuideState, ReplayEvidence, Step } from './guide';
import { BankBars, Brief, Lineup, ReplayLink } from './GuideVisuals';
import { cutAt } from './hidden';
import { GuideItems } from './GuideItems';
import { Claim } from '../report/told';
import { FocusButton } from '../report/Focus';
import { levelOffer, planningGold, project, saveForNine, targetOdds } from './trace';
import { request } from './useChat';

type Trace = NonNullable<Guide['trace']>;
export function GuideTrace({ id, guide, trace, timeline, revisit, lineups, replay, items, judging, locked, judge, video }: {
  items: GuideState['items']; judging: GuideState['judging']; locked: boolean; judge: () => void; /** A round of the recording, stopped at a second. */ video: (index: number, second: number) => ReactNode;
  replay?: GuideState['replay'];
  lineups: NonNullable<GuideState['lineups']>;
  id: string; guide: Guide; trace: Trace; timeline: Timeline; /** Opens a decision, with a question for the coach begun. */ revisit: (position: number, question?: string) => void;
}) {
  const [from, choose] = useState(trace.pivot);
  const { rounds } = timeline;
  const link = trace.links.find(l => l.index === from)!;
  const ledger = guide.items?.ledger ?? items;
  const position = guide.steps.findIndex(s => s.index === from);
  return <>
    <div className="guide-heading">
      <span className="guide-kicker">Trace &nbsp; / &nbsp; {rounds.length} rounds</span>
      <h1>{trace.improve?.length ? 'What to change next game' : 'Where the game turned'}</h1>
      <Brief text={trace.story} />
    </div>
    {trace.improve?.length ? <ol className="guide-fixes" aria-label="What to change">
      {trace.improve.map((fix, i) => <li key={i}>
        <button type="button" title="Open this decision" aria-label={'Open ' + rounds[fix.index].stage} onClick={() => revisit(guide.steps.findIndex(s => s.index === fix.index))}>{rounds[fix.index].stage}</button>
        <div>
          <Claim recording={id} stage={rounds[fix.index].stage} text={fix.wrong}><p><strong>What went wrong</strong>{fix.wrong}</p>
            <p><strong>Do this instead</strong>{fix.instead}</p></Claim>
        </div>
        <SaveRule id={id} rule={fix.next} />
      </li>)}
    </ol> : trace.improve && <p className="guide-notice">The coach found no weak play among these decisions. The rounds below show other ways this game could have gone.</p>}
    {!!trace.think?.length && <div className="guide-think">
      <h2>Think it over</h2>
      {trace.think.map((t, i) => <button type="button" className="button" key={i} onClick={() => revisit(guide.steps.findIndex(s => s.index === t.index), t.question)}>
        <b>{rounds[t.index].stage}</b><span>{t.question}</span><ArrowRight size={16} aria-hidden="true" /></button>)}
    </div>}
    {ledger && (ledger.decisions.length > 0 || ledger.unspent) && <GuideItems id={id} timeline={timeline} ledger={ledger} review={guide.items} judging={judging} locked={locked} judge={judge} replay={video}
      rule={text => <SaveRule id={id} rule={text} />} />}
    {(trace.improve || ledger) && <h2 className="guide-rest">Decision by decision</h2>}
    <div className="guide-stages">
      {guide.steps.map(s => <button key={s.index} className="button" aria-pressed={from === s.index} onClick={() => choose(s.index)}>
        <b>{rounds[s.index].stage}{trace.pivot === s.index && ' · Key decision'}</b>
        <span>{rounds[s.index].levelEnd && 'Lv ' + rounds[s.index].levelEnd + ' · '}{rounds[s.index].goldEnd ?? '–'}g</span>
        <small>{rounds[s.index].hpEnd ?? '–'} HP</small>
      </button>)}
    </div>
    <Experiment id={id} replay={replay?.[from]} lineups={lineups} key={from} timeline={timeline} step={guide.steps[position]} link={link} revisit={() => revisit(position)} />
    <div className="guide-columns guide-end">
      <div><span className="guide-kicker">Takeaways</span><h2>What to keep doing</h2><Brief text={trace.strength} /></div>
      <Lesson id={id} lesson={trace.lesson} />
    </div>
  </>;
}

function Experiment({ id, timeline, step, link, revisit, lineups, replay }: {
  id: string; replay?: ReplayEvidence;
  lineups: NonNullable<GuideState['lineups']>;
  timeline: Timeline; step: Step; link: Trace['links'][number]; revisit: () => void;
}) {
  const { rounds } = timeline;
  const { index: from, answer } = step;
  const play = answer?.choice === undefined ? answer?.play : step.call?.options[answer.choice].label;
  const pause = cutAt(timeline, from, step.second).visible.rounds.at(-1)!;
  const offer = levelOffer(pause, step.call?.xp);
  const nine = saveForNine(rounds, from, pause, step.call?.xp);
  const double = levelOffer(pause, step.call?.xp, 2);
  const odds = targetOdds(pause, answer, step.call);
  const start = rounds[from];
  const fightBank = planningGold(timeline, from, step.second);
  const baseline = fightBank ?? start.goldEnd ?? 0;
  const [bank, setBank] = useState(baseline);
  const [health, setHealth] = useState(start.hpEnd ?? 0);
  const [at, inspect] = useState(Math.min(from + 1, rounds.length - 1));
  const [metric, pick] = useState<'hp' | 'gold'>('hp');
  const alt = project(rounds, from, bank, health, fightBank);
  const actual = rounds.map(r => metric === 'hp' ? r.hpEnd : r.goldEnd);
  const values = alt.map(s => s[metric]);
  const recorded = actual[at], scenario = values[at];
  const delta = recorded != null && scenario != null ? scenario - recorded : undefined;
  const max = Math.max(100, ...[...values, ...actual].map(n => n ?? 0));
  const limit = Math.max(baseline, pause.goldStart ?? start.goldStart ?? 0);
  const floor = answer?.floor;
  const compareBank = (gold: number) => { setBank(gold); pick('gold'); };
  const x = (i: number) => (i + .5) * 800 / rounds.length;
  const path = (points: (number | undefined)[]) => points.map((n, i) => n === undefined ? '' :
    (points[i - 1] === undefined ? 'M' : 'L') + x(i) + ' ' + (195 - Math.max(0, n) / max * 180)).join(' ');
  const best = step.assessment?.best;
  const lines = ([['In the game', step.lens?.played], ['Your call now', play], ['Coach’s pick', best == null ? undefined : step.call?.options[best]?.label]] as const).filter(([, line]) => line);
  return <div className="guide-columns guide-trace">
    <div>
      {best != null && <dl className="guide-lines">{lines.map(([who, line]) => <div key={who}><dt>{who}</dt><dd>{line}</dd></div>)}</dl>}
      {step.lens?.wrong && <Claim recording={id} stage={rounds[from].stage} text={step.lens.wrong}><p className="guide-wrong"><strong>What went wrong: </strong>{step.lens.wrong}</p></Claim>}
      <div className="guided-actions">
        <h2>Whole game</h2>
        <button className="button" aria-pressed={metric === 'hp'} onClick={() => pick('hp')}>HP</button>
        <button className="button" aria-pressed={metric === 'gold'} onClick={() => pick('gold')}>Gold</button>
      </div>
      <div className="guide-chart">
        <svg viewBox="0 0 800 210" preserveAspectRatio="none" aria-hidden="true">
          <path d={'M' + x(from) + ' 0v210'} stroke="var(--accent)" strokeDasharray="4 5" />
          <path d={'M' + x(at) + ' 0v210'} stroke="var(--edge)" />
          <path d={path(actual)} stroke="var(--good)" />
          <path d={path(values)} stroke="var(--two)" strokeDasharray="7 5" />
        </svg>
        {rounds.map((r, i) => <button key={i} aria-label={'Inspect ' + r.stage} aria-pressed={at === i} title={r.stage} onClick={() => inspect(i)}>
          {(i === 0 || rounds[i - 1].stage.split('-')[0] !== r.stage.split('-')[0]) && <span>{r.stage}</span>}
        </button>)}
      </div>
      <div className="guide-facts"><b>{rounds[at].stage}</b><span>Recorded · {actual[at] ?? '–'}</span><span>What if · {values[at] ?? '–'}</span>
        {delta != null && <strong>Δ {delta > 0 && '+'}{delta} {metric === 'gold' ? 'gold' : 'HP'}</strong>}
      </div>
      <input type="range" aria-label="Inspect a round" min={0} max={rounds.length - 1} value={at} onChange={e => inspect(+e.target.value)} />
      <div className="guide-list">
        {lineups[at] && <div><b>{rounds[at].stage} · Recorded lineup</b>
          <Lineup key={at} before={rounds.slice(0, at).map((_, i) => lineups[i]).findLast(Boolean) ?? []} after={lineups[at]} /></div>}
        <ReplayLink replay={replay} level={start.levelEnd} />
        {step.answer?.loot && <small>{step.answer.lootSource ?? 'Reward'} · {step.answer.loot}</small>}
        <div><b>{start.stage} · What carried forward</b><Brief text={link.impact} /></div>
        <div><b>Another path</b><Brief text={link.alternative} /></div>
        <details><summary>{answer ? 'Your call · ' + play : 'In the game'}</summary>{answer && <p>{answer.reason}</p>}
          {step.lens && <Brief text={step.lens.observed} />}</details>
        <button className="text-button" onClick={revisit}>Revisit this decision <ArrowRight size={16} /></button>
      </div>
    </div>
    <aside className="guide-card">
      <h2>Change the end of {start.stage}</h2>
      {start.goldEnd != null && <>
        <BankBars rows={[[ 'Recorded', baseline ], ['What if', bank]]} />
        <label>Gold left · {bank}g <small>{fightBank != null ? 'At fight' : 'Round end'} · recorded {baseline}g</small>
          <input type="range" min={0} max={limit} value={bank} onChange={e => compareBank(+e.target.value)} />
        </label>
        <div className="guided-actions">
          {offer && offer.bank >= 0 && <button className="button" onClick={() => compareBank(offer.bank)}>Level to {offer.level} · {offer.cost}g</button>}
          {double && double.bank >= 0 && <button className="button" onClick={() => compareBank(double.bank)}>Level {double.level} · ~{double.cost}g</button>}
          {pause.goldStart != null && <button className="button" onClick={() => compareBank(pause.goldStart!)}>{nine && nine.stage !== start.stage ? 'Hold for 9' : 'Hold'} {pause.goldStart}g</button>}
          {floor != null && floor <= limit && <button className="button" onClick={() => compareBank(floor)}>Roll to {floor}g</button>}
        </div>
        {offer && offer.bank < 0 && <small>Level {offer.level} costs {offer.cost}g · short by {-offer.bank}g</small>}
        {nine && <small>{nine.stage === start.stage ? 'Level 9 now' : 'Save for 9 by ' + nine.stage} · {nine.bank}g left before purchases</small>}
        {odds && <small>Rolling at level {odds.level} to {floor}g gives about {odds.chance}% to finish {odds.goal === 2 ? 'both targets' : 'a target'} in {odds.rolls} rolls. Assumes one uncontested pair per named side, standard 19.2 odds and {odds.reserve}g reserved for purchases.</small>}
        <small>Standard interest · {interest(baseline)}g → {interest(bank)}g</small>
      </>}
      {fightBank != null && start.goldEnd != null && start.goldEnd !== fightBank &&
        <small>Round end · {start.goldEnd}g → {alt[from].gold ?? '–'}g with the same post-planning change</small>}
      {start.hpEnd != null && <label>Health left · {health} HP <small>Recorded {start.hpEnd} HP</small>
        <input type="range" min={Math.min(0, start.hpEnd)} max={Math.max(start.hpStart ?? 100, start.hpEnd)} value={health} onChange={e => { setHealth(+e.target.value); pick('hp'); }} />
      </label>}
      <details><summary>How this works</summary><small>This scenario repeats later health and gold changes with one standard interest payment per round. Lines stop at elimination or when a bank can’t cover the recorded changes. Missing readings leave gaps. Fights and placement aren’t predicted. Level 9 assumes survival, 5g plus interest and 2 XP per non-carousel round, with later 19.2 XP bars adjusted by the difference on the visible bar.</small></details>
      <button className="button" onClick={() => { setBank(baseline); setHealth(start.hpEnd ?? 0); }}>Reset assumptions</button>
    </aside>
  </div>;
}

/** Adds one rule to the player's lessons. */
export function SaveRule({ id, rule }: { id: string; rule: string }) {
  const [status, set] = useState<'saving' | 'saved'>();
  const [error, fail] = useState('');
  const save = async () => {
    set('saving');
    fail('');
    try { await request('lessons', 'POST', { recording: id, text: rule }); set('saved'); }
    catch (e) { fail(e instanceof Error ? e.message : String(e)); set(undefined); }
  };
  return <div className="guide-rule">
    <strong>Next game</strong>
    <p>{rule}</p>
    {error && <p role="alert">{error}</p>}
    <button type="button" className="button" disabled={!!status} onClick={() => void save()}>
      {status === 'saved' ? <><Check size={15} />Saved to lessons</> : <><Bookmark size={15} />Save to lessons</>}</button>
    <FocusButton rule={rule} />
  </div>;
}

function Lesson({ id, lesson }: { id: string; lesson: string }) {
  const [text, edit] = useState(lesson);
  const [status, set] = useState('');
  const [error, fail] = useState('');
  async function save() {
    set('saving');
    fail('');
    try { await request('lessons', 'POST', { recording: id, text }); set('saved'); }
    catch (e) { fail(String(e)); set(''); }
  }
  return <div className="guide-stack">
    <label>Practice next game<textarea rows={3} value={text} maxLength={300} onChange={e => { edit(e.target.value); set(''); }} /></label>
    {error && <p role="alert">{error}</p>}
    <button className="button button--primary" disabled={!!status || !text.trim()} onClick={save}>
      {status === 'saved' ? <><Check size={16} />Lesson saved</> : <><Bookmark size={16} />Save lesson</>}
    </button>
  </div>;
}
