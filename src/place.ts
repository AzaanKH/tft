import { useSyncExternalStore } from 'react';

/** Where the player is, by name. It lives in the window's history, so the back button of a mouse goes to the place before. */
type Place = Record<string, unknown>;

const saved = (): Place => (typeof history === 'undefined' ? {} : (history.state as Place | null) ?? {});
let place = saved();
let moving = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const same = (a: unknown, b: unknown) => Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b);

/**
 * Goes somewhere. What is not named stays as it is, and what one click changes is one step back.
 * `replace` corrects the current place without adding a step.
 */
export function visit(changes: Place, replace = false) {
  if (Object.entries(changes).every(([key, value]) => same(place[key], value))) return;
  place = { ...place, ...changes };
  if (replace || moving) history.replaceState(place, '');
  else {
    history.pushState(place, '');
    moving = true;
    setTimeout(() => { moving = false; });
  }
  tell();
}

/** Back to the start, forgetting where the player was. */
export function resetPlace() {
  place = {};
  moving = false;
  history.replaceState(null, '');
  tell();
}

if (typeof window !== 'undefined') window.addEventListener('popstate', () => {
  const next = saved();
  // History hands out copies. What did not change stays the same object, so nothing that watches it starts over.
  for (const key of Object.keys(next)) if (same(place[key], next[key])) next[key] = place[key];
  place = next;
  tell();
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function usePlace<T>(key: string): T | undefined {
  return useSyncExternalStore(subscribe, () => place[key] as T | undefined);
}
