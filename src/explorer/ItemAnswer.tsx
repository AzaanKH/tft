import { Plus, X } from 'lucide-react';
import type { Choice, Choices, Verdict } from './choices';
import type { ExplorerData } from './data';
import { itemLabel } from '../learn/matchup';
import { ItemIcon, UnitIcon, pct } from './parts';

const GROUPS: { verdict: Verdict; name: string }[] = [
  { verdict: 'better', name: 'Finished better' },
  { verdict: 'same', name: 'No clear difference' },
  { verdict: 'worse', name: 'Finished worse' },
];
/** An item on fewer than this share of the copies is a curiosity, unless it stands out. */
const COMMON = .03;

const places = (diff: number) => `${Math.abs(diff).toFixed(2)} places ${diff < 0 ? 'better' : 'worse'}`;
export const said = (data: ExplorerData, c: Choice) =>
  `${itemLabel(data.items[c.item].name)}: on ${pct(c.share)}, ${c.n.toLocaleString()} boards, ${places(c.gap.diff)} (±${c.gap.ci.toFixed(2)})`;

/** Items sorted by how their boards finished, the most used first in each group. */
export function ItemGroups({ data, items, size = 44, onPick, hide = [], most = 99 }: {
  data: ExplorerData; items: Choice[]; size?: number; onPick?: (item: number) => void;
  /** Items shown somewhere else already, unless there is something to say about them. */
  hide?: number[]; most?: number;
}) {
  return (
    <div className="item-groups">
      {GROUPS.map(({ verdict, name }) => {
        const mine = items.filter((c) => c.verdict === verdict && (verdict !== 'same' || (c.share >= COMMON && !hide.includes(c.item)))).slice(0, most);
        return mine.length > 0 && (
          <section key={verdict} data-verdict={verdict}>
            <h3>{name}</h3>
            <ul>{mine.map((c) => (
              <li key={c.item}>
                <button aria-label={said(data, c)} title={said(data, c)} disabled={!onPick} onClick={() => onPick?.(c.item)}>
                  <ItemIcon data={data} item={c.item} size={size} />
                  {verdict !== 'same' && <span>{itemLabel(data.items[c.item].name)} <b>{Math.abs(c.gap.diff).toFixed(1)}</b></span>}
                </button>
              </li>
            ))}</ul>
          </section>
        );
      })}
    </div>
  );
}

/** What to put on one unit. The three slots are the filter: fill one and the rest answers for what goes beside it. */
export function ItemAnswer({ data, unit, choices, held, onHeld }: {
  data: ExplorerData; unit: number; choices: Choices; held: number[]; onHeld: (items: number[]) => void;
}) {
  const { name } = data.units[unit];
  const next = choices.items[0];
  const open = 3 - held.length;
  return (
    <section className="item-answer">
      <div className="item-answer__unit">
        <UnitIcon data={data} unit={unit} size={132} />
        <div>
          <h1>{name}</h1>
          <ol aria-label={`Items on ${name}`}>
            {held.map((item, k) => (
              <li key={k}><button aria-label={`Take ${data.items[item].name} off`} title={data.items[item].name} onClick={() => onHeld(held.filter((_, i) => i !== k))}>
                <ItemIcon data={data} item={item} size={56} /><X size={14} />
              </button></li>
            ))}
            {Array.from({ length: open }, (_, k) => <li key={`open${k}`} className="item-answer__open" aria-label="Open slot"><Plus size={18} aria-hidden /></li>)}
          </ol>
          <p>{!choices.all.n
            ? `No board here has ${name} full with these items.`
            : <>{choices.all.n.toLocaleString()} boards with every slot filled. {open > 0 && next && <>Most add <b>{data.items[next.item].name}</b> next, {pct(next.share)} of them.</>}</>}</p>
        </div>
      </div>
      {open > 0 && choices.items.length > 0 && <ItemGroups data={data} items={choices.items} onPick={(item) => onHeld([...held, item])} />}
      <p className="item-answer__how">{open > 0 && 'Click an item to put it on and see what goes beside it. '}Each item is compared with the others on boards of the same level, with {name} at the same star. The number is how many places better or worse.</p>
    </section>
  );
}
