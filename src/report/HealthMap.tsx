import type { CSSProperties } from 'react';
import { MessageSquare, Play } from 'lucide-react';
import type { Timeline } from '../capture/api';
import { Landscape, useLit } from '../film/Landscape';
import { RoundFacts } from '../film/RoundFacts';
import { RoundSelect } from '../film/RoundSelect';
import { Standings } from '../film/Standings';
import { healthLost, signed } from '../film/timeline';
import { lastHealth, useWarmth } from '../film/useWarmth';

/** The whole game as its health landscape. Picking a round shows what it was like and warms the page to it. */
export function HealthMap({ timeline, marked, finish, selected, onSelect, onOpen }: {
  timeline: Timeline;
  /** The rounds whose loss is written on the landscape. */
  marked: number[];
  finish?: string;
  selected?: number;
  onSelect: (index?: number) => void;
  onOpen: (second: number, draft?: string) => void;
}) {
  const { rounds, lobby = [] } = timeline;
  const lines = useLit();
  useWarmth(selected === undefined ? undefined : lastHealth(rounds, selected));
  const [from, to] = [rounds[0].start, rounds.at(-1)!.end];
  const share = (second: number) => `${(100 * (second - from)) / (to - from)}%`;
  const round = selected === undefined ? undefined : rounds[selected];
  const toggle = (i: number) => onSelect(i === selected ? undefined : i);

  return (
    <section className="map" aria-labelledby="map-title">
      <header>
        <h2 id="map-title">Your health, round by round</h2>
        <p>{lobby.length > 0 && 'The thin lines are the other players. '}Pick a round for details.</p>
        <RoundSelect rounds={rounds} value={round?.stage} none="No round picked" onChange={onSelect} />
      </header>
      <div className="map-land">
        <div>
          <Landscape timeline={timeline} from={from} to={to} selected={selected} lit={lines.lit} onSelect={toggle}>
            {/* The names and losses can lie outside their round's strip, so pressing them has to pick the round they belong to. The list above does the same from the keyboard. */}
            <div className="map-rounds">
              {rounds.map((r, i) => {
                const lost = healthLost(r);
                return <button type="button" key={r.stage} tabIndex={-1} aria-pressed={i === selected} title={r.stage} style={{ left: share(r.start), width: share(from + r.end - r.start) }}
                  aria-label={`Round ${r.stage}, ${r.hpEnd === undefined ? 'health unknown' : `${signed(r.hpEnd)} health left`}${lost ? `, ${signed(-lost)}` : ''}`}
                  onClick={() => toggle(i)}>
                  {marked.includes(i) && <b data-low={(r.hpEnd ?? 0) < 25 || undefined} data-before-next={marked.includes(i + 1) || undefined} data-last={i === rounds.length - 1 || undefined}
                    style={{ '--fall': 1 - Math.max(0, r.hpEnd ?? 0) / 100 } as CSSProperties}>{signed(-lost!)}</b>}
                </button>;
              })}
            </div>
          </Landscape>
        </div>
      </div>
      {round && <div className="map-round">
        <RoundFacts round={round} finish={finish}>
          <div className="map-actions">
            <button type="button" className="button button--primary" aria-label={`Watch round ${round.stage}`} onClick={() => onOpen(round.start)}><Play size={14} fill="currentColor" /> Watch round {round.stage}</button>
            <button type="button" className="button" onClick={() => onOpen(round.start, `Let's go over round ${round.stage}. `)}><MessageSquare size={15} /> Review it with AI</button>
          </div>
        </RoundFacts>
        {lobby.length > 0 && <Standings timeline={timeline} round={round} lines={lines} />}
      </div>}
    </section>
  );
}
