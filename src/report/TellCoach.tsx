import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { AUGMENT_ROUNDS, augmentName, augmentsOf, type GameFacts, type ReadAugments } from '../capture/api';
import { request } from '../film/useChat';
import { useAugments } from '../learn/useAugments';
import { TOLD, useCorrections } from './told';

/** What the video reading cannot know, and what it can get wrong. Everything here goes along with every question to the coach. */
export function TellCoach({ recording, read, patch }: { recording: string; /** Missing until the video was looked at for them. */ read?: ReadAugments; patch?: string }) {
  const [facts, setFacts] = useState<GameFacts>();
  const [status, setStatus] = useState<'changed' | 'saving' | 'saved'>();
  const [error, fail] = useState('');
  const augments = useAugments(patch ?? '');
  const { corrections, remove } = useCorrections();
  useEffect(() => {
    let live = true;
    request<GameFacts>(`recordings/${recording}/facts`).then((f) => { if (live) setFacts(f ?? {}); }, (e) => { if (live) fail(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [recording]);
  const change = (next: GameFacts) => { setFacts(next); setStatus('changed'); };
  const save = async () => {
    setStatus('saving');
    fail('');
    try { await request(`recordings/${recording}/facts`, 'POST', facts); setStatus('saved'); window.dispatchEvent(new Event(TOLD)); }
    catch (e) { fail(e instanceof Error ? e.message : String(e)); setStatus('changed'); }
  };
  // Beyond one for each choice: some augments and bonuses give another.
  const more = augmentsOf(undefined, read && { ...read, seen: read.seen.filter((s, i, all) => !AUGMENT_ROUNDS.includes(s.round) || all.findIndex((o) => o.round === s.round) !== i) });
  const mine = corrections.filter((c) => c.always || c.recording === recording);
  return <section className="tell" aria-labelledby="tell-title">
    <h2 id="tell-title">What the coach should know</h2>
    <p>{read ? 'Your augments were read from the video. Type over one that is wrong or has an “or”. Hexline can’t read your plan.' : 'Hexline reads your augments from the video while no game is running. It can’t read your plan.'} All of this goes along with every question about this game, and the coach takes it as true.</p>
    {facts && <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {AUGMENT_ROUNDS.map((round, i) => <label key={round}>Augment at {round}
        <input list="tell-augments" value={facts.augments?.[i] ?? ''} placeholder={augmentName(read?.seen.find((s) => s.round === round)?.names ?? []) || (read ? 'Could not be read' : undefined)} maxLength={80} spellCheck={false}
          onChange={(e) => change({ ...facts, augments: AUGMENT_ROUNDS.map((_, k) => (k === i ? e.target.value : facts.augments?.[k] ?? '')) })} /></label>)}
      <datalist id="tell-augments">{augments?.augments?.map((a) => <option key={a.id} value={a.name} />)}</datalist>
      {more.length > 0 && <p className="tell-more">You also had {more.map((a) => `${a.name} (${a.round})`).join(', ')}.</p>}
      <label className="tell-plan">Your plan <small>what you were playing for, and when you meant to roll or level</small>
        <textarea rows={2} maxLength={300} value={facts.plan ?? ''} onChange={(e) => change({ ...facts, plan: e.target.value })} /></label>
      <div><button className="button" disabled={status !== 'changed'}>{status === 'saved' ? <><Check size={15} /> Saved</> : 'Save for the coach'}</button></div>
    </form>}
    {error && <p role="alert">{error}</p>}
    {mine.length > 0 && <>
      <h3>What you corrected</h3>
      <ul>{mine.map((c) => <li key={c.id}>
        <span>{c.text}{c.claim && <small>{c.pattern ? 'Hidden' : 'The coach had said'}: {c.claim}</small>}{!c.always && <small>Only for this game</small>}</span>
        <button type="button" className="text-button" onClick={() => void remove(c.id).catch((e: unknown) => fail(String(e)))}>Remove</button>
      </li>)}</ul>
    </>}
  </section>;
}
