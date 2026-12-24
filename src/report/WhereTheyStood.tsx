import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Users } from 'lucide-react';
import { READ_LATE, type RecordingMeta, type RosterUnit, type Timeline } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { ItemIcon, UnitIcon } from '../explorer/parts';
import { HEXES, middle, outline, VIEW_BOX, whereIs } from '../film/hexmap';
import { buildOf } from './builds';
import { placesOf, type Game } from './places';

const SHOWN = 12;
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/** A game with its units, or why there are none. A game too small to read them from has neither. */
async function open(id: string): Promise<Game | string | undefined> {
  const get = async <T,>(what: string) => {
    const response = await fetch(`/api/recordings/${id}/${what}`);
    if (response.status === 404) return undefined;
    const body = await response.json() as T & { error?: string };
    if (!response.ok) throw new Error(body.error);
    return body as T;
  };
  try {
    const [units, timeline] = await Promise.all([get<RosterUnit[]>('units'), get<Timeline>('timeline')]);
    return Array.isArray(units) && timeline?.rounds ? { id, units, rounds: timeline.rounds } : undefined;
  } catch (error) { return error instanceof Error && error.message ? error.message : 'Hexline could not be reached.'; }
}

/** From which round a champion had its stars and items. */
function Build({ units, name, data }: { units: RosterUnit[]; name: string; data?: ExplorerData }) {
  const build = useMemo(() => buildOf(units, name), [units, name]);
  const items = build?.items.flatMap((item) => { const index = data?.items.findIndex((i) => i.id === item.id) ?? -1; return index < 0 ? [] : [{ ...item, index }]; }) ?? [];
  const stars = build?.stars.filter((s) => s.stars > 1) ?? [];
  if (!data || !(items.length || stars.length)) return null;
  return <ul className="stood-build" aria-label={`Stars and items of ${name}`}>
    {stars.map((s) => <li key={s.stars}><b aria-label={`${s.stars} stars`}>{'★'.repeat(s.stars)}</b> from {s.from}</li>)}
    {items.map(({ index, from, to }, i) => <li key={i}><ItemIcon data={data} item={index} size={26} /><span>{data.items[index].name}</span> {to === from ? `in ${from}` : to ? `${from} to ${to}` : `from ${from}`}</li>)}
  </ul>;
}

/** Where your champions stood going into your fights, as a picture of habits. It says what happened, not whether it was right. */
export function WhereTheyStood({ game, games, first, data, onWatch, onName }: {
  game: RecordingMeta; /** Every game that has been read. */ games: RecordingMeta[];
  /** Names of the units the board was built around: those come first. */ first: string[]; data?: ExplorerData;
  onWatch: (second: number) => void; onName: () => void;
}) {
  const [own, setOwn] = useState<Game | string>();
  const [tries, setTries] = useState(0);
  const [wide, setWide] = useState(false);
  const [every, setEvery] = useState<Game[]>();
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<string>();
  useEffect(() => {
    let live = true;
    void open(game.id).then((found) => { if (live) setOwn(found); });
    return () => { live = false; };
  }, [game.id, tries]);
  const ids = games.map((g) => g.id).join();
  useEffect(() => {
    if (!all) return;
    let live = true;
    void Promise.all(ids.split(',').map(open)).then((found) => { if (live) setEvery(found.filter((g) => typeof g === 'object')); });
    return () => { live = false; };
  }, [all, ids]);

  const shown = useMemo(() => {
    const places = placesOf(all && every ? every : typeof own === 'object' ? [own] : []);
    const rank = (name: string) => (first.includes(name) ? first.indexOf(name) : first.length);
    return places.sort((a, b) => rank(a.name) - rank(b.name));
  }, [own, every, all, first]);
  if (!own) return null;
  if (typeof own === 'string') return (
    <section className="stood" aria-labelledby="stood-title">
      <h2 id="stood-title">Where your units stood</h2>
      <p role="alert">{own} <button type="button" className="text-button" onClick={() => setTries(tries + 1)}>Try again</button></p>
    </section>
  );
  const listed = wide ? shown : shown.slice(0, SHOWN);
  const places = shown.find((p) => p.name === picked) ?? shown[0];
  const most = places?.hexes[0];
  const count = new Map(places?.hexes.map((h) => [h.hex, h.fights]));
  const here = places?.moved.filter((m) => m.game === game.id) ?? [];

  return (
    <section className="stood" aria-labelledby="stood-title">
      <header>
        <h2 id="stood-title">Where your units stood</h2>
        {games.length > 1 && <div className="pick" role="group" aria-label="Games counted">
          <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>This game</button>
          <button type="button" aria-pressed={all} onClick={() => setAll(true)}>All your games</button>
        </div>}
      </header>
      {places && most ? <>
        <div className="stood-units" role="group" aria-label="Champion">
          {listed.map(({ name }) => {
            const unit = data?.units.findIndex((u) => u.name === name) ?? -1;
            return <button key={name} type="button" aria-pressed={name === places.name} aria-label={name} title={name} onClick={() => setPicked(name)}>
              {data && unit >= 0 ? <span aria-hidden="true"><UnitIcon data={data} unit={unit} size={44} /></span> : name}
            </button>;
          })}
          {shown.length > SHOWN && <button type="button" className="text-button" aria-expanded={wide} onClick={() => setWide(!wide)}>{wide ? 'Show fewer' : `${shown.length - SHOWN} more`}</button>}
        </div>
        <div className="stood-map">
          <svg viewBox={VIEW_BOX} role="img" aria-label={`${places.name} by hex: ${places.hexes.map((h) => `${whereIs(h.hex)}, ${times(h.fights)}`).join('; ')}`}>
            {HEXES.map((hex) => {
              const { x, y } = middle(hex);
              const fights = count.get(hex);
              return <g key={hex}>
                <polygon points={outline(hex)} data-stood={fights ? true : undefined} style={fights ? { '--share': `${25 + 75 * (fights / most.fights)}%` } as CSSProperties : undefined} />
                {fights && <text x={x} y={y} data-strong={fights > most.fights / 2 || undefined}>{fights}</text>}
              </g>;
            })}
          </svg>
          <div>
            <p className="stood-most"><strong>{places.name}</strong> stood in {whereIs(most.hex)} in <strong>{most.fights} of {places.fights}</strong> fights{places.hexes.length > 1 ? `, and on ${places.hexes.length - 1 === 1 ? 'one other hex' : `${places.hexes.length - 1} other hexes`}.` : ', and nowhere else.'}</p>
            {places.compared > 0 && <p>{places.moved.length ? `You moved it before ${places.moved.length} of ${places.compared} fights.` : `You never moved it from one fight to the next.`}</p>}
            {here.length > 0 && <div className="stood-moves" role="group" aria-label="Rounds it moved in, in this game">
              {here.map((m) => <button key={m.stage} type="button" className="button" aria-label={`Watch ${m.stage}`} onClick={() => onWatch(m.at + READ_LATE)}>{m.stage}</button>)}
            </div>}
            {!all && <Build units={own.units} name={places.name} data={data} />}
            {!all && own.units.some((u) => !u.name) && <p className="stood-rest">Units without a name are left out. <button type="button" className="text-button" onClick={onName}>Name them in Film room</button></p>}
          </div>
        </div>
      </> : <div className="stood-none">
        <p>{all && !every ? 'Opening your games…' : 'Tell Hexline who your units are and it shows where each one stood, round by round, and when you moved it.'}</p>
        <button type="button" className="button button--primary" onClick={onName}><Users size={15} /> Name your units</button>
      </div>}
    </section>
  );
}
