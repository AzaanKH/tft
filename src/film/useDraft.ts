import { useLayoutEffect, useRef, useState } from 'react';
import { openingFor } from './hidden';

/** A message not sent yet, and the last round it could be about. */
interface Draft { text: string; upTo: number }

/**
 * The message to the AI. Hexline's own opening about a round follows what the
 * player wrote about it. Nothing about a round shows while that round is
 * hidden: an opening gives way to one about the current round, and the player's
 * own words are put aside until the round is shown again.
 */
export function useDraft(start: string | undefined, { rounds, index, front, notes }: {
  rounds: { stage: string }[];
  /** The selected round. */
  index: number;
  /** The first round whose outcome is hidden. Past the last round when nothing is. */
  front: number;
  notes: Record<string, string>;
}) {
  const opening = (i: number) => openingFor(rounds[i].stage, notes[rounds[i].stage]);
  const [draft, setDraft] = useState<Draft>({ text: start ?? '', upTo: index });
  /** What Hexline wrote, which gives way as long as the player has not touched it. `about` is missing for another page's words. */
  const suggested = useRef<{ text: string; about?: number }>({ text: draft.text, about: draft.text === openingFor(rounds[index].stage) ? index : undefined });
  /** What the player began, each waiting for its own rounds to be shown again. */
  const [aside, setAside] = useState<Draft[]>([]);
  const untouched = draft.text === suggested.current.text;

  const suggest = (i: number) => {
    const text = opening(i);
    suggested.current = { text, about: i };
    setDraft({ text, upTo: i });
  };
  // Before the page is drawn, so that a hidden round is not there even for a moment.
  useLayoutEffect(() => {
    const { about } = suggested.current;
    if (draft.text && draft.upTo > front) {
      if (!untouched) setAside([...aside, draft]);
      suggest(index);
    } else if (untouched || !draft.text) {
      // The one about the latest round comes first.
      const back = aside.filter((a) => a.upTo <= front).sort((a, b) => b.upTo - a.upTo)[0];
      if (back) {
        setDraft(back);
        setAside(aside.filter((a) => a !== back));
      } else if (draft.text && about !== undefined && draft.text !== opening(about)) suggest(about);
    }
  });

  return {
    draft: draft.text,
    /** What the player's own other messages wait for, if there are any. */
    aside: !aside.length ? undefined : aside.some((a) => a.upTo <= front) ? 'room' as const : 'rounds' as const,
    opening: opening(index),
    /** The player's own words can be about anything that was visible when they wrote them. */
    write: (text: string) => setDraft({ text, upTo: front }),
    /** Takes a message away once it has been sent. By then the player may be writing another, or have hidden the round it is about. */
    sent: (text: string) => {
      const same = (d: Draft) => d.text.trim() === text.trim();
      setDraft((d) => (same(d) ? { text: '', upTo: front } : d));
      setAside((all) => all.filter((d) => !same(d)));
    },
    /** Starts a message about the selected round, unless the player has begun one of their own. */
    discuss: () => { if (!draft.text || untouched) suggest(index); },
  };
}
