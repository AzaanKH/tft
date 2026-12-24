import { useMemo, type CSSProperties } from 'react';
import { READ_LATE, type Timeline } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { ItemIcon } from '../explorer/parts';
import { waitsOf } from './waits';

const SHOWN = 8;

/** Items that lay on your bench fight after fight, each as a line along the rounds. */
export function WhatWaited({ timeline, data, onWatch }: { timeline: Timeline; data?: ExplorerData; onWatch: (second: number) => void }) {
  const found = useMemo(() => waitsOf(timeline.rounds), [timeline]);
  if (!found || !data) return null;
  const { rounds, withComponent, waits } = found;
  const stages = rounds.flatMap((r, i) => (r.stage[0] === rounds[i - 1]?.stage[0] ? [] : [{ i, stage: r.stage }]));
  const column = (from: number, to: number) => ({ '--from': from + 1, '--to': to + 2 }) as CSSProperties;
  const shown = waits.flatMap((wait) => { const item = data.items.findIndex((i) => i.id === wait.id); return item < 0 ? [] : [{ ...wait, item }]; }).slice(0, SHOWN);
  return (
    <section className="waited" aria-labelledby="waited-title">
      <h2 id="waited-title">What waited on your item bench</h2>
      <p>You went into <strong>{withComponent} of {rounds.length}</strong> fights with a component on your item bench.{shown.length ? ' These items sat out two fights or more. Click one to see it.' : ' Nothing sat out two fights in a row.'}</p>
      {shown.length > 0 && <div className="waited-chart" style={{ '--rounds': rounds.length } as CSSProperties}>
        <div className="waited-stages" aria-hidden="true">{stages.map(({ i, stage }) => <span key={stage} style={column(i, i)}>{stage}</span>)}</div>
        <ul>
          {shown.map(({ item, from, to, fights }, row) => {
            const { name } = data.items[item];
            const [first, last] = [rounds[from], rounds[to]];
            return <li key={row}>
              <button type="button" aria-label={`${name}, ${fights} fights, ${first.stage} to ${last.stage}. Watch ${first.stage}`} title={`${first.stage} to ${last.stage}`} onClick={() => onWatch(first.board!.at + READ_LATE)}>
                <span className="waited-item"><ItemIcon data={data} item={item} size={30} /><span>{name}</span></span>
                <span className="waited-line"><i style={column(from, to)}>{fights > 3 ? `${fights} fights` : fights}</i></span>
              </button>
            </li>;
          })}
        </ul>
      </div>}
    </section>
  );
}
