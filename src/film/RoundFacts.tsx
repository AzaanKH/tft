import type { ReactNode } from 'react';
import type { RoundReading } from '../capture/api';
import { healthLost, knockedOut, lossText } from './timeline';

/** One round in a big number and a few words. `children` go last. */
export function RoundFacts({ round, asked, finish, children }: { round: RoundReading; /** Only its start is known yet. */ asked?: boolean; finish?: string; children?: ReactNode }) {
  const { stage } = round;
  const hp = asked ? round.hpStart : round.hpEnd;
  const lost = healthLost(round);
  const out = knockedOut(round);
  const health = out ? 'Out' : hp === undefined ? '?' : String(hp);
  const change = (from: number | undefined, to: number | undefined) => (
    from === undefined && to === undefined ? <span>Not readable</span>
      : from === to ? to
      : <>{from ?? '?'} <i aria-label="to">→</i> {to ?? '?'}</>
  );
  return (
    <section className="facts" aria-label={asked ? `Start of round ${stage}` : `Round ${stage}, start to end`}>
      <p className="facts-health">
        <strong data-long={health.length > 2 || undefined}>{health}</strong>
        <span>{out ? `After ${stage}` : hp === undefined ? `Health not readable in ${stage}` : asked ? `Health going into ${stage}` : `Health after ${stage}`}</span>
      </p>
      {out && finish && <p className="facts-finish">You finished {finish}</p>}
      {lost !== undefined && <p className="facts-lost" data-lost={lost > 0 || undefined}>{lossText(round)}</p>}
      <dl>
        <div><dt>Gold</dt><dd>{change(round.goldStart, asked ? round.goldStart : round.goldEnd)}</dd></div>
        <div><dt>Level</dt><dd>{change(round.levelStart, asked ? round.levelStart : round.levelEnd)}</dd></div>
      </dl>
      {children}
    </section>
  );
}
