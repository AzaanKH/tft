import { useMemo, useState } from 'react';
import { Check, Plus, HelpCircle } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import { ItemIcon, ordinal, pct, TraitIcon, UnitIcon } from '../explorer/parts';
import { Prompt, type RoundProps } from './Practice';
import { buildItems, buildKey, type Study, type itemDeck, type teammateDeck } from './study';
import { pairContext, unitLabel, type trendDeck } from './challenges';

type Question<T> = RoundProps & { data: ExplorerData; question: T };
const rate = (p: number) => `${(100 * p).toFixed(1)}%`;

type Trio = ReturnType<typeof teammateDeck>[number] | ReturnType<typeof trendDeck>[number];
const delta = (n: number) => `${n > 0 ? '+' : ''}${(100 * n).toFixed(1)} pts`;

export function Teammate({ data, study, question, finish, locked }: Question<Trio> & { study: Study }) {
  const { core, winner } = question;
  const trend = 'early' in question ? question : undefined;
  const { level, count, n, traits, example, loadouts } = useMemo(() =>
    pairContext(study, core, winner.unit, trend?.later), [study, core, winner, trend]);
  const [pick, setPick] = useState<number>();
  const name = (u: number) => unitLabel(data, u);
  const duo = core.map(name).join(' and ');
  function choose(unit: number) {
    setPick(unit);
    const correct = unit === winner.unit;
    const context = `I picked ${name(unit)} for ${duo}. Core IDs ${core.map(u => data.units[u].id).join(', ')}. Example boardId ${example.id}.`;
    if ('early' in question) {
      const { early, late, choices, winner: lead } = question;
      const popular = [...choices].sort((a, b) => b.n - a.n)[0];
      finish({
        correct, context,
        title: `${name(lead.unit)} gained the most share · ${delta(lead.change)}`,
        evidence: `On boards with ${duo}, ${choices.map(p => `${name(p.unit)} went from ${p.before}/${early} to ${p.n}/${late} (${delta(p.change)})`).join(', ')}.`,
        takeaway: `${name(popular.unit)} was the most common of these three later (${rate(popular.n / late)}). ${popular.unit === lead.unit ? 'Here the fastest riser also led in popularity.' : 'A common pick can lose share and stay on top.'} This short sample can fluctuate. It tells us about usage, not win rate.`,
      });
    } else {
      const { choices, baseRate } = question;
      finish({
        correct, context,
        title: `${name(winner.unit)} appeared with this pair most often`,
        evidence: `Of ${n.toLocaleString()} boards with ${duo}, ${choices.map(p => `${p.n} fielded ${name(p.unit)}`).join(', ')}.`,
        takeaway: `${name(winner.unit)} appeared on ${pct(winner.n / n)} of boards with this pair and ${pct(baseRate)} of all boards. ${winner.n / n > baseRate + 0.1 ? 'In the example lineup, which traits or items make the trio fit together?' : 'A popular unit can show up in many different comps. Check the other traits before assuming a specific synergy.'}`,
      });
    }
  }
  return <>
    {trend ? <Prompt title="Who gained the most ground?">
      Which teammate gained the most percentage points with {duo}? Compare {trend.early.toLocaleString()} earlier boards with {trend.late.toLocaleString()} later ones on patch {data.patch}.
    </Prompt> : <Prompt title="Who completes this trio?">Pick the most frequent teammate of {duo} across {n.toLocaleString()} final boards.</Prompt>}
    <div className="practice-stage pair-stage">
      <div className="core-line">
        {core.map((u, i) => <span key={u}>
          <UnitIcon data={data} unit={u} size={70} named items={loadouts[i] === undefined ? [] : [loadouts[i]]}/><Plus size={18}/>
        </span>)}
        {locked ? <UnitIcon data={data} unit={winner.unit} size={70} named/> :
          <span className="practice-slot"><HelpCircle size={32}/></span>}
      </div>
      <div className="pair-clues">
        {!!level && <span>Level {level} on {pct(count / n)}</span>}
        {traits.map(([id, value]) => <span key={id}><TraitIcon data={data} trait={id}/>{data.traits[id].name} {pct(value / n)}</span>)}
      </div>
      <p>Common {loadouts.some(x => x !== undefined) && 'items, '}{traits.length > 0 && 'traits and '}level on {trend ? 'later' : 'all'} boards with this pair.</p>
      {trend?.clue && <strong>{data.traits[trend.clue.id].name} rose from {rate(trend.clue.before)} to {rate(trend.clue.after)} with this pair.</strong>}
    </div>
    <div className="practice-choices">
      {question.choices.map(({ unit, n: value }) => {
        const change = trend?.choices.find(x => x.unit === unit);
        return <button key={unit} aria-pressed={pick === unit} disabled={locked} onClick={() => choose(unit)}
          className={locked && unit === winner.unit ? 'is-answer' : ''}>
          <UnitIcon data={data} unit={unit} size={54}/>
          <strong>{name(unit)}</strong>
          {change && trend && <span>Earlier {rate(change.before / trend.early)}</span>}
          {locked && <span>{change ? `→ ${rate(value / n)} (${delta(change.change)})` : pct(value / n)} {pick === unit && '· Your pick'}</span>}
        </button>;
      })}
    </div>
    {trend && <p className="lesson-note">Games split by start time within each sampled rank. This is a snapshot of patch {data.patch}. A short-term change can be noise.</p>}
    {locked && <section className="pair-example">
      <h2>One {trend && 'later '}board with this trio · Level {example.level} · {ordinal(example.placement)}</h2>
      <div className="duel-units">
        {example.units.map(([u, star, items], i) => <UnitIcon key={i} data={data} unit={u} star={star} items={items} named size={55}/>)}
      </div>
    </section>}
  </>;
}

export function Items({ data, question, finish, locked }: Question<ReturnType<typeof itemDeck>[number]>) {
  const { unit, choices, n, target, possible, common } = question;
  const [picks, setPicks] = useState<number[]>([]);
  const holder = unitLabel(data, unit);
  const best = buildItems(target.key);
  const names = (ids: number[]) => ids.map(i => data.items[i].name).join(' + ');
  function toggle(i: number) {
    setPicks(picks.includes(i) ? picks.filter(x => x !== i) : [...picks, i]);
  }
  function submit() {
    const chosen = possible.find(r => r.key === buildKey(picks));
    const correct = chosen?.key === target.key;
    finish({
      correct,
      title: correct ? 'You matched the most common trio' : `Your trio appeared on ${chosen?.n ?? 0} of ${n} boards`,
      evidence: `${names(best)} appeared on ${target.n} of ${n} boards with a three-item ${holder} (${rate(target.n / n)}). That’s the most common exact trio available here.`,
      takeaway: `${data.items[Number(common.key)].name} appeared in ${rate(common.n / n)} of those full builds. ${common.n > target.n ? 'Which other items could you swap around it?' : 'What job does it do in this build?'} Frequency alone can’t tell us which build was strongest.`,
      context: `${holder} (${data.units[unit].id}). I chose ${names(picks)} from ${names(choices)}.`,
    });
  }
  return <>
    <Prompt title={`Build ${holder}’s item set`}>Find the most common three-item combination from these six. Pick an item again to remove it.</Prompt>
    <div className="practice-stage">
      <div className="bench-line">
        <UnitIcon data={data} unit={unit} size={84} named/>
        <div className="bench-slots">{[0, 1, 2].map(k => <span key={k} className="practice-slot">
          {picks[k] === undefined ? <Plus size={18}/> : <ItemIcon data={data} item={picks[k]} size={46}/>}
        </span>)}</div>
      </div>
    </div>
    <div className="practice-choices item-choices">
      {choices.map(i => <button key={i} aria-label={data.items[i].name} aria-pressed={picks.includes(i)} onClick={() => toggle(i)}
        className={locked && best.includes(i) ? 'is-answer' : ''}
        disabled={locked || (!picks.includes(i) && picks.length === 3)}>
        <ItemIcon data={data} item={i} size={38}/>
        <strong>{data.items[i].name}</strong>
        {locked ? best.includes(i) && <Check aria-label="In top trio" size={16}/> : picks.includes(i) && <Check size={16}/>}
      </button>)}
    </div>
    {!locked && <div className="practice-actions">
      <span>{picks.length} of 3 slots filled</span>
      <button className="button button--primary" disabled={picks.length !== 3} onClick={submit}>Check build</button>
    </div>}
  </>;
}
