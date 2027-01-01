import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Legal } from '../Legal';
import { ExplorerView, LearnView, RankLobby } from '../pages';
import { boardsOf } from './engine';
import { useExplorerData } from './useExplorerData';
import './explorer.css';

export type LabSection = 'learn' | 'explorer' | 'lobby';

// Defer expensive tables until the first visit, then retain progress and scroll position.
function Page({ active, children }: { active: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(active);
  useEffect(() => { if (active) setVisited(true); }, [active]);
  return active || visited ? <main hidden={!active} className="lab-scroll"><Suspense fallback={<p className="empty" role="status">Opening…</p>}>{children}</Suspense><Legal /></main> : null;
}

export function LabArea({ section, compare }: { section: LabSection | null; compare?: { recording: string } }) {
  const state = useExplorerData();
  const data = state.status === 'ready' ? state.data : undefined;
  const boards = useMemo(() => data ? boardsOf(data) : [], [data]);

  return (
    <>
      {data && section && (
        <p className="page-controls snapshot" title={`${data.matches.length.toLocaleString()} games, updated ${new Date(data.generatedAt).toLocaleString()}`}>
          <span>Patch {data.patch}</span> <span>{boards.length.toLocaleString()} final boards</span>
        </p>
      )}
      {state.status === 'loading' && section && <p className="empty" role="status">Loading games…</p>}
      {state.status === 'missing' && section && section !== 'learn' && (
        <main className="lab-scroll">
          <div className="lab-page lab-missing">
            <h1>No games loaded yet</h1>
            <p>{state.message} Crawl some matches, then write the snapshot the app reads.</p>
            <pre>npm run kb -- crawl --tiers diamond --max 600{'\n'}npm run kb -- export</pre>
          </div>
        </main>
      )}
      {state.status !== 'loading' && <Page active={section === 'learn'}><LearnView data={data} boards={boards} compare={compare} active={section === 'learn'} /></Page>}
      {data && <>
        <Page active={section === 'explorer'}><ExplorerView data={data} boards={boards} /></Page>
        <Page active={section === 'lobby'}><RankLobby data={data} boards={boards} /></Page>
      </>}
    </>
  );
}
