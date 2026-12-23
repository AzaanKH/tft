import { useMemo, useState } from 'react';
import { Check, Shield, Swords } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import { costClass } from '../explorer/parts';
import { full, lines, price, units, watch, type Run } from './journey';
import { board, champion, comps, exampleBoard, type Piece } from './rosters';

type Art = { name: string; image?: string };
export function Portrait({ data, entry, name }: { data?: ExplorerData; entry?: Art; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!entry?.image || !data?.imageBase || failed)
    return <span aria-hidden="true">{name.slice(0, 2)}</span>;
  return <img src={`${data.imageBase}/${entry.image}`} alt="" onError={() => setFailed(true)}/>;
}

function describe(unit: Piece, data?: ExplorerData) {
  const cost = data?.units.find(u => u.name === unit.name)?.cost;
  return [unit.name, cost && `${cost}-cost`, unit.stars && `${unit.stars}★`, ...unit.items].filter(Boolean).join(' · ');
}

export function TrainingBoard({ s, data, before }: { s: Run; data?: ExplorerData; before?: Run }) {
  const [reference, setReference] = useState(false);
  const [selected, setSelected] = useState<string>();
  const example = useMemo(() => exampleBoard(data, s.line), [data, s.line]);
  const formation = reference ? example : board(s);
  const current = [...formation.front, ...formation.back].find(u => u.name === selected);
  const config = comps[s.line];
  const ids = watch(s);
  const reroll = lines[s.line].cost > 0;
  const previous = before && board(before);
  const old = previous ? [...previous.front, ...previous.back] : [];
  function piece(p: Piece) {
    const unit = data?.units.find(u => u.name === p.name);
    const improved = !reference && before && (old.find(u => u.name === p.name)?.stars ?? 0) < p.stars;
    const label = describe(p, data);
    return <button className={`training-piece${improved ? ' improved' : ''}`} key={p.name}
      aria-label={label} aria-pressed={current?.name === p.name} title={label}
      onClick={() => setSelected(current?.name === p.name ? undefined : p.name)}>
      <span className={`training-art ${costClass(unit?.cost ?? 0)}`}>
        <Portrait entry={unit} data={data} name={p.name}/>
        {p.stars > 0 && <span className="training-stars">{'★'.repeat(p.stars)}</span>}
        {!!p.items.length && <span className="training-items">
          {p.items.map((name, i) => <span title={name} key={i}>
            <Portrait name={name} entry={data?.items.find(it => it.name === name)} data={data}/>
          </span>)}
        </span>}
      </span>
      <span className="training-name">{p.name}</span>
    </button>;
  }
  return <section className="training-board" aria-label={`${config.name} lineup`}>
    <div className="training-heading">
      <strong>{config.name}</strong>
      <div role="group" aria-label="Board view" className="pick">
        <button aria-pressed={!reference} onClick={() => { setReference(false); setSelected(undefined); }}>Your board</button>
        <button aria-pressed={reference} onClick={() => { setReference(true); setSelected(undefined); }}>
          {example.count ? 'Ranked example' : 'Example lineup'}
        </button>
      </div>
    </div>
    <div className="training-layout">
      <div className="training-field">
        <div aria-label="Front row" role="group"><Shield size={15}/>{formation.front.map(piece)}</div>
        <div aria-label="Back row" role="group"><Swords size={15}/>{formation.back.map(piece)}</div>
      </div>
      <div className="training-track">
        <strong>{reference ? 'Your progress' : reroll ? '3★ progress' :
          ids.includes('carry') ? s.level >= 9 ? '4-cost upgrades' : '4-costs at 8' : 'Pairs & upgrades'}</strong>
        {ids.map(id => {
          const name = champion(s, id);
          const n = s.copies[id];
          const count = units[id].goal;
          const change = before && n - before.copies[id];
          return <div key={id} className="training-target">
            <span><Portrait data={data} entry={data?.units.find(u => u.name === name)} name={name}/></span>
            <div>
              <div><b>{name}</b>{!!change && <em>+{change}</em>}
                {full(s, id) && <Check aria-label="Complete" size={14}/>}
                <small>{price(s, id)}g · {n}/{count}</small></div>
              <div className="run-pips" aria-hidden="true">
                {Array.from({ length: count }, (_, i) => <i key={i} className={i < n ? 'filled' : ''}/>)}
              </div>
            </div>
          </div>;
        })}
      </div>
    </div>
    <div className="training-info">
      {current ? describe(current, data) : reference ?
        example.count ? `One of ${example.count} level ${formation.front.length + formation.back.length} finishes with this exact lineup. Rows are illustrative.` :
          'Example formation. No matching 19.2 snapshot loaded.' :
        'Illustrative rows · Select a champion to inspect items.'}
    </div>
  </section>;
}
