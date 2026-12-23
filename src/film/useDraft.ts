import { useEffect, useLayoutEffect, useReducer } from 'react';
import { openingFor } from './hidden';

/** A message not sent yet, and the last round it could be about. */
interface Draft { id: number; text: string; upTo: number }

/** The messages the player has begun about one recording. */
interface Box {
  draft: Draft;
  /** What Hexline wrote, which gives way as long as the player has not touched it. `about` is missing for another page's words. */
  suggested: { text: string; about?: number };
  /** What the player began, each waiting for its own rounds to be shown again. */
  aside: Draft[];
  /** The last page that asked for its words to be put in the box, so that it happens once. */
  start?: object;
  /** The page that shows this box, if one does. */
  onChange?: () => void;
}

/** They outlive the page: a message begun here is still there after a look at another one, and one that is being sent goes away once it has arrived. */
export const boxes = new Map<string, Box>();
let ids = 0;
const blank = (upTo = 0): Draft => ({ id: ++ids, text: '', upTo });

function boxFor(recording: string): Box {
  const box = boxes.get(recording) ?? { draft: blank(), suggested: { text: '' }, aside: [] };
  boxes.set(recording, box);
  return box;
}
const untouched = ({ draft, suggested }: Box) => draft.text === suggested.text;

/**
 * The message to the AI. Hexline's own opening about a round follows what the
 * player wrote about it. Nothing about a round shows while that round is
 * hidden: an opening gives way to one about the current round, and the player's
 * own words are put aside until the round is shown again.
 */
export function useDraft(recording: string, start: { draft?: string } | undefined, { rounds, index, front, notes }: {
  rounds: { stage: string }[];
  /** The selected round. */
  index: number;
  /** The first round whose outcome is hidden. Past the last round when nothing is. */
  front: number;
  notes: Record<string, string>;
}) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const box = boxFor(recording);
  const opening = (i: number) => openingFor(rounds[i].stage, notes[rounds[i].stage]);
  const change = (next: Partial<Box>) => { Object.assign(box, next); box.onChange?.(); };

  const suggest = (i: number, aside = box.aside) => {
    const text = opening(i);
    change({ suggested: { text, about: i }, draft: { ...blank(i), text }, aside });
  };
  // Another page's words come before what is in the box, which waits its turn.
  if (start?.draft !== undefined && box.start !== start) {
    if (box.draft.text && !untouched(box)) box.aside = [...box.aside, box.draft];
    box.draft = { ...blank(index), text: start.draft };
    box.suggested = { text: start.draft, about: start.draft === openingFor(rounds[index].stage) ? index : undefined };
    box.start = start;
  }
  useEffect(() => {
    box.onChange = redraw;
    return () => { box.onChange = undefined; };
  }, [box]);
  // Before the page is drawn, so that a hidden round is not there even for a moment.
  useLayoutEffect(() => {
    box.onChange = redraw;
    const { draft, aside, suggested: { about } } = box;
    if (draft.text && draft.upTo > front) suggest(index, untouched(box) ? aside : [...aside, draft]);
    else if (untouched(box) || !draft.text) {
      // The one about the latest round comes first.
      const back = aside.filter((a) => a.upTo <= front).sort((a, b) => b.upTo - a.upTo)[0];
      if (back) change({ draft: back, aside: aside.filter((a) => a !== back) });
      else if (draft.text && about !== undefined && draft.text !== opening(about)) suggest(about);
    }
  });

  return {
    draft: box.draft.text,
    /** What the player's own other messages wait for, if there are any. */
    aside: !box.aside.length ? undefined : box.aside.some((a) => a.upTo <= front) ? 'room' as const : 'rounds' as const,
    opening: opening(index),
    /** The player's own words can be about anything that was visible when they wrote them. */
    write: (text: string) => change({ draft: { ...(box.draft.text ? box.draft : blank()), text, upTo: front } }),
    /**
     * Called when a message goes out; what it returns takes that message away once it has arrived. By then the player may
     * be writing another, or have put this one aside. One that only has the same words is not the same message.
     */
    sending: (text: string) => {
      const { id, text: words } = box.draft;
      if (words.trim() !== text.trim()) return () => {};
      const sent = (d: Draft) => d.id === id && d.text === words;
      return () => change({ draft: sent(box.draft) ? blank() : box.draft, aside: box.aside.filter((d) => !sent(d)) });
    },
    /** Starts a message about the selected round, unless the player has begun one of their own. */
    discuss: () => { if (!box.draft.text || untouched(box)) suggest(index); },
  };
}
