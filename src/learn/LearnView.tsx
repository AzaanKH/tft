import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePlace, visit } from '../place';
import { Check, Dices, MessageSquareText } from 'lucide-react';
import { useCapture } from '../capture/useCapture';
import type { ExplorerData } from '../explorer/data';
import type { Board } from '../explorer/engine';
import { BoardDuel } from './BoardDuel';
import { Items, Teammate } from './Drills';
import { canPracticeItems, SlamPractice } from './SlamPractice';
import { hardDuels, trendDeck } from './challenges';
import { RollPractice } from './RollPractice';
import { DecisionRun } from './DecisionRun';
import { LineGuides } from './LineGuides';
import { Openers } from './Openers';
import { Planner } from './Planner';
import { Emblems } from './Emblems';
import { WhoWins } from './WhoWins';
import { guides } from './guides';
import { readyComp, type Comp } from './comps';
import type { Path } from './openings';
import type { Line } from './journey';
import { CopyButton } from '../CopyButton';
import { FixBoard, PlaceBoard } from './Positioning';
import { Practice } from './Practice';
import { duelDeck, indexBoards, itemDeck, shuffled, teammateDeck, type Study } from './study';
import './learn.css';
import './lessons.css';

const modes = [
  { id: 'budget', name: 'Roll budget', skill: 'Play through a game' },
  { id: 'place', name: 'Positioning', skill: 'Place units and answer threats' },
  { id: 'duel', name: 'Board duel', skill: 'Read board strength' },
  { id: 'trio', name: 'Find the third', skill: 'Read comps and trends' },
  { id: 'items', name: 'Item bench', skill: 'Practice item timing' },
] as const;
type Mode = typeof modes[number]['id'];
/** These pages are for looking things up, so they do not count as an exercise. */
const library = [
  { id: 'plan', name: 'Team planner', skill: 'Items, augments and substitutes for a comp' },
  { id: 'emblems', name: 'Emblems', skill: 'What you can play with the emblems you have' },
  { id: 'openers', name: 'Openers', skill: 'Where your first units can go' },
  { id: 'guides', name: 'Line guides', skill: 'How to play six strong lines' },
  { id: 'wins', name: 'Who wins?', skill: 'Compare two late boards' },
] as const;
type Page = Mode | typeof library[number]['id'];
// Keep notes from the retired level exercise in local storage.
type Feedback = Partial<Record<Mode | 'level', { rating?: string; note?: string }>>;
const feedbackKey = 'hexline.learn.feedback.v1';
const ratings = ['Keep it', 'Maybe', 'Pass'];

function loadFeedback() {
  const feedback: Feedback = {};
  try {
    const saved = JSON.parse(localStorage.getItem(feedbackKey) ?? '{}');
    for (const id of [...modes.map(m => m.id), 'level' as const]) {
      const item = saved?.[id];
      if (item) feedback[id] = {
        rating: ratings.includes(item.rating) ? item.rating : undefined,
        note: typeof item.note === 'string' ? item.note : undefined,
      };
    }
  } catch { /* Still allow notes for this session. */ }
  return feedback;
}

function FeedbackBox({ mode, name }: { mode: Mode; name: string }) {
  const [feedback, setFeedback] = useState(loadFeedback);
  const [saved, setSaved] = useState(true);
  const entry = feedback[mode] ?? {};
  function change(update: Feedback[Mode]) {
    const next = { ...feedback, [mode]: { ...entry, ...update } };
    setFeedback(next);
    try {
      localStorage.setItem(feedbackKey, JSON.stringify(next));
      setSaved(true);
    } catch { setSaved(false); }
  }
  const text = ['My Hexline practice feedback', ...modes.map(({ id, name }) =>
    `- ${name} — ${feedback[id]?.rating || 'Unrated'} ${feedback[id]?.note?.trim() || ''}`.trim())].join('\n');
  return <section className="practice-feedback" id="practice-feedback" popover="auto" aria-label="Feedback">
    <h2>How was {name}?</h2>
    <div className="pick">{ratings.map(rating =>
      <button key={rating} aria-pressed={entry.rating === rating}
        onClick={() => change({ rating: entry.rating === rating ? undefined : rating })}>{rating}</button>)}</div>
    <textarea aria-label={`Notes on ${name}`} rows={2} placeholder="What worked? What would you change?"
      value={entry.note ?? ''} onChange={e => change({ note: e.target.value })}/>
    <CopyButton label="Copy all feedback" text={text}/>
    <small>{saved ? 'Notes stay on this device.' : 'Storage unavailable. Copy before leaving.'}</small>
  </section>;
}

function RollTraining({ start, ...props }: Parameters<typeof DecisionRun>[0]) {
  const [lab, setLab] = useState(false);
  useEffect(() => setLab(false), [start]);
  const [visited, setVisited] = useState(false);
  return <>
    <div hidden={lab}><DecisionRun {...props} start={start}/></div>
    <button className="text-button" onClick={() => { setLab(!lab); setVisited(true); }}>
      <Dices size={15}/>{lab ? 'Back to scenarios' : 'Open odds lab'}
    </button>
    {visited && <div hidden={!lab}><RollPractice onComplete={props.onComplete}/></div>}
  </>;
}

function Variants({ labels, children }: { labels: [string, string]; children: [ReactNode, ReactNode] }) {
  const [second, setSecond] = useState(false);
  const [visited, setVisited] = useState(false);
  if (!children[0] || !children[1]) return children[0] || children[1];
  return <>
    <div className="pick lesson-variants" role="group" aria-label="Exercise">
      {labels.map((label, i) => <button key={label} aria-pressed={second === !!i}
        onClick={() => { setSecond(!!i); if (i) setVisited(true); }}>{label}</button>)}
    </div>
    <div hidden={second}>{children[0]}</div>
    {visited && <div hidden={!second}>{children[1]}</div>}
  </>;
}

type ExerciseProps = { data: ExplorerData; study: Study; name: string; source: string; onComplete: () => void };
function Duels({ data, study, ...props }: ExerciseProps) {
  const hard = useMemo(() => hardDuels(data, study.boards), [data, study]);
  return <Variants labels={['Hard', 'Classic']}>
    {hard.length > 0 && <Practice {...props} makeDeck={() => shuffled(hard)}
      render={(pair, round) => <BoardDuel data={data} pair={pair} hard {...round}/>}/>}
    <Practice {...props} makeDeck={() => duelDeck(study.boards)}
      render={(pair, round) => <BoardDuel data={data} pair={pair} {...round}/>}/>
  </Variants>;
}

function Trios({ data, study, ...props }: ExerciseProps) {
  const trends = useMemo(() => trendDeck(data, study), [data, study]);
  return <Variants labels={['Comp read', 'What’s rising?']}>
    <Practice {...props} makeDeck={() => teammateDeck(data, study)}
      render={(question, round) => <Teammate data={data} study={study} question={question} {...round}/>}/>
    {trends.length > 0 && <Practice {...props} makeDeck={() => shuffled(trends)}
      render={(question, round) => <Teammate data={data} study={study} question={question} {...round}/>}/>}
  </Variants>;
}

export function LearnView({ data, boards, compare, active = true }: { /** False while another page is open. */ active?: boolean; data?: ExplorerData; boards: Board[]; /** Your recorded game to open in Who wins? */ compare?: { recording: string } }) {
  const { connection } = useCapture();
  const mode = usePlace<Page>('learn') ?? 'budget';
  const [visited, setVisited] = useState<Page[]>([mode]);
  const guide = usePlace<string>('guide') ?? guides[0].id;
  const setGuide = (id: string) => visit({ guide: id });
  // The back button can open a page too.
  if (!visited.includes(mode)) setVisited([...visited, mode]);
  const [start, setStart] = useState<{ line: Line }>();
  const [done, setDone] = useState<Mode[]>([]);
  const practice = useRef<HTMLDivElement>(null);
  const study = useMemo(() => indexBoards(boards), [boards]);
  // Riot does not allow help with a game while it is played, and these pages could be given its boards, units and gold.
  // The guides and the planner say the same whatever happens in a game, which is allowed. The planner asks for a comp and nothing else.
  // Emblems looks up ranked stats like Explorer does: the player picks what to look up, and nothing is read from the game.
  // Losing the capture service says nothing about the game, so what it said last holds until it is back.
  const [playing, setPlaying] = useState(false);
  const running = connection.status === 'online' ? connection.snapshot.state.gameRunning : playing;
  if (running !== playing) setPlaying(running);
  const paused = playing && mode !== 'guides' && mode !== 'plan' && mode !== 'emblems';
  const current = paused ? undefined : modes.find(m => m.id === mode);
  function select(id: Page) {
    visit({ learn: id });
    practice.current?.scrollIntoView({ block: 'start' });
  }
  useEffect(() => { if (compare) select('wins'); }, [compare]);
  function openGuide(id: string) { setGuide(id); select('guides'); }
  function planComp(path: Path) { visit({ comp: readyComp(path) }); select('plan'); }
  function planTeam(comp: Comp) { visit({ comp }); select('plan'); }
  function practiceLine(line: Line) { setStart({ line }); select('budget'); }
  function drill(id: Mode, name: string) {
    const props = {
      name,
      onComplete: () => { if (!done.includes(id)) setDone([...done, id]); },
      source: data ? `Hexline · ${name} · patch ${data.patch}, generatedAt ${data.generatedAt}, ${boards.length} ranked final boards.` : '',
    };
    if (id === 'budget') return <RollTraining onComplete={props.onComplete} data={data} start={start}
      onGuide={openGuide}/>;
    if (id === 'place') return <Variants labels={['Fix the board', 'Place your board']}>
      <FixBoard data={data} onComplete={props.onComplete}/>
      <PlaceBoard data={data} onComplete={props.onComplete}/>
    </Variants>;
    if (!data) return <div className="practice-empty">
      <h1>Ranked games needed</h1>
      <p>Run <code>npm run kb -- export</code> after crawling matches and reload. Roll budget and Positioning work without match data.</p>
      <button className="button button--primary" onClick={() => select('budget')}>Try Roll budget</button>
    </div>;
    switch (id) {
      case 'duel': return <Duels {...props} data={data} study={study}/>;
      case 'trio': return <Trios {...props} data={data} study={study}/>;
      case 'items': return <Variants labels={['Slam or greed', 'Build quiz']}>
        {canPracticeItems(data) && <SlamPractice data={data} boards={boards} onComplete={props.onComplete}/>}
        <Practice {...props} makeDeck={() => itemDeck(data, study)}
          render={(question, round) => <Items data={data} question={question} {...round}/>}/>
      </Variants>;
    }
  }
  return <div className="practice" ref={practice}>
    <div className="practice-bar">
      <nav className="pick" aria-label="Practice modes">
        {modes.map(({ id, name, skill }) => <button key={id} aria-label={name} aria-description={skill} title={skill} aria-pressed={mode === id}
          onClick={() => select(id)}>
          {name}{done.includes(id) && <Check size={15} aria-label="Tried"/>}
        </button>)}
      </nav>
      <nav className="pick" aria-label="Look things up">
        {library.map(({ id, name, skill }) => <button key={id} aria-pressed={mode === id} title={skill} onClick={() => select(id)}>{name}</button>)}
      </nav>
      <button className="button button--plain" title="Try another mode" aria-label="Try another mode" onClick={() => {
        const other = modes.filter(m => m.id !== mode);
        select((shuffled(other.filter(m => !done.includes(m.id)))[0] ?? shuffled(other)[0]).id);
      }}><Dices size={18}/></button>
      <span className="practice-progress" aria-live="polite">{done.length === modes.length ? 'All modes tried' : `${done.length} of ${modes.length} tried this session`}</span>
      {current && <button className="button" popoverTarget="practice-feedback"><MessageSquareText size={16}/> <span>Feedback</span></button>}
    </div>
    {paused && <div className="practice-empty" role="status">
      <h1>Practice waits for your game</h1>
      <p>Riot doesn't allow an app to help with a game while you play it. This page opens again when the game is over, just as you left it.</p>
      <p className="practice-empty__open"><button className="button button--primary" onClick={() => select('plan')}>Open the team planner</button>
        <button className="button" onClick={() => select('guides')}>Read the line guides</button></p>
    </div>}
    <div className="practice-body" hidden={paused}>
      {modes.map(({ id, name }) => visited.includes(id) && <div key={id} hidden={mode !== id}>{drill(id, name)}</div>)}
      {visited.includes('openers') && <div hidden={mode !== 'openers'}><Openers data={data} onGuide={openGuide} onPractice={practiceLine}/></div>}
      {visited.includes('wins') && <div hidden={mode !== 'wins'}><WhoWins data={data} boards={boards} compare={compare} active={active && !paused} connection={connection}/></div>}
      {mode === 'plan' && <Planner data={data} boards={boards} onGuide={openGuide}/>}
      {mode === 'emblems' && <Emblems data={data} boards={boards} onPlan={planTeam}/>}
      {mode === 'guides' && <LineGuides data={data} boards={boards} id={guide} select={setGuide} practice={practiceLine} plan={planComp}/>}
    </div>
    {current && <FeedbackBox mode={current.id} name={current.name}/>}
  </div>;
}
