import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';

export interface Hit<T> { label: string; kind?: string; node: ReactNode; value: T }

/** Type, choose with the arrow keys or the mouse, and it is added. Slash goes to it from anywhere on the page. */
export function SearchBox<T>({ label, find, onPick }: { label: string; /** What matches some lower case text. */ find: (needle: string) => Hit<T>[]; onPick: (value: T) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const list = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const jump = (e: KeyboardEvent) => {
      const box = input.current;
      if (e.key !== '/' || !box || box.closest('[hidden]') || (e.target as HTMLElement).closest?.('input, textarea, select')) return;
      e.preventDefault();
      box.focus();
    };
    window.addEventListener('keydown', jump);
    return () => window.removeEventListener('keydown', jump);
  }, []);
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    // Names that start with the text come first, so "ash" finds Ashe before anything else.
    return needle ? find(needle).sort((a, b) => Number(b.label.toLowerCase().startsWith(needle)) - Number(a.label.toLowerCase().startsWith(needle))).slice(0, 14) : [];
  }, [q, find]);

  const choose = (value: T) => { onPick(value); setQ(''); setOpen(false); };
  const shown = open && results.length > 0;
  return (
    <div className="search">
      <Search size={15} aria-hidden />
      <input
        ref={input}
        value={q}
        placeholder={label}
        aria-label={label}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? list : undefined}
        aria-activedescendant={shown ? `${list}-${at}` : undefined}
        onChange={(e) => { setQ(e.target.value); setAt(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (e.key === 'Enter' && shown) choose(results[at].value);
          if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !results.length) return;
          e.preventDefault();
          if (shown) setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
          else setOpen(true);
        }}
      />
      {!q && <kbd aria-hidden="true">/</kbd>}
      {shown && (
        <ul className="search__results" role="listbox" id={list} aria-label="Matches" tabIndex={-1} onMouseDown={(e) => e.preventDefault()}>
          {results.map((r, k) => (
            <li key={k} role="option" id={`${list}-${k}`} aria-selected={k === at} ref={k === at ? (row) => row?.scrollIntoView?.({ block: 'nearest' }) : undefined}
              onPointerMove={() => setAt(k)} onClick={() => choose(r.value)}>
              {r.node}<span>{r.label}</span>{r.kind && <small>{r.kind}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
