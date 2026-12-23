import { useEffect, useState } from 'react';
import type { ExplorerData } from './data';

export type DataState =
  | { status: 'loading' }
  | { status: 'missing'; message: string }
  | { status: 'ready'; data: ExplorerData };

/** Loads the newest patch snapshot written by `npm run kb -- export` into public/data. */
export function useExplorerData(): DataState {
  const [state, setState] = useState<DataState>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const index = await fetch('./data/index.json');
        if (!index.ok) throw new Error('No snapshot found.');
        const { patches } = (await index.json()) as { patches: string[] };
        const file = await fetch(`./data/${patches[0]}.json`);
        if (!file.ok) throw new Error(`Snapshot for ${patches[0]} is missing.`);
        const data = (await file.json()) as ExplorerData;
        if (live) setState({ status: 'ready', data });
      } catch (error) {
        if (live) setState({ status: 'missing', message: error instanceof Error ? error.message : String(error) });
      }
    })();
    return () => { live = false; };
  }, []);
  return state;
}
