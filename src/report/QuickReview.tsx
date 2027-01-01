import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clapperboard, Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import type { FightChange, Keep, Lesson, QuickAnswers, RecordingMeta, Timeline } from '../capture/api';
import { FIGHT_CHANGES } from '../capture/api';
import { KeepPicker, size } from '../capture/StorageOptions';
import type { ExplorerData } from '../explorer/data';
import { useExplorerData } from '../explorer/useExplorerData';
import { RoundBoard } from '../film/RoundBoard';
import { Stills } from '../film/Stills';
import { clock } from '../film/timeline';
import { request } from '../film/useChat';
import { useTimeline } from '../film/useTimeline';
import { useUnits } from '../film/useUnits';
import { useWarmth } from '../film/useWarmth';
import { visit } from '../place';
import { fightSeconds, goingIn, lostAt, lostFights, type LostFight } from './fights';
import { useFocus } from './Focus';
import { boughtTwice, CHANGE, couldHaveRolled, oneStars, pickFights, rulesFrom, unreviewed } from './quick';
import { listed } from './report';
import './quick.css';

const MAX_TEXT = 300;
const SAVE_MS = 500;
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** Each step is one step back with the mouse. */
const goTo = (quick: number | 'done' | undefined) => visit({ quick });

/** Up to three lost fights, one lesson, and what to keep of the game. No AI: the player says what they would change. */
export function QuickReview({ game, step, onFilm }: { game: RecordingMeta; step: number; onFilm: (second: number) => void }) {
  const { timeline, error } = useTimeline(game);
  const explorer = useExplorerData();
  const data = explorer.status === 'ready' ? explorer.data : undefined;
  const { answers, change, problem } = useAnswers(game.id);
  const fights = useMemo(() => {
    const names = new Map(data?.items.map((i) => [i.id, i.name]));
    return timeline ? pickFights(lostFights(timeline, undefined, (id) => names.get(id) ?? id)) : [];
  }, [timeline, data]);
  const [lesson, setLesson] = useState<LessonDraft>({ text: '', focus: false });
  const at = Math.min(step, fights.length + 1);
  const fight = fights[at];
  useWarmth(timeline ? (fight ? fight.left : timeline.rounds.findLast((r) => r.hpEnd !== undefined)?.hpEnd) : 100);
  const top = useRef<HTMLElement>(null);
  const shown = useRef(at);
  useEffect(() => {
    if (shown.current === at) return;
    shown.current = at;
    top.current?.scrollTo?.(0, 0);
    top.current?.querySelector<HTMLElement>('h1')?.focus();
  }, [at]);
  if (!timeline || explorer.status === 'loading' || (!answers && !problem)) return <p className="empty" role={error ? 'alert' : 'status'}>{error ? `This game could not be opened: ${error}` : 'Opening the game…'}</p>;
  const steps = [...fights.map((f) => ({ name: f.stage, says: `${f.lost} health` })), { name: 'Lesson', says: 'For next time' }, { name: 'Keep', says: 'What stays' }];
  return <main className="five" ref={top}>
    <div className="five-page">
      <header>
        <ol aria-label="Steps of the review">{steps.map((s, i) => <li key={s.name}><button type="button" aria-current={i === at ? 'step' : undefined} onClick={() => goTo(i)}>
          <b>{s.name}</b><small>{s.says}</small>{answers?.[s.name] && <Check size={14} aria-label="Answered" />}</button></li>)}</ol>
        <button type="button" className="button button--plain" onClick={() => goTo(undefined)}><X size={16} /> Leave review</button>
      </header>
      {problem && <p className="five-problem" role="alert">{problem}</p>}
      {fight ? <FightStep key={fight.stage} {...{ game, timeline, fight, data, onFilm }} answer={answers?.[fight.stage]} last={at === fights.length - 1}
        onAnswer={(a) => change(fight.stage, a)} onNext={() => goTo(at + 1)} />
        : at === fights.length ? <LessonStep fights={fights} answers={answers ?? {}} draft={lesson} onDraft={setLesson} onNext={() => goTo(at + 1)} />
          : <KeepStep game={game} lesson={lesson} />}
    </div>
  </main>;
}

type Answer = QuickAnswers[string];

/** The answers about a game, saved shortly after each change and one request after another. */
function useAnswers(id: string) {
  const [answers, set] = useState<QuickAnswers>();
  const [problem, fail] = useState('');
  const latest = useRef<QuickAnswers>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const line = useRef(Promise.resolve());
  const save = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const sent = latest.current;
    line.current = line.current.then(() => request(`recordings/${id}/quick`, 'POST', { answers: sent })).then(() => fail(''), (e: unknown) => fail(`Your answer is not saved yet. ${said(e)}`));
  };
  useEffect(() => {
    let live = true;
    request<QuickAnswers>(`recordings/${id}/quick`).then((found) => { if (live) { latest.current = found; set(found); } }, (e: unknown) => { if (live) fail(`Your earlier answers could not be opened. ${said(e)}`); });
    return () => { live = false; if (timer.current) save(); };
  }, [id]);
  return {
    answers, problem,
    change(stage: string, answer: Answer) {
      // Answers that could not be opened are not written over.
      if (!answers) return;
      const { [stage]: _, ...others } = latest.current;
      latest.current = answer.changes.length || answer.text ? { ...others, [stage]: answer } : others;
      set(latest.current);
      clearTimeout(timer.current);
      timer.current = setTimeout(save, SAVE_MS);
    },
  };
}

function FightStep({ game, timeline, fight, data, answer, last, onAnswer, onNext, onFilm }: {
  game: RecordingMeta; timeline: Timeline; fight: LostFight; data?: ExplorerData; answer?: Answer; last: boolean;
  onAnswer: (answer: Answer) => void; onNext: () => void; onFilm: (second: number) => void;
}) {
  const { units } = useUnits(game.id);
  const round = timeline.rounds[fight.index];
  const stars = oneStars(units, fight.stage);
  const twice = boughtTwice(timeline, round.board!.at);
  const facts = goingIn(fight);
  const changes = answer?.changes ?? [];
  const toggle = (c: FightChange) => onAnswer({ ...answer, changes: changes.includes(c) ? changes.filter((x) => x !== c) : c === 'none' ? ['none'] : [...changes.filter((x) => x !== 'none'), c] });
  return <div className="five-fight">
    <div>
      {game.noPictures ? <p className="five-none">You kept only the stats of this game, so there is nothing to watch.</p>
        : game.videoGone ? <Pictures id={game.id} seconds={fightSeconds(timeline, fight.index)} />
          : <Clip id={game.id} from={round.start} to={Math.min(lostAt(timeline, fight.index) + AFTER, round.end)} begin={Math.max(round.start, round.board!.at - BEFORE)} />}
      {units && data && <RoundBoard round={round} units={units} data={data} />}
    </div>
    <div>
      <h1 tabIndex={-1}>{fight.stage} cost you {fight.lost} health</h1>
      <p className="five-left">{fight.left > 0 ? `You had ${fight.left} left.` : 'It knocked you out.'}{facts.length > 0 && ` Going in, you had ${facts.join('; ')}.`}</p>
      {couldHaveRolled(fight, stars) && <p className="five-weigh"><strong>{stars!.n} of your {stars!.of} units had one star, with {fight.gold} gold in the bank.</strong> Was saving it worth this fight, or would you spend some here?
        {twice.length > 0 && ` By then you had bought two copies ${twice.length > 1 ? 'each ' : ''}of ${listed.format(twice.slice(0, 4))}.`}</p>}
      <fieldset>
        <legend>What would you change before this fight?</legend>
        <div>{FIGHT_CHANGES.map((c) => <button key={c} type="button" aria-pressed={changes.includes(c)} onClick={() => toggle(c)}>{CHANGE[c]}</button>)}</div>
      </fieldset>
      <label className="five-text">In your own words, if you like
        <textarea rows={2} maxLength={MAX_TEXT} value={answer?.text ?? ''} onChange={(e) => onAnswer({ changes, ...(e.target.value ? { text: e.target.value } : {}) })} /></label>
      <div className="five-actions">
        <button type="button" className="button button--primary" onClick={onNext}>{last ? 'On to the lesson' : 'Next fight'}</button>
        <button type="button" className="button button--plain" onClick={() => onFilm(round.start)}><Clapperboard size={15} /> Whole round in Film room</button>
      </div>
    </div>
  </div>;
}

/** Seconds of planning before the fight, and of what came after it. */
const BEFORE = 8, AFTER = 3;

/** One round of the video. It starts a little before the fight and stops after it; the planning before it is a drag away. */
function Clip({ id, from, to, begin }: { id: string; from: number; to: number; begin: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(begin);
  const [playing, setPlaying] = useState(false);
  const [fast, setFast] = useState(false);
  const [failed, setFailed] = useState(false);
  const over = time >= to - .1;
  const seek = (second: number) => { setTime(second); if (video.current) video.current.currentTime = second; };
  const play = () => { video.current?.play()?.catch(() => {}); };
  const toggle = () => {
    if (playing) return video.current?.pause();
    if (over) seek(begin);
    play();
  };
  useEffect(() => { if (video.current) video.current.playbackRate = fast ? 2 : 1; }, [fast]);
  return <div className="five-clip">
    <div className="five-screen">
      <video ref={video} src={`/api/recordings/${id}/video`} preload="auto" onClick={toggle}
        onLoadedMetadata={(e) => { e.currentTarget.currentTime = time; e.currentTarget.playbackRate = fast ? 2 : 1; play(); }}
        onTimeUpdate={(e) => {
          const player = e.currentTarget;
          if (player.seeking) return;
          if (player.currentTime >= to) player.pause();
          setTime(Math.min(player.currentTime, to));
        }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setFailed(true)} />
      {failed && <p role="alert">The video could not be played. Check that it is still in your recordings folder.</p>}
    </div>
    <div className="five-controls">
      <button type="button" className="button" aria-label={playing ? 'Pause' : over ? 'Watch again' : 'Play'} onClick={toggle}>{playing ? <Pause size={16} fill="currentColor" /> : over ? <RotateCcw size={16} /> : <Play size={16} fill="currentColor" />}</button>
      <input type="range" aria-label="Moment of the round" aria-valuetext={clock(time)} min={from} max={to} step={.1} value={time} onChange={(e) => seek(Number(e.target.value))} />
      <button type="button" className="button" aria-pressed={fast} onClick={() => setFast(!fast)}>Double speed</button>
    </div>
  </div>;
}

/** What is left to see once the video is gone. */
function Pictures({ id, seconds }: { id: string; seconds: number[] }) {
  const [at, go] = useState(0);
  return <div className="five-clip">
    <div className="five-screen"><Stills id={id} second={seconds[at]} /></div>
    <div className="pick" role="group" aria-label="Pictures of the fight">{seconds.map((s, i) => <button key={s} type="button" aria-pressed={i === at} onClick={() => go(i)}>{i === 0 ? 'Going in' : i === seconds.length - 1 ? 'At the end' : clock(s)}</button>)}</div>
  </div>;
}

interface LessonDraft { text: string; focus: boolean }

function LessonStep({ fights, answers, draft, onDraft, onNext }: { fights: LostFight[]; answers: QuickAnswers; draft: LessonDraft; onDraft: (draft: LessonDraft) => void; onNext: () => void }) {
  const { focus } = useFocus();
  const rules = rulesFrom(answers, fights);
  const told = fights.filter((f) => answers[f.stage]);
  return <section className="five-lesson">
    <h1 tabIndex={-1}>What do you take into your next game?</h1>
    {!fights.length && <p>No lost fight could be read in this game. What went well counts too.</p>}
    {told.length > 0 && <dl>{told.map(({ stage }) => <div key={stage}><dt>{stage}</dt><dd>{[...answers[stage].changes.map((c) => CHANGE[c]), answers[stage].text].filter(Boolean).join('. ')}</dd></div>)}</dl>}
    <label className="five-text">One lesson, short enough to remember
      <textarea rows={3} maxLength={MAX_TEXT} value={draft.text} onChange={(e) => onDraft({ ...draft, text: e.target.value })} /></label>
    {rules.length > 0 && <div className="five-rules"><p>Or start from one of your answers:</p>{rules.map((r) => <button key={r} type="button" aria-pressed={draft.text === r} onClick={() => onDraft({ ...draft, text: r })}>{r}</button>)}</div>}
    {draft.text.trim() && <label className="five-check"><input type="checkbox" checked={draft.focus} onChange={(e) => onDraft({ ...draft, focus: e.target.checked })} />
      <span>Make it my focus for the next game{focus && focus.rule !== draft.text.trim() && <small>It replaces “{focus.rule}”</small>}</span></label>}
    <div className="five-actions"><button type="button" className="button button--primary" onClick={onNext}>{draft.text.trim() ? 'On to the video' : 'Skip the lesson'}</button></div>
  </section>;
}

type Choice = Keep | 'video';
const DONE: Record<Choice, string> = { video: 'Finish review', pictures: 'Finish, save pictures, delete video', stats: 'Finish and delete video', nothing: 'Finish and delete the whole game' };

function KeepStep({ game, lesson }: { game: RecordingMeta; lesson: LessonDraft }) {
  const only: Choice[] = game.noPictures ? ['stats', 'nothing'] : game.videoGone ? ['pictures', 'stats', 'nothing'] : ['video', 'pictures', 'stats', 'nothing'];
  /** What it is now. Nothing goes unless the player picks it. */
  const now = only[0];
  const [keep, pick] = useState<Choice>(game.wish ?? now);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const { choose } = useFocus();
  const text = lesson.text.trim();
  const finish = async () => {
    setBusy(true);
    fail('');
    try {
      // First what is to be remembered, and only then what goes.
      if (text) await request<Lesson[]>('lessons', 'POST', { recording: game.id, text });
      if (text && lesson.focus) await choose({ rule: text });
      await request(`recordings/${game.id}/quick/done`, 'POST', { pictures: keep === 'pictures' && keep !== now });
      if (keep === 'stats' && keep !== now) await request(`recordings/${game.id}/pictures`, 'POST', { keep });
      if (keep === 'nothing') await request(`recordings/${game.id}`, 'DELETE');
      goTo('done');
    } catch (e) { fail(said(e)); setBusy(false); }
  };
  return <section className="five-keep">
    <h1 tabIndex={-1}>What do you want to keep of this game?</h1>
    <KeepPicker<Choice> name="quick-keep" keep={keep} pick={pick} only={only} />
    <p>{keep === now ? 'Nothing is deleted. You can still change this in Capture.'
      : keep === 'pictures' ? `The video goes once all pictures are saved, which takes a few minutes and frees about ${size(game.bytes)}. You can go on with the next game meanwhile. Once the video is gone, you can’t get it back.`
        : `${game.videoGone ? 'This' : `This frees about ${size(game.bytes)}. It`} can’t be undone.`}</p>
    {error && <p role="alert">{error}</p>}
    <div className="five-actions"><button type="button" className={`button ${keep === 'nothing' ? 'cap-danger' : 'button--primary'}`} disabled={busy} onClick={() => void finish()}>{keep === now ? DONE.video : keep === 'stats' && game.videoGone ? 'Finish and delete pictures' : DONE[keep]}</button></div>
  </section>;
}

/** After the last step. The game itself can be gone by now. */
export function ReviewDone({ games, onReview, onReport }: { games: RecordingMeta[]; onReview: (id: string) => void; onReport: () => void }) {
  const left = unreviewed(games);
  return <main className="five"><div className="five-page five-done">
    <h1>{left.length ? 'Reviewed.' : 'You have reviewed every game.'}</h1>
    <p>{left.length ? `${left.length} ${left.length === 1 ? 'game is' : 'games are'} left. Your lessons are in Match report, and your AI reviews see them too.` : 'New games show up in Capture once they have been read.'}</p>
    <div className="five-actions">
      {left.length > 0 && <button type="button" className="button button--primary" onClick={() => onReview(left[0].id)}><Timer size={16} /> Review the next game</button>}
      <button type="button" className="button" onClick={onReport}>Back to Match report</button>
    </div>
  </div></main>;
}
