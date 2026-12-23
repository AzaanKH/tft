import { useRef } from 'react';

/** The reasons for a problem, over the page. It closes when the player goes on to something else, so that it never covers what they are using. */
export function Why({ reasons }: { reasons: (string | undefined)[] }) {
  const box = useRef<HTMLDetailsElement>(null);
  const known = [...new Set(reasons.filter(Boolean))];
  if (!known.length) return null;
  const close = () => { box.current!.open = false; };
  return (
    <details ref={box} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !box.current!.open) return;
        close();
        box.current!.querySelector('summary')!.focus();
      }}>
      <summary>Why?</summary>
      {/* Takes focus, so that its text can be selected without closing it. */}
      <div tabIndex={-1}>{known.map((reason) => <p key={reason}>{reason}</p>)}</div>
    </details>
  );
}
