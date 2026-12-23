import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Hammer, Hourglass, Plus, RotateCcw, Shuffle } from 'lucide-react';
import { CopyButton } from '../CopyButton';
import type { ExplorerData } from '../explorer/data';
import type { Board } from '../explorer/engine';
import { ItemIcon, UnitIcon, ordinal, pct } from '../explorer/parts';
import { lineIds, type Line } from './journey';
import { comps } from './rosters';
import {
  afterDrop, combine, components, effectFor, effectIds, effects, evidence, lessons, spots,
  type Effect,
} from './itemLessons';

type Props = { data: ExplorerData; boards: Board[]; onComplete: () => void };
const situations = ['Losing HP', 'Stable', 'Already covered'];
const count = (n: number) => n.toLocaleString();
export function canPracticeItems(data: ExplorerData) {
  return data.patch === '19.2' && lineIds.every(k =>
    [...comps[k].duo, ...spots[k].map(s => s.now)].every(name => data.units.some(u => u.name === name)));
}

function Item({ data, name, size = 32 }: { data: ExplorerData; name: string; size?: number }) {
  const id = data.items.findIndex(x => x.name === name);
  return id === -1 ? null : <ItemIcon data={data} item={id} size={size}/>;
}

function TeamNeeds({ data, line, stats, active, select }: {
  data: ExplorerData; line: Line; stats: ReturnType<typeof evidence>; active: Effect; select: (key: Effect) => void;
}) {
  const info = lessons[line];
  const effect = effects[active];
  const duo = comps[line].duo;
  return <details className="team-needs">
    <summary>What does {duo[0]} need? <span>{info.role}</span></summary>
    <p>{info.priority}</p>
    <div role="group" className="pick" aria-label="Compare team utility">
      {effectIds.map(k => <button aria-pressed={k === active} key={k} onClick={() => select(k)}>{effects[k].label}</button>)}
    </div>
    <div className="need-read">
      <div className="need-icons">{effect.items.map(name => <Item data={data} name={name} key={name}/>)}</div>
      <div><strong>{effect.job}</strong> {info[active]}
        <p>{effect.apply}</p>
        {stats.n > 0 && <p className="need-count">Patch {data.patch} · {count(stats.utility[active])} of {count(stats.n)} {duo.join(' + ')} boards had a tracked {effect.label} item. {stats.utility[active] > 0 && <>On {count(stats.teammateOnly[active])} of those, only teammates carried it.</>}</p>}
      </div>
    </div>
    <details><summary>How much does {effect.label.toLowerCase()} change?</summary>
      <p>{effect.example} This example assumes the effect is active and ignores other modifiers.</p>
      <p>Tracked items include {effect.items.join(', ')} and their Radiant versions. A final board can’t tell us who got hit or for how long. These counts exclude abilities, traits and augments.</p>
    </details>
    {stats.builds.some(b => b.n) && <details><summary>Which items do players keep or flex?</summary>
      <p>Most frequent items on three-item holders across these {count(stats.n)} boards. Each item counts once per board. We exclude Thief’s Gloves builds.</p>
      <div className="need-builds">{stats.builds.map(b => <div key={b.id}>
        <strong>{data.units[b.id].name} · {count(b.n)} full builds</strong>
        {b.items.map(([id, n]) => <div key={id}><ItemIcon data={data} item={id} size={24}/>{data.items[id].name} <b>{pct(n / b.n)}</b></div>)}
      </div>)}</div>
      <p>These are final builds. Placements also reflect level, upgrades, other items and earlier fights.</p>
    </details>}
  </details>;
}

export function SlamPractice({ data, boards, onComplete }: Props) {
  const [line, setLine] = useState<Line>('ashe');
  const [index, setIndex] = useState(0);
  const [state, setState] = useState(0);
  const [pick, setPick] = useState<'slam' | 'wait'>();
  const [wanted, setWanted] = useState(() => Math.random() < 0.5);
  const result = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (pick) {
      result.current?.focus({ preventScroll: true });
      result.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [pick]);
  const [craft, setCraft] = useState<string>();
  const [topic, setTopic] = useState<Effect>();
  const comp = comps[line];
  const stats = useMemo(() => evidence(data, boards, line), [boards, data, line]);
  const spot = spots[line][index];
  const now = combine(spot.shared, spot.spare);
  const goal = combine(spot.shared, spot.need);
  const flex = stats.goals[index];
  const key = effectFor(now)!;
  const effect = effects[key];
  const drop = wanted ? spot.need : spot.miss;
  const options = afterDrop(spot, drop);
  const selected = options.find(x => x.item === craft);
  const other = selected && effectFor(selected.item);
  const context = [spot.threat, `You won the last two fights comfortably. ${comp.duo[1]} is still standing when ${comp.duo[0]} finishes the enemy frontline.`, spot.covered][state];
  const round = Number(spot.stage.at(-1));
  const fights = (round < 4 ? 4 : 7) - round;
  const interval = `${fights} fight${fights === 1 ? '' : 's'}`;
  function reset(newSpot = false) {
    setPick(undefined);
    setCraft(undefined);
    setTopic(undefined);
    if (newSpot) setWanted(Math.random() < 0.5);
    if (pick) {
      title.current?.focus({ preventScroll: true });
      title.current?.scrollIntoView({ block: 'nearest' });
    }
  }
  function decide(action: 'slam' | 'wait') {
    setPick(action);
    onComplete();
  }
  const trade = [
    key === 'wound'
      ? 'Suppose a tank at 200 HP heals for 1,000. The next 1,000 damage leaves it at 200. With 33% Wound active before the heal, it falls. Check which holder can reach it in time.'
      : `Imagine a tank at 550 HP and 100 ${key === 'shred' ? 'MR' : 'armor'}. A 1,000 ${key === 'shred' ? 'magic' : 'physical'} hit deals 500. With 30% ${effect.label} active, it deals 588 and finishes the tank. This isolates the effect, ignoring other modifiers.`,
    `If your board still wins either way, the extra power may change little over ${interval}. Scout for a stronger opponent before committing the ${spot.shared}.`,
    `Another source can reach a different target or cover gaps. If the same enemy is already covered, what would ${now} add beyond its stats?`,
  ][state];
  const tradeoff = wanted
    ? `Waiting kept the ${spot.shared} for ${goal}.`
    : `No ${spot.need} yet. Waiting still leaves ${now} open.`;
  const reflection = [
    pick === 'slam' ? `You gave ${spot.now} ${interval} with ${now}.` : `You gave up ${interval} of ${effect.label.toLowerCase()} from ${now}.`,
    pick === 'slam' ? 'You spent the parts to protect your streak.' : 'You trusted your lead to buy time.',
    pick === 'slam' ? `You put a second source of ${effect.label.toLowerCase()} on ${spot.now}.` : `You trusted the existing ${effect.label.toLowerCase()} and kept both parts.`,
  ][state];
  const heldPlay = craft === 'hold' ? 'In the waiting branch I saved all three parts.' :
    craft ? `In the waiting branch I built ${craft}.` : '';
  const text = [
    `Hexline · Patch ${data.patch} · hypothetical item timing. ${comp.name}, ${comp.duo.join(' + ')}, ${spot.stage}. ${context}`,
    `${spot.shared} + ${spot.spare}, ${interval} until a drop. I chose to ${pick === 'slam' ? 'make ' + now + ' on ' + spot.now : 'hold for ' + goal + ' on ' + spot.later}. Next component in this example: ${drop}. ${heldPlay}`,
    `${spot.trade} ${trade} ${stats.utility[key]} of ${stats.n} ranked final boards with both champions held a tracked ${effect.label} item. Timing is unknown.`,
    'Ask what I was protecting, then make the case for both choices without using hindsight. What would change against another matchup?',
  ].join('\n');
  return <div className="slam">
    <div className="slam-title">
      <h1 ref={title} tabIndex={-1}>Slam or greed?</h1>
      <select aria-label="Practice comp" value={line} onChange={e => { setLine(e.target.value as Line); reset(true); }}>
        {lineIds.map(k => <option key={k} value={k}>{comps[k].name} · {comps[k].duo.join(' + ')}</option>)}
      </select>
    </div>
    <div className="slam-field">
      <div className="slam-scout">
        <strong>Stage {spot.stage} · {interval} to the next component</strong>
        <div role="group" className="pick" aria-label="Fight situation">
          {situations.map((x, i) => <button key={x} aria-pressed={i === state} onClick={() => { if (state !== i) { setState(i); reset(); } }}>{x}</button>)}
        </div>
      </div>
      <div className="slam-scene">
        <div className="slam-pair">{[...new Set([...comp.duo, spot.now])].map(name => <UnitIcon data={data} unit={data.units.findIndex(u => u.name === name)} key={name} named size={55}/>)}</div>
        <div><p>{context}</p><p>Use the {spot.shared} now on {spot.now}, or keep it for {goal}?</p></div>
        <div className="slam-parts" aria-label="Available components">
          <span><Item data={data} name={components[spot.shared]} size={39}/>{spot.shared}</span><Plus size={16}/>
          <span><Item data={data} name={components[spot.spare]} size={39}/>{spot.spare}</span>
        </div>
      </div>
    </div>
    <div className="slam-actions">
      <button aria-pressed={pick === 'slam'} disabled={!!pick} onClick={() => decide('slam')}>
        <Item data={data} name={now} size={42}/>
        <span><b><Hammer size={15}/> Slam {now}</b><small>{spot.now} · {effect.label} now</small></span>
        {pick === 'slam' ? <Check size={18}/> : <ArrowRight size={16}/>}
      </button>
      <button aria-pressed={pick === 'wait'} disabled={!!pick} onClick={() => decide('wait')}>
        <Item data={data} name={goal} size={42}/>
        <span><b><Hourglass size={15}/> Greed {goal}</b><small>{spot.later} · Need {components[spot.need]}</small></span>
        {pick === 'wait' ? <Check size={18}/> : <ArrowRight size={16}/>}
      </button>
    </div>
    {pick && <section className="slam-result" aria-label="Compare the two plays" ref={result} tabIndex={-1}>
      <div className="slam-drop">
        <h2><Item data={data} name={components[drop]}/> Next drop · {components[drop]}</h2>
        <button onClick={() => { setWanted(!wanted); setCraft(undefined); }}><Shuffle size={15}/> Try the other drop</button>
      </div>
      <p><b>{reflection}</b> {spot.trade}</p>
      <p>{trade}</p>
      <div className="slam-compare">
        <div><strong>Slam {pick === 'slam' && '· Your play'}</strong>
          <span><Item data={data} name={now} size={23}/>{now} + {drop}</span></div>
        <div><strong>Wait {pick === 'wait' && '· Your play'}</strong>
          <span>{selected ? <><Item data={data} name={selected.item} size={23}/>{selected.item} + {selected.left}</> :
            `${spot.shared} + ${spot.spare} + ${drop}`}</span></div>
      </div>
      <p><b>{tradeoff}</b> {pick === 'slam' ? 'What would you do if you’d waited?' : 'What would you do now?'}</p>
      <div className="slam-crafts">{options.map(o => <button key={o.item} aria-pressed={craft === o.item} onClick={() => setCraft(o.item)}>
        <Item data={data} name={o.item} size={26}/><span>{o.item}<small>Leaves {o.left}</small></span>
      </button>)}<button aria-pressed={craft === 'hold'} onClick={() => setCraft('hold')}><Hourglass size={17}/> Hold all three</button></div>
      <div aria-live="polite">
        {craft === 'hold' && <p>You kept every recipe open. What would have to change in the next fight to make you spend the parts?</p>}
        {selected && <p>{selected.item === now ? `Same item, same leftover ${drop}. You gave up ${interval} of power for the chance to build something else.` :
          <>{other && `${selected.item} supplies ${effects[other].label.toLowerCase()}. `}{state === 2 ? spot.covered : `Who can supply ${effect.label.toLowerCase()} now?`}</>}</p>}
      </div>
      {flex.n > 0 && <details className="slam-flex">
        <summary>Can {spot.later} skip {goal}?</summary>
        <p>Of {count(flex.n)} ranked {comp.duo.join(' + ')} boards with three items on {spot.later}, {count(flex.without)} finished without {goal} or its Radiant version on that holder. {flex.without > 0 && <>{count(flex.top4)} of those made top four.</>}</p>
        {flex.example && <div><b>One {ordinal(flex.example.placement)} place build</b>
          {flex.example.items.map((id, i) => <span key={i}><ItemIcon data={data} item={id} size={24}/>{data.items[id].name}</span>)}
        </div>}
        <p>Excludes Thief’s Gloves builds. These boards can’t tell us which components dropped or when players committed.</p>
      </details>}
      <div className="slam-next">
        <button className="button button--primary" onClick={() => { if (index) setLine(lineIds[(lineIds.indexOf(line) + 1) % lineIds.length]); setIndex(1 - index); reset(true); }}>Next spot <ArrowRight size={16}/></button>
        <button onClick={() => reset()}><RotateCcw size={15}/> Replay same drop</button>
        <CopyButton label="Copy for coach" text={text}/>
      </div>
    </section>}
    {!pick && <button className="text-button" onClick={() => { setIndex(1 - index); reset(true); }}><Shuffle size={15}/> Try {index ? 'resistance reduction' : 'anti-heal'} instead</button>}
    <TeamNeeds data={data} line={line} stats={stats} active={topic ?? key} select={setTopic}/>
    <p className="lesson-note">Practice situations and two possible drops are illustrative. Final boards record equipped items, not slam timing or HP saved.</p>
  </div>;
}
