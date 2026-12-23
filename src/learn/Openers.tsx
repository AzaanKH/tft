import { useMemo, useState } from 'react';
import { ArrowRight, RotateCcw } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import { guides } from './guides';
import { HexArt, HexBoard } from './HexBoard';
import { fighters } from './hexes';
import { components, type Part } from './itemLessons';
import type { Line } from './journey';
import { buildable, carryOver, destination, openers, rank, type Bag, type Build, type Path } from './openings';
import { Portrait } from './TrainingBoard';
import './openers.css';

const parts = Object.keys(components) as Part[];
const early = [...new Set(openers.flatMap(o => fighters(o.board).map(p => p.name)))];
const and = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

const or = (names: string[]) => and(names).replace(/ and ([^,]+)$/, ' or $1');
const named = (builds: Build[]) => [...new Set(builds.map(b => `${b.item} for ${b.holder}`))];

function ItemArt({ data, name }: { data?: ExplorerData; name: string }) {
  return <span className="opener-item" title={name}><Portrait data={data} entry={data?.items.find(i => i.name === name)} name={name}/></span>;
}

/** What you start with, and where it can go. */
export function Openers({ data, onGuide, onPractice }: { data?: ExplorerData; onGuide: (id: string) => void; onPractice: (line: Line) => void }) {
  const [units, setUnits] = useState<string[]>([]);
  const [bag, setBag] = useState<Bag>({});
  const [chosen, choose] = useState<string>();
  const [path, setPath] = useState<Path>();
  const cost = (name: string) => data?.units.find(u => u.name === name)?.cost ?? 1;
  const pool = useMemo(() => [...early].sort((a, b) => cost(a) - cost(b) || a.localeCompare(b)), [data]);
  const ranked = useMemo(() => rank(units, bag), [units, bag]);
  const started = units.length > 0 || Object.values(bag).some(Boolean);
  const { opener, have, size } = ranked.find(r => r.opener.id === chosen) ?? ranked[0];
  const to = path && opener.into.includes(path) ? path : opener.into[0];
  const end = destination(to);
  const { keep, moves } = carryOver(opener, to);
  const ready = buildable(opener.board, bag);
  const guide = guides.find(g => g.practice === end.guide);
  // A new hand can point somewhere else, so let the best match lead again.
  const toggle = (name: string) => { choose(undefined); setUnits(units.includes(name) ? units.filter(u => u !== name) : [...units, name]); };
  const add = (part: Part) => { choose(undefined); setBag({ ...bag, [part]: ((bag[part] ?? 0) + 1) % 3 }); };
  return <article className="opener">
    <div className="opener-hand">
      <h1>What did you start with?</h1>
      <p>Pick your units and components. The closest openers move to the front.</p>
      <div className="opener-parts" role="group" aria-label="Your components">{parts.map(part => {
        const n = bag[part] ?? 0;
        return <button key={part} aria-label={`${components[part]}, ${n}`} title={components[part]} data-n={n} onClick={() => add(part)}>
          <Portrait data={data} entry={data?.items.find(i => i.name === components[part])} name={part}/>{n > 1 && <b>{n}</b>}
        </button>;
      })}</div>
      <div className="opener-pool" role="group" aria-label="Your units">{pool.map(name =>
        <button key={name} aria-pressed={units.includes(name)} onClick={() => toggle(name)}><HexArt data={data} name={name}/>{name}</button>)}</div>
      <button className="button button--plain" disabled={!started} onClick={() => { setUnits([]); setBag({}); choose(undefined); }}><RotateCcw size={16}/> Clear</button>
    </div>
    <div className="opener-main">
      <div className="opener-list" role="group" aria-label="Openers">{ranked.map(r =>
        <button key={r.opener.id} aria-pressed={r.opener === opener} onClick={() => choose(r.opener.id)}>
          {r.opener.title}{!!r.have.length && <span>{r.have.length} of {r.size}</span>}
        </button>)}</div>
      <div className="opener-ends">
        <section aria-label="Early board">
          <h2>{opener.title}</h2>
          <p>{opener.note}</p>
          <HexBoard data={data} you={opener.board} named={fighters(opener.board).map(p => p.name)} lit={keep}/>
          {started && <p className="opener-ready">{have.length ? have.length === size ? 'You have every unit.' : `You have ${and(have)}.` : 'You don’t have any of these yet.'}
            {ready.together.length > 0 && <> You can build {and(named(ready.together))}.{ready.instead.length > 0 && <> The same components could make {or(named(ready.instead))} instead.</>}</>}</p>}
        </section>
        <section aria-label="Final board">
          <div className="opener-into" role="group" aria-label="Lines it leads to">{opener.into.map(id =>
            <button key={id} aria-pressed={id === to} onClick={() => setPath(id)}>{destination(id).title}</button>)}</div>
          <p>{end.pace}. The board below has {fighters(end.board).length} units. {keep.length ? `${and(keep)} ${keep.length > 1 ? 'stay' : 'stays'} to the end.` : 'You sell every early unit along the way.'}</p>
          <HexBoard data={data} you={end.board} named={fighters(end.board).map(p => p.name)} lit={keep}/>
        </section>
      </div>
      <div className="opener-path">
        <section><h2>Items that move on</h2>
          {moves.length ? <ul>{moves.map(m => <li key={m.item}><ItemArt data={data} name={m.item}/>
            <span><b>{m.item}</b>{m.from === m.to ? `stays on ${m.to}` : `${m.from}, then ${m.to}`}</span></li>)}</ul>
            : <p>None of the items this opener asks for are on that final board. Build for the units you have.</p>}
        </section>
        <section><h2>Stage 3</h2><p>{end.stage3}</p></section>
        <section><h2>Stage 4</h2><p>{end.stage4}</p>
          {guide && <div className="opener-more"><button className="button button--primary" onClick={() => onPractice(guide.practice)}>Practice this line <ArrowRight size={16}/></button>
            <button className="text-button" onClick={() => onGuide(guide.id)}>Open its guide</button></div>}
        </section>
      </div>
      <p className="opener-source">Patch 19.2, from guides read on December 22, 2026: <a href="https://bunnymuffins.lol/openers/" target="_blank" rel="noreferrer">BunnyMuffins</a> and{' '}
        <a href="https://tftacademy.com/tierlist/comps" target="_blank" rel="noreferrer">TFT Academy</a>. The matching only counts what you picked. It doesn’t measure how strong an opener is.
        {opener.id === 'ionic' && ' The guide doesn’t say where to put this opener’s units, so Hexline put the tanks in front.'}</p>
    </div>
  </article>;
}
