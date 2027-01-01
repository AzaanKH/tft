import { useContext, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Expand, EyeOff, Pause, Play, RotateCcw } from 'lucide-react';
import { CHAT_APP_NAME, READ_LATE, type ChatApp, type ChatAppId, type RoundReading, type Timeline } from '../capture/api';
import type { Answer, GuideAction, GuideState, ReplayEvidence, Step } from './guide';
import { opened, reviewed } from './steps';
import { Plays, Recorded } from './GuidePlays';
import { GuideTrace } from './GuideTrace';
import { usePlace, visit } from '../place';
import { TOLD } from '../report/told';
import { useExplorerData } from '../explorer/useExplorerData';
import { immediateLevel, levelOffer, playable, rollState } from './trace';
import { Catalog, Brief, Floor, Impact, initialFloor, ItemPlan, Lineup, questions, ReplayLink, Target } from './GuideVisuals';
import { augmentAt, cutAt, decisionWindow } from './hidden';
import { clock } from './timeline';
import { Stills, VideoGone } from './Stills';
import { request } from './useChat';
import './guided.css';

type Act = (action: GuideAction | 'reset') => void;
const message = (e: unknown) => e instanceof Error ? e.message : String(e);

function useGuide(id: string) {
  const [state, set] = useState<GuideState>();
  const [error, fail] = useState<string>();
  const [pending, wait] = useState(false);
  const current = useRef(0);
  const [failures, retry] = useState(0);
  const path = 'recordings/' + id + '/guided';
  async function load(action?: GuideAction | 'reset') {
    const n = ++current.current;
    if (action) wait(true);
    try {
      const result = await request<GuideState>(path, !action ? 'GET' : action === 'reset' ? 'DELETE' : 'POST', action === 'reset' ? undefined : action);
      if (n === current.current) { set(result); fail(undefined); retry(0); }
    } catch (e) {
      if (n === current.current) {
        fail(message(e));
        if (!action || e instanceof TypeError) retry(count => count + 1);
      }
    } finally { if (n === current.current) wait(false); }
  }
  useEffect(() => { void load(); return () => { current.current++; }; }, [id]);
  useEffect(() => {
    const told = () => void load();
    window.addEventListener(TOLD, told);
    return () => window.removeEventListener(TOLD, told);
  }, [id]);
  useEffect(() => {
    if (pending || (!state?.doing && !state?.judging && !failures)) return;
    // Reconcile via GET only. Never repeat a submitted AI request.
    const resume = () => { if (!document.hidden) void load(); };
    const timer = failures > 4 ? undefined : setTimeout(resume, failures ? 500 * 2 ** failures : 450);
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [state, pending, failures, id]);
  return { state, error, pending, load };
}

export function GuidedReview({ id, timeline, busy, onExit }: { id: string; timeline: Timeline; busy: boolean; onExit: () => void }) {
  const { state, error, pending, load } = useGuide(id);
  // Decisions are places too: the back button goes to the one before.
  const selected = usePlace<number>('step');
  const select = (step: number | undefined, replace = false) => visit({ step }, replace);
  const [returned, restore] = useState<{ index: number; text: string }>();
  const [confirm, reset] = useState(false);
  const catalog = useExplorerData();
  const guide = state?.guide;
  const steps = guide?.steps ?? [];
  const incomplete = steps.findIndex(s => s.call && !reviewed(s));
  const active = incomplete >= 0 ? incomplete : steps.findLastIndex(s => s.call);
  const preparing = steps.findIndex(s => s.index === state?.preparing);
  const waitingForReply = steps.findIndex(s => s.discussion.some(d => !d.reply));
  const pos = selected ?? (preparing >= 0 ? preparing : waitingForReply >= 0 ? waitingForReply : guide?.trace || guide?.skip ? steps.length : active);
  const step = steps[pos];
  const working = !!state?.doing || pending;
  const locked = working || busy || !!state?.unsaved;
  const act: Act = action => {
    if (action !== 'reset' && (action.type === 'stop' || action.type === 'discard') && waitingForReply >= 0) {
      const item = steps[waitingForReply];
      restore({ index: item.index, text: item.discussion.at(-1)!.question });
      select(waitingForReply, true);
    } else if (action !== 'reset' && (action.type === 'ask' || action.type === 'redo' || action.type === 'recoach')) select(steps.findIndex(s => s.index === action.index), true);
    else if (action !== 'reset' && action.type === 'answer') select(steps.findIndex(s => s.index === action.index), true);
    else if (action !== 'reset' && action.type === 'continue' && waitingForReply >= 0) select(waitingForReply, true);
    else select(undefined, true);
    if (action === 'reset' || action.type === 'ask' || action.type === 'redo') restore(undefined);
    reset(false);
    if (action !== 'reset' && !['ask', 'answer', 'recoach'].includes(action.type) && waitingForReply < 0) top.current?.scrollTo?.(0, 0);
    void load(action);
  };
  const advance = () => {
    // The page follows the coach to the next decision. The one that is left stays a step behind it.
    if (waitingForReply < 0 && step) { select(pos, true); select(undefined); }
    act({ type: 'continue' });
  };
  const top = useRef<HTMLElement>(null);
  useEffect(() => { top.current?.scrollTo?.(0, 0); }, [pos, !!step && opened(step)]);
  const unfinished = waitingForReply >= 0 || (!guide?.trace && (!step || !!step.answer && !reviewed(step)));
  const first = timeline.rounds.findIndex(r => r.stage === '2-1');
  return <main className="guided" ref={top}>
    <Catalog.Provider value={catalog.status === 'ready' ? catalog.data : undefined}>
    <div className="guide-page">
      <header className="guide-nav">
        <button className="text-button" onClick={onExit}><ArrowLeft size={17} />Film room</button>
        <nav aria-label="Review progress">
          {steps.map((s, i) => <button key={s.index} className="button button--plain" aria-current={i === pos ? 'step' : undefined}
            disabled={!s.call || (!!guide?.skip && !reviewed(s))} onClick={() => select(i)}>{reviewed(s) && <Check size={15} />}{s.call ? timeline.rounds[s.index].stage : 'Call ' + (i + 1)}</button>)}
          {steps.length > 0 && !guide?.trace && !guide?.skip && <button className="button button--plain" disabled={locked || waitingForReply >= 0}
            title="Skip the questions that are left and see what to change" onClick={() => act({ type: 'trace' })}>Go straight to the trace</button>}
          {guide?.trace && <button className="button button--plain" aria-current={!step ? 'step' : undefined} onClick={() => select(steps.length)}>Trace</button>}
        </nav>
        {(guide || error) && <button className="text-button" disabled={working} onClick={() => reset(!confirm)}><RotateCcw size={15} />Start over</button>}
      </header>
      {confirm && <div className="guide-notice">Delete this guided review and its answers? Saved lessons stay.
        <button className="button" onClick={() => reset(false)}>Cancel</button><button className="button" onClick={() => act('reset')}>Delete review</button></div>}
      {busy && <p className="guide-notice">You can continue this review after your game ends.</p>}
      {error && <div className="guide-notice" role="alert">{error}<button className="button" onClick={() => void load()}>Reload</button></div>}
      {state?.unsaved ? <div className="guide-notice" role="alert">Your answer is in memory. Save before closing Hexline.
        <button className="button" onClick={() => void load()}>Retry save</button>
      </div> : state?.problem && <p className="guide-notice" role="alert">{state.problem}</p>}
      {state?.archived && <details className="guide-list">
        <summary>The video reading changed. View your earlier answers. Starting again will archive this copy.</summary>
        {state.archived.steps.map(s => s.answer && <p key={s.index}><b>{s.call?.question}</b>
          {s.answer.choice == null ? s.answer.play : s.call?.options[s.answer.choice]?.label} · {s.answer.reason} {s.lens?.observed}</p>)}
        {state.archived.trace && <p>{state.archived.trace.story}</p>}
      </details>}
      {state?.doing && <div role="status" className="guide-notice"><i className="guide-pulse" />{state.doing}… <button disabled={pending} className="button" onClick={() => act({ type: 'stop' })}>Stop</button></div>}
      {guide && unfinished && !working && !error && !state?.unsaved && <div className="guide-notice">Your progress is saved. <button className="button" disabled={busy} onClick={advance}>{waitingForReply >= 0 ? 'Retry question' : 'Resume review'}</button>
        {waitingForReply >= 0 && <button className="button" onClick={() => act({ type: 'discard' })}>Discard question</button>}</div>}
      {guide?.trace && (guide.stale || !guide.trace.improve) && !working && waitingForReply < 0 && <div className="guide-notice">{guide.stale ? 'Trace predates your latest coaching.' : 'This Trace is from before it showed what to change.'}
        <button className="button" disabled={locked} onClick={() => act({ type: 'rebuild' })}>Update Trace with AI</button>
      </div>}
      {!state && !error && <p role="status">Opening review…</p>}
      {state && !step && !guide?.trace && <div className="guide-columns guide-intro">
        <div>
          <span className="guide-kicker">Guided review</span>
          {guide?.skip ? <>
            <h1>Straight to the trace</h1>
            <p>{steps.length ? steps.filter(reviewed).length + ' of ' + steps.length + ' decisions are read.' : 'The coach is picking the decisions that mattered.'} The trace opens here when it is ready.</p>
          </> : <>
            <h1>What would you play?</h1>
            <p>Pause at the decisions that shaped this game. Make your call before you see what happened.</p>
          </>}
          <Replay id={id} round={timeline.rounds[Math.max(0, first)]} second={cutAt(timeline, Math.max(0, first)).second} />
        </div>
        <aside className="guide-card">
          <h2>Review this recording</h2>
          <div className="guide-list">
            <p><b>01 &nbsp; Call</b>Pick a play and explain what you’re playing for.</p>
            <p><b>02 &nbsp; Lens</b>Compare every way to play it, then watch what you did.</p>
            <p><b>03 &nbsp; Trace</b>See what to change, and save it for your next game.</p>
          </div>
          {!guide ? <ChooseApp act={act} locked={locked} /> : <p>Review with {CHAT_APP_NAME[guide.app]}</p>}
        </aside>
      </div>}
      {step && !step.call && <div className="guide-columns"><ReplayPreview id={id} timeline={timeline} step={step} /></div>}
      {step?.call && <Decision replay={state?.replay?.[step.index]} finish={incomplete >= 0 && incomplete < pos ? timeline.rounds[steps[incomplete].index].stage : undefined} draft={returned?.index === step.index ? returned.text : undefined} key={step.index + '-' + step.second} lineups={state?.lineups ?? {}} canRedo={incomplete < 0 && waitingForReply < 0} id={id} timeline={timeline} step={step} act={act} locked={locked || waitingForReply >= 0}
        latest={pos === active && !guide?.trace} last={pos === steps.length - 1} next={() => incomplete >= 0 && incomplete < pos ? select(incomplete) : steps[pos + 1]?.call ? select(pos + 1) : guide?.trace ? select(undefined) : advance()} />}
      {guide?.trace && !step && <GuideTrace items={state?.items} judging={state?.judging} locked={locked} judge={() => { void load({ type: 'items' }); }}
        video={(index, second) => <Replay id={id} round={timeline.rounds[index]} second={second} revealed />} replay={state?.replay} lineups={state?.lineups ?? {}} id={id} guide={guide} trace={guide.trace} timeline={timeline} revisit={(position, question) => {
        if (question) restore({ index: steps[position].index, text: question });
        select(position);
      }} />}
    </div>
  </Catalog.Provider></main>;
}

function ChooseApp({ act, locked }: { act: Act; locked: boolean }) {
  const [apps, setApps] = useState<ChatApp[]>();
  const [preload, enable] = useState(true);
  const [picked, pick] = useState<ChatAppId>();
  const [error, fail] = useState<string>();
  const check = () => {
    fail(undefined);
    request<ChatApp[]>('chat/apps').then(setApps).catch(e => fail(message(e)));
  };
  useEffect(check, []);
  const app = apps?.find(a => a.id === picked && !a.problem) ?? apps?.find(a => !a.problem);
  return <>
    {!apps && !error && <p role="status">Checking your AI apps…</p>}
    {error && <p role="alert">{error}</p>}
    <div className="guided-actions">{apps?.map(a => <button key={a.id} className="button" aria-pressed={a.id === app?.id} disabled={!!a.problem} onClick={() => pick(a.id)}>{CHAT_APP_NAME[a.id]}</button>)}</div>
    {apps?.filter(a => a.problem).map(a => <small key={a.id}>{CHAT_APP_NAME[a.id]} · {a.problem}</small>)}
    {app ? <>
      <small>Starting sends this game’s readings, selected frames (including visible names) and your answers to {CHAT_APP_NAME[app.id]}. Typically 12–18 requests plus follow-ups. {app.billed ? 'Your account may be billed per request.' : 'Uses your account limits.'} Progress is saved on this PC.</small>
      <label className="guide-opt"><input type="checkbox" checked={preload} onChange={e => enable(e.target.checked)} />Prepare the coach’s answers and the next decision while I think</label>
      <button className="button button--primary" disabled={locked} onClick={() => act({ type: 'start', app: app.id, preload })}>Start guided review <ArrowRight size={17} /></button>
      <button className="button" disabled={locked} onClick={() => act({ type: 'start', app: app.id, preload, skip: true })}>Go straight to the trace</button>
    </> : (apps || error) && <button className="button" onClick={check}>Check again</button>}
  </>;
}

function ReplayPreview({ id, timeline, step }: { id: string; timeline: Timeline; step: Step }) {
  return <div><Replay id={id} round={timeline.rounds[step.index]} second={step.second} opening={decisionWindow(timeline, step.index).opening} /></div>;
}

function Decision({ id, timeline, step, act, locked, latest, last, next, lineups, canRedo, draft, finish, replay }: {
  draft?: string; finish?: string; replay?: ReplayEvidence;
  lineups: NonNullable<GuideState['lineups']>; canRedo: boolean;
  id: string; timeline: Timeline; step: Step; act: Act; locked: boolean; latest: boolean; last: boolean; next: () => void;
}) {
  const { index, second, call, answer, lens } = step;
  const round = timeline.rounds[index];
  const at = cutAt(timeline, index, second).visible.rounds.at(-1)!;
  const { opening, pause } = decisionWindow(timeline, index);
  /** Answered, or skipped on the way to the trace. */
  const shown = opened(step);
  const current = shown ? Math.max(pause, second) : second;
  const previous = timeline.rounds.slice(0, index).findLast(r => r.board);
  const nextRound = timeline.rounds[index + 1];
  const nextBuy = replay?.nextBuy;
  const nextBoard = shown && nextBuy && nextRound?.board && replay.newWithoutPurchase.length
    ? { stage: nextBuy.stage, at: nextRound.board.at + READ_LATE, name: nextBuy.name } : undefined;
  const lineup = timeline.rounds.slice(0, index).map((_, i) => lineups[i]).findLast(Boolean) ?? [];
  const shop = timeline.shops?.findLast(s => s.at >= round.start - .5 && s.at <= second)?.cards ?? [];
  const targets = [...lineup.map(([name]) => name), ...call?.drops ?? [], ...shop];
  const lastReply = useRef<HTMLDivElement>(null);
  const previousReply = useRef(step.discussion.at(-1));
  const latestReply = step.discussion.at(-1);
  useEffect(() => {
    const prev = previousReply.current;
    if (latestReply && (latestReply.question !== prev?.question || latestReply.reply !== prev?.reply)) {
      lastReply.current?.scrollIntoView?.({ block: 'center' });
    }
    previousReply.current = latestReply;
  }, [latestReply]);
  const done = reviewed(step);
  /** The comparison was made from what the coach could see. */
  const otherLoot = !!step.assessment?.plays && !step.refreshed && !!answer?.loot && answer.loot !== 'None' && answer.loot !== call?.drops?.join(', ');
  const oldCoaching = done && !otherLoot && (!step.assessment?.plays || step.refreshed === false);
  const [question, write] = useState(draft ?? '');
  useEffect(() => { write(draft ?? ''); }, [step.discussion.length, draft]);
  const play = answer?.choice === undefined ? answer?.play : call!.options[answer.choice].label;
  const pending = step.discussion.some(d => !d.reply);
  return <>
    <div className="guide-heading">
      <span className="guide-kicker">{round.stage} &nbsp; / &nbsp; {shown ? 'Lens' : 'Call'}</span>
      <h1>{answer ? play : call!.question}</h1>
    </div>
    <div className="guide-columns">
      <div className="guide-left">
        <Replay id={id} round={round} nextBoard={nextBoard} second={current} opening={opening} prior={previous} revealed={shown} evidence={lens?.second}
          buys={shown ? timeline.shops?.flatMap(s => s.bought.flatMap(([i, when]) => when >= current && when < (round.board?.at ?? round.end) && s.cards[i] ? [{ name: s.cards[i], when }] : [])) : undefined} />
        <Lineup before={lineup} after={shown ? lineups[index] : undefined} />
        {shown && <div className="guide-facts">
          <b>Round end</b>
          {round.levelEnd != null && <span>Level {at.levelStart ?? '–'} → {round.levelEnd}</span>}
          {round.goldEnd != null && <span>{at.goldStart ?? '–'} → {round.goldEnd}g</span>}
          {round.hpEnd != null && <span>{at.hpStart ?? '–'} → {round.hpEnd} HP</span>}
        </div>}
        {lens && <Brief text={lens.focus} />}
      </div>
      <aside className="guide-card">
        {!shown ? <>
          <div className="guide-facts">
            {at.levelStart != null && <span>Level {at.levelStart}</span>}
            {at.goldStart != null && <span>{at.goldStart}g</span>}
            {at.hpStart != null && <span>{at.hpStart} HP</span>}
            {call?.xp && call.xp.have < call.xp.need && <span>{call.xp.have}/{call.xp.need} XP</span>}
          </div>
          <MakeCall at={at} targets={targets} step={step} act={act} locked={locked} />
        </> : <>
          {answer && <div><small>Your reasoning</small><Brief text={answer.reason} />
            <small>{[answer.loot && (answer.lootSource ?? 'Reward') + ' · ' + answer.loot, answer.frontline && 'Frontline · ' + answer.frontline, answer.backline && 'Backline · ' + answer.backline,
              answer.stop && 'Stop after ' + answer.stop, answer.floor != null && 'Keep ' + answer.floor + 'g', answer.items].filter(Boolean).join(' / ')}</small></div>}
          <ReplayLink replay={replay} level={round.levelEnd} />
          {oldCoaching && <div className="guide-floor">
            <b>{step.refreshed === false ? 'Coaching predates your correction' : 'Older coaching'}</b>
            <small>Keep your play and discussion. Update the analysis with two AI requests.</small>
            {canRedo ? <button className="button" disabled={locked} onClick={() => act({ type: 'recoach', index })}>Update coaching</button>
              : <small>Finish the open decision or question first.</small>}
          </div>}
          {otherLoot && <div className="guide-floor">
            <b>You added a reward</b>
            <small>The coach compared these plays before you named {answer?.loot}. Checking them again takes two AI requests.</small>
            {canRedo ? <button className="button" disabled={locked} onClick={() => act({ type: 'recoach', index })}>Compare again</button>
              : <small>Finish the open decision or question first.</small>}
          </div>}
          {(!step.assessment || step.assessment.plays) && <><Plays step={step} /><Recorded step={step} id={id} stage={round.stage} /></>}
          <Impact step={step} at={at} timeline={timeline} />
          {done && <>
            {!pending && <button className="button button--primary" disabled={locked && latest} onClick={next}>{finish ? 'Finish ' + finish : last ? 'See game trace' : 'Next decision'} <ArrowRight size={16} /></button>}
            {step.discussion.map((d, i) => <div className="guide-list" key={i} ref={d === latestReply ? lastReply : undefined}>
              <b>{d.question}</b>
              {d === latestReply ? <p aria-live="polite">{d.reply ?? (locked ? 'Checking the footage…' : 'Reply paused. Retry or discard above.')}</p>
                : d.reply && <Brief text={d.reply} />}
            </div>)}
            {!pending && <div className="guide-stack"><b>Ask about it</b>
              <div className="guide-options">{questions(step, at, replay).map(q => <button key={q} disabled={locked} onClick={() => act({ type: 'ask', index, question: q })}>{q}<ArrowRight size={15} /></button>)}</div>
            </div>}
            {!pending && <details open={!!draft || undefined}><summary>Ask your own question</summary><form className="guide-stack" onSubmit={e => {
              e.preventDefault();
              if (!locked && question.trim()) act({ type: 'ask', index, question });
            }}>
              <label>Challenge this read or ask about a different play
                <textarea disabled={locked} maxLength={750} value={question} onChange={e => write(e.target.value)} placeholder="What if I made Giant Slayer here?" /></label>
              <button className="button" disabled={locked || !question.trim()}>Ask the coach</button>
            </form></details>}
            {canRedo && <details><summary>Try this decision again</summary>
              <p>A fresh AI question replaces this call and its discussion. Other rounds stay saved. You can regenerate Trace afterwards.</p>
              <button className="button" disabled={locked} onClick={() => act({ type: 'redo', index })}>Refresh this call</button></details>}
          </>}
        </>}
      </aside>
    </div>
  </>;
}

function MakeCall({ step, act, locked, at, targets }: { at: RoundReading; targets: string[]; step: Step; act: Act; locked: boolean }) {
  const [selected, select] = useState<number>();
  const data = useContext(Catalog);
  const guessed = step.call?.drops?.join(', ') ?? '';
  const [loot, setLoot] = useState(step.reward?.detail);
  const [source, setSource] = useState<Answer['lootSource']>(step.reward?.source);
  const hasReward = !!loot?.trim() && !/^none$/i.test(loot.trim());
  const mentioned = /\b(orbs?|loot|augment|new bench|new units?|rewards?)\b/i.test(step.call!.question);
  const offer = levelOffer(at, step.call?.xp);
  const double = levelOffer(at, step.call?.xp, 2);
  const lootUnits = (loot ?? '').split(',').map(n => n.trim()).filter(n => n && data?.units.some(u => u.name.toLowerCase() === n.toLowerCase()));
  const suggested = (names?: string[]) => [...(names?.length ? names : targets), ...lootUnits];
  const push = double && double.bank >= 0 && hasReward && !step.call!.options.some((o, i) =>
    immediateLevel(o) === double.level && playable(step.call!, at, i))
    ? 'Check level ' + double.level + ' for an early trait unlock' : undefined;
  function changeLoot(value?: string) {
    setLoot(value);
    if (value === 'None') setSource(undefined);
    if (selected === -2 && (!value?.trim() || /^none$/i.test(value.trim()))) select(undefined);
  }
  const [drafts, setDrafts] = useState<Record<number, Answer>>({});
  const answer: Answer = selected === undefined ? { reason: '' } : drafts[selected] ??
    (selected < 0 ? { play: '', reason: '' } : { choice: selected, reason: '', ...initialFloor(step.call!.options[selected].label, at.goldStart) });
  const update = (fields: Partial<Answer>) => {
    if (selected !== undefined) setDrafts({ ...drafts, [selected]: { ...answer, ...fields } });
  };
  const options = step.call!.options;
  const option = answer.choice === undefined ? undefined : options[answer.choice];
  const plannedLevel = selected === -2 ? double?.level : answer.plannedLevel;
  const rolling = rollState(at, step.call, { ...answer, plannedLevel });
  const overBudget = answer.floor != null && rolling.goldStart != null && answer.floor > rolling.goldStart;
  const custom = answer.play !== undefined;
  const both = !!(answer.frontline?.trim() && answer.backline?.trim());
  const pair = (label: string, field: 'frontCost' | 'backCost') => {
    const name = field === 'frontCost' ? answer.frontline : answer.backline;
    const price = data?.units.find(u => u.name === name)?.cost;
    if (price && price <= 5) return <button className="button guide-pair" type="button" aria-pressed={answer[field] === price}
      onClick={() => update({ [field]: answer[field] ? undefined : price })}>
      {answer[field] && <Check size={14} />}One {name} away · reserve {price}g</button>;
    return <label>{label} pair cost
    <select value={answer[field] ?? ''} onChange={e => update({ [field]: +e.target.value || undefined })}>
      <option value="">No confirmed pair</option>
      {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}g · one copy needed</option>)}
    </select>
    </label>;
  };
  return <form className="guide-stack" onSubmit={e => {
    e.preventDefault();
    act({ type: 'answer', index: step.index, answer: { ...answer, loot: loot?.trim() || undefined, lootSource: hasReward ? source : undefined, plannedLevel, stop: both ? answer.stop ?? 'either' : undefined } });
  }}>
    <details open={(!step.reward && (!!guessed || !!step.call?.unidentifiedDrops || mentioned)) || undefined}>
      <summary>Rewards {loot && '· ' + (source ? source + ' · ' : '') + loot}</summary>
      {!hasReward && loot !== 'None' && (step.call?.unidentifiedDrops || (mentioned && !guessed)) ?
        <p>Which units did you get? {step.call?.unidentifiedDrops ? step.call.unidentifiedDrops + ' unidentified.' : 'Name any that changed your plan.'}</p> : null}
      <div className="guided-actions">{(['Augment', 'Orb', 'Other'] as const).map(s =>
        <button className="button" key={s} type="button" aria-pressed={source === s} onClick={() => {
          if (loot === 'None') setLoot(undefined);
          setSource(source === s ? undefined : s);
        }}>{s}</button>)}
        <button type="button" className="button" aria-pressed={loot === 'None'} onClick={() => changeLoot(loot === 'None' ? undefined : 'None')}>No drops</button>
      </div>
      {guessed && <div className="guided-actions"><small>Coach’s guess · {guessed}</small>
        <button type="button" className="button" aria-pressed={loot === guessed} disabled={guessed.length > 150} onClick={() => changeLoot(guessed)}>Confirm</button></div>}
      {!!data?.units.length && <label>Add a reward unit<select value="" onChange={e => changeLoot([loot === 'None' ? undefined : loot, e.target.value].filter(Boolean).join(', '))}>
        <option disabled value="">Choose a champion…</option>
        {[...data.units].sort((a, b) => a.name.localeCompare(b.name)).map(u =>
          <option key={u.id} value={u.name} disabled={(loot?.length ?? 0) + u.name.length + 2 > 150}>{u.name} · {u.cost}g</option>)}
      </select></label>}
      <label>Confirm or correct the loot<input maxLength={150} value={loot ?? ''} onChange={e => changeLoot(e.target.value)} placeholder="Units, items or gold you picked up" /></label>
    </details>
    <div className="guide-options">
      {options.map((o, i) => playable(step.call!, at, i) && <button type="button" key={i} aria-pressed={i === answer.choice} onClick={() => select(i)}>{o.label}{i === answer.choice && <Check size={17} />}</button>)}
      {push && <button type="button" aria-pressed={selected === -2} onClick={() => {
        setDrafts({ ...drafts, [-2]: drafts[-2] ?? { play: push, reason: '' } });
        select(-2);
      }}>{push}</button>}
      <button type="button" aria-pressed={selected === -1} onClick={() => select(-1)}>My own play</button>
    </div>
    {selected === -1 && <input aria-label="My own play" maxLength={150} placeholder="What would you do?" value={answer.play} onChange={e => update({ play: e.target.value })} />}
    {offer && <div className="guide-offer"><b>Level {offer.level} · {offer.cost}g</b><small>{offer.bank < 0 ? -offer.bank + 'g short' : offer.bank + 'g left · ' + offer.interestLost + ' interest lost'}</small></div>}
    {double && double.bank >= 0 && <div className="guide-offer">
      <b>Level {double.level} · ~{double.cost}g</b><small>~{double.bank}g left · {double.interestLost} interest lost · estimated</small>
    </div>}
    {(option || custom) && <>
      <label htmlFor="guide-why">What’s driving your decision?</label>
      {selected === -2 && <div className="guided-actions">{['Field the new unit', 'Unlock my carry earlier', 'Reach a trait breakpoint'].map(reason =>
        <button key={reason} type="button" className="button" aria-pressed={reason === answer.reason} onClick={() => update({ reason })}>{reason}</button>)}</div>}
      {option && <div className="guided-actions">{option.reasons.map((reason, i) => <button key={i} type="button" className="button" aria-pressed={reason === answer.reason} onClick={() => update({ reason })}>{reason}</button>)}</div>}
      <textarea id="guide-why" maxLength={750} placeholder="Choose a reason or explain your line…" value={answer.reason} onChange={e => update({ reason: e.target.value })} />
      <details open={option?.kind === 'roll' || undefined}>
        <summary>Roll targets &amp; gold floor</summary>
        <div className="guide-stack">
          {selected === -1 && at.levelStart && <label>Level when you roll
            <select value={plannedLevel ?? ''} onChange={e => update({ plannedLevel: +e.target.value || undefined })}>
              <option value="">Choose for roll estimates</option>
              <option value={at.levelStart}>Stay at level {at.levelStart}</option>
              {offer && offer.bank >= 0 && <option value={offer.level}>Level {offer.level} · {offer.bank}g left</option>}
              {double && double.bank >= 0 && <option value={double.level}>Level {double.level} · ~{double.bank}g left</option>}
            </select>
          </label>}
          <div className="guide-roles"><div>
          <Target label="Frontline upgrades" names={suggested(step.call?.frontline)} value={answer.frontline} onChange={frontline => update({ frontline, frontCost: undefined })} />
          {answer.frontline?.trim() && !answer.frontline.includes(',') && pair('Frontline', 'frontCost')}
          </div><div>
          <Target label="Backline upgrades" names={suggested(step.call?.backline)} value={answer.backline} onChange={backline => update({ backline, backCost: undefined })} />
          {answer.backline?.trim() && !answer.backline.includes(',') && pair('Backline', 'backCost')}
          </div></div>
          {both && <label>Stop rolling after<select value={answer.stop ?? 'either'} onChange={e => update({ stop: e.target.value as Answer['stop'] })}><option value="either">Either side hits</option><option value="both">Both sides hit</option></select></label>}
          {rolling !== at && <small>Level {rolling.levelStart} · {rolling.goldStart}g after XP</small>}
          <Floor showBudget={selected !== -1 || plannedLevel != null} bank={rolling.goldStart} floor={answer.floor} set={floor => update({ floor })} />
        </div>
      </details>
      <ItemPlan builds={step.call?.builds ?? []} value={answer.items} set={items => update({ items })} />
    </>}
    {overBudget && <small>Choose a floor within your remaining gold after XP.</small>}
    <button className="button button--primary" disabled={locked || overBudget || (!option && !answer.play?.trim()) || !answer.reason.trim()}>Lock in &amp; reveal <ArrowRight size={16} /></button>
  </form>;
}

function Replay({ id, round, second, revealed, evidence, prior, opening, buys, nextBoard }: {
  nextBoard?: { stage: string; at: number; name: string };
  prior?: RoundReading; opening?: number; buys?: { name: string; when: number }[]; id: string; round: RoundReading; second: number; revealed?: boolean; evidence?: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  const gone = useContext(VideoGone);
  const augment = opening == null ? undefined : augmentAt(round, opening, second);
  const [expanded, expand] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const exit = (e: KeyboardEvent) => { if (e.key === 'Escape') expand(false); };
    document.addEventListener('keydown', exit);
    return () => document.removeEventListener('keydown', exit);
  }, [expanded]);
  async function toggle(player: HTMLElement) {
    if (expanded) return expand(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.fullscreenEnabled && player.requestFullscreen) await player.requestFullscreen();
      else expand(true);
    } catch { expand(!document.fullscreenElement); }
  }
  const [zoom, focusBench] = useState(false);
  const [ready, show] = useState(false);
  const [error, fail] = useState(false);
  const [time, mark] = useState(second);
  const [playing, play] = useState(false);
  const preview = nextBoard && time >= round.end;
  const seek = (at: number) => {
    const el = ref.current;
    if (gone) mark(at);
    else if (el) { el.pause(); el.currentTime = at; mark(at); }
  };
  useEffect(() => { if (gone || ref.current?.readyState) seek(second); }, [second, revealed, gone]);
  // A timeupdate can be nearly a second of video late at 3× speed.
  useEffect(() => {
    const video = ref.current;
    if (!playing || !video) return;
    let frame = requestAnimationFrame(function check() {
      if (!revealed || video!.currentTime >= round.end - .1) seek(second);
      else frame = requestAnimationFrame(check);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, revealed, second, round.end]);
  return <>
    <div className={'guide-player' + (expanded ? ' guide-expanded' : '')}>
      <div className="guide-video">
        {gone ? <div className="guide-still" style={{ transform: zoom ? 'scale(1.48)' : undefined, transformOrigin: '50% 88%' }}><Stills id={id} second={time} /></div> : <video ref={ref} muted playsInline disablePictureInPicture preload="auto" src={'/api/recordings/' + id + '/video'}
          style={{ transform: zoom ? 'scale(1.48)' : undefined, transformOrigin: '50% 88%', visibility: ready ? 'visible' : 'hidden' }} onLoadedMetadata={() => seek(second)} onSeeked={() => show(true)}
          onPlay={() => play(true)} onPause={() => play(false)} onError={() => fail(true)}
          onTimeUpdate={e => {
            const t = e.currentTarget.currentTime;
            if (nextBoard && e.currentTarget.paused && Math.abs(t - nextBoard.at) < .1) mark(t);
            else if (t >= round.end || (!revealed && t > second + .1)) seek(second);
            else mark(t);
          }} />}
        {!gone && (error || !ready) && <span>{error ? 'Could not open this recording.' : 'Opening the board…'}</span>}
        <button aria-label="Toggle full screen" className="button" onClick={e => void toggle(e.currentTarget.closest<HTMLElement>('.guide-player')!)}><Expand size={17} /></button>
      </div>
      <div className="guide-controls">
        {revealed && !preview && !gone && <button className="button" disabled={!ready} aria-label={playing ? 'Pause round' : 'Play round'} onClick={() => playing ? ref.current?.pause() : void ref.current?.play().catch(() => fail(true))}>{playing ? <Pause size={15} /> : <Play size={15} />}</button>}
        <b>{preview ? nextBoard.stage : time < round.start ? prior?.stage : round.stage} · {clock(Math.floor(time))}</b>
        {preview ? <button className="button" onClick={() => seek(second)}>Back to {round.stage}</button> : !revealed ? <span><EyeOff size={16} />Outcome hidden</span> : <>
          <input aria-label="Round playback" type="range" min={round.start} max={round.end - .1} step=".1" value={time} onChange={e => seek(+e.target.value)} />
          {!gone && <select aria-label="Playback speed" defaultValue="1" onChange={e => { ref.current!.playbackRate = +e.target.value; }}>{[1, 1.5, 2, 3].map(n => <option key={n} value={n}>{n}×</option>)}</select>}
        </>}
      </div>
    {(revealed || prior?.board || opening != null) && <div className="guided-actions guide-seeks">
      <button className="button" aria-pressed={zoom} onClick={() => focusBench(!zoom)}>{zoom ? 'Full board' : 'Zoom bench'}</button>
      {nextBoard && <button className="button" aria-pressed={!!preview} onClick={() => { focusBench(false); seek(nextBoard.at); }}>Next board · {nextBoard.stage} after {nextBoard.name}</button>}
      {augment != null && <button className="button" onClick={() => { focusBench(false); seek(augment); }}>Augments · {clock(augment)}</button>}
      {prior?.board && <button className="button" onClick={() => seek(prior.board!.at + READ_LATE)}>Last board · {prior.stage}</button>}
      {opening != null && second - opening >= 1 && <button className="button" onClick={() => seek(opening)}>Opening · {clock(opening)}</button>}
      <button className="button" aria-pressed={Math.abs(time - second) < .08} onClick={() => seek(second)}>Decision · {clock(Math.floor(second))}</button>
      {revealed && <>
      {round.board && <button className="button" onClick={() => seek(round.board!.at + READ_LATE)}>Board · {clock(round.board.at)}</button>}
      {evidence != null && <button className="button" onClick={() => seek(evidence === round.board?.at ? evidence + READ_LATE : evidence)}>Coach’s cue · {clock(evidence)}</button>}
      </>}
    </div>}
    </div>
    {!revealed && opening != null && second - opening >= 2 && <label className="guide-scrub">Inspect rewards &amp; bench
      <input type="range" min={augment ?? opening} max={second} step=".1" value={Math.max(augment ?? opening, time)} onChange={e => seek(+e.target.value)} />
    </label>}
    {!preview && revealed && !!buys?.length && <div className="guided-actions guide-buys"><small>Purchases</small>{buys.map(({ name, when }, i) =>
      <button key={i} className="button" onClick={() => seek(Math.min(when + .2, round.end - .1))}>{name} · {clock(when)}</button>)}</div>}
  </>;
}
