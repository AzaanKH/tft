import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { READER_VERSION, type CaptureState, type RecordingMeta } from './api';
import { mayBeOld } from './patches';
import type { useCapture } from './useCapture';

type Act = (run: () => Promise<unknown>) => Promise<void>;
type Call = ReturnType<typeof useCapture>['call'];

export const size = (bytes?: number) => !bytes ? '' : bytes > 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;

const CHOICES = [30, 20, 10];
/** About a game and a half of room: a recording that runs out of space is lost. */
const LOW = 10;

/** The videos that would go if only the newest few were kept. The service decides the same way. */
export const wouldGo = (recordings: RecordingMeta[], keep: number) => recordings.filter((r) => r.match || r.read?.status === 'done').slice(keep)
  .filter((r) => !r.videoGone && !r.keepVideo && r.read?.status === 'done' && r.read.version === READER_VERSION);

/** What the videos take, and how many of them to keep. Nothing is deleted before the player has chosen and confirmed it. */
export function StorageOptions({ state, recordings, act, call }: { state: CaptureState; recordings: RecordingMeta[]; act: Act; call: Call }) {
  const { storage, settings: { keepVideos }, keeping } = state;
  const [asking, ask] = useState<number>();
  if (!storage?.videos) return null;
  const low = storage.fits !== undefined && storage.fits < LOW;
  const choose = (keep: number | null) => { ask(undefined); void act(() => call('PUT', 'capture/settings', { keepVideos: keep })); };
  const going = asking === undefined ? [] : wouldGo(recordings, asking);
  return <section className="cap-storage" aria-labelledby="storage-title">
    <h2 id="storage-title">Space for your videos</h2>
    <p>{storage.videos} {storage.videos === 1 ? 'video takes' : 'videos take'} <strong>{size(storage.bytes)}</strong>.
      {storage.free !== undefined && storage.fits !== undefined && <> {size(storage.free)} is free, which is room for about <strong>{storage.fits} more {storage.fits === 1 ? 'game' : 'games'}</strong>.</>}</p>
    {low && <p className="cap-warning" role="alert"><TriangleAlert size={15} /> Your drive is almost full. A recording that runs out of space is lost.</p>}
    <div className="pick" role="group" aria-label="Which videos to keep">
      <button type="button" aria-pressed={keepVideos === undefined} onClick={() => choose(null)}>Keep every video</button>
      {CHOICES.map((n) => <button key={n} type="button" aria-pressed={keepVideos === n} onClick={() => ask(n)}>Newest {n}</button>)}
    </div>
    <p className="cap-muted">{keepVideos === undefined ? 'Older games can go on without their video: Hexline keeps pictures of every round, and everything it read.'
      : `Games older than your newest ${keepVideos} turn into pictures by themselves, except the ones you starred.`}
      {keeping && ` Saving pictures of a game now, ${Math.round(keeping.progress * 100)}%.`}</p>
    {asking !== undefined && <div className="cap-rec__drop">
      <p><strong>{going.length ? `${going.length} ${going.length === 1 ? 'video' : 'videos'} will be deleted, which frees about ${size(going.reduce((sum, r) => sum + (r.bytes ?? 0), 0))}.` : 'No video has to go yet.'}</strong> From then on, this happens to every game once it is no longer among your newest {asking}. Hexline saves pictures of a game first. Deleted videos can’t be brought back. Star a game below to always keep its video.</p>
      <button type="button" className="button button--primary" onClick={() => choose(asking)}>Keep only the newest {asking}</button>
      <button type="button" className="button" onClick={() => ask(undefined)}>Cancel</button>
    </div>}
  </section>;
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
