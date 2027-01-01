import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { MessageSquare, Play, Scale, Timer } from 'lucide-react';
import type { Lesson, LinkedMatch, RecordingMeta, Timeline } from '../capture/api';
import { useCapture } from '../capture/useCapture';
import { Legal } from '../Legal';
import type { ExplorerData } from '../explorer/data';
import { boardsOf, holdersOf, summarize } from '../explorer/engine';
import { ordinal, UnitIcon } from '../explorer/parts';
import { useExplorerData } from '../explorer/useExplorerData';
import { GameBar, NoGames } from '../film/GameBar';
import { knockedOut } from '../film/timeline';
import { useTimeline } from '../film/useTimeline';
import { HealthMap } from './HealthMap';
import { AcrossGames } from './AcrossGames';
import { ByComp } from './ByComp';
import { FocusCard } from './Focus';
import { KeepsHappening } from './KeepsHappening';
import { LostFights } from './LostFights';
import { TellCoach } from './TellCoach';
import { visit, usePlace } from '../place';
import { QuickReview, ReviewDone } from './QuickReview';
import { InTheShop } from './InTheShop';
import { WhatWaited } from './WhatWaited';
import { WhereTheyStood } from './WhereTheyStood';
import { carriers, carryNames, costliest, displayName, fightsHeld, listed, type CostlyRound } from './report';
import './report.css';

/** Where to open Film room: a moment of a game and, for the review chat, the start of a message. */
export interface FilmStart { recording: string; guided?: true; second?: number; draft?: string; /** Opens on naming your units. */ naming?: true }

export type Across = boolean | 'trends' | 'comps';

interface Props {
  recordingId?: string;
  onSelect: (id: string) => void;
  /** Whether it shows your last games side by side, or what keeps happening in all of them, instead of one game. */
  across?: Across;
  onAcross: (across: Across) => void;
  onFilm: (start: FilmStart) => void;
  /** Starts the five-minute review of a game. */
  onReview: (id: string) => void;
  /** Opens this game's final boards in Who wins? */
  onCompare: (recording: string) => void;
  onCapture: () => void;
}

/** One of your finished games on a page: how it ended, how it went, and where to look first. Facts only; judging them is what the review chat is for. */
export function MatchReport({ recordingId, onSelect, across, onAcross, onReview, onFilm, onCompare, onCapture }: Props) {
  const { connection } = useCapture();
  const quick = usePlace<number | 'done'>('quick');
  if (connection.status === 'connecting') return <p className="empty" role="status">Looking for your recordings…</p>;
  const games = connection.status === 'online' ? connection.snapshot.recordings.filter((r) => r.match || r.read?.status === 'done') : [];
  const game = games.find((r) => r.id === recordingId) ?? games[0];
  if (!game) return <NoGames offline={connection.status === 'offline'} onCapture={onCapture} />;
  const read = games.filter((g) => g.read?.status === 'done');
  if (quick === 'done') return <ReviewDone games={read} onReview={onReview} onReport={() => visit({ quick: undefined })} />;
  if (quick !== undefined && game.read?.status === 'done') return <>
    <GameBar game={game} games={[game]} onSelect={onSelect} />
    <QuickReview key={game.id} game={game} step={quick} onFilm={(second) => onFilm({ recording: game.id, second })} />
  </>;
  const both = read.length > 1 && <div className="pick report-view" role="group" aria-label="What to report on">
    <button type="button" aria-pressed={!across} onClick={() => onAcross(false)}>One game</button>
    <button type="button" aria-pressed={across === true} onClick={() => onAcross(true)}>Your last games</button>
    <button type="button" aria-pressed={across === 'trends'} onClick={() => onAcross('trends')}>What keeps happening</button>
    <button type="button" aria-pressed={across === 'comps'} onClick={() => onAcross('comps')}>Results by comp</button>
  </div>;
  const focus = <FocusCard games={read} onWatch={(recording, second) => onFilm({ recording, second })} />;
  if (both && across === 'comps') return <ByComp games={games} onOpen={(id) => { onSelect(id); onAcross(false); }}>{both}</ByComp>;
  if (both && across === 'trends') return <KeepsHappening games={read} onWatch={(recording, second) => onFilm({ recording, second })}>{both}{focus}</KeepsHappening>;
  if (both && across) return (
    <AcrossGames games={read} onOpen={(id) => { onSelect(id); onAcross(false); }} onWatch={(recording, second) => onFilm({ recording, second })}>{both}</AcrossGames>
  );
  return (
    <>
      <GameBar game={game} games={games} onSelect={onSelect} />
      <Report key={`${game.id} ${game.read?.status === 'done' && game.read.version}`} game={game} games={read} onFilm={onFilm} onReview={() => onReview(game.id)} onCompare={() => onCompare(game.id)}>{both}{focus}</Report>
    </>
  );
}

function Report({ game, games, onFilm, onReview, onCompare, children }: { onReview: () => void; children?: ReactNode; game: RecordingMeta; games: RecordingMeta[]; onFilm: (start: FilmStart) => void; onCompare: () => void }) {
  const { match } = game;
  const { timeline, error } = useTimeline(game);
  /** The video was read, and there was something to read. */
  const read = timeline?.rounds.length ? timeline : undefined;
  const explorer = useExplorerData();
  const data = explorer.status === 'ready' ? explorer.data : undefined;
  const carries = match ? carriers(match.units) : [];
  const costly = useMemo(() => (timeline ? costliest(timeline) : []), [timeline]);
  const out = timeline?.rounds.find(knockedOut);
  const open = (second?: number, draft?: string) => onFilm({ recording: game.id, second, draft });
  const [selected, setSelected] = useState<number>();
  const names = useMemo(() => carries.map((id) => data?.units.find((u) => u.id === id)?.name ?? displayName(id)), [carries.join(), data]);

  const index = (list: { id: string }[], id: string) => list.findIndex((x) => x.id === id);

  return (
    <main className="report">
      <div className="report-page">
        {children}
        <header className="report-head">
          <div>
            <h1>{match ? <strong>{ordinal(match.placement)}</strong> : 'Your game'}{carries.length > 0 && <span> with {carryNames(carries, data)}</span>}</h1>
            <p>
              {match ? `${match.ranked ? 'Ranked' : 'Not ranked'}, level ${match.level}${game.patch ? `, patch ${game.patch}` : ''}.` : game.note ?? 'Riot has not published this match yet, so the final board is missing.'}
              {out && ` Knocked out in ${out.stage}.`}
            </p>
          </div>
          {read && <div className="report-start">
            <button className="button button--primary" onClick={onReview}><Timer size={16} /> {game.reviewed ? 'Review it again' : 'Five-minute review'}</button>
            <button className="button" onClick={() => onFilm({ recording: game.id, guided: true })}>Guided review</button>
          </div>}
          {match && data && <div className="report-carries" aria-hidden="true">
            {carries.map((id) => {
              const unit = match.units.find((u) => u.id === id)!;
              return <UnitIcon key={id} data={data} unit={index(data.units, id)} star={unit.star} size={92} items={unit.items.map((item) => index(data.items, item)).filter((i) => i >= 0)} />;
            })}
          </div>}
        </header>

        {read ? (
          <HealthMap timeline={read} marked={costly.slice(0, 3).map((r) => r.index)} finish={match && ordinal(match.placement)} selected={selected} onSelect={setSelected} onOpen={open} />
        ) : <p className="report-unread" role={error ? 'alert' : 'status'}>{
          timeline ? 'No rounds could be read from this video.' : error ? `The rounds of this game could not be opened: ${error}`
            : game.read?.status === 'done' ? 'Opening the rounds…'
              : game.read?.status === 'failed' ? `The video could not be read: ${game.read.note}`
                : 'The rounds show up here once Hexline has read the video. Capture shows how far it is.'
        }</p>}
        {read && explorer.status !== 'loading' && <LostFights game={game} timeline={read} data={data} onWatch={open} />}
        {match && explorer.status !== 'loading' && <FinalBoard match={match} data={data} carries={carries} onCompare={onCompare} />}
        {read && <WhereTheyStood game={game} games={games} first={names} data={data} onWatch={open} onName={() => onFilm({ recording: game.id, naming: true })} />}
        {read && match && <InTheShop timeline={read} units={match.units} data={data} onWatch={open} />}
        {read && <WhatWaited timeline={read} data={data} onWatch={open} />}
        {read && <div className="report-columns">
          <Costly rounds={costly} onWatch={open} />
          <Held timeline={read} onAsk={(draft) => open(undefined, draft)} />
          <Lessons recording={game.id} onAsk={(draft) => open(undefined, draft)} />
        </div>}
        {read && <TellCoach recording={game.id} read={game.augments} patch={data?.patch} />}
      </div>
      <Legal />
    </main>
  );
}

const MIN_BOARDS = 30;

function FinalBoard({ match, data, carries, onCompare }: { onCompare: () => void; match: LinkedMatch; /** Missing without the ranked games, which only the pictures and the comparison need. */ data?: ExplorerData; carries: string[] }) {
  const index = (list: { id: string }[], id: string) => list.findIndex((x) => x.id === id);
  // Units with items first, as they carried the board; ties stay in Riot's order.
  const units = [...match.units].sort((a, b) => b.items.length - a.items.length);
  const core = data ? carries.map((id) => index(data.units, id)) : [];
  const others = useMemo(() => summarize(core.reduce((group, unit) => holdersOf(group, unit), data && core.length ? boardsOf(data) : [])), [data, core.join()]);
  return (
    <section className="report-board" aria-label="Final board">
      <h2>Final board</h2>
      <div>
        {units.map((u, i) => {
          const unit = data ? index(data.units, u.id) : -1;
          return !data || unit < 0 ? <span key={i} className="report-unlisted">{displayName(u.id)}<small>{'★'.repeat(u.star)}</small></span> : <UnitIcon key={i} data={data} unit={unit} star={u.star} size={58} named items={u.items.map((id) => index(data.items, id)).filter((item) => item >= 0)} />;
        })}
      </div>
      {data && others.n >= MIN_BOARDS && (
        <p>Boards with {listed.format(core.map((i) => data.units[i].name))} finished <strong>{others.avg.toFixed(2)}</strong> on average: {others.n.toLocaleString()} boards in Hexline's ranked games from patch {data.patch}.</p>
      )}
      {data && <button type="button" className="button" onClick={onCompare}><Scale size={15} /> See what would have helped</button>}
    </section>
  );
}

function reasons({ left, gold, level, lobbyLevel }: CostlyRound): string {
  return [
    left > 0 ? `${left} left` : 'knocked out',
    ...(gold === undefined ? [] : [`${gold} gold unspent`]),
    ...(lobbyLevel === undefined ? [] : [`level ${level} when most were ${lobbyLevel} or higher`]),
  ].join(', ');
}

function Costly({ rounds, onWatch }: { rounds: CostlyRound[]; onWatch: (second: number, draft?: string) => void }) {
  return (
    <section>
      <h2>Rounds that cost the most</h2>
      {rounds.length ? <ol className="report-rounds">
        {rounds.map((r) => (
          <li key={r.stage}>
            <strong>{r.stage}</strong>
            <p><b>{r.lost} health lost</b> {reasons(r)}</p>
            <button type="button" aria-label={`Watch ${r.stage}`} title="Watch" onClick={() => onWatch(r.start)}><Play size={14} fill="currentColor" /></button>
            <button type="button" aria-label={`Review ${r.stage} with AI`} title="Review with AI" onClick={() => onWatch(r.start, `Let's go over round ${r.stage}. `)}><MessageSquare size={15} /></button>
          </li>
        ))}
      </ol> : <p>No health loss was read in this game.</p>}
    </section>
  );
}

function Held({ timeline, onAsk }: { timeline: Timeline; onAsk: (draft: string) => void }) {
  const result = useMemo(() => fightsHeld(timeline), [timeline]);
  return (
    <section>
      <h2>Fights that cost nothing</h2>
      {result ? <>
        <p>You lost no health in <strong>{result.held} of {result.fights}</strong> fights.</p>
        <ul className="report-held">
          {result.stretches.slice(0, 3).map((s) => (
            <li key={s.from}><strong>{s.from === s.to ? s.from : `${s.from} to ${s.to}`}</strong> {s.fights === 1 ? '1 fight' : `${s.fights} fights in a row`}</li>
          ))}
        </ul>
      </> : <p>Who you could fight wasn't readable in this video, so fights can't be told from other rounds.</p>}
      <button type="button" className="button" onClick={() => onAsk('What did I do well this game?')}><MessageSquare size={14} /> Ask AI what I did well</button>
    </section>
  );
}

function Lessons({ recording, onAsk }: { recording: string; onAsk: (draft: string) => void }) {
  const [lessons, setLessons] = useState<Lesson[]>();
  useEffect(() => {
    let live = true;
    fetch('/api/lessons').then(async (r) => (r.ok ? await r.json() as Lesson[] : [])).catch(() => []).then((all) => { if (live) setLessons(all); });
    return () => { live = false; };
  }, []);
  if (!lessons) return <section><h2>For your next games</h2></section>;
  const here = lessons.filter((l) => l.recording === recording);
  const earlier = lessons.filter((l) => l.recording !== recording).slice(-4);
  return (
    <section>
      <h2>For your next games</h2>
      {here.length ? <ul className="report-lessons">{here.map((l) => <li key={l.id}>{l.text}</li>)}</ul>
        : <p>No lessons from this game yet. Talk it through, and save what you want to remember.</p>}
      {earlier.length > 0 && <><h3>From other games</h3><ul className="report-lessons" data-earlier>{earlier.map((l) => <li key={l.id}>{l.text}</li>)}</ul></>}
      <button type="button" className="button" onClick={() => onAsk('What should I work on next game?')}><MessageSquare size={14} /> Ask AI what to work on</button>
    </section>
  );
}
