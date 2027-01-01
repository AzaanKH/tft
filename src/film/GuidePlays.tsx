import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import type { Step } from './guide';
import { Claim } from '../report/told';
import { Brief } from './GuideVisuals';

type Merits = { gain: string; risk: string; when: string };

/** Every way to play the pause, with what each one gains and costs. The coach's pick is open first. */
export function Plays({ step }: { step: Step }) {
  const { call, answer, assessment, lens } = step;
  const best = assessment?.best;
  const [open, set] = useState<number | 'other'>();
  if (!call) return null;
  const shown = open ?? best;
  const other = assessment?.other;
  // The pick first, then what the player chose. Everything else keeps the order of the question.
  const rank = (i: number) => (i === best ? 0 : i === answer?.choice ? 1 : 2);
  const order = call.options.map((_, i) => i).sort((a, b) => rank(a) - rank(b));
  const row = (id: number | 'other', label: string, merits: Merits | undefined, tags: string[], extra?: ReactNode) => (
    <li key={id} data-best={id === best || undefined}>
      <button type="button" aria-expanded={merits ? shown === id : undefined} disabled={!merits} onClick={() => set(shown === id ? -1 : id)}>
        <span>{label}</span>
        {tags.map((tag) => <small key={tag}>{tag}</small>)}
        {merits && <ChevronDown size={16} aria-hidden="true" />}
      </button>
      {merits && shown === id && <div>
        {extra}
        <dl>
          <div><dt>Gains</dt><dd>{merits.gain}</dd></div>
          <div><dt>Costs</dt><dd>{merits.risk}</dd></div>
          <div><dt>When</dt><dd>{merits.when}</dd></div>
        </dl>
      </div>}
    </li>
  );
  return <section className="guide-plays" aria-label="Ways to play it">
    <b>Ways to play it</b>
    <ul>
      {order.map((i) => row(i, call.options[i].label, assessment?.plays?.find((p) => p.choice === i), [
        ...(i === best ? ['Coach’s pick'] : []), ...(i === answer?.choice ? ['Your call'] : []), ...(lens?.matched === i ? ['In the game'] : []),
      ], i === best && <Brief text={assessment!.judgment} />))}
      {other && row('other', other.play, other, ['Not on your list'])}
    </ul>
    {!assessment ? <p role="status">The coach is still comparing these plays…</p>
      : <p><strong>What would change the pick: </strong>{assessment.tradeoff}</p>}
  </section>;
}

/** What the recording shows, and what was wrong with it. */
export function Recorded({ step, id, stage }: { step: Step; id: string; stage: string }) {
  const { lens } = step;
  return <section className="guide-recorded" aria-label="In the game">
    <b>In the game</b>
    {!lens ? <p role="status">The coach is still checking the recording…</p> : <>
      <p>{lens.observed}</p>
      {lens.wrong ? <Claim recording={id} stage={stage} text={lens.wrong}><p data-wrong><strong>What went wrong: </strong>{lens.wrong}</p></Claim>
        : lens.wrong === null && <p>The coach found nothing wrong with this play.</p>}
      <p><strong>Try instead: </strong>{lens.alternative}</p>
    </>}
  </section>;
}
