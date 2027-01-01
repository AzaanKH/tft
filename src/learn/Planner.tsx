import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Plus, Star, Trash2 } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import type { Board } from '../explorer/engine';
import { itemsOn } from '../explorer/ExplorerView';
import { ItemGroups, said } from '../explorer/ItemAnswer';
import { ItemIcon, TraitIcon, UnitIcon, pct } from '../explorer/parts';
import { SearchBox, type Hit } from '../explorer/SearchBox';
import { usePlace, visit } from '../place';
import { augmentPicks, guidePage } from './augmentPicks';
import type { Augment } from './augments';
import { unitNamed } from './challenges';
import { addTo, isReady, leads, moveIn, paths, readyComp, removeFrom, savedComp, saveComp, type Comp } from './comps';
import { HexBoard } from './HexBoard';
import { props } from './hexes';
import { recipeParts } from './itemLessons';
import { destination, type Path } from './openings';
import { fits, planFor, waitingAnywhere, type Holder, type Plan } from './compPlan';
import { useAugments } from './useAugments';
import { EmblemIcon } from './Emblems';
import type { Choice } from '../explorer/choices';
import './planner.css';

const TEAM = 10;

function Item({ data, item, title }: { data: ExplorerData; item: number; title?: string }) {
  const { name } = data.items[item];
  const parts = recipeParts(name).map((part) => data.items.findIndex((i) => i.name === part)).filter((i) => i >= 0);
  return <li title={title ?? name} aria-label={name}>
    <ItemIcon data={data} item={item} size={60}/>
    {parts.length > 0 && <span aria-hidden="true">{parts.map((part, i) => <ItemIcon key={i} data={data} item={part} size={22}/>)}</span>}
  </li>;
}

function HolderRow({ data, holder, open }: { data: ExplorerData; holder: Holder; open: () => void }) {
  const { name } = data.units[holder.unit];
  const { choices, build } = holder;
  return <li className="plan-holder">
    <UnitIcon data={data} unit={holder.unit} size={92}/>
    <div className="plan-build">
      <h3>{name}</h3>
      <ul aria-label={`Usual items on ${name}`}>{build.map((item, i) => {
        const choice = choices.items.find((c) => c.item === item);
        return <Item key={i} data={data} item={item} title={choice && said(data, choice)}/>;
      })}</ul>
      <p>{choices.all.n.toLocaleString()} boards{holder.anywhere && `, any comp with ${name}`}. <button className="text-button" onClick={open}>All items in Explorer</button></p>
    </div>
    <ItemGroups data={data} items={choices.items.filter((c) => !['radiant', 'artifact'].includes(data.items[c.item].kind))} size={38} hide={build} most={7}/>
  </li>;
}

/** What the last slot is worth, as one answer: the same for every comp, as no single one has enough unfinished boards. */
function SlamOrWait({ data, boards }: { data: ExplorerData; boards: Board[] }) {
  const { other, empty } = useMemo(() => waitingAnywhere(data, boards), [data, boards]);
  if (!(empty.ci < .5) || !(other.ci < .5)) return null;
  const slam = empty.diff - empty.ci > Math.max(0, other.diff + other.ci);
  return <section className="plan-slam" aria-labelledby="plan-slam">
    <h2 id="plan-slam">{slam ? 'Slam the good-enough item' : 'Slam or wait: no clear answer'}</h2>
    <dl>
      <div><dd>{other.diff.toFixed(2)}</dd><dt>places lost with a different third item</dt></div>
      <div><dd>{empty.diff.toFixed(2)}</dd><dt>places lost with that slot empty</dt></div>
    </dl>
    <p>Every champion that usually ends up full, against itself at the same level and star. A different item: {other.n.toLocaleString()} boards, ±{other.ci.toFixed(2)}. An empty slot: {empty.n.toLocaleString()} boards, ±{empty.ci.toFixed(2)}.
      {' '}These are final boards. Someone missing an item often got fewer of them, so not all of the gap is about waiting. They also can’t show when an item was built.</p>
  </section>;
}

function Rare({ data, items, none }: { data: ExplorerData; items: Choice[]; none: string }) {
  if (!items.length) return <p>{none}</p>;
  return <ul>{items.map((c) => <li key={c.item} data-verdict={c.verdict} title={said(data, c)} aria-label={said(data, c)}><ItemIcon data={data} item={c.item} size={46}/></li>)}</ul>;
}

/** What to do with the items a game hands you. */
function Specials({ data, plan }: { data: ExplorerData; plan: Plan }) {
  const { specials, emblems } = plan;
  if (!specials.length && !emblems.length) return null;
  return <section aria-labelledby="plan-special">
    <h2 id="plan-special">Radiants, artifacts and emblems</h2>
    <div className="plan-special">
      {specials.length > 0 && <table>
        <thead><tr><th scope="col">Champion</th><th scope="col">Radiants</th><th scope="col">Artifacts</th></tr></thead>
        <tbody>{specials.map(({ unit, radiant, artifact }) => <tr key={unit}>
          <th scope="row"><UnitIcon data={data} unit={unit} size={52}/><span>{data.units[unit].name}</span></th>
          <td><Rare data={data} items={radiant} none="Too few boards"/></td>
          <td><Rare data={data} items={artifact} none="Too few boards"/></td>
        </tr>)}</tbody>
      </table>}
      {emblems.length > 0 && <div>
        <h3>Emblems</h3>
        <ul className="plan-emblems">{emblems.map((role) => <li key={role.item} title={`${role.n.toLocaleString()} of these boards`}>
          <EmblemIcon data={data} item={role.item} trait={role.trait} size={46}/>
          <span><b>{role.step} {data.traits[role.trait].name}</b><small>on {role.on.map((u) => data.units[u].name).join(' or ')}</small></span>
        </li>)}</ul>
      </div>}
    </div>
    <p className="plan-fine">The most used come first, and a green or red edge marks one that finished clearly better or worse on that champion. Most have too few boards to tell. Radiants and artifacts are counted in any comp with the champion. An emblem counts only where its trait would have been a step lower without it.</p>
  </section>;
}

function AugmentList({ data, items }: { data: ExplorerData; items: { augment: Augment; why?: string }[] }) {
  return <ul className="plan-augments">{items.map(({ augment, why }) => <li key={augment.id} title={augment.text}>
    {augment.image && data.imageBase && <img src={`${data.imageBase}/${augment.image}`} alt="" loading="lazy"/>}
    <span><b>{augment.name}</b>{why && <small>{why}</small>}</span>
  </li>)}</ul>;
}

function Augments({ data, plan, path }: { data: ExplorerData; plan?: Plan; path?: Path }) {
  const all = useAugments(data.patch)?.augments;
  const picks = path && augmentPicks[path];
  const named = picks?.picks.flatMap((id) => all?.find((a) => a.id === id) ?? []) ?? [];
  const giving = all && plan ? fits(data, plan, all).filter((f) => !named.includes(f.augment)).slice(0, 8) : [];
  if (!named.length && !giving.length) return null;
  return <section>
    <h2>Augments</h2>
    <div className="plan-augment-lists">
      {picks && named.length > 0 && <div>
        <h3>TFT Academy’s picks</h3>
        <p>From patch 19.2. Look for {picks.first.join(' first, then ').replace(/ first, then (\w+)$/, picks.first.length > 2 ? ', then $1' : ' first, then $1')}. <a href={guidePage(picks.page)} target="_blank" rel="noreferrer">See the guide</a></p>
        <AugmentList data={data} items={named.map((augment) => ({ augment }))}/>
      </div>}
      {giving.length > 0 && <div>
        <h3>Give you something this comp uses</h3>
        <p>Matched on what they hand out, not on how strong they are.</p>
        <AugmentList data={data} items={giving}/>
      </div>}
    </div>
    <p className="plan-fine">Riot leaves augments out of match history, so nobody can check these against ranked games.</p>
  </section>;
}

/**
 * One comp and everything worth knowing about it before it is played. It asks for champions and nothing else: no shop, gold,
 * components or health. It says the same for a comp whenever it is opened, so it may stay open during a game.
 */
export function Planner({ data, boards, onGuide }: { data?: ExplorerData; boards: Board[]; onGuide: (id: string) => void }) {
  const [first] = useState(savedComp);
  const comp = usePlace<Comp>('comp') ?? first;
  const page = usePlace<object>('page');
  const [picked, setPicked] = useState<string>();
  useEffect(() => saveComp(comp), [comp]);
  const change = (next: Comp) => visit({ comp: next });

  const path = isReady(comp) ? comp.path : undefined;
  const ready = path && destination(path);
  // Where a champion stands doesn't change the numbers.
  const wanted = useDeferredValue(JSON.stringify([comp.lead ?? '', ...comp.board.map((p) => p.name).sort()]));
  const plan = useMemo(() => {
    const [lead, ...names] = JSON.parse(wanted) as string[];
    return data && lead ? planFor(data, boards, names, lead) : undefined;
  }, [data, boards, wanted]);
  const find = useMemo(() => (needle: string): Hit<string>[] => (data?.units ?? []).flatMap((u, i) =>
    u.name.toLowerCase().includes(needle) && unitNamed(data!, u.name) === u ? [{ label: u.name, node: <UnitIcon data={data!} unit={i} size={24}/>, value: u.name }] : []), [data]);

  if (!data) return <div className="practice-empty">
    <h1>Ranked games needed</h1>
    <p>Run <code>npm run kb -- export</code> after crawling matches and reload. The planner counts its items from those games.</p>
  </div>;

  const fighting = comp.board.filter((p) => !props.has(p.name));
  const onBoard = picked && comp.board.some((p) => p.name === picked) ? picked : undefined;
  const add = (name: string) => { if (fighting.length < TEAM) change(addTo(comp, name)); };
  const pieces = comp.board.map((p) => {
    const holder = plan?.holders.find((h) => data.units[h.unit] === unitNamed(data, p.name));
    return holder ? { ...p, items: holder.build.map((i) => data.items[i].name) } : p;
  });
  const explore = ({ unit }: Holder) => visit({ page: { ...page, section: 'explorer' }, explore: itemsOn(unit) });

  return <article className="plan">
    <nav className="plan-comps" aria-label="Choose a comp">
      <button aria-pressed={!path} onClick={() => { setPicked(undefined); change({ board: [] }); }}><i><Plus size={17}/></i>Your own</button>
      {paths.map((id) => {
        const unit = unitNamed(data, leads[id]);
        return <button key={id} aria-pressed={id === path} onClick={() => { setPicked(undefined); change(readyComp(id)); }}>
          {unit && <UnitIcon data={data} unit={data.units.indexOf(unit)} size={30}/>}{destination(id).title}
        </button>;
      })}
    </nav>

    <header className="plan-head">
      <div>
        <h1>{ready ? ready.title : comp.lead ? `${comp.lead} comp` : 'Build your comp'}</h1>
        <p className="plan-lead">{ready && `${ready.pace}. `}{plan
          ? `Counted from ${plan.n.toLocaleString()} ranked boards with ${comp.lead} and ${plan.shared === plan.of ? plan.of > 1 ? `all ${plan.of} of these champions` : 'any team' : `at least ${plan.shared} of these ${plan.of} champions`}.`
          : fighting.length ? `Too few ranked boards look like this to say anything. Take a champion off, or build around another one.` : 'Add the champions you want to play. Items, substitutes and augments follow.'}</p>
        {plan && <ul className="plan-traits" aria-label="Traits">{plan.traits.filter((t) => t.units > 1).map((t) =>
          <li key={t.trait} title={`On ${pct(t.share)} of these boards`}><TraitIcon data={data} trait={t.trait}/>{t.units} {data.traits[t.trait].name}</li>)}</ul>}
        {ready && 'guide' in ready && ready.guide && ready.guide !== 'ahri' && <button className="button" onClick={() => onGuide(ready.guide!)}>How to play it <ArrowRight size={16}/></button>}
        {!!plan?.partners.length && fighting.length < TEAM && <div className="plan-partners">
          <h2>Often added</h2>
          <ul>{plan.partners.map(({ unit, share }) => <li key={unit}><button aria-label={`Add ${data.units[unit].name}, on ${pct(share)} of these boards`} title={`On ${pct(share)} of these boards`} onClick={() => add(data.units[unit].name)}>
            <UnitIcon data={data} unit={unit} size={46} named/>
          </button></li>)}</ul>
        </div>}
      </div>
      <div className="plan-board">
        <HexBoard data={data} you={pieces} picked={onBoard} onPick={setPicked} onPlace={(name, hex) => { change(moveIn(comp, name, hex)); setPicked(undefined); }}/>
        <div className="plan-edit">
          {onBoard ? <>
            {!props.has(onBoard) && onBoard !== comp.lead && <button className="button" onClick={() => { change({ ...comp, lead: onBoard }); setPicked(undefined); }}><Star size={15}/> Build around {onBoard}</button>}
            <button className="button" onClick={() => { change(removeFrom(comp, onBoard)); setPicked(undefined); }}><Trash2 size={15}/> Take {onBoard} off</button>
          </> : fighting.length < TEAM
            ? <SearchBox label="Add a champion" find={find} onPick={add}/>
            : <p>Ten champions is a full team.</p>}
        </div>
      </div>
    </header>

    {!!plan?.holders.length && <>
      <section>
        <h2>Who holds what</h2>
        <ul className="plan-holders">{plan.holders.map((h) => <HolderRow key={h.unit} data={data} holder={h} open={() => explore(h)}/>)}</ul>
        <p className="plan-fine">The big items are the ones most used together. The others are compared on boards of the same level with the champion at the same star, and the number is how many places better or worse they finished.</p>
      </section>
      <SlamOrWait data={data} boards={boards}/>
    </>}
    {plan && <Specials data={data} plan={plan}/>}
    <Augments data={data} plan={plan} path={path}/>
  </article>;
}
