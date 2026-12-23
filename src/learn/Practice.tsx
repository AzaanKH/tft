import { CopyButton } from '../CopyButton';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, Flame, RotateCcw } from 'lucide-react';

export type Outcome = { correct: boolean; title: string; evidence: string; takeaway: string; context: string };

export interface RoundProps {
  locked: boolean;
  finish: (outcome: Outcome) => void;
}

/** The question, beside the exercise. `after` holds a choice that belongs to it. */
export function Prompt({ title, children, after }: { title: string; children: ReactNode; after?: ReactNode }) {
  return <header className="practice-prompt">
    <h1>{title}</h1>
    <p>{children}</p>
    {after}
  </header>;
}

function Reveal({ result, next, source, revisit }: { result: Outcome; next: () => void; source: string; revisit: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const prompt = [
    'Help me review this finished Hexline exercise. Ask what I noticed first, then explain one tradeoff and give me a follow-up challenge.',
    source, result.context, result.title, result.evidence, result.takeaway,
    'Separate observations from hypotheses. No live advice or invented shop, positioning, or combat history.',
  ].join('\n');
  return <section ref={ref} tabIndex={-1} aria-label="Round result" className={`practice-result ${result.correct ? 'is-correct' : ''}`}>
    <div className="result-heading">
      <h2>{result.correct ? <Check size={21}/> : <RotateCcw size={18}/>}{result.title}</h2>
      <button className="button button--primary" onClick={next}>Next round <ArrowRight size={16}/></button>
    </div>
    <p>{result.evidence}</p>
    <p className="result-tip">{result.takeaway}</p>
    {revisit && <p className="practice-revisit">Try this one again after two more rounds.</p>}
    <CopyButton label="Copy for coach" text={prompt} />
  </section>;
}

/** Keep a round locked after the first answer, including when switching activities. */
export function Practice<T>({ makeDeck, render, onComplete, name, source }: {
  makeDeck: () => T[];
  render: (question: T, props: RoundProps) => ReactNode;
  onComplete: () => void;
  name: string;
  source: string;
}) {
  const deal = () => makeDeck().map(question => ({ question, retry: false }));
  const [deck, setDeck] = useState(deal);
  const [round, setRound] = useState(0);
  const [score, setScore] = useState({ right: 0, total: 0, streak: 0 });
  const [result, setResult] = useState<Outcome>();
  const top = useRef<HTMLDivElement>(null);
  const current = deck[0];
  const revisit = result?.correct === false && !current.retry && deck.length >= 3;
  function finish(answer: Outcome) {
    if (result) return;
    setResult(answer);
    setScore({ total: score.total + 1, right: score.right + Number(answer.correct), streak: answer.correct ? score.streak + 1 : 0 });
    onComplete();
  }
  function next() {
    const remaining = deck.slice(1);
    if (revisit) remaining.splice(2, 0, { ...current, retry: true });
    setDeck(remaining.length ? remaining : deal());
    setRound(round + 1);
    setResult(undefined);
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: 'start' });
  }
  if (!deck.length) return <div className="practice-empty">
    <h1>{name}</h1>
    <p>This snapshot doesn’t have enough comparable boards for this exercise. Try Roll budget or export more ranked games.</p>
  </div>;
  return <div className="practice-round" ref={top} tabIndex={-1}>
    <div key={round} className="practice-exercise">{render(current.question, { locked: !!result, finish })}</div>
    <div className="practice-score">
      {current.retry && <span>Retry</span>}
      {score.total === 0 ? <span>Round 1</span> : <>
        <span>{score.right} / {score.total} correct</span>
        <span><Flame size={16} /> {score.streak} streak</span>
      </>}
    </div>
    {result && <Reveal result={result} next={next} source={source} revisit={revisit}/>}
  </div>;
}
