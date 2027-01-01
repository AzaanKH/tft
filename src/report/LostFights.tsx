import { useEffect, useMemo, useState } from 'react';
import { LoaderCircle, MessageSquare, Play } from 'lucide-react';
import { CHAT_APP_NAME, type ChatApp, type FightReason, type FightReviews, type RecordingMeta, type Timeline } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { ItemIcon, UnitIcon } from '../explorer/parts';
import { remembered, request } from '../film/useChat';
import { lostFights, type LostFight } from './fights';
import { Claim } from './told';
import { usePicture } from './usePicture';
import './fights.css';

const REASON: Record<FightReason, string> = {
  stars: 'Their units had more stars', items: 'Their items were better', units: 'They had more or costlier units', frontline: 'Your frontline fell too early',
  damage: 'You lacked the damage', position: 'It came down to positioning', traits: 'Their traits were stronger', close: 'It could have gone either way',
};
const SURE = { clear: '', likely: 'Likely, going by stars and items.', unsure: 'A guess: the frames do not show it clearly.' };
const SHOWN = 6;
const POLL_MS = 1_000;

/** Why the costliest fights were lost: what was read as they began, and what the coach sees in them. */
export function LostFights({ game, timeline, data, onWatch }: { game: RecordingMeta; timeline: Timeline; data?: ExplorerData; onWatch: (second: number, draft?: string) => void }) {
  const fights = useMemo(() => {
    const names = new Map(data?.items.map((i) => [i.id, i.name]));
    return lostFights(timeline, undefined, (id) => names.get(id) ?? id).slice(0, SHOWN);
  }, [timeline, data]);
  const [picked, pick] = useState<string>();
  const [state, setState] = useState<FightReviews>();
  const [error, fail] = useState('');
  const path = `recordings/${game.id}/fights`;
  const load = () => request<FightReviews>(path).then((s) => { if (s?.reviews) setState(s); }, () => {});
  useEffect(() => { void load(); }, [path]);
  useEffect(() => {
    if (!state?.looking) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [state?.looking, path]);
  if (!fights.length) return null;
  const fight = fights.find((f) => f.stage === (picked ?? state?.looking)) ?? fights[0];
  const look = async () => {
    fail('');
    try {
      const ready = (await request<ChatApp[]>('chat/apps')).filter((a) => !a.problem);
      const app = ready.find((a) => a.id === remembered()) ?? ready[0];
      if (!app) throw new Error(`Hexline needs ${Object.values(CHAT_APP_NAME).join(' or ')} on this computer, signed in, to look at a fight.`);
      setState(await request<FightReviews>(path, 'POST', { app: app.id, round: fight.stage }));
    } catch (e) { fail(e instanceof Error ? e.message : String(e)); }
  };
  return <section className="fights" aria-labelledby="fights-title">
    <h2 id="fights-title">Why you lost these fights</h2>
    <div className="fights-pick" role="group" aria-label="Lost fights, costliest first">{fights.map((f) => <button type="button" key={f.stage} aria-pressed={f === fight} onClick={() => pick(f.stage)}>
      <b>{f.stage}</b><small>{f.lost} health</small>{state?.reviews[f.stage] && <i title="Looked at" />}</button>)}</div>
    <Fight key={fight.stage} game={game} fight={fight} state={state} error={error} data={data} onLook={() => void look()} onWatch={onWatch} />
  </section>;
}

function Fight({ game, fight, state, error, data, onLook, onWatch }: { game: RecordingMeta; fight: LostFight; state?: FightReviews; error: string; data?: ExplorerData; onLook: () => void; onWatch: (second: number, draft?: string) => void }) {
  const review = state?.reviews[fight.stage];
  const looking = state?.looking === fight.stage;
  const second = review?.second ?? fight.at;
  const picture = usePicture(game.id, second);
  const problem = error || state?.problem;
  const facts = [
    fight.gold !== undefined && fight.gold >= 10 && `${fight.gold} gold in the bank`,
    fight.could.length > 0 && `components on the bench for ${fight.could.length === 1 ? fight.could[0] : `an item (${fight.could.slice(0, 3).join(', ')}${fight.could.length > 3 ? ' and others' : ''})`}`,
    fight.level !== undefined && fight.lobbyLevel !== undefined && fight.level !== fight.lobbyLevel && `level ${fight.level}, the lobby ${fight.lobbyLevel}`,
  ].filter((f) => typeof f === 'string');
  return <div className="fight">
    <button type="button" className="fight-picture" aria-label={`${game.videoGone ? 'Open' : 'Watch'} the fight in ${fight.stage}`} onClick={() => onWatch(Math.max(0, fight.at - 2))}>
      {picture ? <img src={picture} alt={`Both boards in ${fight.stage}`} /> : <span>{game.noPictures ? 'No pictures were kept' : picture === null ? 'No picture right now' : 'Opening the fight…'}</span>}
      {!game.videoGone && <i><Play size={16} fill="currentColor" /></i>}
    </button>
    <div>
      {review ? <>
        <Claim recording={game.id} stage={fight.stage} text={review.why}>
          <h3>{REASON[review.reason]}</h3>
          <p>{review.why}</p>
          {SURE[review.sure] && <small>{SURE[review.sure]}</small>}
        </Claim>
        {review.change ? <Claim recording={game.id} stage={fight.stage} text={review.change}><p><strong>Before the fight you could have</strong> {lower(review.change)}</p></Claim>
          : <p>The coach found nothing you should have done differently before this fight.</p>}
        {review.enemy.length > 0 && <div className="fight-enemy"><h4>Their board{review.survivors ? `, ${review.survivors} left standing` : ''}</h4>
          <ul>{[...review.enemy].sort((a, b) => b.items.length - a.items.length).map((u, i) => <Enemy key={i} unit={u} data={data} />)}</ul></div>}
      </> : <>
        <h3>{fight.lost} health lost, {fight.left > 0 ? `${fight.left} left` : 'knocked out'}</h3>
        {looking ? <p role="status"><LoaderCircle size={15} className="fight-spin" /> The coach is looking at this fight…</p>
          : game.noPictures ? <p>You kept only the stats of this game, so the coach can’t look at the fight.</p>
          : <p>Hexline knows your side. The coach can look at the frames and say who beat you, and what decided it.</p>}
      </>}
      {facts.length > 0 && <p className="fight-facts"><strong>Going in, you had</strong> {facts.join('; ')}.</p>}
      {problem && !looking && <p role="alert">{problem}</p>}
      <div className="fight-actions">
        {!looking && !game.noPictures && <button type="button" className={review ? 'button' : 'button button--primary'} disabled={Boolean(state?.looking)} onClick={onLook}>{review ? 'Look again' : 'Find out why'}</button>}
        <button type="button" className="button" onClick={() => onWatch(fight.at, `Let's go over round ${fight.stage}. `)}><MessageSquare size={14} /> Talk about it</button>
        {!review && !looking && !game.noPictures && <small>Sends five frames and this game’s readings to your AI app. One request, or up to three once you have corrected the coach.</small>}
      </div>
    </div>
  </div>;
}

/** The sentence goes on from words in front of it. Names keep their capital. */
const lower = (text: string) => text.replace(/^(You could have|Before the fight,?) /i, '').replace(/^(Put|Roll|Rolled|Level|Leveled|Make|Made|Build|Built|Move|Moved|Spend|Spent|Use|Used|Slam|Slammed|Buy|Bought|Field|Fielded|Swap|Swapped|Combine|Combined|Equip|Equipped)\b/, (w) => w.toLowerCase());

function Enemy({ unit, data }: { unit: FightReviews['reviews'][string]['enemy'][number]; data?: ExplorerData }) {
  const at = data?.units.findIndex((u) => u.name === unit.name) ?? -1;
  const items = unit.items.flatMap((name) => { const i = data?.items.findIndex((x) => x.name === name) ?? -1; return i >= 0 ? [i] : []; });
  return <li title={[unit.name, unit.stars && `${unit.stars}-star`, ...unit.items].filter(Boolean).join(', ')}>
    {data && at >= 0 ? <UnitIcon data={data} unit={at} star={unit.stars ?? undefined} size={46} items={items} />
      : <span>{unit.name}<small>{'★'.repeat(unit.stars ?? 0)}</small>{data && items.map((i, k) => <ItemIcon key={k} data={data} item={i} size={16} />)}</span>}
  </li>;
}
