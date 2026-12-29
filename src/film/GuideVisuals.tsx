import { createContext, useContext, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { FoughtUnit, RoundReading, Timeline } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { UnitIcon, ItemIcon } from '../explorer/parts';
import { interest } from '../learn/rolling';
import { clock } from './timeline';
import type { Answer, ReplayEvidence, Step } from './guide';
import { levelOffer, planningGold, playable } from './trace';

export const Catalog = createContext<ExplorerData | undefined>(undefined);

export function Brief({ text }: { text: string }) {
  const [expanded, set] = useState(false);
  const first = text.match(/^.{45,155}?[.!?](?=\s)/)?.[0];
  const short = first ?? text.slice(0, 150).replace(/\s+\S*$/, '') + '…';
  const long = text.length > 165;
  return <p>{long && !expanded ? short : text}{long && <> <button className="text-button guide-more" aria-expanded={expanded}
    onClick={() => set(!expanded)}>{expanded ? 'Less' : 'More'}<ChevronDown size={13} /></button></>}</p>;
}

function Portrait({ name, star }: { name: string; star?: number }) {
  const data = useContext(Catalog);
  const unit = data?.units.findIndex(u => u.name.toLowerCase() === name.toLowerCase()) ?? -1;
  return data && unit >= 0 ? <UnitIcon data={data} unit={unit} star={star} size={39} named /> :
    <span className="guide-name">{name} {star && '★'.repeat(star)}</span>;
}

export function Lineup({ before, after }: { before: FoughtUnit[]; after?: FoughtUnit[] }) {
  const [showAfter, show] = useState(true);
  if (!before.length && !after?.length) return null;
  const current = !!after?.length && (showAfter || !before.length);
  const rows = current ? after! : before;
  return <div className="guide-lineup">
    <div className="guided-actions">
      {before.length > 0 && <button className="button" aria-pressed={!current} onClick={() => show(false)}>Last fight</button>}
      {!!after?.length && <button className="button" aria-pressed={current} onClick={() => show(true)}>This fight</button>}
    </div>
    <div className="guide-units">{rows.map(([name, stars], i) => {
      const old = before.find(([n]) => n === name);
      const change = current && before.length && (!old ? 'New' : old[1] && stars && stars > old[1] ? '↑ ' + stars + '★' : '');
      return <div key={i}><Portrait name={name} star={stars} />{!!change && <small>{change}</small>}</div>;
    })}</div>
  </div>;
}

export function Target({ label, names, value, onChange }: {
  label: string; names: string[]; value?: string; onChange: (v: string) => void;
}) {
  const data = useContext(Catalog);
  const [custom, set] = useState(false);
  const choices = [...new Set(names.filter(n => n && !n.includes('?')))];
  const picked = value?.split(', ').filter(Boolean) ?? [];
  if (!choices.length || custom) return <div><label>{label}
    <input maxLength={150} value={value ?? ''} onChange={e => onChange(e.target.value)} placeholder="Names or star levels" /></label>
    {!!choices.length && <button type="button" className="text-button" onClick={() => set(false)}>Show suggestions</button>}</div>;
  return <div>
    <label>{label}<select value="" onChange={e => {
      if (e.target.value === '*') set(true);
      else onChange([...picked, e.target.value].join(', '));
    }}>
      <option value="" disabled>Choose {picked.length ? 'another' : 'a'} unit…</option>
      {choices.filter(n => !picked.includes(n)).map(n => {
        const cost = data?.units.find(u => u.name === n)?.cost;
        return <option key={n} value={n} disabled={[...picked, n].join(', ').length > 150}>{n}{cost ? ' · ' + cost + 'g' : ''}</option>;
      })}
      <option value="*">Enter my own…</option>
    </select></label>
    {!!picked.length && <div className="guide-units">{picked.map((n, i) => <button key={i} type="button" aria-label={'Remove ' + n}
      onClick={() => onChange(picked.filter((_, j) => i !== j).join(', '))}><Portrait name={n} /> ×</button>)}</div>}
  </div>;
}

export function Floor({ bank, floor, set, showBudget = true }: { showBudget?: boolean; bank?: number; floor?: number; set: (v?: number) => void }) {
  if (bank == null) return <label>Gold to keep<input type="number" min="0" max="999" value={floor ?? ''} onChange={e => set(e.target.value ? +e.target.value : undefined)} /></label>;
  return <div className="guide-floor">
    <div className="guide-facts"><b>Gold to keep</b><strong>{floor == null ? 'Choose a floor' : floor + 'g'}</strong>
      {floor != null && <small>+{interest(floor)}g interest</small>}</div>
    <input type="range" aria-label="Gold to keep" min={0} max={bank} value={floor ?? bank} onChange={e => set(+e.target.value)} />
    <div className="guided-actions">{[...new Set([0, 10, 20, 30, 40, 50, bank])].filter(n => n <= bank).map(n =>
      <button type="button" className="button" key={n} aria-pressed={floor === n} onClick={() => set(n)}>{n ? n + 'g' : 'All in'}</button>)}</div>
    {showBudget && floor != null && floor <= bank && <small>{bank - floor}g to spend · up to {Math.floor((bank - floor) / 2)} rolls before purchases</small>}
  </div>;
}

export function ItemPlan({ builds, value, set }: { builds: string[]; value?: string; set: (value: string) => void }) {
  const data = useContext(Catalog);
  return <div className="guide-stack">
    {!!builds.length && <div className="guided-actions">{builds.map((b, i) => {
      const item = data?.items.findIndex(it => b.includes(it.name)) ?? -1;
      return <button type="button" className="button" key={i} aria-pressed={value === b} onClick={() => set(b)}>
        {data && item >= 0 && <ItemIcon data={data} item={item} size={24} />}{b}</button>;
    })}</div>}
    <label>Item plan or alternative <small>Optional</small><input maxLength={150} value={value ?? ''} onChange={e => set(e.target.value)} placeholder="Build, holder, components to save…" /></label>
  </div>;
}

export function BankBars({ rows }: { rows: [string, number | undefined][] }) {
  const max = Math.max(1, ...rows.map(([, v]) => v ?? 0));
  return <div className="guide-bars">{rows.map(([label, v]) => v != null &&
    <div key={label}><small>{label}</small><span><i style={{ width: v / max * 100 + '%' }} /></span><strong>{v}g</strong></div>)}</div>;
}

export function ReplayLink({ replay, level }: { replay?: ReplayEvidence; level?: number }) {
  if (!replay?.newWithoutPurchase.length) return null;
  const buy = replay.nextBuy;
  return <div className="guide-link">
    <small>New this fight · no purchase seen</small>
    <div className="guided-actions">
      {replay.newWithoutPurchase.map(n => <Portrait key={n} name={n} />)}
      {level != null && <b>Lv {level}</b>}
      {buy && <><span>→</span><Portrait name={buy.name} /><small>Bought {buy.stage} · {clock(Math.floor(buy.at))}</small></>}
    </div>
  </div>;
}

export function Impact({ step, at, timeline }: { step: Step; at: RoundReading; timeline: Timeline }) {
  const [view, set] = useState('Your call');
  const { answer, lens, assessment, index } = step;
  const gold = planningGold(timeline, index, step.second);
  const data = useContext(Catalog);
  const offer = levelOffer(at, step.call?.xp);
  const double = levelOffer(at, step.call?.xp, 2);
  const bank = at.goldStart;
  const [trial, change] = useState(answer?.floor ?? (offer && offer.bank >= 0 ? offer.bank : bank));
  const tabs = ['Your call', 'Alternative', ...(lens?.items ? ['Items'] : [])];
  const slider = trial != null && bank != null && <div className="guide-floor">
    <label>Try keeping {trial}g<input aria-label="Try keeping gold" type="range" min={0} max={bank} value={trial} onChange={e => change(+e.target.value)} /></label>
    <div className="guided-actions">
      <button className="button" onClick={() => change(bank)}>Hold</button>
      {offer && offer.bank >= 0 && <button className="button" onClick={() => change(offer.bank)}>Level {offer.level} only</button>}
      {double && double.bank >= 0 && <button className="button" onClick={() => change(double.bank)}>Level {double.level} · ~{double.cost}g</button>}
      {answer?.floor != null && <button className="button" onClick={() => change(answer.floor!)}>My floor</button>}
    </div>
    <small>{bank - trial}g to spend · +{interest(trial)}g interest · {interest(bank) - interest(trial)} lost
      {gold != null && ' · ' + (trial >= gold ? '+' : '') + (trial - gold) + 'g vs fight'}</small>
  </div>;
  const items = lens?.items && <>
    {[lens.items.built, lens.items.alternative].map((text, i) => <div key={i}>
      <b>{i ? 'Alternative' : 'Equipped'}</b>
      <div className="guided-actions">{data?.items.map((it, j) => it.name && text.includes(it.name) && <ItemIcon key={j} data={data} item={j} size={30} />)}</div>
      <Brief text={text} /></div>)}
    <Brief text={lens.items.tradeoff} />
  </>;
  // The plays and the recording have their own place on the page. Only reviews from before that keep the tabs.
  if (!assessment || assessment.plays) return <>
    {items && <details><summary>Item choices</summary><div className="guide-stack">{items}</div></details>}
    {slider && <details><summary>Try a different gold floor</summary><div className="guide-stack">
      <BankBars rows={[['At decision', at.goldStart], ['Try keeping', trial], ['At fight', gold]]} />{slider}</div></details>}
  </>;
  return <>
    <BankBars rows={[[ 'At decision', at.goldStart ], [view === 'Alternative' ? 'Try keeping' : 'Your floor', view === 'Alternative' ? trial : answer?.floor], ['At fight', gold]]} />
    {lens && assessment && <>
      <div className="guided-actions">{tabs.map(tab => <button key={tab} className="button" aria-pressed={view === tab} onClick={() => set(tab)}>{tab}</button>)}</div>
      {view === tabs[0] ? <>
        <div><b>Coach’s read</b><Brief text={assessment.judgment} /></div>
        <div><b>On the recording</b><Brief text={lens.observed} /></div>
      </> : view === tabs[1] ? <>
        {slider}
        <div><b>Try instead</b><Brief text={lens.alternative} /></div>
        <div><b>The tradeoff</b><Brief text={assessment.tradeoff} /></div>
      </> : items}
    </>}
  </>;
}

export function questions(step: Step, at: RoundReading, replay?: ReplayEvidence) {
  const offer = levelOffer(at, step.call?.xp);
  const targets = [step.answer?.frontline, step.answer?.backline].filter(Boolean).join(' and ');
  const ownReason = step.answer?.choice != null && !step.call!.options[step.answer.choice]?.reasons.includes(step.answer.reason);
  const options = step.assessment?.plays ? [] : step.call!.options.filter((o, i) => i !== step.answer?.choice && o.kind !== 'level' && playable(step.call!, at, i));
  return [...new Set([
    ...step.discussion.at(-1)?.followUps ?? [],
    // The comparison was made without the player's answer. These send it along.
    ...(step.answer?.play ? ['How does my own play compare with your pick?'] : []),
    ...(ownReason ? ['Does my reasoning hold up here?'] : []),
    ...(replay?.newWithoutPurchase.length && replay.nextBuy && at.levelStart && at.levelStart < 9 ?
      ['How did fielding ' + replay.newWithoutPurchase.join(' and ') + ' affect my timing for ' + replay.nextBuy.name + '?'] : []),
    ...step.lens?.followUps ?? [],
    ...(step.answer?.loot && step.answer.loot !== 'None' ? ['How does ' + step.answer.loot + ' change my next trait breakpoint?'] : []),
    ...(targets ? ['Which hit should stop my rolls for ' + targets + '?'] : []),
    ...(step.lens?.items ? ['Who else could use this item with my current traits?'] : []),
    ...(offer ? [offer.bank < 0 ? 'What would I give up by saving for level ' + offer.level + '?' :
      'Is the extra slot worth ' + offer.cost + 'g to reach level ' + offer.level + ' now?'] : []),
    ...options.map(o => 'What if I chose “' + o.label + '”?'),
  ])].filter(q => q.length <= 750 && !step.discussion.some(d => d.question === q)).slice(0, 3);
}

export function initialFloor(label: string, bank?: number): Pick<Answer, 'floor'> {
  const n = label.match(/(?:roll(?: down)? to|stop at|keep)\s+(?:about\s+)?(\d+)\b/i)?.[1];
  return n && +n <= (bank ?? 999) ? { floor: +n } : {};
}
