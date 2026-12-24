import { useMemo } from 'react';
import { READ_LATE, type LinkedMatch, type Timeline } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { UnitIcon } from '../explorer/parts';
import { listed } from './report';
import { copiesOf, shopsByRound } from './shops';

const ROLLED = 5;

/** How often the shop offered the champions you ended with, and which of them you let go. */
export function InTheShop({ timeline, units, data, onWatch }: { timeline: Timeline; units: LinkedMatch['units']; data?: ExplorerData; onWatch: (second: number) => void }) {
  const rounds = useMemo(() => [...shopsByRound(timeline)], [timeline]);
  const champions = useMemo(() => [...new Set(units.map((u) => u.id))].flatMap((id) => {
    const unit = data?.units.findIndex((u) => u.id === id) ?? -1;
    if (unit < 0) return [];
    const { name } = data!.units[unit];
    const copies = copiesOf(timeline, name);
    return copies.length ? [{ unit, name, copies, star: Math.max(...units.filter((u) => u.id === id).map((u) => u.star)) }] : [];
  }).sort((a, b) => b.copies.length - a.copies.length), [timeline, units, data]);
  if (!timeline.shops?.length || !data || !champions.length) return null;
  const most = rounds.filter(([, n]) => n >= ROLLED).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return (
    <section className="shops" aria-labelledby="shops-title">
      <h2 id="shops-title">Your champions in the shop</h2>
      <p>You saw <strong>{rounds.reduce((sum, [, n]) => sum + n, 0)}</strong> shops{most.length > 0 && <>, most of them in {listed.format(most.map(([stage, n]) => `${stage} (${n})`))}</>}. A full dot is a copy you bought, a ring one you let go. Click a round to see that shop. Letting a copy go can be right.</p>
      <ul>
        {champions.map(({ unit, name, copies, star }) => {
          const gone = new Map<string, { at: number; n: number }>();
          for (const { stage, at, bought } of copies) if (!bought) gone.set(stage, { at: gone.get(stage)?.at ?? at, n: (gone.get(stage)?.n ?? 0) + 1 });
          const bought = copies.filter((c) => c.bought).length;
          return <li key={unit}>
            <span aria-hidden="true"><UnitIcon data={data} unit={unit} star={star} size={44} /></span>
            <div>
              <p><strong>{name}</strong> bought {bought} of {copies.length}</p>
              <span className="shops-dots" aria-hidden="true">{copies.map((c, i) => <i key={i} data-bought={c.bought || undefined} title={c.stage} />)}</span>
            </div>
            {gone.size > 0 && <div className="shops-gone" role="group" aria-label={`${name} you let go`}>
              {[...gone].map(([stage, { at, n }]) => <button key={stage} type="button" className="button" aria-label={`Watch ${stage}, ${n === 1 ? 'one' : n} let go`} title="Watch" onClick={() => onWatch(at + READ_LATE)}>{stage}{n > 1 && ` (${n})`}</button>)}
            </div>}
          </li>;
        })}
      </ul>
    </section>
  );
}
