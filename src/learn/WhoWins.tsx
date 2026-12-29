import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Sparkles, Swords, Trash2, Undo2, X } from 'lucide-react';
import type { LinkedMatch, RecordingMeta } from '../capture/api';
import type { Connection } from '../capture/useCapture';
import type { ExplorerData } from '../explorer/data';
import type { Board } from '../explorer/engine';
import { costClass, ordinal, TraitIcon } from '../explorer/parts';
import { gameDate, gameTitle } from '../film/GameBar';
import { AugmentPanel, type Trial } from './AugmentPanel';
import { canStar, explain, fighterLabel, gameBoard, give, habits, holdsGloves, improvements, itemLabel, mostUnits, lastTwo, letters, lineBoard, rankedBoard, recruit, type Habits, type Pair } from './matchup';
import { destinations, type Path } from './openings';
import { atLimit, canHold, chance as asChance, checksFor, fewest, percent, reasons, record, score, sure, traitCounts, winChance, type Fighter, type StrengthModel } from './strength';
import { Portrait } from './TrainingBoard';
import './whowins.css';

type Side = 0 | 1;
/** `index` is one past the end when you are adding a unit. */
type Spot = { side: Side; index: number };
interface Step { swapping: boolean; search: string }
const fresh: Step = { swapping: false, search: '' };
interface Match { boards: Pair; from: [string, string]; note?: string; /** Your own game, when one is loaded. You are A to begin with. */ game?: LinkedMatch;
  /** The augments put on each board since it was loaded, so that none is given twice. */ given?: [string[], string[]] }

const lines = Object.entries(destinations) as [Path, { title: string }][];
const enough = (boards: Pair) => boards.every(b => b.length >= fewest);
/** Where a board finished, if it is from a game. */
const placeOf = (from: string): number | undefined => from.startsWith('seat:') ? parseInt(from.slice(5), 10) : from.startsWith('ranked') ? 1 : undefined;
/** Every board of one of your games, best placement first. */
const seats = (game: LinkedMatch) => [{ placement: game.placement, level: game.level, units: game.units, mine: true }, ...(game.lobby ?? []).map(p => ({ ...p, mine: false }))].sort((a, b) => a.placement - b.placement);
const has = (name: string, search: string) => name.toLowerCase().includes(search.trim().toLowerCase());

function useStrength(patch?: string) {
  const [model, setModel] = useState<StrengthModel | null>();
  useEffect(() => {
    if (!patch) return;
    let live = true;
    fetch(`./data/strength-${patch}.json`).then(r => r.ok ? r.json() as Promise<StrengthModel> : null).catch(() => null)
      .then(found => { if (live) setModel(found); });
    return () => { live = false; };
  }, [patch]);
  return model;
}

/** Two late boards, and which one ranked games say finishes higher. */
export function WhoWins({ data, boards, compare, active, connection }: { connection: Connection; data?: ExplorerData; boards: Board[]; compare?: { recording: string }; /** False while another page is open. */ active: boolean }) {
  const model = useStrength(data?.patch);
  if (data && model) return <Compare data={data} model={model} ranked={boards} compare={compare} active={active} connection={connection}/>;
  if (data && model === undefined) return <p className="empty" role="status">Loading…</p>;
  return <div className="practice-empty">
    <h1>{data ? 'It hasn’t learned from this patch yet' : 'Ranked games needed'}</h1>
    <p>{data ? <>Run <code>npm run kb -- strength</code>, then reload.</> : <>Run <code>npm run kb -- export</code> after crawling matches, then reload.</>}</p>
  </div>;
}

function Compare({ data, model, ranked, compare, active, connection }: { connection: Connection; data: ExplorerData; model: StrengthModel; ranked: Board[]; compare?: { recording: string }; active: boolean }) {
  const games = connection.status === 'online' ? connection.snapshot.recordings.filter(r => r.match) : [];
  const usual = useMemo(() => habits(data), [data]);
  const [match, setMatch] = useState<Match>(() => ({ boards: [lineBoard(data, usual, 'kayle'), lineBoard(data, usual, 'ahri')], from: ['kayle', 'ahri'] }));
  const [past, setPast] = useState<Match[]>([]);
  const [spot, setOpen] = useState<Spot>();
  /** What the unit editor is in the middle of. Kept here, as the page can be left and come back to. */
  const [step, setStep] = useState<Step>(fresh);
  const setSpot = (next?: Spot) => { setOpen(next); setStep(fresh); };
  const [augments, setAugments] = useState(false);
  const [trial, setTrial] = useState<Trial>({ side: 0, picked: [], search: '' });
  const root = useRef<HTMLElement>(null);
  const { boards } = match;
  const before = past.at(-1);

  /** What gets the focus once the control that had it is gone. */
  const focus = useRef<string>(undefined);
  useEffect(() => {
    if (focus.current) root.current?.querySelector<HTMLElement>(focus.current)?.focus();
    focus.current = undefined;
  });

  function change(next: Match) { setPast([...past, match]); setMatch(next); }
  function fill(side: Side, board: Fighter[], from: string) {
    setSpot(undefined);
    const { given } = match;
    change({ boards: side ? [boards[0], board] : [board, boards[1]], from: side ? [match.from[0], from] : [from, match.from[1]], game: match.game,
      given: given && (side ? [given[0], []] : [[], given[1]]) });
  }
  function edit(side: Side, board: Fighter[], augment?: string) {
    const from = [...match.from] as [string, string];
    if (!from[side].endsWith('*')) from[side] += '*';
    const given = [...match.given ?? [[], []]] as [string[], string[]];
    if (augment) given[side] = [...given[side], augment];
    change({ boards: side ? [boards[0], board] : [board, boards[1]], from, game: match.game, given });
  }
  function close() {
    if (spot) root.current?.querySelector<HTMLElement>(`[data-spot="${spot.side}-${spot.index}"]`)?.focus();
    setSpot(undefined);
  }
  function loadGame() {
    const pair = lastTwo(ranked);
    if (!pair) return;
    setSpot(undefined);
    change({
      boards: [rankedBoard(data, pair[0]), rankedBoard(data, pair[1])], from: ['ranked', 'ranked'],
      note: `In that game, A finished ${ordinal(pair[0].placement)} and B finished ${ordinal(pair[1].placement)}.`,
    });
  }

  function loadMine({ match: game }: RecordingMeta) {
    if (!game) return;
    setSpot(undefined);
    setAugments(false);
    // Who finished just above you, or 2nd place when you won.
    const rival = game.lobby?.find(p => p.placement === (game.placement === 1 ? 2 : game.placement - 1));
    change({
      boards: [gameBoard(data, game.units), rival ? gameBoard(data, rival.units) : []],
      from: [`seat:${game.placement}`, rival ? `seat:${rival.placement}` : 'empty'], game,
      note: rival ? `You finished ${ordinal(game.placement)}. B finished ${ordinal(rival.placement)}.` : `You finished ${ordinal(game.placement)}. The other boards of this game aren’t saved, so pick someone for B to face.`,
    });
  }
  // Match report can ask for a game before the recorder has answered.
  const asked = useRef<object>(undefined);
  useEffect(() => {
    const game = compare && asked.current !== compare && games.find(g => g.id === compare.recording);
    if (!game) return;
    asked.current = compare;
    loadMine(game);
  });

  // Your results would stay in the page while Film room hides them. What you set up is kept.
  if (!active) return null;
  return <article className="wins" ref={root} onKeyDown={event => { if (event.key === 'Escape' && spot) close(); }}>
    <div className="wins-side">
      {spot
        ? <Editor key={`${spot.side}-${spot.index}`} data={data} usual={usual} model={model} board={boards[spot.side]} spot={spot} step={step} onStep={setStep}
          onChange={board => edit(spot.side, board)} onClose={close}
          onRemove={() => {
            edit(spot.side, boards[spot.side].filter((_, i) => i !== spot.index));
            setSpot(undefined);
            // The next unit moves into this place, or the button that adds one does.
            focus.current = `[data-spot="${spot.side}-${spot.index}"]`;
          }}/>
        : augments ? <AugmentPanel data={data} usual={usual} model={model} boards={boards} trial={trial} onTrial={setTrial} given={match.given} onUse={edit}
          onClose={() => { setAugments(false); focus.current = '.wins-try'; }}/>
        : <>
          <h1>Who finishes higher?</h1>
          <p>Pick a unit to change its stars or items, and watch the chance move.</p>
          <div className="wins-starts">
            {games.length > 0 && <label className="button wins-mine">Load one of your games
              <select aria-label="Load one of your games" value="" onChange={event => loadMine(games.find(g => g.id === event.target.value)!)}>
                <option value="" hidden/>
                {games.map(g => <option key={g.id} value={g.id}>{gameTitle(g.match, data)}, {gameDate(g.startedAt)}</option>)}
              </select></label>}
            <button className="button" onClick={loadGame}><Swords size={16}/> Load a ranked game</button>
            <button className="button wins-try" onClick={() => setAugments(true)}><Sparkles size={16}/> Try augments</button>
          </div>
          {match.game && <Helped data={data} usual={usual} model={model} boards={boards} level={seats(match.game).find(p => match.from[0].replace('*', '') === `seat:${p.placement}`)?.level} onTry={board => edit(0, board)}/>}
          <Why data={data} model={model} boards={boards}/>
        </>}
    </div>
    <div className="wins-main">
      <Lineup {...{ data, model, usual, spot }} side={0} board={boards[0]} from={match.from[0]} game={match.game} onSpot={setSpot} onFill={fill}/>
      <Verdict boards={boards} model={model} before={before?.boards} note={match.note} places={match.from.map(placeOf)} edited={match.from.some(f => f.endsWith('*'))}
        onUndo={before && (() => { setMatch(before); setPast(past.slice(0, -1)); setSpot(undefined); })}/>
      <Lineup {...{ data, model, usual, spot }} side={1} board={boards[1]} from={match.from[1]} game={match.game} onSpot={setSpot} onFill={fill}/>
      <p className="wins-source">It learned from the {model.boards.toLocaleString('en-US')} top-four boards of {model.games.toLocaleString('en-US')} ranked games on patch {model.patch}, then was
        tested on games it hadn’t seen. It picked 1st over 2nd {record(model.close)}% of the time. It isn’t a fight simulator, and it can’t see positioning, augments or health.
        {boards.some(b => b.some(f => f.unit === 'DA_Sona19')) && ' Sona joins a different band each game, so her trait isn’t counted.'}</p>
    </div>
  </article>;
}

function Verdict({ boards, model, before, note, places, edited, onUndo }: { boards: Pair; model: StrengthModel; before?: Pair; note?: string; places: (number | undefined)[]; edited: boolean; onUndo?: () => void }) {
  const ready = enough(boards);
  const a = ready ? winChance(boards[0], boards[1], model) : .5;
  const lead: Side = a >= .5 ? 0 : 1;
  const chance = Math.max(a, 1 - a);
  const close = chance < sure;
  const checks = checksFor(model, places);
  const right = [...checks].reverse().find(c => chance >= c.from) ?? checks[0];
  const who = checks === model.checks ? '' : checks === model.lower?.both ? 'For two boards that finished 5th or lower, it' : 'When one board finished 5th or lower, it';
  // Within a hair, so adding up the same parts in another order still counts as even.
  const even = ready && Math.abs(a - .5) < 1e-9;
  // Compare the rounded numbers, so the change always adds up to what is on screen.
  const moved = ready && before && enough(before) ? percent(a) - percent(winChance(before[0], before[1], model)) : undefined;
  const short = boards.map((b, i) => ({ side: letters[i], need: fewest - b.length })).filter(s => s.need > 0);
  return <section className="wins-verdict" aria-label="Verdict" data-lead={!ready || close ? undefined : letters[lead]}>
    <div className="wins-bar" style={{ '--a': `${a * 100}%` } as React.CSSProperties} aria-hidden="true"/>
    <div className="wins-call" aria-live="polite">
      {!ready ? <><h2>Not enough units yet</h2><p>Add {short.map(s => `${s.need} more to ${s.side}`).join(' and ')}. It only learned from late boards with {fewest} units or more.</p></>
        : even ? <><h2>Dead even</h2><p>It sees no difference between these two boards.</p></>
        : close ? <><h2>Too close to call</h2><p>It leans {letters[lead]}, but {who ? who[0].toLowerCase() + who.slice(1) : 'it'} was right only {record(right.was)}% of the time when this unsure.</p></>
          : <><strong>{percent(chance)}%</strong><div><h2>{letters[lead]} finishes higher</h2>
            <p>{who || 'It'} was right {record(right.was)}% of the time when this sure.</p></div></>}
    </div>
    <div className="wins-moved">
      {onUndo && <button className="button" onClick={onUndo}><Undo2 size={16}/> Undo</button>}
      {note && !edited ? <p>{note}</p> : edited && moved !== undefined && <p>{moved ? <>Your last change helped <b data-side={moved > 0 ? 'A' : 'B'}>{moved > 0 ? 'A' : 'B'}</b> by {Math.abs(moved)} {Math.abs(moved) === 1 ? 'point' : 'points'}.</>
        : atLimit(percent(a)) ? `Your last change kept it at ${percent(chance)}%, the most this shows.` : 'Your last change moved it by less than a point.'}</p>}
    </div>
  </section>;
}

/** For your own game: the one star, item or unit that would have moved it most. */
function Helped({ data, usual, model, boards, level, onTry }: { data: ExplorerData; usual: Habits; model: StrengthModel; boards: Pair; /** How many units A had room for. */ level?: number; onTry: (board: Fighter[]) => void }) {
  const list = useMemo(() => enough(boards) ? improvements(data, usual, model, boards[0], level) : [], [data, usual, model, boards, level]);
  if (!list.length) return null;
  const now = percent(winChance(boards[0], boards[1], model)), other = score(boards[1], model);
  const kinds = { star: 'Best upgrade', item: 'Best item', unit: boards[0].length >= (level ?? mostUnits) ? 'Best swap' : 'Best extra unit' };
  return <section className="wins-helped" aria-label="What would have helped A most">
    <h2>What would have helped A most</h2>
    <ul>{list.map(c => {
      const gain = percent(asChance((c.score - other) * model.scale)) - now;
      return <li key={c.kind}><button aria-label={`Try ${c.text}`} onClick={() => onTry(c.board)}>
        <span>{kinds[c.kind]}<b>{c.text}</b></span><strong>{gain ? `+${gain}` : atLimit(now) ? `Still ${now}%` : 'Under 1'}</strong></button></li>;
    })}</ul>
    <p>Points of chance against this B. Pick one to try it.</p>
  </section>;
}

function Why({ data, model, boards }: { data: ExplorerData; model: StrengthModel; boards: Pair }) {
  if (!enough(boards)) return null;
  const all = reasons(boards[0], boards[1], model).map(r => ({ ...explain(data, model, boards, r), size: Math.abs(r.value) }));
  const top = Math.max(...all.map(r => r.size));
  return <div className="wins-why">{([0, 1] as const).map(side => {
    const mine = all.filter(r => r.helps === side && r.size > .05).slice(0, 3);
    return mine.length > 0 && <section key={side} data-side={letters[side]}>
      <h2>What helps {letters[side]}</h2>
      <ul>{mine.map(r => <li key={r.text}>{r.text}<i style={{ width: `${r.size / top * 100}%` }}/></li>)}</ul>
    </section>;
  })}</div>;
}

function Lineup({ data, model, usual, side, board, from, game, spot, onSpot, onFill }: {
  data: ExplorerData; model: StrengthModel; usual: Habits; side: Side; board: Fighter[]; from: string; game?: LinkedMatch; spot?: Spot;
  onSpot: (spot: Spot) => void; onFill: (side: Side, board: Fighter[], from: string) => void;
}) {
  const active = traitCounts(board, model.traits).filter(t => t.step).sort((x, y) => y.step - x.step || y.count - x.count);
  const start = from.replace('*', '');
  const seat = (n: number, mine: boolean) => `${ordinal(n)} place${mine ? ', you' : ''}`;
  const title = start.startsWith('seat:') ? seat(+start.slice(5), game?.placement === +start.slice(5)) : start === 'ranked' ? 'A ranked board' : start === 'empty' ? 'Your own board' : destinations[start as Path].title;
  const open = (index: number) => spot?.side === side && spot.index === index;
  return <section className="wins-lineup" data-side={letters[side]} aria-label={`Board ${letters[side]}`}>
    <div className="wins-head">
      <strong>{letters[side]}</strong>
      <select aria-label={`Start board ${letters[side]} from`} value={from} onChange={event => {
        const path = event.target.value;
        const from = game && seats(game).find(p => path === `seat:${p.placement}`);
        onFill(side, from ? gameBoard(data, from.units) : path === 'empty' ? [] : lineBoard(data, usual, path as Path), path);
      }}>
        {(from.endsWith('*') || from === 'ranked') && <option value={from} hidden>{title}{from.endsWith('*') && start !== 'empty' ? ', edited' : ''}</option>}
        {game && <optgroup label="This game">{seats(game).map(p => <option key={p.placement} value={`seat:${p.placement}`}>{seat(p.placement, p.mine)}{p.units.length < fewest && `, ${p.units.length} units left`}</option>)}</optgroup>}
        <option value="empty">Empty board</option>
        <optgroup label="Final boards from guides">{lines.map(([id, line]) => <option key={id} value={id}>{line.title}</option>)}</optgroup>
      </select>
      <span className="wins-traits">{active.map(({ rule, count }) => <span key={rule.name}><TraitIcon data={data} trait={data.traits.findIndex(t => t.name === rule.name)}/>{count} {rule.name}</span>)}</span>
    </div>
    <div className="wins-units">
      {board.map((f, i) => <button key={i} data-spot={`${side}-${i}`} aria-pressed={open(i)} onClick={() => onSpot({ side, index: i })}
        aria-label={[`${fighterLabel(data, f.unit)}, ${f.stars}★`, ...f.items.map(itemLabel)].join(', ')}>
        <UnitArt data={data} unit={f.unit} stars={f.stars}/>
        <span className="wins-name">{fighterLabel(data, f.unit).replace(/ \(.*/, '')}</span>
        <span className="wins-items">{f.items.map((name, k) => <ItemArt key={k} data={data} name={name}/>)}</span>
      </button>)}
      {board.length < mostUnits && <button className="wins-add" data-spot={`${side}-${board.length}`} aria-pressed={open(board.length)} aria-label={`Add a unit to ${letters[side]}`}
        onClick={() => onSpot({ side, index: board.length })}><span><Plus size={22}/></span></button>}
    </div>
  </section>;
}

export function UnitArt({ data, unit, stars }: { data: ExplorerData; unit: string; stars?: number }) {
  const entry = data.units.find(u => u.id === unit);
  return <span className={`wins-art ${costClass(entry?.cost ?? 0)}`}><Portrait data={data} entry={entry} name={entry?.name ?? unit}/>{stars !== undefined && <span>{'★'.repeat(stars)}</span>}</span>;
}
export function ItemArt({ data, name }: { data: ExplorerData; name: string }) {
  return <i title={itemLabel(name)}><Portrait data={data} entry={data.items.find(i => i.name === name)} name={itemLabel(name)}/></i>;
}

function Editor({ data, usual, model, board, spot, step: { swapping, search }, onStep, onChange, onClose, onRemove }: {
  data: ExplorerData; usual: Habits; model: StrengthModel; board: Fighter[]; spot: Spot; step: Step; onStep: (step: Step) => void; onChange: (board: Fighter[]) => void; onClose: () => void; onRemove: () => void;
}) {
  const f = board[spot.index] as Fighter | undefined;
  const heading = useRef<HTMLHeadingElement>(null);
  const choosing = !f || swapping;
  useEffect(() => heading.current?.focus(), [choosing]);
  const put = (next: Fighter) => onChange(f ? board.map((x, i) => i === spot.index ? next : x) : [...board, next]);
  const held = f && usual.items.get(f.unit);
  const items = useMemo(() => [...usual.known].sort((a, b) => (held?.get(b) ?? 0) - (held?.get(a) ?? 0)), [usual, held]);
  const units = useMemo(() => [...data.units].sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name)), [data]);
  const letter = letters[spot.side];
  const full = !!f && !holdsGloves(f) && f.items.length >= 3;
  return <section className="wins-editor" aria-label="Change a unit" data-side={letter}>
    <div className="wins-editor-head">
      {f && <UnitArt data={data} unit={f.unit}/>}
      <h1 ref={heading} tabIndex={-1}>{f ? fighterLabel(data, f.unit) : `Add to ${letter}`}</h1>
      <button className="button button--plain" aria-label="Done" title="Done" onClick={onClose}><X size={18}/></button>
    </div>
    {f && !swapping && <>
      <div className="wins-row">
        <div className="pick" role="group" aria-label="Star level">{[1, 2, 3].map(stars => {
          const known = canStar(usual, f.cost, stars) || f.stars === stars;
          return <button key={stars} aria-pressed={f.stars === stars} aria-label={`${stars} star`} disabled={!known}
            title={known ? undefined : `Too few ${stars}★ ${f.cost}-costs in the ranked games to learn from`} onClick={() => f.stars !== stars && put({ ...f, stars })}>{'★'.repeat(stars)}</button>;
        })}</div>
        <button className="button" onClick={() => onStep({ swapping: true, search: '' })}>Swap</button>
        <button className="button button--plain" aria-label="Remove" title="Remove" onClick={onRemove}><Trash2 size={17}/></button>
      </div>
      <div className="wins-slots" role="group" aria-label="Items held">{[0, 1, 2].map(i => f.items[i]
        ? <button key={i} aria-label={`Take off ${itemLabel(f.items[i])}`} onClick={() => put({ ...f, items: f.items.filter((_, k) => k !== i) })}><ItemArt data={data} name={f.items[i]}/><X size={13}/></button>
        : <span key={i} className="wins-slot"/>)}</div>
    </>}
    <input type="search" value={search} onChange={event => onStep({ swapping, search: event.target.value })} placeholder={choosing ? 'Find a champion' : 'Find an item'} aria-label={choosing ? 'Find a champion' : 'Find an item'}/>
    {choosing
      ? <div className="wins-grid wins-grid--units" role="group" aria-label="Champions">{units.filter(u => has(u.name, search) && !board.some(x => x.unit === u.id)).map(u =>
        <button key={u.id} onClick={() => { const next = recruit(data, usual, u.id); put({ ...next, items: f?.items.filter(name => canHold(next, name, model)) ?? [] }); onStep(fresh); }}><UnitArt data={data} unit={u.id}/>{fighterLabel(data, u.id)}</button>)}</div>
      : <>
        <p className="wins-hint">{full ? 'All three slots are full. Take an item off to change it.' : `Items people build most on ${fighterLabel(data, f.unit)} come first.`}</p>
        <div className="wins-grid" role="group" aria-label="Items" tabIndex={full ? 0 : undefined}>{items.filter(name => has(itemLabel(name), search)).map(name =>
          <button key={name} aria-label={itemLabel(name)} disabled={full || !canHold(f, name, model)} title={canHold(f, name, model) ? undefined : `${fighterLabel(data, f.unit)} already has this trait`} onClick={() => { put(give(f, name)); onStep(fresh); }}><ItemArt data={data} name={name}/></button>)}</div>
      </>}
  </section>;
}
