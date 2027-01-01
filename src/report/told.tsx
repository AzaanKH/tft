import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Flag } from 'lucide-react';
import type { Correction } from '../capture/api';
import { request } from '../film/useChat';
import './told.css';

/** What the player told the coach, shared by every page that shows one of its claims. */
let all: Correction[] = [];
let asked = false;
const listeners = new Set<() => void>();
const set = (next: Correction[]) => { all = Array.isArray(next) ? next : []; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** Coaching made before a correction can be made again, which a guided review that is open wants to know. */
export const TOLD = 'hexline:told';

export function useCorrections() {
  const corrections = useSyncExternalStore(subscribe, () => all);
  useEffect(() => {
    if (asked) return;
    asked = true;
    request<Correction[]>('corrections').then(set, () => { asked = false; });
  }, []);
  return {
    corrections,
    async add(correction: Omit<Correction, 'id'>) { set(await request<Correction[]>('corrections', 'POST', correction)); window.dispatchEvent(new Event(TOLD)); },
    async remove(id: string) { set(await request<Correction[]>(`corrections/${id}`, 'DELETE')); },
  };
}

/** One statement of the coach. The player can say that it is wrong, and then it goes, here and in later reviews. */
export function Claim({ recording, stage, text, children }: { recording: string; stage?: string; text: string; children: ReactNode }) {
  const { corrections, add, remove } = useCorrections();
  const [open, setOpen] = useState(false);
  const said = corrections.find((c) => c.claim === text && (c.always || c.recording === recording));
  if (said) return <p className="told-gone">You said this was wrong: “{said.text}” <button type="button" className="text-button" onClick={() => void remove(said.id).catch(() => {})}>Undo</button></p>;
  return <div className="told-claim">
    {children}
    {open ? <WrongForm onCancel={() => setOpen(false)} onSend={(truth, always) => add({ recording, stage, claim: text, text: truth, always })} />
      : <button type="button" className="told-flag" onClick={() => setOpen(true)}><Flag size={13} /> That’s wrong</button>}
  </div>;
}

export function WrongForm({ onCancel, onSend, always: everywhere, question = 'What is true instead?' }: { question?: string; /** There is no choice: it is about every game. */ always?: true; onCancel: () => void; onSend: (truth: string, always: boolean) => Promise<void> }) {
  const [text, write] = useState('');
  const [always, setAlways] = useState(true);
  const [error, fail] = useState('');
  const [sending, wait] = useState(false);
  const send = async () => {
    wait(true);
    fail('');
    try { await onSend(text.trim(), always); } catch (e) { fail(e instanceof Error ? e.message : String(e)); wait(false); }
  };
  return <form className="told-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
    <label>{question}
      <textarea autoFocus rows={2} maxLength={300} value={text} onChange={(e) => write(e.target.value)} placeholder={everywhere ? undefined : 'I roll first and put items on once the fight starts.'} /></label>
    {!everywhere && <fieldset>
      <legend>Don’t make this mistake again</legend>
      <label><input type="radio" name="told-scope" checked={always} onChange={() => setAlways(true)} /> in any game</label>
      <label><input type="radio" name="told-scope" checked={!always} onChange={() => setAlways(false)} /> in this game only</label>
    </fieldset>}
    {error && <p role="alert">{error}</p>}
    <div><button className="button button--primary" disabled={sending || !text.trim()}>Tell the coach</button>
      <button type="button" className="button button--plain" onClick={onCancel}>Cancel</button></div>
  </form>;
}
