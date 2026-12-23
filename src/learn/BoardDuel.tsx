import { useState } from 'react';
import { ChevronRight, Trophy } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import type { Board } from '../explorer/engine';
import { ordinal, tierName, TraitIcon, UnitIcon } from '../explorer/parts';
import { Prompt, type RoundProps } from './Practice';
import { coverage, effectIds, effects } from './itemLessons';
import { unitLabel } from './challenges';

const letter = (i: number) => i === 0 ? 'A' : 'B';
function readBoards(data: ExplorerData, pair: Board[]) {
  const features = [
    { name: 'upgraded 4- and 5-cost units', count: (b: Board) => b.units.filter(([u, s]) =>
      [4, 5].includes(data.units[u].cost) && s >= 2).length },
    { name: 'three-star units', count: (b: Board) => b.units.filter(([, s]) => s >= 3).length },
    { name: 'units holding three items', count: (b: Board) => b.units.filter(([, , items]) => items.length === 3).length },
    { name: 'one-star units', count: (b: Board) => b.units.filter(([, s]) => s === 1).length },
  ];
  const contrast = features.find(f => f.count(pair[0]) !== f.count(pair[1]));
  const loaded = (b: Board) => b.units.filter(([, stars, items]) => stars >= 2 && items.length === 3)
    .map(([u]) => unitLabel(data, u)).join(', ') || 'none';
  const hint = contrast
    ? `Compare ${contrast.name}. A had ${contrast.count(pair[0])} and B had ${contrast.count(pair[1])}.`
    : 'The upgrade and full-item counts were tied.';
  return `${hint} Upgraded units with three items were ${loaded(pair[0])} on A and ${loaded(pair[1])} on B.`;
}

function lineup(data: ExplorerData, board: Board) {
  return board.units.map(([u, star, items]) => {
    const names = items.map(i => data.items[i].name).join(', ');
    return `${unitLabel(data, u)} ${star}★${names ? ` (${names})` : ''}`;
  }).join(' · ');
}

function inspect(data: ExplorerData, b: Board, focus: string) {
  if (focus === 'Team utility') {
    const held = coverage(data, b);
    const groups = effectIds.filter(k => held[k].length).map(k => `${effects[k].label} from ${held[k].join(' and ')}`);
    return groups.join(', ') || 'No tracked utility items';
  }
  return b.units.filter(([, , gear]) => gear.length === 3).map(([u, stars, gear]) =>
    `${unitLabel(data, u)} ${stars}★ (${gear.map(i => data.items[i].name).join(', ')})`).join(' · ');
}

const reads = {
  Upgrades: 'Which expensive upgrades actually have items? A two-star support and a two-star carry can cost the same.',
  'Full builds': 'Check whether the damage dealers have enough time to cast. Who has three defensive items to buy that time?',
  'Team utility': 'Which effect helps the main carry hit their target? This checks seven craftable items and their Radiant versions. Abilities can also cover a gap.',
};

export function BoardDuel({ data, pair, finish, locked, hard }: RoundProps & { data: ExplorerData; pair: Board[]; hard?: boolean }) {
  const [pick, setPick] = useState<number>();
  const [focus, setFocus] = useState<keyof typeof reads>('Upgrades');
  const winner = pair[0].placement < pair[1].placement ? 0 : 1;
  const tier = data.tiers[pair[0].tier];
  function choose(i: number) {
    setPick(i);
    finish({
      correct: i === winner,
      title: `${i === winner ? 'Good read' : 'Board ' + letter(winner) + ' finished higher'} · A took ${ordinal(pair[0].placement)}, B took ${ordinal(pair[1].placement)}`,
      evidence: focus === 'Upgrades' ? readBoards(data, pair) :
        pair.map((b, k) => `${letter(k)} — ${inspect(data, b, focus)}.`).join(' '),
      takeaway: `${reads[focus]} Final placements also depend on earlier fights and HP. We don’t know who won a direct fight.`,
      context: `I picked board ${letter(i)}. Both were level ${pair[0].level} in one ranked lobby. My focus was ${focus.toLowerCase()}.\n` +
        pair.map((b, k) => `${letter(k)} (boardId ${b.id}) ${lineup(data, b)}`).join('\n'),
    });
  }

  return <>
    <Prompt title="Which board finished higher?" after={hard && <div className="duel-focus">
      <span>What’s tipping your pick?</span>
      <div role="group" aria-label="Compare these after the pick" className="pick">
        {(Object.keys(reads) as (keyof typeof reads)[]).map(x => x === 'Team utility' && data.patch !== '19.2' ? null :
          <button key={x} disabled={locked} aria-pressed={x === focus} onClick={() => setFocus(x)}>{x}</button>)}
      </div>
    </div>}>
      Same {tier ? tierName(tier) : 'ranked'} lobby, both level {pair[0].level}. {hard
        ? 'Same team size and number of full builds. They finished within two places of each other.'
        : 'Pick the board you think placed closer to first.'}
    </Prompt>
    <div className="duel-arena">
      {pair.map((b, i) => {
        const traits = [...b.traits].sort((a, b) => b[1] - a[1] || b[2] - a[2]).slice(0, 4);
        const units = [...b.units].sort((a, b) => b[2].length - a[2].length || b[1] - a[1]);
        return <button key={b.id} className={`duel-side ${locked && winner === i ? 'is-winner' : ''}`}
          disabled={locked} onClick={() => choose(i)} aria-label={`Pick board ${letter(i)}. ${lineup(data, b)}`}>
          <span className="duel-head">
            <strong>Board {letter(i)}</strong>
            <span className="duel-traits">{traits.map(([id, count]) =>
              <span key={id}><TraitIcon data={data} trait={id} size={16}/>{count} {data.traits[id].name}</span>)}</span>
            <span className="duel-pick">{locked
              ? <>{winner === i && <Trophy size={15}/>} {ordinal(b.placement)} {pick === i && '· Your pick'}</>
              : <>Pick {letter(i)} <ChevronRight size={16}/></>}</span>
          </span>
          <span className="duel-units">{units.map(([u, star, items], k) =>
            <UnitIcon key={k} data={data} unit={u} star={star} items={items} named size={80}/>)}</span>
        </button>;
      })}
    </div>
    <details className="duel-detail">
      <summary>Inspect items and traits</summary>
      {pair.map((b, i) => <div key={b.id}>
        <strong>Board {letter(i)}</strong>
        <p>{b.traits.map(([t, n]) => `${n} ${data.traits[t].name}`).join(' · ')}</p>
        <p>{lineup(data, b)}</p>
      </div>)}
    </details>
  </>;
}
