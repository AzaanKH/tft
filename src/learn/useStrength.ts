import { useEffect, useState } from 'react';
import type { StrengthModel } from './strength';

/** What `npm run kb -- strength` learned from this patch. Undefined while it loads, null when there is none. */
export function useStrength(patch?: string) {
  const [model, setModel] = useState<StrengthModel | null>();
  useEffect(() => {
    if (!patch) return;
    let live = true;
    fetch(`./data/strength-${patch}.json`).then(r => r.ok ? r.json() as Promise<StrengthModel> : null).catch(() => null)
      .then(found => { if (live) setModel(found); });
    return () => { live = false; };
  }, [patch]);
  return model;
}
