import { useMemo, useState } from 'react';
import { Binoculars, ChevronDown, Minus, Users } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import { blocked, lines, poolFor, setHolding, targets, usesSample, watch, type Run, type Unit } from './journey';
import { champion } from './rosters';
import { rankedOverlap, rivalSummary, scoutHint } from './scouting';
import { Portrait } from './TrainingBoard';
import './scouting.css';

function Evidence({ data, name }: { data: ExplorerData; name: string }) {
  const overlap = useMemo(() => rankedOverlap(data, name), [data, name]);
  if (!overlap) return null;
  const { shared, played } = overlap;
  const percent = Math.round(100 * shared / played);
  return <div className="scout-stat">
    <span>{name}</span>
    <span><i style={{ width: `${percent}%` }}/></span>
    <span>{percent}% · {shared.toLocaleString()} / {played.toLocaleString()}</span>
  </div>;
}

function ScoutSource({ data, names }: { data?: ExplorerData; names: string[] }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Where do I get these counts?</summary>
    <p>In Film room, pause a finished game’s recording on a planning round you scouted. Look at each rival’s board and bench in that same round. A 2★ Ashe and two single Ashes on the bench count as five. Skip your own copies.</p>
    <p>Unseen benches are unknown. Try a low and a high estimate, then replay the decision. Subtract sales or clear a knocked-out rival. Treat anyone holding a pair temporarily differently from someone still buying your carry.</p>
    {open && data?.patch === '19.2' && data.boards.length > 0 && <>
      <b>How often did two or more players finish with this unit?</b>
      {names.map(name => <Evidence key={name} data={data} name={name}/>)}
      <p>Ranked · Patch {data.patch} · Only complete lobbies with at least one final board fielding the unit. Players can finish on different rounds. These records omit benches and earlier rounds, so they never set your counts.</p>
    </>}
    <p>Practice only. Hexline never reads a live lobby. The model uses the Set 19 base pool of 30 / 25 / 18 / 10 / 9 copies per champion at costs 1–5.</p>
  </details>;
}

export function ScoutPanel({ s, update, data }: { s: Run; update: (s: Run) => void; data?: ExplorerData }) {
  const [expanded, setExpanded] = useState(false);
  const [seat, setSeat] = useState(0);
  const current = watch(s);
  const [level, setLevel] = useState(current.includes('carry') ? 8 : 6);
  const ids = targets(s, level);
  const count = rivalSummary(s).length;
  const seatUsed = (i: number) => Object.values(s.rivals?.[i] ?? {}).some(Boolean);
  const active = current.filter(id => poolFor(s, id).held);
  const summary = active.map(id => `${champion(s, id)} ×${poolFor(s, id).held}`).join(' · ');
  const hint = scoutHint(s, ids);
  function example() {
    let next = s;
    ids.forEach((id, i) => {
      const copies = lines[s.line].cost ? [5, 3] : [3, 1, 0];
      next = setHolding(next, seat, id, copies[i]);
    });
    update(next);
  }
  function release() {
    const rivals = [...s.rivals ?? []];
    rivals[seat] = {};
    update({ ...s, rivals });
  }
  const clear = () => update({ ...s, rivals: [] });
  return <section className="scout">
    <button className="scout-toggle" aria-label="Scout the lobby" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <b><Binoculars size={17}/> Scout the lobby</b>
      <span>{count ? `${count} rival${count > 1 ? 's' : ''} · ${summary || 'Other targets held'}` : 'Assuming no rivals · Try a contest'}</span>
      <ChevronDown size={16}/>
    </button>
    {expanded && <div className="scout-panel">
      <div className="scout-row">
        <div className="scout-seats" role="group" aria-label="Choose a rival">
          <b><Users size={15}/> Rival</b>
          {Array.from({ length: 7 }, (_, i) =>
            <button key={i} aria-pressed={i === seat} aria-label={`Rival ${i + 1}`} data-used={seatUsed(i)}
              onClick={() => setSeat(i)}>{i + 1}</button>)}
        </div>
        {!lines[s.line].cost && <select aria-label="Champions to scout" value={level} onChange={e => setLevel(+e.target.value)}>
          <option value={6}>Early pairs</option>
          <option value={8}>Level 8</option>
        </select>}
        {seatUsed(seat) ? <button className="text-button" onClick={release}>Rival {seat + 1} out</button> :
          <button className="text-button" onClick={example}>Try a rival</button>}
      </div>
      <p>Add each unit on rival {seat + 1}’s board and bench. 1★ = 1 copy · 2★ = 3 · 3★ = 9.</p>
      {ids.map(id => {
        const name = champion(s, id);
        const { size, owned, held, remaining, players, need, short } = poolFor(s, id);
        const value = s.rivals?.[seat]?.[id] ?? 0;
        const change = (n: number) => update(setHolding(s, seat, id, n));
        return <div className="scout-unit" key={id}>
          <div className="scout-face"><Portrait name={name} data={data} entry={data?.units.find(u => u.name === name)}/></div>
          <div className="scout-pool">
            <div><b>{name}</b><strong data-short={!!short}>{remaining} left · {need ? `need ${need}` : 'done'}</strong></div>
            <div className="scout-strip" aria-hidden="true">
              {Array.from({ length: size }, (_, i) => <i key={i} className={i < owned ? 'mine' : i < owned + held ? 'theirs' : ''}/>)}
            </div>
            <div><span>{owned} yours</span><span>{held} held by {players} {players === 1 ? 'rival' : 'rivals'}</span></div>
          </div>
          <div className="scout-counter">
            <button disabled={!value} aria-label={`Remove one ${name}`} onClick={() => change(value - 1)}><Minus size={15}/></button>
            <select aria-label={`Rival ${seat + 1} ${name} copies`} value={value} onChange={e => change(+e.target.value)}>
              {Array.from({ length: value + remaining + 1 }, (_, i) => <option key={i}>{i}</option>)}
            </select>
            {[1, 3, 9].map((n, i) => <button key={n} aria-label={`Add ${i + 1} star ${name}`}
              disabled={remaining < n} onClick={() => change(value + n)}>+{i + 1}★</button>)}
          </div>
        </div>;
      })}
      {hint && <p className="scout-hint">{hint}</p>}
      <div className="scout-row">
        <span>{usesSample(s) ? 'Sampled shops · Counts carry into the next round.' : 'Changing counts switches this run to sampled shops.'}</span>
        {count > 0 && <button className="text-button" onClick={clear}>Clear all rivals</button>}
        {!!s.rivals && s.deal < 2 && <button className="text-button" onClick={() => update({ ...s, rivals: undefined })}>Restore script</button>}
      </div>
      <ScoutSource data={data} names={ids.map(id => champion(s, id))}/>
    </div>}
    {!expanded && active.length > 0 && !blocked(s).length && <p className="scout-hint">{scoutHint(s)}</p>}
  </section>;
}
