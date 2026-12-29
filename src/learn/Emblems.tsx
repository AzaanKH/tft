import { useMemo, type ReactNode } from 'react';
import { ArrowRight, Dices, X } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import type { Board } from '../explorer/engine';
import { ItemIcon, TraitIcon, UnitIcon, pct } from '../explorer/parts';
import { usePlace, visit } from '../place';
import { addTo, type Comp } from './comps';
import { compsWith, describe, emblemsOf, teamOf, type Emblem, type Fitting, type Team } from './emblemComps';
import { allThree, roomChart, roomFor, type Room } from './emblemRoom';
import type { TraitRule } from './strength';
import { shuffled } from './study';
import { useStrength } from './useStrength';
import './emblems.css';

const MOST = 5;
const NONE: number[] = [];
const words = ['no', 'one', 'two', 'three', 'four', 'five'];

/** Some emblems came without a picture. Their trait's stands in. */
export function EmblemIcon({ data, item, trait, size }: { data: ExplorerData; item: number; trait: number; size: number }) {
  return data.items[item].image ? <ItemIcon data={data} item={item} size={size}/>
    : <span className="item-icon emblem-stand-in" style={{ width: size, height: size }}><TraitIcon data={data} trait={trait} size={size * .6}/></span>;
}

/** A comp for the planner, everyone near where they usually stand. */
const compOf = (data: ExplorerData, team: number[]) => team.reduce<Comp>((comp, unit) => addTo(comp, data.units[unit].name), { board: [] });

const either = (data: ExplorerData, units: number[]) => units.map((u) => data.units[u].name).join(', ').replace(/, ([^,]*)$/, ' or $1');

function Card({ data, lead, team, traits, asked, onPlan, children }: Team & { data: ExplorerData; lead: number; /** Traits of the emblems at hand, named first. */ asked: number[]; onPlan: (comp: Comp) => void; children: ReactNode }) {
  const { name } = data.units[lead];
  return <li className="emblem-comp" aria-label={name}>
    <UnitIcon data={data} unit={lead} size={92}/>
    <div>
      <h3>{name}</h3>
      <p>{[...traits].sort((a, b) => Number(asked.includes(b.trait)) - Number(asked.includes(a.trait))).slice(0, 4).map((t) => `${t.units} ${data.traits[t.trait].name}`).join(', ')}</p>
      <ul className="emblem-team" aria-label={`Champions usually in ${name}’s comp`}>{team.filter((u) => u !== lead).map((u) => <li key={u}><UnitIcon data={data} unit={u} size={44}/></li>)}</ul>
      <button className="button" onClick={() => onPlan(compOf(data, team))}>Open in team planner <ArrowRight size={16}/></button>
    </div>
    <div>{children}</div>
  </li>;
}

/** A comp that has been played with these emblems. */
function CompRow({ data, boards, comp, held, onPlan }: { data: ExplorerData; boards: Board[]; comp: Fitting; held: Emblem[]; onPlan: (comp: Comp) => void }) {
  const { gap, verdict, ...team } = useMemo(() => describe(data, boards, comp), [data, boards, comp]);
  const { name } = data.units[comp.lead];
  const clear = verdict === 'better' || verdict === 'worse';
  return <Card data={data} lead={comp.lead} {...team} asked={comp.roles.map((r) => r.trait)} onPlan={onPlan}>
    <ul className="emblem-roles">{[...new Map(held.map((e) => [e.item, e])).values()].map((e) => {
      const role = comp.roles.find((r) => r.item === e.item);
      return <li key={e.item} data-used={!!role}>
        <EmblemIcon data={data} item={e.item} trait={e.trait} size={46}/>
        {role ? <span><b>{role.copies > 1 && `${role.copies} × `}on {either(data, role.on)}</b><small>for {role.step} {data.traits[role.trait].name}, {role.n.toLocaleString()} boards</small></span>
          : <span><b>{e.name}</b><small>rarely used in this comp</small></span>}
      </li>;
    })}</ul>
    {held.length > 1 && comp.used > 1 && <p>{comp.together.length.toLocaleString()} boards used {comp.used === held.length ? comp.used === 2 ? 'both' : `all ${words[comp.used]}` : words[comp.used]} at once.</p>}
    {clear && <p data-verdict={verdict}><b>{Math.abs(gap.diff).toFixed(1)} places {verdict}</b> than {name}’s boards without {comp.roles.length > 1 ? 'them' : 'it'}, at the same level and star (±{gap.ci.toFixed(1)}).</p>}
  </Card>;
}

/** A comp these emblems would fit, though few or none played it with them. */
function RoomRow({ data, room, held, onPlan }: { data: ExplorerData; room: Room; held: number; onPlan: (comp: Comp) => void }) {
  return <Card data={data} {...room} asked={room.parts.map((p) => p.emblem.trait)} onPlan={onPlan}>
    <ul className="emblem-roles">{room.parts.map(({ emblem, copies, missing, step, add, on }) => {
      const trait = data.traits[emblem.trait].name;
      const times = copies > 1 ? `${copies} × ` : '';
      return <li key={emblem.item} data-used={missing < 2}>
        <EmblemIcon data={data} item={emblem.item} trait={emblem.trait} size={46}/>
        {!missing ? <span><b>{times}{step} {trait}</b>{on.length > 0 && <small>on {either(data, on)}</small>}</span>
          : missing === 1 ? <span><b>{times}{step} {trait} with one more champion</b>{add.length > 0 && <small>{either(data, add)}</small>}</span>
            : <span><b>No room for {trait}</b><small>{missing > 3 ? 'no next level within reach' : `needs ${words[missing]} more champions`}</small></span>}
      </li>;
    })}</ul>
    {room.also.length > 0 && <p>{either(data, room.also)} can carry nearly the same team.</p>}
    <p>{room.all ? `${room.all.toLocaleString()} of ${room.of.toLocaleString()}` : `None of ${room.of.toLocaleString()}`} boards had room for {held === 2 ? 'both' : `all ${words[held]}`} as they were.</p>
  </Card>;
}

/** Every emblem and who plays it. */
function ByEmblem({ data, boards, emblems, onPlan }: { data: ExplorerData; boards: Board[]; emblems: Emblem[]; onPlan: (comp: Comp) => void }) {
  const rows = useMemo(() => emblems.map((emblem) => ({ emblem, comps: compsWith(data, boards, [emblem.item]).slice(0, 5) })), [data, boards, emblems]);
  return <>
    <p>Comps by the champion that carries them, the most common first. Pick one to open it in the team planner.</p>
    <ul className="emblem-sheet">{rows.map(({ emblem, comps }) => <li key={emblem.item}>
      <EmblemIcon data={data} item={emblem.item} trait={emblem.trait} size={52}/>
      <div>
        <h3>{emblem.name.replace(/ Emblem$/, '')}</h3>
        {comps.length ? <ul>{comps.map((c) => {
          const label = `${data.units[c.lead].name}, ${c.uses.length.toLocaleString()} boards with a ${emblem.name}`;
          return <li key={c.lead}><button aria-label={label} title={label} onClick={() => onPlan(compOf(data, describe(data, boards, c).team))}><UnitIcon data={data} unit={c.lead} size={50} named/></button></li>;
        })}</ul> : <p>Too few boards to say.</p>}
      </div>
    </li>)}</ul>
  </>;
}

/** Every comp and the emblems it has room for: what to look at with several random emblems. */
function ByComp({ data, boards, traits, onPlan }: { data: ExplorerData; boards: Board[]; traits: TraitRule[]; onPlan: (comp: Comp) => void }) {
  const rows = useMemo(() => roomChart(data, boards, traits), [data, boards, traits]);
  return <>
    <p>Made for The Trait Tree and its three random emblems: look for the row with the most of yours. Each emblem here would raise a trait on at least 60% of that comp’s boards, without changing the team.</p>
    <ul className="emblem-chart">{rows.map(({ lead, boards: mine, emblems }) => <li key={lead}>
      <button aria-label={`Open ${data.units[lead].name} in the team planner`} onClick={() => onPlan(compOf(data, teamOf(data, boards, lead, mine).team))}><UnitIcon data={data} unit={lead} size={52}/><span>{data.units[lead].name}</span></button>
      <ul aria-label={`Emblems ${data.units[lead].name}’s comp has room for`}>{emblems.map(({ emblem, share }) => <li key={emblem.item} title={`${emblem.name}, on ${pct(share)} of ${mine.length.toLocaleString()} boards`}>
        <EmblemIcon data={data} item={emblem.item} trait={emblem.trait} size={44}/><span>{emblem.name.replace(/ Emblem$/, '')}</span>
      </li>)}</ul>
    </li>)}</ul>
  </>;
}

/** Both lists say the same whatever happens in a game, so they stay open during one. */
function Sheet({ traits, ...props }: { data: ExplorerData; boards: Board[]; emblems: Emblem[]; traits?: TraitRule[]; onPlan: (comp: Comp) => void }) {
  const byComp = usePlace<boolean>('emblemsByComp') && traits;
  return <section aria-labelledby="emblem-sheet">
    <div className="emblem-head">
      <h2 id="emblem-sheet">{byComp ? 'Emblems each comp has room for' : 'Who plays each emblem'}</h2>
      {traits && <div className="pick" role="group" aria-label="Sort the list">
        <button aria-pressed={!byComp} onClick={() => visit({ emblemsByComp: false })}>By emblem</button>
        <button aria-pressed={!!byComp} onClick={() => visit({ emblemsByComp: true })}>By comp</button>
      </div>}
    </div>
    {byComp ? <ByComp {...props} traits={byComp}/> : <ByEmblem {...props}/>}
  </section>;
}

/**
 * From emblems to comps. A lookup in ranked games from before, so it stays open during a game like Explorer.
 * The player picks the emblems. Never fill them in from a live game: Riot does not allow that.
 */
export function Emblems({ data, boards, onPlan }: { data?: ExplorerData; boards: Board[]; onPlan: (comp: Comp) => void }) {
  const picked = usePlace<number[]>('emblems') ?? NONE;
  const emblems = useMemo(() => data ? emblemsOf(data) : [], [data]);
  const held = useMemo(() => picked.flatMap((item) => emblems.find((e) => e.item === item) ?? []), [picked, emblems]);
  const comps = useMemo(() => data && held.length ? compsWith(data, boards, held.map((e) => e.item)) : [], [data, boards, held]);
  const traits = useStrength(data?.patch)?.traits;
  const best = comps[0]?.used ?? 0;
  const several = held.length > 1;
  // What was played comes first. Only when nobody used all of them at once does it turn to what would fit.
  const rooms = useMemo(() => data && traits && several && best < held.length ? roomFor(data, boards, traits, held.map((e) => e.item)) : [], [data, boards, traits, several, best, held]);
  const three = useMemo(() => data && held.length === 3 ? allThree(data, boards) : undefined, [data, boards, held.length]);
  if (!data || !emblems.length) return <div className="practice-empty">
    <h1>Ranked games needed</h1>
    <p>Run <code>npm run kb -- export</code> after crawling matches and reload. Emblems are matched with comps from those games.</p>
  </div>;
  const every = held.length === 2 ? 'both' : `all ${words[held.length]}`;
  return <article className="emblems">
    <header>
      <h1>What can you play with your emblems?</h1>
      <ul className="emblem-tray" aria-label="Emblems">{emblems.map((e) => {
        const count = held.filter((h) => h.item === e.item).length;
        return <li key={e.item}><button aria-label={`Add ${e.name}`} data-held={count > 0} disabled={held.length >= MOST} onClick={() => visit({ emblems: [...picked, e.item] })}>
          <EmblemIcon data={data} item={e.item} trait={e.trait} size={56}/><span>{e.name.replace(/ Emblem$/, '')}</span>{count > 1 && <b>×{count}</b>}
        </button></li>;
      })}</ul>
      <div className="emblem-held" role="group" aria-label="Your emblems">
        {held.map((e, k) => <button key={k} className="button" aria-label={`Remove ${e.name}`} onClick={() => visit({ emblems: picked.filter((_, i) => i !== k) })}>
          <EmblemIcon data={data} item={e.item} trait={e.trait} size={26}/>{e.name}<X size={15}/>
        </button>)}
        {several && <button className="text-button" onClick={() => visit({ emblems: [] })}>Clear all</button>}
        <button className="button button--plain" title="The Trait Tree gives three random emblems. Try a hand of them." onClick={() => visit({ emblems: shuffled(emblems).slice(0, 3).map((e) => e.item) })}><Dices size={17}/> Deal me a Trait Tree</button>
      </div>
    </header>
    {held.length ? <section aria-live="polite">
      <h2>{rooms.length ? `Comps with the most room for ${every}` : !comps.length ? 'No comp stands out' : !several ? `Comps that use a ${held[0].name}`
        : best === held.length ? `Comps that use ${every}` : `No comp uses ${every} at once. These use ${words[best]}.`}</h2>
      {rooms.length > 0 && <p>Hardly anyone has played these together. So this looks at real boards, and at which of your emblems would have raised a trait on them.</p>}
      {three && three.diff + three.ci < 0 && <p>Of all ranked boards that wore any three emblems, those where all three raised a trait finished <b>{Math.abs(three.diff).toFixed(1)} places better</b> than those where two did, at the same level (±{three.ci.toFixed(1)}, {three.n.toLocaleString()} boards).</p>}
      {rooms.length ? <ul className="emblem-comps">{rooms.map((room) => <RoomRow key={room.lead} data={data} room={room} held={held.length} onPlan={onPlan}/>)}</ul>
        : comps.length ? <ul className="emblem-comps">{comps.filter((c) => c.used === best).slice(0, 6).map((c) => <CompRow key={c.lead} data={data} boards={boards} comp={c} held={held} onPlan={onPlan}/>)}</ul>
          : <p>A comp is listed when at least 20 of its boards, and 2% of them, made use of {several ? 'one of these emblems' : 'this emblem'}. None did.</p>}
      <p className="emblem-fine">From {boards.length.toLocaleString()} ranked final boards. A comp is named after the champion with the most damage items. {rooms.length
        ? 'Comps are sorted by how few champions they are short, and the team shown is from the boards with the most room. An emblem can’t go on a champion that already has its trait.'
        : 'An emblem counts only when its trait would have been a step lower without it. Someone with an emblem often had an extra item, so better doesn’t have to come from the trait alone.'}</p>
    </section> : <Sheet data={data} boards={boards} emblems={emblems} traits={traits} onPlan={onPlan}/>}
  </article>;
}
