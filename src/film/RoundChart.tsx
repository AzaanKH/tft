import { useEffect, useRef } from 'react';
import type { RoundReading } from '../capture/api';
import { healthLost, signed, stageOf } from './timeline';

/** One column per round: gold at its start and end, and the health it cost. */
export function RoundChart({ rounds, current, onSeek }: {
  rounds: RoundReading[];
  current?: RoundReading;
  onSeek: (second: number) => void;
}) {
  const columns = useRef<HTMLDivElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const centre = () => { 
      if (!columns.current) return;
      // Without a round to centre on, the newest is the one of interest.
      columns.current.scrollLeft = selected.current ? selected.current.offsetLeft - columns.current.clientWidth / 2 : columns.current.scrollWidth;
    };
    centre();
    // Opening the panel leaves less room, which can push the round out of view.
    const observer = new ResizeObserver(centre);
    observer.observe(columns.current!);
    return () => observer.disconnect();
  }, [current, rounds.length]);

  const peak = Math.max(1, ...rounds.flatMap(r => [r.goldStart ?? 0, r.goldEnd ?? 0]));
  const worst = Math.max(1, ...rounds.map((r) => healthLost(r) ?? 0));
  return (
    <section className="round-chart" aria-label="Gold and health by round">
      <div className="chart-key">
        <strong>Round</strong>
        <strong>Gold</strong>
        <span>Start</span>
        <span>End</span>
        <strong>HP change</strong>
      </div>
      <div className="chart-columns" ref={columns}>
        {rounds.map((r, i) => {
          const lost = healthLost(r);
          const goldHidden = r.goldStart === undefined && r.goldEnd === undefined;
          const change = lost === undefined ? '?' : lost < 0 ? `+${-lost}` : signed(-lost);
          return (
            <button key={r.stage} ref={r === current ? selected : undefined}
              className="chart-round"
              data-divider={i > 0 && stageOf(rounds[i - 1]) !== stageOf(r) || undefined}
              aria-current={r === current ? 'true' : undefined}
              aria-label={`Round ${r.stage}, gold ${r.goldStart ?? 'unknown'} to ${r.goldEnd ?? 'unknown'}, HP change ${change === '?' ? 'unknown' : change}`}
              onClick={() => onSeek(r.start)}>
              <strong>{r.stage}</strong>
              <span className="gold-pair">
                {goldHidden ? <small>?</small> : [r.goldStart, r.goldEnd].map((value, index) =>
                  value === undefined ? <small key={index}>?</small> :
                    <i key={index} style={{ height: `${100 * value / peak}%` }} />)}
              </span>
              <span>{goldHidden ? '' : r.goldStart ?? '?'}</span>
              <span>{goldHidden ? '' : r.goldEnd ?? '?'}</span>
              <span className="loss-bar">{lost !== undefined && lost > 0 && <i style={{ height: `${100 * lost / worst}%` }} />}</span>
              <b className={lost ? lost > 0 ? 'bad' : 'good' : undefined}>{change}</b>
            </button>
          );
        })}
      </div>
      <small className="chart-note">? = couldn't be read from the video</small>
    </section>
  );
}
