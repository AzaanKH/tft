import { useMemo, useState } from 'react';
import { ArrowLeftRight, Ban, X } from 'lucide-react';
import { usePlace, visit } from '../place';
import { itemChoices, usualBuilds, verdictOf, type Build, type Choices } from './choices';
import type { ExplorerData } from './data';
import {
  OPEN_SCOPE, compare, holderRows, itemRows, select, summarize, traitBreakpoints, traitRows, unitRows,
  type Board, type Filter, type Row, type Scope, type Summary,
} from './engine';
import { ItemAnswer } from './ItemAnswer';
import { SearchBox, type Hit } from './SearchBox';
import { Avg, ItemIcon, TraitIcon, UnitIcon, pct, tierName } from './parts';

type Tab = 'units' | 'items' | 'holders' | 'traits';
const TABS: Record<Tab, string> = { units: 'Units', items: 'Items', holders: 'Item holders', traits: 'Traits' };
type Choice = 'A' | 'B';
type SortKey = 'share' | 'avg' | 'delta' | 'n';

/** Rows below this many boards are hidden unless asked for: their averages swing by more than a full placement. */
const MIN_BOARDS = 20;

/** What the Explorer shows. It is part of the place, so another page can open it at an answer and the back button undoes a filter. */
export interface Explore {
  A: Filter[];
  B: Filter[];
  tab: Tab;
  /** Whose items to show: a unit, everyone's (null), or undefined to follow the filters. */
  focus?: number | null;
  /** Which of two choices is being edited, while they are compared. */
  editing?: Choice;
  scope?: Scope;
}
const NONE: number[] = [];
const START: Explore = { A: [], B: [], tab: 'units' };
/** The items on one unit, with `items` already on it. */
export const itemsOn = (unit: number, items?: number[]): Explore =>
  ({ A: [{ kind: 'unit', id: unit, minStar: 1, ...(items?.length && { items }) }], B: [], tab: 'items' });
/** Champions offered before there is a filter. */
const QUICK = 14;

export function ExplorerView({ data, boards }: { data: ExplorerData; boards: Board[] }) {
  const explore = usePlace<Explore>('explore') ?? START;
  const { tab, focus: itemUnit } = explore;
  const filters: Record<Choice, Filter[]> = explore;
  const show = (changes: Partial<Explore>) => visit({ explore: { ...explore, ...changes } });
  const { editing = 'A', scope = OPEN_SCOPE } = explore;
  const comparing = explore.editing !== undefined;
  const [heldItem, setHeldItem] = useState<number | undefined>();
  const [showSmall, setShowSmall] = useState(false);
  const [fullOnly, setFullOnly] = useState(true);
  const [sort, setSort] = useState<SortKey>('share');

  const active = filters[editing];
  const setActive = (next: Filter[], more: Partial<Explore> = {}) => show({ [editing]: next, ...more });

  const selA = useMemo(() => select(boards, filters.A, scope), [boards, filters.A, scope]);
  const selB = useMemo(() => select(boards, filters.B, scope), [boards, filters.B, scope]);
  const selected = editing === 'A' ? selA : selB;
  const summary = useMemo(() => summarize(selected), [selected]);
  const sumA = useMemo(() => summarize(selA), [selA]);
  const sumB = useMemo(() => summarize(selB), [selB]);
  const breakpoints = useMemo(() => traitBreakpoints(boards), [boards]);

  const unitFilters = active.filter((f): f is Extract<Filter, { kind: 'unit' }> => f.kind === 'unit' && !f.exclude);
  const itemUnits = useMemo(() => (tab === 'items' ? unitRows(selected) : []), [tab, selected]);
  // A unit that no board here has any more gives way to the filters.
  const stillHere = itemUnits.some((r) => Number(r.key) === itemUnit);
  const focusUnit = itemUnit === null ? undefined : stillHere ? itemUnit : unitFilters[0]?.id;

  const itemsHere = useMemo(() => (tab === 'holders' ? itemRows(selected).sort((a, b) => b.n - a.n) : []), [tab, selected]);
  const filteredItem = active.flatMap((f) => (f.exclude ? [] : f.kind === 'item' ? f.id : f.kind === 'unit' ? f.items ?? [] : []))[0];
  // Falls back to the most common one, so the tab never opens empty.
  const holderItem = [heldItem, filteredItem].find((item) => itemsHere.some((r) => Number(r.key) === item)) ?? (itemsHere.length ? Number(itemsHere[0].key) : undefined);

  /** The filter on the unit whose items are shown, and what it already holds. */
  const onFocus = active.findIndex((f) => f.kind === 'unit' && f.id === focusUnit && !f.exclude);
  const focusFilter = active[onFocus] as Extract<Filter, { kind: 'unit' }> | undefined;
  const held = focusFilter?.items ?? NONE;
  const minStar = focusFilter?.minStar ?? 1;
  const choices = useMemo<Choices | undefined>(
    () => (tab === 'items' && focusUnit !== undefined && fullOnly ? itemChoices(data, selected, focusUnit, held, minStar) : undefined),
    [tab, focusUnit, fullOnly, data, selected, held, minStar]);
  const setHeld = (items: number[]) => {
    if (focusUnit === undefined) return;
    if (onFocus >= 0) update(onFocus, { ...focusFilter!, items: items.length ? items : undefined });
    else if (items.length) add({ kind: 'unit', id: focusUnit, minStar: 1, items });
  };

  const rows = useMemo(() => {
    if (tab === 'holders') return holderItem === undefined ? [] : holderRows(selected, holderItem);
    if (tab === 'units') return unitRows(selected);
    if (tab === 'traits') return traitRows(selected);
    if (choices) return choices.items.map((c): Row => ({ ...c, key: String(c.item), delta: c.gap.diff, noise: c.gap.ci, clear: c.verdict === 'better' || c.verdict === 'worse' }));
    return itemRows(selected, focusUnit, fullOnly);
  }, [tab, selected, focusUnit, fullOnly, holderItem, choices]);
  const builds = choices?.builds ?? [];
  const quick = useMemo(() => usualBuilds(data, boards, MIN_BOARDS).slice(0, QUICK), [data, boards]);

  /** The first champion someone asks about is a question about its items. */
  const add = (f: Filter) => setActive([...active.filter((g) => !(g.kind === f.kind && g.id === f.id)), f],
    f.kind === 'unit' && !f.exclude && !active.length && !comparing && tab === 'units' ? { tab: 'items', focus: undefined } : {});
  const update = (i: number, f: Filter) => setActive(active.map((g, k) => (k === i ? f : g)));
  const remove = (i: number) => setActive(active.filter((_, k) => k !== i));

  const pick = (row: Row) => {
    if (tab === 'units') add({ kind: 'unit', id: Number(row.key), minStar: 1 });
    else if (tab === 'holders') add({ kind: 'unit', id: Number(row.key), minStar: 1, items: holderItem === undefined ? undefined : [holderItem] });
    else if (tab === 'traits') {
      const [t, tier] = row.key.split(':').map(Number);
      add({ kind: 'trait', id: t, minTier: tier });
    } else if (focusUnit !== undefined) {
      if (held.length < 3) setHeld([...held, Number(row.key)]);
    } else add({ kind: 'item', id: Number(row.key) });
  };

  const startCompare = () => {
    show({ B: filters.A.map((x) => ({ ...x })), editing: 'B' });
  };
  const stopCompare = () => show({ editing: undefined });

  return (
    <div className="lab-page">
      <section className="filter-row" aria-label="Filters">
        {comparing && (
          <div className="pick choice-switch" role="tablist" aria-label="Which choice you are editing">
            {(['A', 'B'] as Choice[]).map((c) => (
              <button key={c} role="tab" aria-selected={editing === c} className={`choice-${c}`} onClick={() => show({ editing: c })}>
                Choice {c}
              </button>
            ))}
          </div>
        )}
        <FilterSearch data={data} breakpoints={breakpoints} onPick={add} />
        {active.map((f, i) => (
          <FilterChip key={`${f.kind}:${f.id}`} data={data} filter={f} breakpoints={breakpoints}
            onChange={(next) => update(i, next)} onRemove={() => remove(i)} />
        ))}
        {!active.length && <span className="filter-row__hint">No filters: showing every board.</span>}
        <span className="filter-row__spacer" />
        <ScopeControls data={data} boards={boards} scope={scope} setScope={(next) => show({ scope: next })} />
        {comparing
          ? <button className="button" onClick={stopCompare}><X size={15} /> End comparison</button>
          : <button className="button" onClick={startCompare}><ArrowLeftRight size={15} /> Compare two choices</button>}
      </section>

      {!active.length && !comparing && (
        <nav className="quick" aria-label="Items on a champion">
          <span>What goes on</span>
          {quick.map(({ unit }) => (
            <button key={unit} aria-label={`Items on ${data.units[unit].name}`} onClick={() => show({ ...itemsOn(unit), focus: undefined })}>
              <UnitIcon data={data} unit={unit} size={44} />
            </button>
          ))}
        </nav>
      )}

      {comparing ? (
        <ComparePanel data={data} a={sumA} b={sumB} filtersA={filters.A} filtersB={filters.B} breakpoints={breakpoints} />
      ) : tab === 'items' && focusUnit !== undefined && choices ? (
        <ItemAnswer key={focusUnit} data={data} unit={focusUnit} choices={choices} held={held} onHeld={setHeld} />
      ) : (
        <Lead title={describeFilters(data, filters.A, breakpoints)} s={summary} total={boards.length} />
      )}

      <section className="results">
        <div className="results__bar">
          <div className="pick" role="tablist" aria-label="Table">
            {(Object.keys(TABS) as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => show({ tab: t })}>
                {TABS[t]}
              </button>
            ))}
          </div>
          {tab === 'items' && (
            <label className="item-focus">
              Items on
              <select value={focusUnit ?? ''} onChange={(e) => show({ focus: e.target.value === '' ? null : Number(e.target.value) })}>
                <option value="">any unit</option>
                {unitFilters.map((f) => <option key={f.id} value={f.id}>{data.units[f.id].name}</option>)}
                {itemUnits.filter((r) => (r.n >= MIN_BOARDS || Number(r.key) === focusUnit) && !unitFilters.some((f) => String(f.id) === r.key))
                  .sort((x, y) => data.units[+x.key].name.localeCompare(data.units[+y.key].name))
                  .map((r) => <option key={r.key} value={r.key}>{data.units[+r.key].name}</option>)}
              </select>
            </label>
          )}
          {tab === 'holders' && holderItem !== undefined && (
            <label className="item-focus">
              Who holds
              <select value={holderItem} onChange={(e) => setHeldItem(Number(e.target.value))}>
                {[...new Set([holderItem, ...itemsHere.map((r) => Number(r.key))])]
                  .sort((x, y) => data.items[x].name.localeCompare(data.items[y].name))
                  .map((i) => <option key={i} value={i}>{data.items[i].name}</option>)}
              </select>
            </label>
          )}
          {tab === 'items' && focusUnit !== undefined && (
            <label className="check">
              <input type="checkbox" checked={fullOnly} onChange={(e) => setFullOnly(e.target.checked)} />
              Only copies holding 3 items
            </label>
          )}
          <span className="filter-row__spacer" />
          <label className="check">
            <input type="checkbox" checked={showSmall} onChange={(e) => setShowSmall(e.target.checked)} />
            Show rows under {MIN_BOARDS} boards
          </label>
        </div>

        {tab === 'items' && !choices && (
          <p className="results__note">
            {focusUnit === undefined
              ? 'Items held by any unit on these boards. Pick a unit above to see its item spread.'
              : `How often ${data.units[focusUnit].name} held each item, against every board with ${data.units[focusUnit].name}. Copies with no items are often on boards that died early, so every item tends to look good here. Tick "Only copies holding 3 items" to compare builds fairly.`}
          </p>
        )}

        {tab === 'holders' && holderItem !== undefined && (
          <p className="results__note">
            Where players put {data.items[holderItem].name} on these boards, against every board here that has one. A common holder isn't
            proof that it's the best one.
          </p>
        )}

        {/* With every slot filled, or gloves on, there is nothing left to add. */}
        {!(choices?.all.n && !rows.length) && <ResultTable data={data} tab={tab === 'holders' ? 'units' : tab} rows={rows} sort={sort} setSort={setSort} showSmall={showSmall}
          breakpoints={breakpoints} onPick={pick} deltaHead={choices ? 'vs other items' : undefined} shareHead={tab === 'holders' ? 'Holds it' : tab === 'items' && focusUnit !== undefined ? 'Held by' : 'Played'} />}

        {builds.length > 0 && (
          <>
            <h3 className="results__sub">Full builds on {data.units[focusUnit!].name}</h3>
            <p className="results__note">Whole builds against the others, at the same level and star. The margins are wider here, as most builds are rare.</p>
            <BuildTable data={data} rows={builds} showSmall={showSmall} />
          </>
        )}
      </section>
    </div>
  );
}

function ScopeControls({ data, boards, scope, setScope }: {
  data: ExplorerData; boards: Board[]; scope: Scope; setScope: (s: Scope) => void;
}) {
  const present = [...new Set(boards.map((b) => b.tier))].filter((t) => t >= 0).sort((a, b) => b - a);
  const matchesFrom = (t: number) => data.matches.filter(([tier]) => tier >= t).length;
  const levels = [...new Set(boards.map((b) => b.level))].filter((l) => l > 0).sort((a, b) => a - b);
  const levelValue = scope.minLevel === 0 ? 'any' : String(scope.minLevel);
  return (
    <>
      <select aria-label="Rank" value={scope.minTier} onChange={(e) => setScope({ ...scope, minTier: Number(e.target.value) })}>
        <option value={-1}>All ranks, {data.matches.length} games</option>
        {present.map((t) => (
          <option key={t} value={t}>
            {tierName(data.tiers[t])}{t < data.tiers.length - 1 ? '+' : ''}, {matchesFrom(t)} games
          </option>
        ))}
      </select>
      <select aria-label="Level" value={levelValue} onChange={(e) => {
        const v = e.target.value;
        setScope(v === 'any' ? { ...scope, minLevel: 0, maxLevel: 99 } : { ...scope, minLevel: Number(v), maxLevel: Number(v) });
      }}>
        <option value="any">Any level</option>
        {levels.map((l) => <option key={l} value={l}>Exactly level {l}</option>)}
      </select>
    </>
  );
}

function Lead({ title, s, total }: { title: string; s: Summary; total: number }) {
  return (
    <section className="summary">
      <strong className="lead-number">{s.n ? s.avg.toFixed(2) : '?'}</strong>
      <div>
        <h1>{title}</h1>
        <p className="lead-line">Average placement{Number.isFinite(s.ci) && ` ±${s.ci.toFixed(2)}`} on {s.n.toLocaleString()} of {total.toLocaleString()} final boards. Lower is better.</p>
        <dl>
          <div><dt>Top 4</dt><dd>{s.n ? pct(s.top4) : '—'}</dd></div>
          <div><dt>1st</dt><dd>{s.n ? pct(s.win) : '—'}</dd></div>
          <div><dt>Average level</dt><dd>{s.n ? s.level.toFixed(1) : '—'}</dd></div>
        </dl>
      </div>
      <SampleGuide sample={s} />
    </section>
  );
}

/** Answers "how specific can my filter be?" for the current selection. */
function SampleGuide({ sample: { n, ci } }: { sample: Summary }) {
  if (n < 2) return <p className="sample-guide sample-guide--thin">Too few boards to say anything. Remove a filter or widen the rank.</p>;
  const level = ci <= 0.25 ? 'solid' : ci <= 0.5 ? 'rough' : 'thin';
  return (
    <p className={`sample-guide sample-guide--${level}`}>
      Each ± is a rough 95% margin for that row’s average. Rows can share boards, so compare their levels and sample sizes.
      {level === 'thin' && ' This selection is especially uncertain. Try a broader filter.'}
    </p>
  );
}

export function describeFilters(data: ExplorerData, filters: Filter[], breakpoints: Map<string, number>): string {
  if (!filters.length) return 'All boards';
  return filters.map((f) => {
    const not = f.exclude ? 'no ' : '';
    if (f.kind === 'unit') {
      const star = f.minStar > 1 ? ` ${f.minStar}★+` : '';
      const items = f.items?.length ? ` with ${f.items.map((i) => data.items[i].name).join(' and ')}` : '';
      return `${not}${data.units[f.id].name}${star}${items}`;
    }
    if (f.kind === 'trait') return `${not}${breakpoints.get(`${f.id}:${f.minTier}`) ?? ''}+ ${data.traits[f.id].name}`.trim();
    return `${not}${data.items[f.id].name}`;
  }).join(', ');
}

function ComparePanel({ data, a, b, filtersA, filtersB, breakpoints }: {
  data: ExplorerData; a: Summary; b: Summary; filtersA: Filter[]; filtersB: Filter[]; breakpoints: Map<string, number>;
}) {
  const c = compare(a, b);
  const side = (label: Choice, s: Summary, f: Filter[]) => (
    <div className={`compare-side compare-side--${label}`}>
      <span>Choice {label}</span>
      <strong>{describeFilters(data, f, breakpoints)}</strong>
      <Avg s={s} />
      <small>{s.n.toLocaleString()} boards, top 4 {s.n ? pct(s.top4) : '—'}, level {s.n ? s.level.toFixed(1) : '—'}</small>
    </div>
  );
  let verdict: string;
  if (!a.n || !b.n) verdict = 'One side has no boards. Loosen its filters.';
  else if (!Number.isFinite(c.noise)) verdict = 'Too few boards to estimate the uncertainty. Try broader filters.';
  else if (c.verdict === 'unclear') {
    verdict = `The gap of ${Math.abs(c.diff).toFixed(2)} places falls within a rough margin of ±${c.noise.toFixed(2)}.`;
  } else {
    const better = c.verdict === 'b' ? 'B' : 'A';
    verdict = `Choice ${better} finished ${Math.abs(c.diff).toFixed(2)} places better on average in this sample. The rough margin is ±${c.noise.toFixed(2)}.`;
  }
  const levelNote = a.n && b.n && Math.abs(c.levelGap) >= 0.3
    ? `Choice ${c.levelGap > 0 ? 'B' : 'A'}'s boards also reached a higher level (${Math.max(a.level, b.level).toFixed(1)} vs ${Math.min(a.level, b.level).toFixed(1)}), so part of the gap can come from that. Set Level above to compare boards at the same level.`
    : null;
  return (
    <section className="compare">
      {a.n > 0 && b.n > 0 && <strong className="lead-number">{Math.abs(c.diff).toFixed(2)}</strong>}
      <div className="compare__verdict">
        <h1>{!a.n || !b.n ? 'Nothing to compare yet' : c.verdict === 'unclear' || !Number.isFinite(c.noise) ? 'places apart, too close to call' : `places better for choice ${c.verdict === 'b' ? 'B' : 'A'}`}</h1>
        <p>{verdict}</p>
        {levelNote && <p className="compare__caution">{levelNote}</p>}
        <p className="compare__fine">The margin assumes independent samples. Boards and lobbies can overlap. These results can’t establish cause.</p>
      </div>
      {side('A', a, filtersA)}
      {side('B', b, filtersB)}
    </section>
  );
}

function FilterSearch({ data, breakpoints, onPick }: {
  data: ExplorerData; breakpoints: Map<string, number>; onPick: (f: Filter) => void;
}) {
  const find = (needle: string) => {
    const hits: Hit<Filter>[] = [];
    data.units.forEach((u, i) => {
      if (u.name.toLowerCase().includes(needle)) hits.push({ label: u.name, kind: 'Unit', value: { kind: 'unit', id: i, minStar: 1 }, node: <UnitIcon data={data} unit={i} size={24} /> });
    });
    data.traits.forEach((t, i) => {
      if (!t.name.toLowerCase().includes(needle)) return;
      const tiers = [...breakpoints.keys()].filter((k) => k.startsWith(`${i}:`)).map((k) => Number(k.split(':')[1])).sort((a, b) => a - b);
      for (const tier of tiers) {
        hits.push({ label: `${breakpoints.get(`${i}:${tier}`)}+ ${t.name}`, kind: 'Trait', value: { kind: 'trait', id: i, minTier: tier }, node: <TraitIcon data={data} trait={i} /> });
      }
    });
    data.items.forEach((it, i) => {
      if (it.name.toLowerCase().includes(needle)) hits.push({ label: it.name, kind: 'Item', value: { kind: 'item', id: i }, node: <ItemIcon data={data} item={i} size={22} /> });
    });
    return hits;
  };
  return <SearchBox label="Add a unit, trait or item" find={find} onPick={onPick} />;
}

function FilterChip({ data, filter, breakpoints, onChange, onRemove }: {
  data: ExplorerData; filter: Filter; breakpoints: Map<string, number>; onChange: (f: Filter) => void; onRemove: () => void;
}) {
  const icon = filter.kind === 'unit' ? <UnitIcon data={data} unit={filter.id} size={22} />
    : filter.kind === 'trait' ? <TraitIcon data={data} trait={filter.id} />
    : <ItemIcon data={data} item={filter.id} size={20} />;
  const name = filter.kind === 'unit' ? data.units[filter.id].name
    : filter.kind === 'trait' ? `${breakpoints.get(`${filter.id}:${filter.minTier}`) ?? ''}+ ${data.traits[filter.id].name}`
    : data.items[filter.id].name;
  return (
    <span className={`chip ${filter.exclude ? 'chip--not' : ''}`}>
      {icon}
      <span className="chip__name">{filter.exclude && 'No '}{name}</span>
      {filter.kind === 'unit' && !filter.exclude && (
        <select aria-label="Star level" value={filter.minStar} onChange={(e) => onChange({ ...filter, minStar: Number(e.target.value) })}>
          <option value={1}>any ★</option>
          <option value={2}>2★+</option>
          <option value={3}>3★</option>
        </select>
      )}
      {filter.kind === 'unit' && filter.items?.map((item, k) => (
        <span className="chip__item" key={k}>
          {k ? 'and' : 'with'} <ItemIcon data={data} item={item} size={22} /> {filter.items!.length === 1 && data.items[item].name}
          <button aria-label={`Remove ${data.items[item].name}`} onClick={() => {
            const items = filter.items!.filter((_, i) => i !== k);
            onChange({ ...filter, items: items.length ? items : undefined });
          }}><X size={11} /></button>
        </span>
      ))}
      <button aria-label={filter.exclude ? 'Include instead' : 'Exclude instead'} title={filter.exclude ? 'Include instead' : 'Exclude: boards without this'}
        aria-pressed={Boolean(filter.exclude)} onClick={() => onChange({ ...filter, exclude: !filter.exclude })}>
        <Ban size={12} />
      </button>
      <button aria-label="Remove filter" onClick={onRemove}><X size={13} /></button>
    </span>
  );
}

function ResultTable({ data, tab, rows, sort, setSort, showSmall, breakpoints, onPick, shareHead, deltaHead = 'vs these boards' }: {
  data: ExplorerData; tab: Tab; rows: Row[]; sort: SortKey; setSort: (k: SortKey) => void; showSmall: boolean;
  breakpoints: Map<string, number>; onPick: (r: Row) => void; shareHead: string; deltaHead?: string;
}) {
  const visible = rows.filter((r) => showSmall || r.n >= MIN_BOARDS);
  const hidden = rows.length - visible.length;
  // Baseline level: the rows' boards weighted together approximate the selection's level.
  const base = rows.length ? rows.reduce((s, r) => s + r.level * r.n, 0) / rows.reduce((s, r) => s + r.n, 0) : 0;
  const sorted = [...visible].sort((x, y) => sort === 'share' || sort === 'n' ? y[sort] - x[sort] : x[sort] - y[sort]);
  const label = (r: Row) => {
    if (tab === 'units') return <><UnitIcon data={data} unit={+r.key} size={30} /><span>{data.units[+r.key].name}</span><small className={`cost-tag`}>{data.units[+r.key].cost > 5 ? 'unlock' : `${data.units[+r.key].cost}g`}</small></>;
    if (tab === 'traits') {
      const [t] = r.key.split(':').map(Number);
      return <><TraitIcon data={data} trait={t} size={22} /><span>{breakpoints.get(r.key)} {data.traits[t].name}</span></>;
    }
    return <><ItemIcon data={data} item={+r.key} size={34} /><span>{data.items[+r.key].name}</span></>;
  };
  const head = (k: SortKey, text: string) => (
    <th aria-sort={sort === k ? (k === 'share' || k === 'n' ? 'descending' : 'ascending') : undefined}>
      <button onClick={() => setSort(k)}>{text}</button>
    </th>
  );
  if (!rows.length) return <p className="empty">No boards match. Remove a filter or widen the rank.</p>;
  return (
    <>
      <table className="lab-table">
        <thead>
          <tr>
            <th>{tab === 'units' ? 'Unit' : tab === 'traits' ? 'Trait' : 'Item'}</th>
            {head('share', shareHead)}
            {head('n', 'Boards')}
            {head('avg', 'Avg place')}
            {head('delta', deltaHead)}
            <th>Top 4</th>
            <th title="Average level of these final boards. Compare rows at similar levels.">Level</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.key} className={r.n < MIN_BOARDS ? 'is-small' : ''}>
              <td>
                <button className="row-pick" onClick={() => onPick(r)} title="Add to filter">{label(r)}</button>
              </td>
              <td className="share"><span className="share__bar"><i style={{ width: pct(r.share) }} /></span>{pct(r.share)}</td>
              <td className="num">{r.n.toLocaleString()}</td>
              <td><Avg s={r} /></td>
              <DeltaCell delta={r.delta} noise={r.noise ?? r.ci} shown={r.noise !== undefined} clear={r.clear} />
              <td className="num">{pct(r.top4)}</td>
              <td className={`num level-cell ${r.level - base >= 0.4 ? 'level-cell--high' : r.level - base <= -0.4 ? 'level-cell--low' : ''}`}>{r.level.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {hidden > 0 && <p className="results__note">{hidden} more under {MIN_BOARDS} boards hidden.</p>}
    </>
  );
}

function DeltaCell({ delta, noise, shown, clear = Math.abs(delta) > noise }: { delta: number; noise: number; /** Show the margin, as it is not the one next to the average. */ shown?: boolean; clear?: boolean }) {
  const lost = !clear;
  return (
    <td className={`num delta ${lost ? 'delta--noise' : delta < 0 ? 'good' : 'bad'}`} title={lost ? 'Within the noise for this many boards' : undefined}>
      {Number.isFinite(delta) ? <>{delta > 0 ? '+' : ''}{delta.toFixed(2)}{shown && <small> ±{noise.toFixed(2)}</small>}</> : '—'}
    </td>
  );
}

function BuildTable({ data, rows, showSmall }: { data: ExplorerData; rows: Build[]; showSmall: boolean }) {
  const visible = rows.filter((r) => showSmall || r.n >= 10).sort((x, y) => y.n - x.n).slice(0, 12);
  if (!visible.length) return <p className="results__note">No three-item build shows up on 10 or more boards yet.</p>;
  return (
    <table className="lab-table">
      <thead><tr><th>Build</th><th>Held by</th><th>Boards</th><th>Avg place</th><th>vs other full builds</th><th>Top 4</th><th>Avg level</th></tr></thead>
      <tbody>
        {visible.map((r) => (
          <tr key={r.items.join()}>
            <td><span className="build">{r.items.map((i, k) => <ItemIcon key={k} data={data} item={i} size={30} />)}
              <span>{r.items.map((i) => data.items[i].name).join(', ')}</span></span></td>
            <td className="share"><span className="share__bar"><i style={{ width: pct(r.share) }} /></span>{pct(r.share)}</td>
            <td className="num">{r.n}</td>
            <td><Avg s={r} /></td>
            <DeltaCell delta={r.gap.diff} noise={r.gap.ci} shown clear={/better|worse/.test(verdictOf(r.gap, r.n))} />
            <td className="num">{pct(r.top4)}</td>
            <td className="num">{r.level.toFixed(1)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
