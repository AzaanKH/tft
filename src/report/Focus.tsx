import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Check, Play, Target, X } from 'lucide-react';
import type { Focus, RecordingMeta } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { ordinal } from '../explorer/parts';
import { useExplorerData } from '../explorer/useExplorerData';
import { gameDate } from '../film/GameBar';
import { request } from '../film/useChat';
import { usePlayed } from './played';
import { examplesOf, type Example } from './trends';
import './focus.css';

let now: Focus | null | undefined;
let asked = false;
const listeners = new Set<() => void>();
const set = (next: Focus | null) => { now = next?.rule ? next : null; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** The one thing to work on. Undefined until it is known, and null when there is none. */
export function useFocus() {
  const focus = useSyncExternalStore(subscribe, () => now);
  useEffect(() => {
    if (asked) return;
    asked = true;
    request<Focus | null>('focus').then(set, () => { asked = false; });
  }, []);
  return {
    focus,
    choose: async (next: Pick<Focus, 'rule' | 'pattern' | 'stage'>) => set(await request<Focus | null>('focus', 'POST', next)),
    say: async (recording: string, kept: boolean) => set(await request<Focus | null>('focus', 'POST', { recording, kept })),
    drop: async () => set(await request<Focus | null>('focus', 'DELETE')),
  };
}

export function FocusButton({ rule, pattern, stage }: Pick<Focus, 'rule' | 'pattern' | 'stage'>) {
  const { focus, choose } = useFocus();
  const [error, fail] = useState('');
  const on = focus?.rule === rule;
  return <>
    <button type="button" className={on ? 'button' : 'button button--primary'} disabled={on || focus === undefined}
      onClick={() => { fail(''); choose({ rule, pattern, stage }).catch((e: unknown) => fail(e instanceof Error ? e.message : String(e))); }}>
      {on ? <><Check size={15} /> Your focus now</> : <><Target size={15} /> {focus ? 'Make this my focus instead' : 'Make this my focus'}</>}</button>
    {error && <p role="alert">{error}</p>}
  </>;
}

interface Checked { game: RecordingMeta; /** Undefined: nobody can say yet. */ kept?: boolean; example?: Example }
/** After this many games in a row it is time for the next thing. */
const LEARNED = 5;

/** Whether each game since kept to it: the player's word first, then what was read. */
function checked(focus: Focus, games: RecordingMeta[], examples: (id: string) => Example[] | undefined): Checked[] {
  return games.filter((g) => g.id > focus.since).sort((a, b) => a.id.localeCompare(b.id)).map((game) => {
    const said = focus.said?.[game.id];
    const found = focus.pattern ? examples(game.id) : undefined;
    return { game, kept: said ?? (found && !found.length), ...(found?.length ? { example: found[0] } : {}) };
  });
}

/** The focus with how the games since went. Shown before and after a game, and the same whatever happens in one. */
export function FocusCard({ games, onWatch }: { /** Every game that has been read. */ games: RecordingMeta[]; onWatch: (recording: string, second: number) => void }) {
  const { focus, drop, say } = useFocus();
  const explorer = useExplorerData();
  if (!focus) return null;
  return <Card focus={focus} games={games.filter((g) => g.id > focus.since)} data={explorer.status === 'ready' ? explorer.data : undefined} onWatch={onWatch} drop={drop} say={say} />;
}

function Card({ focus, games, data, onWatch, drop, say }: { focus: Focus; games: RecordingMeta[]; data?: ExplorerData; onWatch: (recording: string, second: number) => void; drop: () => Promise<void>; say: (recording: string, kept: boolean) => Promise<void> }) {
  const { played } = usePlayed(games);
  const [error, fail] = useState('');
  const act = (work: Promise<void>) => { fail(''); work.catch((e: unknown) => fail(e instanceof Error ? e.message : String(e))); };
  const since = useMemo(() => {
    const names = new Map(data?.items.map((i) => [i.id, i.name]));
    return checked(focus, games, (id) => {
      const t = played?.find((p) => p.id === id)?.timeline;
      return t && focus.pattern ? examplesOf(focus.pattern, t, (item) => names.get(item) ?? item, focus.stage) : undefined;
    });
  }, [focus, games.map((g) => g.id).join(), played, data]);
  const last = since.at(-1);
  const known = since.filter((c) => c.kept !== undefined);
  let row = 0;
  while (row < known.length && known[known.length - 1 - row].kept) row += 1;
  return <section className="focus" aria-label="Your focus">
    <Target size={26} aria-hidden="true" />
    <div>
      <h2>{focus.rule}</h2>
      {!last ? <p>Your focus for the next game. Hexline checks it once the game has been read.</p>
        : row >= LEARNED ? <p>Kept in your last {row} games. Time to pick the next one in What keeps happening.</p>
          : <p>{last.kept === undefined ? `Did you keep to it in your last game, ${gameDate(last.game.startedAt)}?` : last.kept ? 'Kept in your last game.' : last.example ? `Not in your last game: ${last.example.says} (${last.example.stage}).` : 'Not in your last game.'}
            {known.length > 1 && ` Kept in ${known.filter((c) => c.kept).length} of ${known.length} games since you chose it.`}</p>}
      {since.length > 0 && <ol>{since.slice(-12).map(({ game, kept }) => {
        const says = `${gameDate(game.startedAt)}${game.match ? `, ${ordinal(game.match.placement)}` : ''}: ${kept === undefined ? 'not known' : kept ? 'kept' : 'not kept'}`;
        return <li key={game.id} data-kept={kept} title={says}><span className="focus-says">{says}</span>{kept === undefined ? '?' : kept ? <Check size={14} /> : <X size={14} />}</li>;
      })}</ol>}
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="focus-actions">
      {last && !last.kept && last.example && <button type="button" className="button" onClick={() => onWatch(last.game.id, last.example!.at)}><Play size={14} /> Watch {last.example.stage}</button>}
      {last && last.kept !== true && <button type="button" className="button" onClick={() => act(say(last.game.id, true))}>I did keep to it</button>}
      {last && last.kept === undefined && <button type="button" className="button" onClick={() => act(say(last.game.id, false))}>I didn’t</button>}
      <button type="button" className="text-button" onClick={() => act(drop())}>Remove focus</button>
    </div>
  </section>;
}
