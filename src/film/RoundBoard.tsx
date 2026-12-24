import type { RosterUnit, RoundReading } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { ItemIcon, UnitIcon } from '../explorer/parts';

/** What lay on your item bench going into one round's fight. */
export function RoundBench({ round: { stage, bench }, data }: { round: RoundReading; data?: ExplorerData }) {
  if (!bench || !data) return null;
  const { items, other = 0 } = bench;
  return (
    <section aria-labelledby="round-bench">
      <h2 id="round-bench">Your item bench in {stage}</h2>
      {items.length > 0 && <ul className="round-bench">
        {items.map((id, i) => {
          const item = data.items.findIndex((x) => x.id === id);
          return <li key={i}>{item >= 0 && <span aria-hidden="true"><ItemIcon data={data} item={item} size={30} /></span>}{data.items[item]?.name ?? id}</li>;
        })}
      </ul>}
      {!items.length && !other && <p>No items were left.</p>}
      {other > 0 && <p>{items.length ? '' : 'No item could be made out. '}{other === 1 ? 'One more thing lay there: a consumable, or an item that was covered.' : `${other} more things lay there: consumables, or items that were covered.`}</p>}
    </section>
  );
}

/** Your units going into one round's fight, with the stars and items that could be read. */
export function RoundBoard({ round: { stage, board }, units, data }: { round: RoundReading; units: RosterUnit[]; data?: ExplorerData }) {
  const here = units.flatMap((unit) => unit.rounds.flatMap(([round, hex], i) => (round === stage && unit.held ? [{ name: unit.name, hex, held: unit.held[i] }] : [])));
  if (!board || !here.length || !data) return null;
  const said = (name: string | undefined, { stars, items }: (typeof here)[number]['held']) =>
    [name ?? 'A unit without a name', stars && (stars === 1 ? '1 star' : `${stars} stars`), ...items.map((id) => data.items.find((item) => item.id === id)?.name ?? id)].filter(Boolean).join(', ');
  return (
    <section aria-labelledby="round-board">
      <h2 id="round-board">Your board in {stage}</h2>
      <ul className="round-board">
        {here.sort((a, b) => b.held.items.length - a.held.items.length || (b.held.stars ?? 0) - (a.held.stars ?? 0) || a.hex - b.hex).map(({ name, hex, held }) => {
          const unit = data.units.findIndex((u) => u.name === name);
          const items = held.items.map((id) => data.items.findIndex((item) => item.id === id)).filter((i) => i >= 0);
          return <li key={hex} aria-label={said(name, held)}><span aria-hidden="true">
            {unit >= 0 ? <UnitIcon data={data} unit={unit} star={held.stars ?? 0} items={items} size={48} />
              : <span className="unit-icon" title={name ?? 'No name yet'} style={{ width: 48 }}>
                <span className="unit-icon__stars">{'★'.repeat(held.stars ?? 0)}</span>
                <span className="unit-icon__art" style={{ width: 48, height: 48 }}>{name ? name.slice(0, 2) : '?'}</span>
                {items.length > 0 && <span className="unit-icon__items">{items.map((i, k) => <ItemIcon key={k} data={data} item={i} size={17} />)}</span>}
              </span>}
          </span></li>;
        })}
      </ul>
      {here.some(({ held }) => held.unsure || !held.stars) && <p>Something was in the way of a few stars or items, so some can be missing.</p>}
    </section>
  );
}
