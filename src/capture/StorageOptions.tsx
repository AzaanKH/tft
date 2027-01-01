import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { KEEP, type CaptureState, type Keep, type RecordingMeta } from './api';
import { overdue } from './overdue';
import { mayBeOld } from './patches';
import type { useCapture } from './useCapture';

type Act = (run: () => Promise<unknown>) => Promise<void>;
type Call = ReturnType<typeof useCapture>['call'];

export const size = (bytes?: number) => !bytes ? '' : bytes > 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;

const CHOICES = [30, 20, 10];
/** About a game and a half of room: a recording that runs out of space is lost. */
const LOW = 10;

/** What can stay of a game once its video goes. */
export const KEEPS: Record<Keep, { name: string; says: string }> = {
  pictures: { name: 'Keep pictures', says: 'About 250 MB a game. Hexline first saves a picture every 3 seconds while you planned, each shop and the fights, so the coach can still look at your rounds.' },
  stats: { name: 'Keep only the stats', says: 'Under 1 MB a game. Health, gold, shops, units, results, chats, notes and reviews stay. There is nothing left to look at, so the coach can’t review more of its rounds.' },
  nothing: { name: 'Delete the whole game', says: 'The game leaves your report, trends and results by comp, along with its chats, notes and reviews. Lessons and corrections stay.' },
};

const CHOICE: Record<Keep | 'video', { name: string; says: string }> = { ...KEEPS, video: { name: 'Keep the video', says: 'The game stays as it is, and you can watch it again.' } };

export function KeepPicker<K extends Keep | 'video' = Keep>({ name, keep, pick, only = KEEP as readonly Keep[] as readonly K[] }: { name: string; keep: K; pick: (keep: K) => void; only?: readonly K[] }) {
  return <fieldset className="cap-keep">
    <legend>What should stay?</legend>
    {only.map((k) => <label key={k}><input type="radio" name={name} checked={keep === k} onChange={() => pick(k)} /><span><strong>{CHOICE[k].name}</strong>{CHOICE[k].says}</span></label>)}
  </fieldset>;
}

const OLDER: Record<Keep, string> = { pictures: 'turn into pictures', stats: 'keep only their stats', nothing: 'are deleted' };

/** What the videos take, and how many of them to keep. Nothing is deleted before the player has chosen and confirmed it. */
export function StorageOptions({ state, recordings, act, call }: { state: CaptureState; recordings: RecordingMeta[]; act: Act; call: Call }) {
  const { storage, settings: { keepVideos, older = 'pictures' }, keeping } = state;
  const [asking, ask] = useState<number>();
  const [keep, pick] = useState<Keep>(older);
  if (!storage || !recordings.length) return null;
  const low = storage.fits !== undefined && storage.fits < LOW;
  const choose = (newest: number | null) => { ask(undefined); void act(() => call('PUT', 'capture/settings', { keepVideos: newest, ...(newest === null ? {} : { older: keep }) })); };
  const going = asking === undefined ? [] : overdue(recordings, asking, keep);
  const videos = going.filter((r) => !r.videoGone);
  const frees = size(videos.reduce((sum, r) => sum + (r.bytes ?? 0), 0));
  const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
  return <section className="cap-storage" aria-labelledby="storage-title">
    <h2 id="storage-title">Space for your videos</h2>
    {storage.videos > 0 && <p>{storage.videos} {storage.videos === 1 ? 'video takes' : 'videos take'} <strong>{size(storage.bytes)}</strong>.
      {storage.free !== undefined && storage.fits !== undefined && <> {size(storage.free)} is free, which is room for about <strong>{storage.fits} more {storage.fits === 1 ? 'game' : 'games'}</strong>.</>}</p>}
    {low && <p className="cap-warning" role="alert"><TriangleAlert size={15} /> Your drive is almost full. A recording that runs out of space is lost.</p>}
    <div className="pick" role="group" aria-label="Which videos to keep">
      <button type="button" aria-pressed={keepVideos === undefined} onClick={() => choose(null)}>Keep every video</button>
      {CHOICES.map((n) => <button key={n} type="button" aria-pressed={keepVideos === n} onClick={() => { pick(older); ask(n); }}>Newest {n}</button>)}
    </div>
    <p className="cap-muted">{keepVideos === undefined ? 'You can also make room one game at a time, with “Free up space” below.'
      : `Games older than your newest ${keepVideos} ${OLDER[older]} by themselves, except the ones you starred.`}
      {keeping && ` Saving pictures of a game now, ${Math.round(keeping.progress * 100)}%.`}</p>
    {asking !== undefined && <div className="cap-rec__drop">
      <KeepPicker name="older" keep={keep} pick={pick} />
      <p role="status"><strong>{!going.length ? 'Nothing has to go yet.'
        : keep === 'nothing' ? `${many(going.length, 'game', 'games')} will be deleted${frees && `, which frees about ${frees}`}.`
          : videos.length ? `${many(videos.length, 'video', 'videos')} will be deleted, which frees about ${frees}.` : `The pictures of ${many(going.length, 'game', 'games')} will be deleted.`}</strong> From then on, this happens to every game once it is no longer among your newest {asking}. It can’t be undone. Star a game below to always keep it.</p>
      <button type="button" className={`button ${keep === 'nothing' ? 'cap-danger' : 'button--primary'}`} onClick={() => choose(asking)}>{keep === 'nothing' ? `Delete all but the newest ${asking}` : `Keep only the newest ${asking} videos`}</button>
      <button type="button" className="button" onClick={() => ask(undefined)}>Cancel</button>
    </div>}
  </section>;
}

/** Makes room with one game: what stays of it is the player's choice. */
export function FreeSpace({ r, act, call, onClose }: { r: RecordingMeta; act: Act; call: Call; onClose: () => void }) {
  const readable = r.read?.status === 'done';
  const only = KEEP.filter((k) => k === 'nothing' || (readable && (k === 'stats' ? !r.noPictures : !r.videoGone)));
  const [keep, pick] = useState<Keep>(only[0]);
  const go = () => {
    onClose();
    void act(() => keep === 'nothing' ? call('DELETE', `recordings/${r.id}`) : call('POST', `recordings/${r.id}/pictures`, { keep }));
  };
  return <div className="cap-rec__drop">
    <KeepPicker name={`keep-${r.id}`} keep={keep} pick={pick} only={only} />
    <p>{r.videoGone || !r.bytes ? 'This' : `The video goes, which frees about ${size(r.bytes)}. This`} can’t be undone.</p>
    <button type="button" className={`button ${keep === 'nothing' ? 'cap-danger' : 'button--primary'}`} onClick={go}>{keep === 'nothing' ? 'Delete the whole game' : keep === 'stats' ? (r.videoGone ? 'Delete pictures, keep stats' : 'Delete video, keep stats') : 'Save pictures, delete video'}</button>
    <button type="button" className="button" onClick={onClose}>Cancel</button>
  </div>;
}

const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

/** Riot does not say which patch a match was played on, so Hexline goes by the day. */
export function PatchSetting({ state, act, call }: { state: CaptureState; act: Act; call: Call }) {
  const { patches } = state.settings;
  const [patch, setPatch] = useState('');
  const [date, setDate] = useState('');
  const now = patches.at(-1);
  if (!now) return null;
  const old = mayBeOld(patches, Date.now());
  const save = () => act(async () => {
    await call('PUT', 'capture/settings', { patch, start: new Date(`${date}T12:00`).getTime() });
    setPatch('');
    setDate('');
  });
  return <details className="cap-patch" open={old || undefined}>
    <summary>Patch {now.patch} since {day.format(now.start)}</summary>
    <p className="cap-muted">{old ? 'A newer patch is probably out. ' : ''}Every game is saved with its patch, by the day it was played. Add a new patch when it goes live, and the games since then get it.</p>
    <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <label>Patch <input value={patch} placeholder="19.3" size={6} onChange={(e) => setPatch(e.target.value)} /></label>
      <label>Live since <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <button className="button" disabled={!patch.trim() || !date}>Add patch</button>
    </form>
  </details>;
}
