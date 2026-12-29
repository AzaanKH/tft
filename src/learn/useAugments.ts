import { useEffect, useState } from 'react';
import type { AugmentList } from './augments';

/** Every augment of a patch. Undefined while it loads, and null when there is no list for that patch. */
export function useAugments(patch: string) {
  const [all, setAll] = useState<AugmentList | null>();
  useEffect(() => {
    let live = true;
    fetch(`./data/augments-${patch}.json`).then((r) => r.ok ? r.json() as Promise<AugmentList> : null).catch(() => null)
      .then((found) => { if (live) setAll(found); });
    return () => { live = false; };
  }, [patch]);
  return all;
}
