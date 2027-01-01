import { useMemo, useState, type ReactNode } from 'react';
import { Flag, MessageSquare } from 'lucide-react';
import { ALL_GAMES, type RecordingMeta } from '../capture/api';
import { ordinal } from '../explorer/parts';
import { useExplorerData } from '../explorer/useExplorerData';
import { gameDate } from '../film/GameBar';
import { Legal } from '../Legal';
import { GamesChat, left } from './GamesChat';
import { ENOUGH } from './habits';
import { FocusButton } from './Focus';
import { usePlayed } from './played';
import { useCorrections, WrongForm } from './told';
import { COMPARES, EVERY_PATCH, findTrends, LATELY, lately, onePatch, type Trend } from './trends';
import './habits.css';
import './trends.css';

type Watch = (recording: string, second: number) => void;

/** What keeps happening over all your games, what it went with, and what to do instead. */
export function KeepsHappening({ games, onWatch, children }: { children?: ReactNode; /** Every game that has been read. */ games: RecordingMeta[]; onWatch: Watch }) {
  const { played, retry } = usePlayed(games);
  const explorer = useExplorerData();
  const data = explorer.status === 'ready' ? explorer.data : undefined;
  const [asked, setAsked] = useState<string | undefined>(() => (left.open ? '' : undefined));
  const { corrections, add, remove } = useCorrections();
  const wrong = corrections.filter((c) => c.pattern);
  const [doubting, doubt] = useState<string>();
  const [choice, setChoice] = useState(left.patch);
  const scope = onePatch(games.filter((g) => played?.some((p) => p.id === g.id)), choice);
  const counted = scope.games.map((g) => g.id).join();
  const found = useMemo(() => {
    const ids = new Set(counted.split(','));
    const names = new Map(data?.items.map((i) => [i.id, i.name]));
    const places = new Map(games.map((g) => [g.id, g.match?.placement]));
    return played && findTrends(played.filter((g) => ids.has(g.id)).map((g) => ({ ...g, place: places.get(g.id) })), (id) => names.get(id) ?? id, new Set(wrong.map((c) => c.pattern!)));
  }, [played, counted, wrong.map((c) => c.id).join(), data, games.map((g) => g.match?.placement).join()]);
  const talk = (question?: string) => {
    left.open = question !== undefined;
    if (question) left.draft = question;
    setAsked(question);
  };
  const page = (content: ReactNode, beside?: ReactNode) => <div className="habits-page"><main className="report"><div className="report-page">{children}<div className="trends">{content}</div></div><Legal /></main>{beside}</div>;
  if (!played || !found || explorer.status === 'loading') return page(<p className="empty" role="status">Opening your games…</p>);

  const missing = games.length - played.length;
  const again = missing > 0 && <p role="alert">{missing === 1 ? '1 game' : `${missing} games`} could not be opened. <button type="button" className="text-button" onClick={retry}>Try again</button></p>;
  if (played.length < ENOUGH) return page(<>{again}<h1>It takes {ENOUGH} games to see what keeps happening</h1><p className="trends-note">You have {played.length} so far. Record a few more, and they show up here once Hexline has read them.</p></>);
  const dates = new Map(games.map((g) => [g.id, gameDate(g.startedAt)]));
  const { patches, patch } = scope;
  const total = scope.games.length;
  const newest = patches[0];
  const pick = (next: string) => { left.patch = next; setChoice(next); };
  const byPatch = patches.length > 1 && <div className="trends-patch">
    <div className="pick" role="group" aria-label="Which games">
      {patches.map((p) => <button key={p.patch} type="button" aria-pressed={p.patch === patch} onClick={() => pick(p.patch)}>Patch {p.patch}</button>)}
      <button type="button" aria-pressed={!patch} onClick={() => pick(EVERY_PATCH)}>All patches</button>
    </div>
    {patch !== newest.patch && newest.count < COMPARES && <p className="trends-note">Patch {newest.patch} has {newest.count === 1 ? '1 game' : `${newest.count} games`} so far. It takes {COMPARES} to compare finishes.</p>}
  </div>;
  const question = (t: Trend) => `Look at the rounds behind “${t.title}” in my ${patch ? `patch ${patch} ` : ''}games. What could I have done instead in each, with what I had?`;
  return page(<>
    {again}
    {byPatch}
    <h1>{found.costly.length ? 'What keeps costing you' : total < COMPARES ? `It takes ${COMPARES} games to compare finishes` : 'Nothing keeps costing you'}</h1>
    <p className="trends-note">{found.costly.length
      ? <>Each number is where a game finished, oldest first. Filled games are the ones it happened in: click one to watch it.{total > LATELY && ` Your last ${LATELY} stand apart.`}</>
      : total < COMPARES ? `${patch ? `Patch ${patch} has` : 'You have'} ${total} so far.`
      : `Nothing that happened again and again in these ${total} games went with worse finishes.`}</p>
    {found.costly.map((t) => <section className="trend" key={t.kind} aria-label={t.title}>
      <h2>{t.title}</h2>
      <p>{often(t)} {t.finish && <>You finished <strong>{t.finish.with.toFixed(1)}</strong> on average in those, and <strong>{t.finish.without.toFixed(1)}</strong> in the others.</>}</p>
      {t.seen && <p>{t.seen}</p>}
      <Tape trend={t} dates={dates} onWatch={onWatch} />
      <div className="trend-instead">
        <div><h3>Do this instead</h3><p>{t.instead}</p>
          <button type="button" className="button" onClick={() => talk(question(t))}><MessageSquare size={15} /> Ask the coach about my rounds</button></div>
        <div className="guide-rule"><strong>Next game</strong><p>{t.rule}</p><FocusButton rule={t.rule} pattern={t.kind} stage={t.stage} /></div>
      </div>
      {doubting === t.kind ? <WrongForm question="Why is this not a problem?" always onCancel={() => doubt(undefined)} onSend={async (text) => { await add({ recording: ALL_GAMES, claim: t.title, text, always: true, pattern: t.kind }); doubt(undefined); }} />
        : <button type="button" className="told-flag" onClick={() => doubt(t.kind)}><Flag size={13} /> That’s not a problem for me</button>}
    </section>)}
    {found.fine.length > 0 && <section className="trends-fine">
      <h2>Keeps happening, but not with worse finishes</h2>
      <p className="trends-note">No need to fix these first.</p>
      <ul>{found.fine.map((t) => <li key={t.kind}><b>{t.title}</b><span>{t.times} of {t.of} games. {t.finish!.with.toFixed(1)} on average with it, {t.finish!.without.toFixed(1)} without.</span></li>)}</ul>
    </section>}
    {wrong.length > 0 && <section className="trends-fine"><h2>Hidden, because you said so</h2><ul>{wrong.map((c) => <li key={c.id}><b>{c.claim}</b><span>“{c.text}” <button type="button" className="text-button" onClick={() => void remove(c.id).catch(() => {})}>Show it again</button></span></li>)}</ul></section>}
    {(found.costly.length > 0 || total >= COMPARES) && <p className="trends-note">Finishes show what went together in your games. They do not prove that one caused the other.</p>}
  </>, asked !== undefined && <GamesChat key={asked} games={games} played={played} starter={found.costly[0] ? question(found.costly[0]) : 'What changed over my games?'} data={data} onWatch={onWatch} onClose={() => talk()} />);
}

function often(t: Trend) {
  const last = lately(t);
  const all = `It happened in ${t.times} of ${t.of} games`;
  if (t.games.length <= LATELY) return `${all}.`;
  // Under half as often as before.
  const [before, of] = [t.times - last.times, t.of - last.of];
  return `${all}, ${last.times || 'none'} of them in your last ${last.of}${before >= ENOUGH && last.times * of * 2 < before * last.of ? ', so it is getting rarer' : ''}.`;
}

/** Every game as its finish, with the ones it happened in filled. */
function Tape({ trend, dates, onWatch }: { trend: Trend; dates: Map<string, string>; onWatch: Watch }) {
  return <ol className="trend-tape">{trend.games.map(({ id, place, examples }, i) => {
    const late = trend.games.length > LATELY && i === trend.games.length - LATELY;
    const says = [dates.get(id), place ? ordinal(place) : 'no finish yet', ...(examples?.map((e) => `${e.stage}: ${e.says}`) ?? ['not read'])].join(', ');
    return <li key={id} data-late={late || undefined}>{examples?.length
      ? <button type="button" title={says} aria-label={`Watch ${says}`} onClick={() => onWatch(id, examples[0].at)}>{place ?? '?'}</button>
      : <span title={says}>{place ?? '?'}</span>}</li>;
  })}</ol>;
}
