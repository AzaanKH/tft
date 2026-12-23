import { stageOf } from './timeline';

/** Any round by name, however short it was. With `none`, no round is a choice too. */
export function RoundSelect({ rounds, value, none, onChange }: { rounds: { stage: string }[]; value?: string; none?: string; onChange: (index?: number) => void }) {
  return (
    <select aria-label="Round" value={value ?? ''} onChange={(e) => onChange(e.target.value ? rounds.findIndex((r) => r.stage === e.target.value) : undefined)}>
      {none && <option value="">{none}</option>}
      {[...new Set(rounds.map(stageOf))].map((stage) => (
        <optgroup key={stage} label={`Stage ${stage}`}>
          {rounds.filter((r) => stageOf(r) === stage).map((r) => <option key={r.stage}>{r.stage}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
