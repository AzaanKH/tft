import { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import type { LinkedMatch, RosterUnit } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { UnitIcon } from '../explorer/parts';
import { unitKey, unitsAt, type Said } from './useUnits';

const SHOWN = 8;
const plain = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');

/** "3 rounds, 2-5 to 4-2" */
const when = ({ rounds }: RosterUnit) => (rounds.length === 1 ? `In ${rounds[0][0]}` : `${rounds.length} rounds, ${rounds[0][0]} to ${rounds.at(-1)![0]}`);

/** "2-5 to 4-2" */
const span = ({ rounds }: RosterUnit) => (rounds.length === 1 ? rounds[0][0] : `${rounds[0][0]} to ${rounds.at(-1)![0]}`);

/** A champion's portrait, if the patch data knows it. The name is always beside it. */
function Portrait({ name, data, size }: { name: string; data?: ExplorerData; size: number }) {
  const index = data?.units.findIndex((u) => u.name === name) ?? -1;
  return data && index >= 0 ? <span className="unit-portrait" aria-hidden="true"><UnitIcon data={data} unit={index} size={size} /></span> : null;
}

/** Cut from the video, as it stood on the board. */
function Picture({ src, round }: { src: string; round: string }) {
  const [picture, setPicture] = useState<string | null>();
  useEffect(() => {
    let live = true;
    fetch(src)
      .then(async (r) => { const { picture } = (await r.json()) as { picture?: string }; if (live) setPicture(picture ?? null); })
      .catch(() => { if (live) setPicture(null); });
    return () => { live = false; };
  }, [src]);
  return <div className="unit-picture" data-empty={picture === null || undefined}>
    {picture ? <img src={picture} alt={`The unit on your board in ${round}`} /> : picture === null && <p>No picture right now. Use the link below to see it in the video.</p>}
  </div>;
}

interface Shared { recording: string; until?: number; data?: ExplorerData; saving: boolean; onSay: (unit: RosterUnit, said: Said) => Promise<boolean> }

/** One question. It starts over with each unit, so that nothing typed for one can go to another. */
function Ask({ recording, until, data, saving, unit, final, focus, onSay, onSeek, onDone, onSkip }: Shared & {
  unit: RosterUnit; /** Champions on the final board it could be. */ final: string[]; /** The player went on from another unit. */ focus: boolean;
  onSeek: (round: string) => void; onDone: () => void; onSkip: () => void;
}) {
  const [typed, setTyped] = useState('');
  const section = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focus) return;
    input.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: 'start' });
  }, [focus]);
  const { name, by } = unit;
  const typedName = typed.trim();
  const champions = useMemo(() => [...new Set(data?.units.map((u) => u.name) ?? [])].sort(), [data]);
  const offered = useMemo(() => {
    const search = plain(typed);
    if (search) return champions.filter((c) => plain(c).includes(search)).sort((a, b) => Number(plain(b).startsWith(search)) - Number(plain(a).startsWith(search)));
    if (unit.only) return unit.offered ?? [];
    // The likeliest one stays first, unless it did not make it to the end.
    const likely = unit.offered ?? [];
    return [...new Set([...likely.filter((c) => final.includes(c)), ...final, ...likely])];
  }, [typed, champions, unit, final]);
  const say = async (said: Said) => { if (!saving && await onSay(unit, said)) onDone(); };

  return (
    <section className="unit-ask" aria-labelledby="unit-ask" ref={section}>
      <h2 id="unit-ask">{name ? `Is this ${name}?` : 'Who is this?'}</h2>
      <Picture src={unitsAt(recording, unitKey(unit), until)} round={unit.rounds[0][0]} />
      <button type="button" className="text-button" onClick={() => onSeek(unit.rounds[0][0])}>{when(unit)}. See it in the video</button>
      <form onSubmit={(e) => { e.preventDefault(); if (typedName) void say({ name: offered[0] ?? typedName }); }}>
        <input ref={input} type="search" aria-label="Champion’s name" aria-describedby="unit-ask" placeholder={name ? 'Type the right name' : 'Type a name'} autoComplete="off" maxLength={40} value={typed} onChange={(e) => setTyped(e.target.value)} />
      </form>
      {offered.length > 0 && <div className="unit-names" role="group" aria-label={typedName ? 'Champions found' : 'Champions it could be'}>
        {offered.slice(0, SHOWN).map((c) => <button key={c} type="button" disabled={saving} onClick={() => void say({ name: c })}><Portrait name={c} data={data} size={34} />{c}</button>)}
      </div>}
      {!typedName && unit.only && <p>After the fights the game listed only these for it.</p>}
      {unit.unlisted && <p>The game lists it with a picture of no champion Hexline knows. It was most likely summoned, and then it needs no name.</p>}
      {typedName && !offered.length && <p>No champion has this name in the current patch. Press Enter to use it anyway.</p>}
      <div className="unit-actions">
        {name && <button type="button" className="button" disabled={saving} onClick={() => void say({ name })}><Check size={16} />Yes</button>}
        {name && by !== 'you' && <button type="button" className="button button--plain" disabled={saving} onClick={() => void say({ not: name })}>No, someone else</button>}
        {by === 'you' && <button type="button" className="text-button" disabled={saving} onClick={() => void say({ name: '' })}>Take the name back</button>}
        <button type="button" className="text-button" onClick={onSkip}>{name || unit.unlisted ? 'Cancel' : 'Skip'}</button>
      </div>
    </section>
  );
}

/**
 * Who your units are. After a fight the game lists who fought, which names most of them. Hexline asks about the rest, the one
 * with the most rounds first. Each answer can settle others, here and in your other games.
 */
export function Units({ units, spots, finalUnits, problem, onAgain, onSeek, children, ...shared }: Shared & {
  units: RosterUnit[]; /** How many units stood on all boards together, followed or not. */ spots: number;
  /** The board the game ended with, unless that is hidden. */ finalUnits?: LinkedMatch['units'];
  problem?: string; onAgain: () => void; onSeek: (round: string) => void;
  /** Shown between the question and the names given. */ children?: ReactNode;
}) {
  const { data } = shared;
  const [skipped, setSkipped] = useState<string[]>([]);
  const [picked, setPicked] = useState<string>();
  const [moved, setMoved] = useState(false);
  const nameless = useMemo(() => units.filter((u) => !u.name && !u.unlisted).sort((a, b) => b.rounds.length - a.rounds.length || a.from - b.from), [units]);
  const asked = units.find((u) => unitKey(u) === picked) ?? nameless.find((u) => !skipped.includes(unitKey(u)));
  const unlisted = units.filter((u) => u.unlisted);
  const places = spots - unlisted.reduce((sum, u) => sum + u.rounds.length, 0);
  const known = units.reduce((sum, u) => sum + (u.name ? u.rounds.length : 0), 0);
  const final = useMemo(() => {
    // One that made it to the end is on the final board, which Riot names.
    const last = units.flatMap((u) => u.rounds.map(([round]) => round)).sort().at(-1);
    if (!asked?.rounds.some(([round]) => round === last)) return [];
    const beside = new Set(units.filter((u) => u !== asked && u.rounds.some(([round]) => round === last)).map((u) => u.name));
    return finalUnits?.flatMap(({ id }) => data?.units.find((u) => u.id === id)?.name ?? []).filter((name) => !beside.has(name)) ?? [];
  }, [units, asked, finalUnits, data]);
  /** A champion can come and go, and two copies can fight together. */
  const named = useMemo(() => {
    const all = new Map<string, RosterUnit[]>();
    for (const u of [...units].sort((a, b) => a.from - b.from)) if (u.name) all.set(u.name, [...all.get(u.name) ?? [], u]);
    return [...all].sort(([a], [b]) => a.localeCompare(b));
  }, [units]);
  const goOn = (to?: string) => { setPicked(to); setMoved(true); };

  return (
    <div className="units">
      {places > 0 && <p className="units-share"><span style={{ width: `${(known / places) * 100}%` }} /></p>}
      <p className="units-count" role="status">{places > 0 && `${known} of ${places} places on your boards have a name.`}</p>
      {problem && <p role="alert">{problem} <button type="button" className="text-button" onClick={onAgain}>Try again</button></p>}
      {asked ? <Ask key={unitKey(asked)} {...shared} unit={asked} final={final} focus={moved} onSeek={onSeek}
        onDone={() => goOn()} onSkip={() => { if (!asked.name && !asked.unlisted) setSkipped([...skipped, unitKey(asked)]); goOn(); }} />
        : (units.length > 0 || !problem) && <p>{nameless.length ? <>You skipped {nameless.length === 1 ? 'one unit' : `${nameless.length} units`}. <button type="button" className="text-button" onClick={() => { setSkipped([]); goOn(); }}>Go through them again</button></>
          : units.length ? 'Every unit that could be followed has a name.' : shared.until === undefined ? 'No units could be followed in this video.' : 'Your units show up here once a round they fought in is no longer hidden.'}</p>}
      {children}
      {known > 0 && <section aria-labelledby="units-named">
        <h2 id="units-named">Named</h2>
        <ul className="units-champions">
          {named.map(([name, all]) => (
            <li key={name}>
              <Portrait name={name} data={data} size={34} />
              <div><b>{name}</b><p>{all.map((u) => (
                <button key={unitKey(u)} type="button" aria-label={`${name}, ${when(u)}${u.by === 'looks' ? ', looks the same' : ''}`} aria-current={u === asked || undefined} onClick={() => goOn(unitKey(u))}>
                  {span(u)}{u.by === 'looks' && <small> looks the same</small>}
                </button>
              ))}</p></div>
            </li>
          ))}
        </ul>
      </section>}
      {unlisted.length > 0 && <section aria-labelledby="units-unlisted">
        <h2 id="units-unlisted">No champion</h2>
        <ul className="units-named">
          {unlisted.map((u) => <li key={unitKey(u)}><button type="button" aria-current={u === asked || undefined} onClick={() => goOn(unitKey(u))}><span><b>Most likely summoned</b><small>{when(u)}</small></span></button></li>)}
        </ul>
      </section>}
    </div>
  );
}
