import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, CircleHelp, RotateCcw, X } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import { HexArt, HexBoard } from './HexBoard';
import { move, placements, puzzles, setups, solve, solved, type Piece } from './hexes';

const guideLink = 'https://mobalytics.gg/tft/guides/positioning';
type Props = { data?: ExplorerData; onComplete: () => void };

/** One line of a checklist. `state` is undefined until it has been checked. */
function Item({ state, text, note, onHover }: { state?: boolean; text: string; note?: string; onHover?: (on: boolean) => void }) {
  return <li data-state={state === undefined ? 'open' : state ? 'yes' : 'no'} onPointerEnter={() => onHover?.(true)} onPointerLeave={() => onHover?.(false)}>
    <span>{state === undefined ? <i/> : state ? <Check size={16} aria-label="Yes"/> : <X size={16} aria-label="Not yet"/>}</span>
    <div><b>{text}</b>{note && <p>{note}</p>}</div>
  </li>;
}

function useFocusOn(when: boolean) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (when) ref.current?.focus({ preventScroll: true }); }, [when]);
  return ref;
}

export function PlaceBoard({ data, onComplete }: Props) {
  const [index, setIndex] = useState(0);
  const setup = setups[index];
  const guide = placements[setup.line] as Piece[];
  const empty = useMemo(() => guide.map(p => ({ ...p, hex: -1 })), [guide]);
  const [board, setBoard] = useState<Piece[]>(empty);
  const [picked, pick] = useState<string>();
  const [checked, setChecked] = useState<Piece[]>();
  const [shown, setShown] = useState(false);
  const [lit, setLit] = useState<string[]>([]);
  const waiting = board.filter(p => p.hex < 0);
  const results = checked && setup.rules.map(rule => ({ rule, ok: rule.test(checked) }));
  const right = results?.filter(r => r.ok).length ?? 0;
  const heading = useFocusOn(!!checked);
  function open(next: number) {
    setIndex(next);
    setBoard(placements[setups[next].line].map(p => ({ ...p, hex: -1 })));
    pick(undefined); setChecked(undefined); setShown(false); setLit([]);
  }
  function place(name: string, hex: number) {
    const next = move(board, name, hex);
    setBoard(next); setChecked(undefined);
    // Hand over the next unit, so a whole board goes down one click at a time.
    pick(board.find(p => p.name === name)!.hex < 0 ? next.find(p => p.hex < 0)?.name : undefined);
  }
  return <div className="position">
    <div className="position-side">
      <h1>Place {setup.title}</h1>
      <p>Pick a unit, then a hex. The front row is at the top.</p>
      <div className="position-comps" role="group" aria-label="Choose a comp">{setups.map((s, i) =>
        <button key={s.line} aria-pressed={i === index} aria-label={s.title} title={s.title} onClick={() => open(i)}><HexArt data={data} name={s.carry}/></button>)}</div>
      {!checked && waiting.length > 0 && <ul className="position-tray" aria-label="Units to place">{waiting.map(p => <li key={p.name}>
        <button aria-pressed={picked === p.name} title={[p.name, ...(p.items ?? [])].join(', ')} draggable
          onClick={() => pick(picked === p.name ? undefined : p.name)}
          onDragStart={event => { event.dataTransfer?.setData('text/plain', p.name); pick(p.name); }}>
          <HexArt data={data} name={p.name}/>{p.name}
        </button></li>)}</ul>}
      {results && <section className="position-result" aria-label="Placement check">
        <h2 ref={heading} tabIndex={-1}>{right === results.length ? 'Everything is where the guides want it' : `${right} of ${results.length} in place`}</h2>
        <div className="pick" role="group" aria-label="Whose placement">
          <button aria-pressed={!shown} onClick={() => setShown(false)}>Your board</button>
          <button aria-pressed={shown} onClick={() => setShown(true)}>Guide’s board</button>
        </div>
        <ul className="position-list">{results.map(({ rule, ok }) => <Item key={rule.text} state={ok} text={rule.text} note={rule.why}
          onHover={on => setLit(on ? rule.units : [])}/>)}</ul>
      </section>}
      <div className="position-actions">
        {checked && right === setup.rules.length
          ? <button className="button button--primary" onClick={() => open((index + 1) % setups.length)}>Next comp <ArrowRight size={16}/></button>
          : <button className="button button--primary" disabled={waiting.length > 0 || !!checked} onClick={() => { setChecked(board); setShown(false); pick(undefined); onComplete(); }}>
            {checked ? 'Move a unit to try again' : 'Check my board'}</button>}
        <button className="button button--plain" onClick={() => open(index)} disabled={waiting.length === board.length}><RotateCcw size={16}/> Start over</button>
      </div>
    </div>
    <div className="position-field">
      <HexBoard data={data} you={shown ? guide : board} picked={picked} onPick={shown ? undefined : pick} onPlace={shown ? undefined : place}
        named={board.map(p => p.name)} lit={lit}/>
      <p className="position-source">
        {shown ? 'This is one good placement, from TFT Academy. Yours can differ and still pass every check.' : 'The checks come from TFT Academy, Mobalytics and BunnyMuffins, patch 19.2.'}
        {' '}<a href={guideLink} target="_blank" rel="noreferrer">Read the positioning guide</a>
      </p>
    </div>
  </div>;
}

export function FixBoard({ data, onComplete }: Props) {
  const [index, setIndex] = useState(0);
  const puzzle = puzzles[index];
  const [board, setBoard] = useState(puzzle.you);
  const [picked, pick] = useState<string>();
  const [tried, setTried] = useState(false);
  const [checked, setChecked] = useState<Piece[]>();
  const [answered, setAnswered] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const won = !!checked && solved(puzzle, checked);
  const heading = useFocusOn(won);
  function open(next: number) {
    setIndex(next); setBoard(puzzles[next].you);
    pick(undefined); setTried(false); setChecked(undefined); setAnswered(false);
  }
  function check(next = board, mine = true) {
    setChecked(next); setTried(true); pick(undefined); onComplete();
    if (mine && solved(puzzle, next) && !done.includes(puzzle.id)) setDone([...done, puzzle.id]);
  }
  const marks = tried ? puzzle.reach(board) : undefined;
  return <div className="position position--fix">
    <div className="position-side">
      <h1>{puzzle.title}</h1>
      <p>{puzzle.story}</p>
      <ul className="position-list" aria-label="Goals">{puzzle.goals.map(goal => {
        const result = checked && goal.test(checked);
        return <Item key={goal.text} state={result === undefined ? undefined : result === true} text={goal.text} note={typeof result === 'string' ? result : undefined}/>;
      })}</ul>
      {won && <section className="position-result" aria-label={answered ? 'One way to do it' : 'Solved'}>
        <h2 ref={heading} tabIndex={-1}>{answered ? 'One way to do it' : 'That works'}</h2>
        <p>{puzzle.lesson}{!answered && ' Other placements work too.'}</p>
      </section>}
      <div className="position-actions">
        {won ? <button className="button button--primary" onClick={() => open((index + 1) % puzzles.length)}>Next board <ArrowRight size={16}/></button>
          : <button className="button button--primary" disabled={!!checked} onClick={() => check()}>{checked ? 'Move a unit to try again' : 'Check my fix'}</button>}
        <button className="button button--plain" disabled={board === puzzle.you} onClick={() => { setBoard(puzzle.you); setChecked(undefined); setAnswered(false); pick(undefined); }}><RotateCcw size={16}/> Undo moves</button>
        {tried && !won && <button className="text-button" onClick={() => { const next = solve(puzzle); setBoard(next); setAnswered(true); check(next, false); }}><CircleHelp size={16}/> Show me an answer</button>}
      </div>
      <nav className="position-steps" aria-label="Choose a board">{puzzles.map((p, i) => <button key={p.id} aria-current={i === index ? 'step' : undefined}
        data-done={done.includes(p.id)} aria-label={`Board ${i + 1}: ${p.title}${done.includes(p.id) ? ', solved' : ''}`} title={p.title} onClick={() => open(i)}>{i + 1}</button>)}</nav>
    </div>
    <div className="position-field">
      <HexBoard key={puzzle.id} data={data} you={board} them={puzzle.them} picked={picked} onPick={pick}
        onPlace={(name, hex) => { setBoard(move(board, name, hex)); setChecked(undefined); setAnswered(false); pick(undefined); }}
        named={[puzzle.threat.name, ...puzzle.focus]} lit={[puzzle.threat.name]} marks={marks}/>
      <p className="visually-hidden" role="status">{tried && puzzle.says(board)}</p>
      <p className="position-source">Checked from where units start the fight, before anyone moves. Boards are from TFT Academy, some with a unit out of place.
        {' '}<a href={guideLink} target="_blank" rel="noreferrer">Read the positioning guide</a></p>
    </div>
  </div>;
}
