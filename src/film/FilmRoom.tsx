import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EyeOff, X } from 'lucide-react';
import { READ_LATE, type RecordingMeta, type Timeline } from '../capture/api';
import { useCapture } from '../capture/useCapture';
import { CopyButton } from '../CopyButton';
import { useExplorerData } from '../explorer/useExplorerData';
import { ordinal } from '../explorer/parts';
import { usePlace, visit } from '../place';
import type { FilmStart } from '../report/MatchReport';
import { Controls, useFullscreen } from './Controls';
import { Events } from './Events';
import { FinalLineup, GameBar, NoGames } from './GameBar';
import { GuidedReview } from './GuidedReview';
import { cutAt, findRound, laterRounds } from './hidden';
import { useLit } from './Landscape';
import { ReviewChat } from './ReviewChat';
import { RoundBench, RoundBoard } from './RoundBoard';
import { RoundChart } from './RoundChart';
import { RoundFacts } from './RoundFacts';
import { SeekBar, useFrames } from './SeekBar';
import { Standings } from './Standings';
import { Stills, VideoGone } from './Stills';
import { clock, roundAt } from './timeline';
import { useUncovered } from './useChat';
import { useDraft } from './useDraft';
import { useNotes } from './useNotes';
import { useTimeline } from './useTimeline';
import { Units } from './Units';
import { useUnits } from './useUnits';
import { lastHealth, useWarmth } from './useWarmth';
import { WhatNext } from './WhatNext';
import { Why } from './Why';
import { YourBoard } from './YourBoard';
import './film.css';

const HIDE_KEY = 'hexline.film.hide';
const remembered = () => { try { return localStorage.getItem(HIDE_KEY) === 'true'; } catch { return false; } };

/** Your recorded games once they have been read. */
export function FilmRoom({ recordingId, onSelect, start, onCapture }: {
  recordingId?: string; onSelect: (id: string) => void; start?: FilmStart; onCapture: () => void;
}) {
  const { connection } = useCapture();
  const [hide, setHide] = useState(remembered);
  const guided = usePlace<boolean>('guided') ?? Boolean(start?.guided);
  const setGuided = (on: boolean) => visit({ guided: on, step: undefined });
  /** The game that has been shown to its end although the rest of a game is hidden. */
  const [ended, setEnded] = useState<string>();
  const onHide = (on: boolean) => {
    setHide(on);
    try { localStorage.setItem(HIDE_KEY, String(on)); } catch { /* remembered until the page closes */ }
  };
  if (connection.status === 'connecting') return <p className="empty" role="status">Looking for your recordings…</p>;
  const games = connection.status === 'online' ? connection.snapshot.recordings.filter((r) => r.read?.status === 'done') : [];
  const game = games.find((r) => r.id === recordingId) ?? games[0];
  if (!game) return <NoGames offline={connection.status === 'offline'} onCapture={onCapture} />;
  const state = connection.status === 'online' ? connection.snapshot.state : undefined;
  return (
    <>
      <GameBar film game={game} games={games} onSelect={onSelect} hideResults={(id) => guided || (hide && ended !== id)} />
      <Game key={`${game.id} ${game.read?.status === 'done' && game.read.version}`} game={game} guided={guided} onGuide={setGuided} busy={Boolean(state?.gameRunning || state?.current)} hide={hide} onHide={onHide} onEnded={setEnded} start={start?.recording === game.id ? start : undefined} />
    </>
  );
}

interface GameProps {
  guided: boolean;
  onGuide: (guided: boolean) => void;
  game: RecordingMeta;
  start?: FilmStart;
  busy: boolean;
  /** Whether what happens next is hidden. */
  hide: boolean;
  onHide: (on: boolean) => void;
  /** Gets the game's id once nothing of it is hidden any more, and nothing when something is again. */
  onEnded: (id?: string) => void;
}

function Game(props: GameProps) {
  const { game } = props;
  const { timeline, error } = useTimeline(game);
  if (timeline && !timeline.rounds.length) return <p className="empty">No rounds could be read from this video.</p>;
  if (timeline && props.guided) return <VideoGone.Provider value={Boolean(game.videoGone)}><GuidedReview id={game.id} timeline={timeline} busy={props.busy} onExit={() => props.onGuide(false)} /></VideoGone.Provider>;
  return timeline ? <Film {...props} timeline={timeline} />
    : <p className="empty" role={error ? 'alert' : 'status'}>{error ? `This game's timeline could not be opened: ${error}` : 'Opening the game…'}</p>;
}

type View = 'events' | 'lobby' | 'units' | 'chat';

function Film({ game, timeline, start, busy, hide, onHide, onEnded, onGuide }: GameProps & { timeline: Timeline }) {
  const { match } = game;
  const video = useRef<HTMLVideoElement>(null);
  const all = timeline.rounds;
  /**
   * While hiding: the round whose outcome is the first one hidden. Everything below draws from the cut, so nothing past it
   * reaches the page. A game opens at 2-1, as stage 1 has little to decide.
   */
  const [front, setFront] = useState(() => (start?.second === undefined ? findRound(all, '2-1') : all.indexOf(roundAt(all, start.second))));
  const cut = useMemo(() => (hide && front < all.length ? cutAt(timeline, front) : undefined), [hide, front, all, timeline]);
  const { rounds } = cut?.visible ?? timeline;
  const seen = cut?.seen ?? timeline;
  const [time, setTime] = useState(cut?.second ?? start?.second ?? all[0].start);
  const elapsed = ((game.endedAt ?? 0) - game.startedAt) / 1000;
  const [duration, setDuration] = useState(Math.max(1, all.at(-1)!.end, elapsed));
  const [playing, setPlaying] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The video still shows a moment that is hidden by now. */
  const [covered, setCovered] = useState(false);
  const fullscreen = useFullscreen();
  const round = roundAt(rounds, time);
  const index = rounds.indexOf(round);
  const asked = Boolean(cut) && index === front;
  useWarmth(lastHealth(rounds, index), dragging);
  useEffect(() => { onEnded(hide && !cut ? game.id : undefined); }, [onEnded, hide, cut, game.id]);
  const lines = useLit();
  const strip = useFrames(game.id, busy);
  /** What joins or replaces the landscape under the video. */
  const [below, setBelow] = useState<'frames' | 'gold'>();

  const [view, setView] = useState<View>(start?.draft ? 'chat' : start?.naming ? 'units' : 'events');
  const [open, setOpen] = useState(Boolean(start?.draft || start?.naming));
  const [allRounds, setAllRounds] = useState(false);
  const explorer = useExplorerData();
  const data = explorer.status === 'ready' ? explorer.data : undefined;
  const roster = useUnits(game.id, cut?.second);
  /** Only as they stood in the rounds that may be shown. */
  const units = useMemo(() => {
    const shown = new Set(seen.rounds.map((r) => r.stage));
    return roster.units?.map((u) => ({ ...u, rounds: u.rounds.filter(([stage]) => shown.has(stage)) })).filter((u) => u.rounds.length);
  }, [roster.units, seen.rounds]);
  // Opening the chat looks for the player's AI apps, so not before it is wanted.
  const [chatOpened, setChatOpened] = useState(Boolean(start?.draft));
  const { notes, unsaved, missing, unread, read, write, save, saveAll } = useNotes(game.id);
  const [uncovered, uncover] = useUncovered(cut?.second);
  // With earlier talk in view, a message can be about any part of the game.
  const review = useDraft(game.id, start, { rounds: all, index, front: cut && !uncovered ? front : all.length, notes });
  /** A later round picked while it is hidden, until the player says whether to show the rounds before it. */
  const [going, setGoing] = useState<string>();
  /** Trying again can take the button away, so the focus waits beside it. */
  const underVideo = useRef<HTMLDivElement>(null);
  const again = (act: () => void) => () => { act(); underVideo.current?.focus(); };
  /** The control that opened the panel, as the view it opens. */
  const opener = useRef(view);
  const wasOpen = useRef(false);
  useEffect(() => {
    // Focus goes into the panel with the player, and back out again.
    if (open === wasOpen.current) return;
    wasOpen.current = open;
    if (open) document.getElementById(`film-tab-${view}`)?.focus();
    else (document.getElementById(`film-open-${opener.current}`) ?? document.getElementById('film-open-events'))?.focus();
  }, [open, view]);
  const show = (next: View) => {
    if (!open) opener.current = next;
    setView(next);
    setOpen(true);
    if (next === 'chat') setChatOpened(true);
  };
  const discuss = () => {
    show('chat');
    document.getElementById('film-tab-chat')?.focus();
    review.discuss();
  };

  const move = (second: number) => {
    setTime(second);
    if (video.current) video.current.currentTime = second;
  };
  const seek = (second: number) => {
    setGoing(undefined);
    move(cut ? Math.min(second, cut.second) : second);
  };
  /** Goes to a round by its start. The hidden one opens where its board and shop can be seen, which is as far as the video goes. */
  const goTo = (start: number) => seek(cut && start >= all[front].start ? cut.second : start);
  /** Hides how a round went, and everything after it. */
  const hideFrom = (from: number) => {
    video.current?.pause();
    setGoing(undefined);
    setFront(from);
    const { second } = cutAt(timeline, from);
    // The picture stays as it was until the video has found the new place, even if it was on its way to another.
    if (video.current?.readyState && (video.current.seeking || video.current.currentTime > second)) setCovered(true);
    move(second);
  };
  /** Stops a video that has reached what is hidden. */
  const hold = useCallback((player: HTMLVideoElement) => {
    if (!cut || player.currentTime <= cut.second + 0.05) return false;
    player.pause();
    player.currentTime = cut.second;
    setTime(cut.second);
    // The question is on the page.
    if (document.fullscreenElement) void document.exitFullscreen();
    return true;
  }, [cut]);
  useEffect(() => {
    // The video reports its time a few times a second, which at four times the speed would be a second too late.
    if (!cut || !playing) return;
    let frame = requestAnimationFrame(function check() {
      if (video.current && !hold(video.current)) frame = requestAnimationFrame(check);
    });
    return () => cancelAnimationFrame(frame);
  }, [cut, playing, hold]);

  const togglePlay = () => {
    if (!video.current) {
      if (asked) document.getElementById('next-note')?.focus();
      return;
    }
    if (asked && video.current.paused && time >= cut!.second - 0.05) {
      document.getElementById('next-note')?.focus();
      return;
    }
    // A video that cannot play says so through its error event.
    if (video.current.paused) video.current.play().catch(() => {});
    else video.current.pause();
  };

  const toggleRef = useRef(togglePlay);
  toggleRef.current = togglePlay;
  useEffect(() => {
    // Without the browser's controls, which would show how long the game is, full screen still needs a way to pause.
    if (!fullscreen || !cut) return;
    const key = (e: KeyboardEvent) => { if (e.key === ' ') { e.preventDefault(); toggleRef.current(); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [fullscreen, cut]);

  const tabs: [View, string][] = [['events', 'Events']];
  if (timeline.lobby?.length || match) tabs.push(['lobby', 'Lobby']);
  if (units || roster.problem) tabs.push(['units', 'Units']);
  tabs.push(['chat', 'Review with AI']);
  /** Your units come after the page does, and not every game has them. */
  const tab = tabs.some(([id]) => id === view) ? view : 'events';
  const awaited = useRef(start?.naming);
  useEffect(() => {
    // Asked for from the report, before there was a tab to go to.
    if (!awaited.current || tab !== 'units') return;
    awaited.current = undefined;
    document.getElementById('film-tab-units')?.focus();
  }, [tab]);
  const toggle = (what: 'frames' | 'gold', label: string) => (
    <button type="button" className="button button--plain" aria-pressed={below === what} onClick={() => setBelow(below === what ? undefined : what)}>{label}</button>
  );

  /** The lobby is known as it was after a round, so the hidden one has the round before it. */
  const lobbyRound = asked ? seen.rounds.at(-1) : round;
  const request = [
    `Review my TFT recording ${game.id} with the Hexline tools. Start with round ${round.stage}, ${clock(round.start)} into the video.`,
    notes[round.stage]?.trim() && `My own reasoning, written before I revealed it: “${notes[round.stage].trim()}”`,
    cut && `I am rethinking the game with everything after ${clock(cut.second)} hidden, so do not tell or hint at anything after that: how this round or a later one went, how long the game lasted or how it ended.`,
  ].filter(Boolean).join(' ');

  return (
    <main className="film" data-panel={open || undefined}>
      <YourBoard round={round} units={units} data={data} onSeek={seek} onName={() => show('units')} />
      <RoundFacts round={round} asked={asked} finish={match && ordinal(match.placement)} />
      <section className="film-video" aria-label="Recording">
        {game.videoGone ? <div className="film-stills">{game.noPictures ? <p>You kept only the stats of this game. Its rounds, shops and units are all here.</p> : <Stills id={game.id} second={time} />}</div> : <video ref={video} data-covered={covered || undefined} src={`/api/recordings/${game.id}/video`} preload="metadata" controls={fullscreen && !cut} onClick={fullscreen && !cut ? undefined : togglePlay}
          onLoadedMetadata={(e) => {
            const player = e.currentTarget;
            if (Number.isFinite(player.duration) && player.duration > 0) setDuration(player.duration);
            player.currentTime = time;
          }}
          onTimeUpdate={(e) => { if (!e.currentTarget.seeking && !hold(e.currentTarget)) setTime(e.currentTarget.currentTime); }}
          onSeeking={(e) => hold(e.currentTarget)}
          onSeeked={(e) => { if (!e.currentTarget.seeking) setCovered(false); }}
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onError={() => setFailed(true)} />}
        {failed && <p role="alert">The recording could not be played. Check that the video is still in your recordings folder.</p>}
      </section>
      {!open && <div className="film-lobby">
        {timeline.lobby?.length ? lobbyRound ? <Standings timeline={seen} round={lobbyRound} lines={lines} onOpen={() => show('lobby')} /> : <p>The lobby shows up here after the first round.</p> : <p>The other players weren't readable in this video.</p>}
      </div>}

      <div className="film-bar">
        <Controls video={video} still={game.videoGone} rounds={rounds} round={round} time={time} duration={cut ? undefined : duration} playing={playing}
          later={cut && laterRounds(rounds.at(-1)!.stage)} onLater={setGoing} onSeek={goTo} onTogglePlay={togglePlay} />
        <div className="film-actions">
          <button type="button" className="button button--plain film-hide" aria-pressed={hide} aria-label="Hide what happens next" title="Hide what happens next"
            onClick={() => { if (!hide) hideFrom(index); setGoing(undefined); onHide(!hide); }}><EyeOff size={17} /><span>Hide what’s next</span></button>
          {toggle('frames', 'Frames')}
          {toggle('gold', 'Gold')}
          {!open && <button id="film-open-events" type="button" className="button button--plain" onClick={() => show('events')}>Events</button>}
          <CopyButton label="Copy request" text={request} />
          {!open && <button className="button button--primary" onClick={() => onGuide(true)}>Guided review</button>}
        </div>
      </div>

      <div className="film-game" ref={underVideo} tabIndex={-1} data-hiding={hide || undefined}>
        {(unread || unsaved) && <div className="film-notice" role="alert">
          <p>{!unread ? 'Some of your notes aren\'t saved yet.' : unsaved ? 'Your saved notes couldn\'t be opened, and some new ones aren\'t saved yet.' : 'Your saved notes couldn\'t be opened, so a review leaves them out.'}</p>
          <button type="button" className="text-button" onClick={again(() => { if (unread) read(); saveAll(); })}>Try again</button>
          <Why reasons={[unread?.why, unsaved?.why]} />
        </div>}
        {below === 'gold' ? <RoundChart rounds={seen.rounds} current={asked ? undefined : round} onSeek={goTo} />
          : <SeekBar timeline={cut?.visible ?? timeline} time={time} duration={duration} cut={cut?.second} showFrames={below === 'frames'} strip={strip} lit={lines.lit} onSeek={seek} onRound={goTo} onDrag={setDragging} onTogglePlay={togglePlay} />}
        {hide && <WhatNext round={round} asked={asked} last={!cut && index === all.length - 1} note={notes[round.stage]}
          missing={missing(round.stage)}
          onNote={(text) => write(round.stage, text)}
          onReveal={() => { save(); setFront(front + 1); }}
          onNext={() => goTo(rounds[index + 1].start)}
          onHide={() => hideFrom(index)}
          going={going} onStay={() => setGoing(undefined)}
          onGo={() => {
            const to = findRound(all, going!);
            setGoing(undefined);
            setFront(to);
            move(cutAt(timeline, to).second);
          }} />}
      </div>

      <aside className="film-panel" aria-label="Game review" hidden={!open} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
        <div className="film-tabs">
          <div role="tablist" aria-label="Game review" onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            const index = tabs.findIndex(([id]) => id === tab);
            const next = tabs[(index + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length][0];
            show(next);
            document.getElementById(`film-tab-${next}`)?.focus();
          }}>
            {tabs.map(([id, label]) => (
              <button key={id} type="button" role="tab" id={`film-tab-${id}`} aria-controls={`film-panel-${id}`}
                aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => show(id)}>{label}</button>
            ))}
          </div>
          <button type="button" aria-label="Close panel" title="Close" onClick={() => setOpen(false)}><X size={18} /></button>
        </div>
        {tabs.map(([id]) => (
          <div key={id} className="film-view" role="tabpanel" id={`film-panel-${id}`} aria-labelledby={`film-tab-${id}`} hidden={tab !== id}>
            {id === 'events' && open && tab === id && <>
              <Events timeline={seen} current={asked ? undefined : round} sofar={Boolean(cut)} all={allRounds} onAll={setAllRounds} onSeek={seek} />
              <button type="button" className="button button--primary" onClick={discuss}>Review {round.stage} with AI</button>
            </>}
            {id === 'lobby' && open && tab === id && <div className="film-lineup">
              {timeline.lobby?.length && lobbyRound ? <Standings timeline={seen} round={lobbyRound} lines={lines} /> : null}
              {match && (cut ? <p>Your final board shows up here once you have revealed the last round.</p> : <FinalLineup match={match} />)}
            </div>}
            {id === 'units' && open && tab === id && <Units recording={game.id} until={cut?.second} units={units ?? []} data={data} spots={seen.rounds.reduce((sum, r) => sum + (r.board?.hexes.length ?? 0), 0)}
              finalUnits={cut ? undefined : match?.units} saving={roster.saving} problem={roster.problem} onAgain={roster.again} onSay={roster.say}
              onSeek={(stage) => { const at = seen.rounds.find((r) => r.stage === stage)?.board?.at; if (at !== undefined) seek(at + READ_LATE); }}>
              {units && <RoundBoard round={round} units={units} data={data} />}
              <RoundBench round={round} data={data} />
            </Units>}
            {id === 'chat' && chatOpened && <ReviewChat recording={game.id} rounds={rounds} round={round} time={time} onSeek={seek} draft={review.draft} aside={review.aside} onDraft={review.write} onSending={review.sending} hiddenFrom={cut?.second} uncovered={uncovered} onUncover={uncover} opening={review.opening} />}
          </div>
        ))}
      </aside>
    </main>
  );
}
