import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import { effect, judged, type Augment, type AugmentList, type Gift } from './augments';
import { fighterLabel, itemLabel, letters, type Habits, type Pair } from './matchup';
import { atLimit, chance, fewest, percent, score, type Fighter, type StrengthModel } from './strength';
import { Portrait } from './TrainingBoard';

const most = 3;
/** What is being tried. Kept by the page, so that it is still there after a look elsewhere. */
export interface Trial { side: 0 | 1; picked: string[]; search: string }
const list = new Intl.ListFormat('en', { type: 'conjunction' });

function gives({ what, name, from, count, offers, later }: Gift) {
  const some = (one: string, many: string) => count > 1 ? `${count} ${many}` : one;
  const thing = what === 'item' ? some(itemLabel(name!), itemLabel(name!))
    : what === 'slot' ? some('one more team slot', 'more team slots')
      : what === 'emblem' ? some('a random emblem', 'random emblems')
        : what === 'completed' ? (offers ? `your pick of ${offers} finished items` : `${some('a random finished item', 'random finished items')}${from ? ` built from ${from}` : ''}`)
          : what === 'artifact' ? (offers ? `your pick of ${offers} artifacts` : 'a random artifact')
            : offers ? `your pick of ${offers} Radiant items` : 'a random Radiant item';
  return `${thing}${later ? ' a few rounds later' : ''}`;
}

/** Up to three augments, as the game offers them, and what each one's items or slots would do for a board. */
export function AugmentPanel({ data, usual, model, boards, trial, onTrial, given, onUse, onClose }: {
  data: ExplorerData; usual: Habits; model: StrengthModel; boards: Pair; trial: Trial; onTrial: (trial: Trial) => void;
  /** The augments already put on each board. */
  given?: [string[], string[]]; onUse: (side: 0 | 1, board: Fighter[], augment: string) => void; onClose: () => void;
}) {
  const [all, setAll] = useState<AugmentList | null>();
  const { side, picked, search } = trial;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    let live = true;
    fetch(`./data/augments-${data.patch}.json`).then(r => r.ok ? r.json() as Promise<AugmentList> : null).catch(() => null)
      .then(found => { if (live) setAll(found); });
    return () => { live = false; };
  }, [data.patch]);
  const kinds = useMemo(() => new Map(data.items.map(i => [i.name, i.kind])), [data]);
  const known = usual.known;
  const [clear, unclear] = useMemo(() => {
    const wanted = (all?.augments ?? []).filter(a => a.name.toLowerCase().includes(search.trim().toLowerCase()));
    return [wanted.filter(a => judged(a, known, kinds)), wanted.filter(a => !judged(a, known, kinds))];
  }, [all, search, known, kinds]);
  const ready = boards.every(b => b.length >= fewest);
  const board = boards[side];
  const now = ready ? chance((score(board, model) - score(boards[side ? 0 : 1], model)) * model.scale) : 0;
  const results = useMemo(() => {
    const against = score(boards[side ? 0 : 1], model);
    const as = (value: number) => chance((value - against) * model.scale);
    return picked.flatMap(id => {
      const augment = all?.augments.find(a => a.id === id);
      if (!augment) return [];
      const found = ready && !given?.[side].includes(id) ? effect(augment, board, model, known, kinds) : undefined;
      return [{ augment, found, low: found && as(found.low), mid: found && as(found.mid), high: found && as(found.high) }];
    });
  }, [picked, boards, side, ready, all, model, known, kinds, board, given]);
  const add = (a: Augment) => { onTrial({ side, picked: [...picked, a.id], search: '' }); heading.current?.focus(); };
  const option = (a: Augment) => <button key={a.id} disabled={picked.length >= most || picked.includes(a.id)} onClick={() => add(a)}>
    <Portrait data={data} entry={a} name={a.name}/>{a.name}</button>;

  return <section className="wins-editor wins-augments" aria-label="Try augments" data-side={letters[side]}>
    <div className="wins-editor-head">
      <h1 ref={heading} tabIndex={-1}>Try augments</h1>
      <button className="button button--plain" aria-label="Done" title="Done" onClick={onClose}><X size={18}/></button>
    </div>
    {all === null ? <p>Run <code>npm run kb -- augments</code>, then reload.</p> : <>
      <div className="wins-row"><span>For board</span><div className="pick" role="group" aria-label="Board">{letters.map((letter, i) =>
        <button key={letter} aria-pressed={side === i} onClick={() => onTrial({ ...trial, side: i as 0 | 1 })}>{letter}</button>)}</div></div>
      {!ready && <p>Both boards need {fewest} units first.</p>}
      {results.length > 0 && <ul className="wins-picked">{results.map(({ augment: a, found, low, mid, high }) => {
        const move = found && percent(mid!) - percent(now);
        const where = found?.placed.filter(p => p.index !== undefined).map(p => `${itemLabel(p.item)} on ${fighterLabel(data, (found.board ?? board)[p.index!].unit)}`) ?? [];
        const counted = a.gifts.map(gives);
        return <li key={a.id}>
          <div><Portrait data={data} entry={a} name={a.name}/><h2>{a.name}</h2>
            {found && <strong data-same={!move || undefined}>{move! > 0 ? `+${move}` : move || (atLimit(percent(now)) ? `Still ${percent(now)}%` : 'About 0')}</strong>}
            <button aria-label={`Remove ${a.name}`} onClick={() => { onTrial({ ...trial, picked: picked.filter(id => id !== a.id) }); heading.current?.focus(); }}><X size={15}/></button></div>
          {found && <i className="wins-range" style={{ '--now': `${now * 100}%`, '--low': `${Math.min(low!, now) * 100}%`, '--high': `${high! * 100}%` } as React.CSSProperties} aria-hidden="true"/>}
          <p>{a.text}</p>
          {found ? <p className="wins-counted">Counts {list.format(counted)}. {a.gifts.some(g => g.what !== 'item' && g.what !== 'slot') ? percent(low!) !== percent(high!) ? `Depending on what you get, ${letters[side]} is at ${percent(low!)}% to ${percent(high!)}%.` : `Whatever you get, ${letters[side]} is at about ${percent(mid!)}%.` : where.length ? `Best spot: ${list.format(where)}.` : a.gifts.every(g => g.what === 'slot') ? `${a.gifts.reduce((n, g) => n + g.count, 0) > 1 ? 'Each slot' : 'The slot'} holds an ordinary unit with no items.` : 'No unit is better off with it.'}</p>
            : given?.[side].includes(a.id) ? <p className="wins-counted">This one is on {letters[side]} now.</p>
            : ready && <p className="wins-counted">It can’t judge this one. It only knows items, emblems and team slots.</p>}
          {found?.board && where.length > 0 && <button className="text-button" onClick={() => { onUse(side, found.board!, a.id); heading.current?.focus(); }}>Put it on {letters[side]}</button>}
        </li>;
      })}</ul>}
      {picked.length < most && <>
        <input type="search" value={search} onChange={event => onTrial({ ...trial, search: event.target.value })} placeholder="Find an augment" aria-label="Find an augment"/>
        {!picked.length && !search && <p className="wins-hint">Pick up to three, like the choice in game.</p>}
        <div className="wins-list" role="group" aria-label="Augments" tabIndex={0}>
          {clear.map(option)}
          {search && unclear.length > 0 && <><h3>Can’t be judged here</h3>{unclear.map(option)}</>}
        </div>
      </>}
      <p className="wins-hint">Riot keeps augments out of match history, so nobody can measure which ones win. This only counts the items, emblems and slots you’d get. To compare damage on one carry, use <a href="https://tftsimulator.app" target="_blank" rel="noreferrer">TFT Simulator</a>.</p>
    </>}
  </section>;
}
