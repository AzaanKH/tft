import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CopyButton } from '../CopyButton';
import { Legal } from '../Legal';
import { Check, Circle, Clapperboard, Clock, Link2, LoaderCircle, MonitorPlay, Play, ScanText, Square, Star, Timer, Trash2, TriangleAlert, X } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import { ordinal, UnitIcon } from '../explorer/parts';
import { useExplorerData } from '../explorer/useExplorerData';
import { unreviewed } from '../report/quick';
import { ENCODER_LABEL, type CaptureSnapshot, type CaptureState, type LinkedMatch, type RecordingMeta } from './api';
import { FreeSpace, StorageOptions, PatchSetting, size } from './StorageOptions';
import { inDesktopApp, useCapture } from './useCapture';
import './capture.css';

type Call = ReturnType<typeof useCapture>['call'];

/** Record → link → read: the Capture tab. The work happens in `npm run capture`; this page shows and steers it. */
export function CaptureView({ onOpenFilm, onReview }: { onOpenFilm: (id: string) => void; /** Starts the five-minute review of a game. */ onReview: (id: string) => void }) {
  const { connection, call } = useCapture();
  const explorer = useExplorerData();
  const data = explorer.status === 'ready' ? explorer.data : undefined;

  return (
    <>
      {connection.status === 'online' && <ServiceStatus state={connection.snapshot.state} />}
      <main className="lab-scroll">
        <div className="lab-page cap-page">
          {connection.status === 'offline' && <Offline />}
          {connection.status === 'connecting' && <p className="empty" role="status">Connecting to the recorder…</p>}
          {connection.status === 'online' && <Online snapshot={connection.snapshot} call={call} data={data} onOpenFilm={onOpenFilm} onReview={onReview} />}
        </div>
        <Legal />
      </main>
    </>
  );
}

function ServiceStatus({ state }: { state: CaptureState }) {
  return (
    <p className="page-controls cap-service">
      <span>{inDesktopApp() ? 'Recorder running in the tray' : 'Capture service running'}</span>
      <span>{state.checks.encoder ? ENCODER_LABEL[state.checks.encoder] : 'No encoder'}, monitor {state.settings.monitor}</span>
    </p>
  );
}

function Offline() {
  return (
    <section className="lab-missing cap-offline">
      <h1>Recording needs the Hexline app</h1>
      <p>
        A browser page can't record the screen. The Hexline app can: it sits in the tray, records whenever TFT is open,
        then links each recording to its Riot match. It only records the screen; it never reads or changes the game.
      </p>
      <pre>npm run app</pre>
      <p className="cap-muted">
        To keep using this browser tab instead, run <code>npm run capture</code> in a second terminal; this page connects by itself.
      </p>
    </section>
  );
}

function Online({ snapshot, call, data, onOpenFilm, onReview }: { onReview: (id: string) => void; snapshot: CaptureSnapshot; call: Call; data?: ExplorerData; onOpenFilm: (id: string) => void }) {
  const { state, recordings } = snapshot;
  const empty = state.current ? 'This recording shows up here once it is saved.'
    : state.phase !== 'starting' && !isReady(state) ? 'No recordings yet. Your games show up here once the setup above works.'
      : state.settings.autoRecord ? 'No recordings yet. Start a TFT game: it records by itself and shows up here when the game is over.'
        : 'No recordings yet. Turn on automatic recording and play a game, or press Record now.';
  const [error, setError] = useState<string>();
  const act = async (run: () => Promise<unknown>) => {
    setError(undefined);
    try { await run(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <>
      <Console state={state} act={act} call={call} />
      {error && <p className="cap-error" role="alert"><TriangleAlert size={15} /> {error}</p>}
      <Setup state={state} act={act} call={call} />
      <ReviewQueue recordings={recordings} onReview={onReview} />
      <StorageOptions state={state} recordings={recordings} act={act} call={call} />
      <PatchSetting state={state} act={act} call={call} />
      <Recordings empty={empty} recordings={recordings.filter((r) => r.id !== state.current?.id)} keeping={state.keeping} busy={state.gameRunning} reading={state.reading} onOpenFilm={onOpenFilm} act={act} call={call} data={data} />
    </>
  );
}

/** The way through a pile of videos: one short review at a time, each ending with what to keep. */
function ReviewQueue({ recordings, onReview }: { recordings: RecordingMeta[]; onReview: (id: string) => void }) {
  const left = unreviewed(recordings);
  const all = recordings.filter((r) => r.read?.status === 'done').length;
  if (!left.length) return null;
  return <section className="cap-review" aria-labelledby="review-title">
    <div>
      <h2 id="review-title">{left.length === all ? `${all} ${all === 1 ? 'game' : 'games'} to review` : `${left.length} of ${all} games left to review`}</h2>
      <p>About five minutes each. Watch up to three fights you lost, write down one lesson, then choose what to keep.</p>
    </div>
    <button type="button" className="button button--primary" onClick={() => onReview(left[0].id)}><Timer size={16} /> Review {left.length === all ? 'the newest game' : 'the next game'}</button>
  </section>;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(s % 60).padStart(2, '0')}`;
};

const isReady = ({ checks }: CaptureState) => Boolean(checks.ffmpeg && checks.encoder);

type Act = (run: () => Promise<unknown>) => Promise<void>;

function Console({ state, act, call }: { state: CaptureState; act: Act; call: Call }) {
  const recording = state.phase === 'recording' && state.current;
  const now = useNow(Boolean(recording));
  const ready = isReady(state);

  let title: string;
  let detail: string;
  if (recording) {
    title = 'Recording';
    detail = state.current?.trigger === 'auto'
      ? 'It stops by itself when the game ends.'
      : 'Recording by hand: it keeps going until you stop it.';
  } else if (state.phase === 'saving') {
    title = 'Saving the last game';
    detail = 'Converting the video and grabbing a thumbnail.';
  } else if (state.phase === 'starting') {
    title = 'Checking ffmpeg';
    detail = 'Looking for a hardware encoder that can record this screen.';
  } else if (!ready) {
    title = 'Not ready to record';
    detail = 'Fix the setup below first.';
  } else if (state.settings.autoRecord && state.skipping) {
    title = 'Not recording this game';
    detail = 'You stopped it by hand. Your next game records by itself.';
  } else if (state.settings.autoRecord) {
    title = state.gameRunning ? 'In a game' : 'Waiting for a game';
    detail = `Recording starts when a game loads and stops when you leave it. ${inDesktopApp() ? 'Closing this window keeps Hexline recording from the tray.' : 'Keep the capture service running while you play.'}`;
  } else {
    title = 'Automatic recording is off';
    detail = 'Games are not recorded unless you start a recording by hand.';
  }

  return (
    <section className={`cap-console ${recording ? 'is-recording' : ''}`} aria-live="polite">
      <div className="cap-console__state">
        <h1>{title}{recording && <span className="cap-console__time">{clock(now - state.current!.startedAt)}</span>}</h1>
        <p>{detail}</p>
      </div>
      <div className="cap-console__controls">
        <label className="cap-switch">
          <input
            type="checkbox"
            checked={state.settings.autoRecord}
            onChange={(e) => act(() => call('PUT', 'capture/settings', { autoRecord: e.target.checked }))}
          />
          <span aria-hidden />
          Record games automatically
        </label>
        {recording ? (
          <button className="button button--primary" onClick={() => act(() => call('POST', 'capture/stop'))}><Square size={14} /> Stop recording</button>
        ) : (
          <button className="button button--primary" disabled={!ready || state.phase !== 'watching' && state.phase !== 'paused'} onClick={() => act(() => call('POST', 'capture/start'))}>
            <Circle size={14} fill="currentColor" /> Record now
          </button>
        )}
      </div>
    </section>
  );
}

function Check_({ ok, title, children }: { ok: boolean | 'warn'; title: string; children?: ReactNode }) {
  return (
    <li className={`cap-check ${ok === true ? 'is-ok' : ok === 'warn' ? 'is-warn' : 'is-bad'}`}>
      <span className="cap-check__mark" role="img" aria-label={ok === true ? 'Done' : 'Needs attention'}>{ok === true ? <Check size={13} /> : <X size={13} />}</span>
      <div>
        <strong>{title}</strong>
        {children}
      </div>
    </li>
  );
}

/** What still needs doing stays in view; what works folds away. */
function Setup({ state, act, call }: { state: CaptureState; act: Act; call: Call }) {
  const { checks, settings } = state;
  const list: [ok: boolean | 'warn', check: ReactNode][] = [
    [Boolean(checks.ffmpeg), <Check_ key="ffmpeg" ok={Boolean(checks.ffmpeg)} title="ffmpeg">
      <p>{checks.ffmpeg ? `Version ${checks.ffmpeg}` : 'Not found. Install ffmpeg so "ffmpeg" runs in a terminal, or set FFMPEG_PATH, then restart the service.'}</p>
    </Check_>],
    [checks.encoder === 'libx264' ? 'warn' : Boolean(checks.encoder), <Check_ key="encoder" ok={checks.encoder === 'libx264' ? 'warn' : Boolean(checks.encoder)} title="Encoder">
      <p>
        {!checks.encoder ? 'No encoder could record this screen. Run the test capture.'
          : checks.encoder === 'libx264' ? 'Recording on the CPU. It works, but costs frame rate while you play.'
          : `${ENCODER_LABEL[checks.encoder]}: recording runs on the graphics card.`}
      </p>
    </Check_>],
    [checks.riotKey, <Check_ key="key" ok={checks.riotKey} title="Riot key">
      <p>{checks.riotKey ? 'Loaded from .env. Development keys expire every 24 hours.' : checks.riotKeyProblem}</p>
    </Check_>],
    [settings.linked, <RiotId key="id" state={state} act={act} call={call} />],
  ];
  const starting = state.phase === 'starting';
  const todo = starting ? [] : list.filter(([ok]) => ok !== true);
  const done = list.filter(([ok]) => ok === true);
  const testFailed = state.test?.ok === false;

  return (
    <section className="cap-setup">
      {todo.length > 0 && <>
        <h2>Needs your attention</h2>
        <ul className="cap-checks">{todo.map(([, check]) => check)}</ul>
      </>}
      <details open={testFailed || !checks.encoder && !starting || undefined}>
        <summary>{!done.length ? 'Test capture' : todo.length ? 'Working setup and test capture' : starting ? 'Checking the setup' : 'Setup is done'}{done.length > 0 && <span>{done.length} of {list.length} checks passed</span>}</summary>
        <div className="cap-done">
          {done.length > 0 && <ul className="cap-checks">{done.map(([, check]) => check)}</ul>}
          <TestCapture state={state} act={act} call={call} />
        </div>
      </details>
    </section>
  );
}

function RiotId({ state: { settings }, act, call }: { state: CaptureState; act: Act; call: Call }) {
  const [riotId, setRiotId] = useState(settings.riotId ?? '');
  const [saving, setSaving] = useState(false);
  const save = () => act(async () => {
    setSaving(true);
    try { await call('PUT', 'capture/settings', { riotId }); } finally { setSaving(false); }
  });
  return (
    <Check_ ok={settings.linked} title="Your Riot ID">
      <p>Used to find which match a recording belongs to.</p>
      <form className="cap-riotid" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <input aria-label="Riot ID" placeholder="Name#TAG" value={riotId} onChange={(e) => setRiotId(e.target.value)} spellCheck={false} />
        <button className="button" disabled={saving || !riotId.trim() || riotId === settings.riotId}>
          {saving ? <LoaderCircle size={14} className="cap-spin" /> : null} {settings.linked ? 'Change' : 'Save'}
        </button>
      </form>
    </Check_>
  );
}

function TestCapture({ state, act, call }: { state: CaptureState; act: Act; call: Call }) {
  const [running, setRunning] = useState(false);
  const test = state.test;
  const busy = running || state.phase === 'recording' || state.phase === 'saving';
  const run = () => act(async () => {
    setRunning(true);
    try { await call('POST', 'capture/test'); } finally { setRunning(false); }
  });

  return (
    <section className="cap-test">
      <h2>Test capture</h2>
      <p>Records three seconds and shows a frame, so you can see what a game recording will contain. Run it with TFT open to check the game is visible.</p>
      <div className="cap-test__frame">
        {test?.ok !== undefined && !running ? (
          <img src={`/api/capture/test.jpg?at=${test.at}`} alt="A frame from the test capture" onError={(e) => { e.currentTarget.hidden = true; }} />
        ) : (
          <span>{running ? 'Recording three seconds…' : 'No test yet'}</span>
        )}
      </div>
      {test && !running && (
        <p className={test.ok ? 'cap-ok' : 'cap-bad'}>{test.ok ? <Check size={14} /> : <TriangleAlert size={14} />} {test.message}</p>
      )}
      <div className="cap-test__row">
        <label>
          Monitor
          <select
            value={state.settings.monitor}
            disabled={busy}
            onChange={(e) => act(() => call('PUT', 'capture/settings', { monitor: Number(e.target.value) }))}
          >
            {[0, 1, 2, 3].map((m) => <option key={m} value={m}>{m === 0 ? '0 (main display)' : m}</option>)}
          </select>
        </label>
        <button className="button" disabled={busy} onClick={run}>
          {running ? <LoaderCircle size={14} className="cap-spin" /> : <MonitorPlay size={14} />} Run test
        </button>
      </div>
    </section>
  );
}

const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Recordings({ empty, recordings, reading, keeping, busy, act, call, data, onOpenFilm }: {
  /** What to say when there are none. */
  empty: string;
  recordings: RecordingMeta[]; keeping: CaptureState['keeping']; busy: boolean; reading: CaptureState['reading']; act: Act; call: Call; data?: ExplorerData; onOpenFilm: (id: string) => void;
}) {
  const [playing, setPlaying] = useState<string>();
  return (
    <section className="cap-recordings">
      <h2>Recordings <span>{recordings.length}</span></h2>
      {recordings.length === 0 ? (
        <p className="cap-empty">{empty}</p>
      ) : (
        <ol>
          {recordings.map((r) => (
            <RecordingRow key={r.id} r={r} reading={reading} keeping={keeping} busy={busy} onOpenFilm={onOpenFilm} act={act} call={call} data={data} playing={playing === r.id} onPlay={() => setPlaying(playing === r.id ? undefined : r.id)} />
          ))}
        </ol>
      )}
    </section>
  );
}

type Step = 'done' | 'active' | 'waiting' | 'blocked';

function Steps({ r, progress }: { r: RecordingMeta; progress?: number }) {
  const recorded: Step = r.status === 'failed' ? 'blocked' : r.status === 'saving' ? 'active' : 'done';
  const linked: Step = r.status === 'linked' ? 'done' : r.status === 'linking' ? 'active' : r.status === 'unmatched' ? 'blocked' : 'waiting';
  const read: Step = progress !== undefined ? 'active' : r.read?.status === 'done' ? 'done' : r.read ? 'blocked' : 'waiting';
  const steps: [string, Step, string][] = [
    ['Recorded', recorded, recorded === 'done' ? 'Saved' : recorded === 'active' ? 'Saving' : 'Failed'],
    ['Linked', linked, linked === 'done' ? 'Match found' : linked === 'active' ? 'Waiting for Riot' : linked === 'blocked' ? 'No match' : 'Next'],
    ['Read', read, progress !== undefined ? `${Math.round(progress * 100)}%` : read === 'done' ? 'In Film room' : read === 'blocked' ? 'Failed' : 'Not yet'],
  ];
  return (
    <ol className="cap-steps" aria-label="Progress">
      {steps.map(([name, step, detail]) => (
        <li key={name} className={`is-${step}`}>
          <span className="cap-steps__mark" aria-hidden>
            {step === 'done' ? <Check size={11} /> : step === 'active' ? <LoaderCircle size={11} className="cap-spin" /> : step === 'blocked' ? <X size={11} /> : <Clock size={11} />}
          </span>
          <span><strong>{name}</strong><small>{detail}</small></span>
        </li>
      ))}
    </ol>
  );
}

/** Personal context leaves the app only through an explicit copy. No account or recording identifiers. */
function reviewText(match: LinkedMatch) {
  return [
    'Coach me through this completed TFT game. Ask me to confirm the patch and describe the decision I want to review before comparing samples.',
    `Finished ${ordinal(match.placement)} at level ${match.level}. ${match.ranked ? 'Ranked.' : 'Other queue.'}`,
    ...match.units.map(u => `${u.id} ${u.star}★ ${u.items.join(', ')}`.trim()),
    match.traits.map(t => `${t.units} ${t.id} (tier ${t.tier})`).join(' · '),
    'This is only the final board. Separate observations from guesses, compare two alternatives and give me one practice exercise.',
  ].join('\n');
}

function RecordingRow({ r, reading, keeping, busy, act, call, data, playing, onPlay, onOpenFilm }: {
  r: RecordingMeta; keeping: CaptureState['keeping']; busy: boolean; reading: CaptureState['reading']; onOpenFilm: (id: string) => void; act: Act; call: Call; data?: ExplorerData; playing: boolean; onPlay: () => void;
}) {
  const minutes = r.endedAt ? Math.round((r.endedAt - r.startedAt) / 60_000) : undefined;
  const playable = r.status !== 'saving' && r.status !== 'failed' && !r.videoGone;
  const [dropping, drop] = useState(false);
  const unitIndex = useMemo(() => new Map(data?.units.map((u, i) => [u.id, i])), [data]);
  const itemIndex = useMemo(() => new Map(data?.items.map((it, i) => [it.id, i])), [data]);

  return (
    <li className={`cap-rec ${playing ? 'is-open' : ''}`}>
      <button className="cap-rec__thumb" onClick={onPlay} disabled={!playable} aria-label={playing ? 'Close video' : 'Play recording'}>
        {r.thumbnail ? <img src={`/api/recordings/${r.id}/thumb`} alt="" loading="lazy" /> : <span />}
        {playable && <i>{playing ? <X size={16} /> : <Play size={16} />}</i>}
      </button>

      <div className="cap-rec__when">
        <strong>{dateFmt.format(r.startedAt)}</strong>
        <span>{minutes !== undefined ? `${minutes} min` : '…'}{r.noPictures ? ', stats only' : r.videoGone ? ', kept as pictures' : r.bytes ? <>, {size(r.bytes)}</> : null}{r.patch && `, patch ${r.patch}`}{r.reviewed && ', reviewed'}</span>
        {r.wish && keeping?.id !== r.id && <span className="cap-muted">Saves pictures soon, then the video goes. Star the game to keep the video.</span>}
        <span className="cap-muted">{r.trigger === 'auto' ? 'Recorded automatically' : 'Recorded by hand'}</span>
      </div>

      <div className="cap-rec__match">
        {r.match ? (
          <>
            <div className="cap-rec__result">
              <strong>{ordinal(r.match.placement)}</strong>
              <span>Level {r.match.level}<small>{r.match.ranked ? 'Ranked' : `Queue ${r.match.queueId}`}, {r.match.matchId}</small></span>
            </div>
            {r.status === 'linked' && <CopyButton label="Copy board for coach" text={reviewText(r.match)} />}
            {data && (
              <div className="cap-rec__board" aria-label="Final board">
                {r.match.units.map((u, k) => {
                  const unit = unitIndex.get(u.id);
                  return unit === undefined ? null : (
                    <UnitIcon key={k} data={data} unit={unit} star={u.star} size={30}
                      items={u.items.map((i) => itemIndex.get(i)).filter((i): i is number => i !== undefined)} />
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <p className="cap-muted">{r.note ?? 'Not linked yet.'}</p>
        )}
        {r.read?.status === 'failed' && <p className="cap-warning"><TriangleAlert size={13} /> Could not read the video. {r.read.note}</p>}
        {r.warning && <p className="cap-warning"><TriangleAlert size={13} /> {r.warning}</p>}
      </div>

      <Steps r={r} progress={reading?.id === r.id ? reading.progress : undefined} />

      <div className="cap-rec__actions">
        {r.read?.status === 'done' ? (
          <button className="button" onClick={() => onOpenFilm(r.id)}><Clapperboard size={14} /> Open in Film room</button>
        ) : playable && (
          <button className="button" disabled={Boolean(reading)} onClick={() => act(() => call('POST', `recordings/${r.id}/read`))}>
            <ScanText size={14} /> Read video
          </button>
        )}
        {r.read?.status === 'done' && <button className="button" aria-pressed={Boolean(r.keepVideo)} title={r.keepVideo ? 'This game always stays as it is' : 'Always keep this game as it is'} aria-label="Always keep this game as it is"
          onClick={() => act(() => call('POST', `recordings/${r.id}/keep`, { keep: !r.keepVideo }))}><Star size={14} fill={r.keepVideo ? 'currentColor' : 'none'} /></button>}
        {(r.status === 'unmatched' || r.status === 'linking') && (
          <button className="button" onClick={() => act(() => call('POST', `recordings/${r.id}/link`))}><Link2 size={14} /> Link now</button>
        )}
        <button className="button" disabled={keeping?.id === r.id} onClick={() => drop(!dropping)} aria-expanded={dropping}>
          <Trash2 size={14} /> {keeping?.id === r.id ? `Saving pictures, ${Math.round(keeping.progress * 100)}%` : 'Free up space'}</button>
      </div>

      {dropping && <FreeSpace r={r} act={act} call={call} onClose={() => drop(false)} />}
      {playing && (
        <video className="cap-rec__video" src={`/api/recordings/${r.id}/video`} controls autoPlay preload="metadata" />
      )}
    </li>
  );
}
