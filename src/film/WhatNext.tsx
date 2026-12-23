import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { RoundReading } from '../capture/api';
import { knockedOut, lossText } from './timeline';
import './next.css';

/**
 * Takes the place of the part of the game that is hidden. Asks about the round
 * it stops at, and afterwards keeps the answer beside what happened.
 */
export function WhatNext({ round, asked, last, note = '', missing, onNote, onReveal, onNext, onHide, going, onGo, onStay }: {
  round: RoundReading;
  /** How this round went is still hidden. */
  asked: boolean;
  /** Known only once the whole game has been shown. */
  last: boolean;
  note?: string;
  /** The saved note, if there is one, is not here. */
  missing?: 'reading' | 'failed';
  onNote: (text: string) => void;
  onReveal: () => void;
  onNext: () => void;
  onHide: () => void;
  /** A later round the player picked and has not confirmed. */
  going?: string;
  onGo: () => void;
  onStay: () => void;
}) {
  const { stage } = round;
  const box = useRef<HTMLElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const before = useRef({ going, last });
  useEffect(() => {
    const was = before.current;
    before.current = { going, last };
    if (was.going !== going) main.current?.focus();
    // The button that was pressed is gone.
    else if (last && !was.last) box.current?.focus();
  }, [going, last]);
  /** Holding Enter presses a button again and again, which would run through the rounds. */
  const noRepeat = (e: KeyboardEvent) => { if (e.repeat && e.key === 'Enter' && e.target instanceof HTMLButtonElement) e.preventDefault(); };
  /** Reveal and Next round are the same button, so the second click of a double click must not count. */
  const once = (act: () => void) => (e: { detail: number }) => { if (e.detail < 2) act(); };

  if (going) return (
    <section className="next" aria-label={`Go to ${going}`} onKeyDown={(e) => { noRepeat(e); if (e.key === 'Escape') onStay(); }}>
      <h2>Skip ahead to {going}?</h2>
      <p>This shows how every round before it went. If the game ended sooner, you land on its last round.</p>
      <div className="next-actions">
        <button type="button" className="button button--primary" ref={main} onClick={onGo}>Go to {going}</button>
        <button type="button" className="button button--plain" onClick={onStay}>Stay at {stage}</button>
      </div>
    </section>
  );
  return (
    <section className="next" aria-label="What happens next" ref={box} tabIndex={-1} onKeyDown={noRepeat}>
      <div className="next-text" aria-live="polite">
        <h2>{asked ? `What would you do in ${stage}?` : knockedOut(round) ? `You went out in ${stage}` : `${stage}: ${lossText(round) ?? 'health not readable'}`}</h2>
        {!asked && (note.trim() ? <p>You wrote: <q>{note.trim()}</q></p> : !missing && <p>You wrote nothing down for this round.</p>)}
      </div>
      {/* Without a box when the notes could not be opened, which the page says: an old one must not be written over before it has been read. */}
      {asked && missing !== 'failed' && <textarea id="next-note" aria-label={`What you would do in ${stage}`} placeholder={missing ? 'Opening your notes…' : 'Roll, level, save, pick an augment… and why'} maxLength={2000} readOnly={Boolean(missing)}
        value={note} onChange={(e) => onNote(e.target.value)} />}
      <div className="next-actions">
        {!last && <button type="button" className="button button--primary" ref={main} onClick={once(asked ? onReveal : onNext)}>{asked ? `Reveal ${stage}` : 'Next round'}</button>}
        {!asked && <button type="button" className="button button--plain" onClick={onHide}>Hide {stage} again</button>}
      </div>
    </section>
  );
}
