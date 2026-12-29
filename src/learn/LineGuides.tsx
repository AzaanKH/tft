import { useMemo, useState, type CSSProperties } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ExplorerData } from '../explorer/data';
import type { Board } from '../explorer/engine';
import { costClass } from '../explorer/parts';
import { guides, guideStats, type Guide, type GuideStats } from './guides';
import type { Line } from './journey';
import { Portrait } from './TrainingBoard';
import './guides.css';

function Champion({ data, name, items = [] }: { data?: ExplorerData; name: string; items?: string[] }) {
  const unit = data?.units.find(u => u.name === name);
  return <li className="guide-unit" aria-label={[name, ...items].join(', ')}>
    <span className={`guide-art ${costClass(unit?.cost ?? 0)}`} title={name}><Portrait data={data} entry={unit} name={name}/></span>
    {!!items.length && <span className="guide-items">{items.map(item => <span key={item} title={item}>
      <Portrait data={data} entry={data?.items.find(i => i.name === item)} name={item}/>
    </span>)}</span>}
    <b>{name}</b>
  </li>;
}

const round = (stage: string) => { const [major, minor] = stage.split('-').map(Number); return major * 7 + minor; };

/** Your level over the game as rising ground. The lit part is where the line spends its gold on shops. */
function Climb({ guide }: { guide: Guide }) {
  const { levels, roll } = guide;
  const first = round(levels[0][1]);
  const span = round(levels.at(-1)![1]) - first;
  // Two levels can be one round apart, so half of each distance is even spacing and half is time.
  const at = levels.map(([, stage], i) => ((round(stage) - first) / span + i / (levels.length - 1)) * 460);
  const height = (level: number) => 96 - (level - 3) * 14;
  const top = levels.map(([level], i) => `${i ? `H${at[i] - 9}L${at[i] + 9} ${height(level)}` : `M${at[i]} ${height(level)}`}`).join('');
  const now = levels.findIndex(([level]) => level === roll.level);
  const end = at[now + 1] - 9;
  return <div className="guide-climb" role="group" aria-label="When to level">
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
      <linearGradient id="guide-ground" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="130">
        <stop stopColor="var(--one)" stopOpacity=".34"/><stop offset="1" stopColor="var(--one)" stopOpacity="0"/>
      </linearGradient>
      <linearGradient id="guide-roll" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="112">
        <stop stopColor="var(--two)" stopOpacity=".75"/><stop offset="1" stopColor="var(--two)" stopOpacity="0"/>
      </linearGradient>
      <path className="guide-climb__ground" d={`${top}H1100V400H-100V${height(levels[0][0])}Z`}/>
      <path className="guide-climb__roll" d={`M${at[now] + 9} ${height(roll.level)}H${end}V400H${at[now] + 9}Z`}/>
      <path d={`${top}H1100M-100 ${height(levels[0][0])}H0`}/>
      <path className="guide-climb__lit" d={`M${at[now] + 9} ${height(roll.level)}H${end}`}/>
    </svg>
    <ol>{levels.map(([level, stage], i) => <li key={level} aria-label={`Level ${level} on ${stage}`} data-roll={i === now}
      style={{ left: `${at[i] / 10}%`, '--at': at[i] / 1000, '--fall': height(level) / 100 } as CSSProperties}>
      <i>{level}</i><span>{stage}</span>
    </li>)}</ol>
    <p style={{ left: `${(at[now] + end) / 20}%`, '--at': (at[now] + end) / 2000, '--fall': height(roll.level) / 100 } as CSSProperties}>{roll.text}</p>
  </div>;
}

function Finishes({ stats, names, note }: { stats: GuideStats; names: string; note?: string }) {
  return <section className="guide-finishes">
    <h2>How it finished in ranked</h2>
    <p>{stats.n.toLocaleString()} final boards with {names}. They finished {stats.avg.toFixed(1)} on average.</p>
    <div className="guide-scale" aria-hidden="true"><span>8th</span><span>1st</span></div>
    {stats.rows.map(row => <div className="guide-row" key={row.name}>
      <b>{row.name}</b>
      <ul>{row.marks.map((mark, i) => <li key={mark.label} data-below={i % 2 === 1} title={`${mark.n.toLocaleString()} boards`}
        aria-label={`${mark.label}, ${mark.avg.toFixed(1)} on average over ${mark.n.toLocaleString()} boards`}
        style={{ left: `${(8 - mark.avg) / 7 * 100}%` }}><i/><span>{mark.label} <b>{mark.avg.toFixed(1)}</b></span></li>)}</ul>
    </div>)}
    <small>Players who were already ahead live longer, level higher and upgrade more. These gaps show what strong games looked like, not what a level or a 3★ is worth.{note && ` ${note}`}</small>
  </section>;
}

export function LineGuides({ data, boards, id, select, practice, plan }: {
  data?: ExplorerData; boards: Board[]; id: string; select: (id: string) => void; practice: (line: Line) => void; plan: (line: Line) => void;
}) {
  const guide = guides.find(g => g.id === id) ?? guides[0];
  const stats = useMemo(() => data && guideStats(data, boards, guide), [data, boards, guide]);
  const [shown, setShown] = useState(false);
  const names = guide.core.slice(0, 2).map(([name]) => name).join(' and ');
  return <article className="guide">
    <nav className="guide-lines" aria-label="Choose a line guide">
      {guides.map(g => {
        const unit = data?.units.find(u => u.name === g.core[0][0]);
        return <button key={g.id} aria-pressed={g === guide} onClick={() => select(g.id)}>
          <span className={`guide-art ${costClass(unit?.cost ?? 0)}`}><Portrait data={data} entry={unit} name={g.core[0][0]}/></span>
          {g.core[0][0]}
        </button>;
      })}
    </nav>
    <header className="guide-head">
      <div>
        <h1>{guide.title}</h1>
        <p>{guide.pace}</p>
        <button className="button button--primary" onClick={() => practice(guide.practice)}>Practice this line <ArrowRight size={16}/></button>
        <button className="button guide-plan" onClick={() => plan(guide.practice)}>Items and augments</button>
      </div>
      <div className="guide-team">
        <ul className="guide-core" aria-label="Core units and their items">{guide.core.map(([name, items]) => <Champion key={name} data={data} name={name} items={items}/>)}</ul>
        <ul aria-label="Units around them">{guide.others.map(name => <Champion key={name} data={data} name={name}/>)}</ul>
      </div>
    </header>
    <Climb key={guide.id} guide={guide}/>
    <ol className="guide-steps">{guide.steps.map(([stage, text]) => <li key={stage}><h2>{stage}</h2><p>{text}</p></li>)}</ol>
    <div className="guide-more">
      <section>
        <h2>Play it when</h2>
        <ul>{guide.when.map(text => <li key={text}>{text}</li>)}</ul>
      </section>
      {stats && <Finishes stats={stats} names={names} note={guide.note}/>}
    </div>
    <p className="guide-source">
      Patch 19.2, from guides read on December 22, 2026.{data && data.patch !== '19.2' && ` Your ranked games are from patch ${data.patch}, so check that this line still holds up.`}
      {' '}<a href={guide.source} target="_blank" rel="noreferrer">See the full guide</a>
      {' '}<button className="text-button" aria-expanded={shown} onClick={() => setShown(!shown)}>Where does this come from?</button>
    </p>
    {shown && <p className="guide-source">The timing, unlocks and tips come from TFT Academy and Mobalytics. Items follow those guides and the most common builds in the ranked games. The averages are counted from the ranked games loaded in Hexline, using boards with {names}{guide.roll.level === 8 && ` where ${guide.core[0][0]} holds at least two items`}.</p>}
  </article>;
}
