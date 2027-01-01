import { Suspense, useEffect, useState } from 'react';
import { ConnectAi } from './connect/ConnectDialog';
import { LabArea, type LabSection } from './explorer/LabArea';
import { CaptureView, FilmRoom, loadPages, MatchReport } from './pages';
import { usePlace, visit } from './place';
import type { Across, FilmStart } from './report/MatchReport';

type Section = 'film' | 'report' | 'capture' | LabSection;

const SECTIONS: [Section, string][] = [
  ['learn', 'Learn'],
  ['film', 'Film room'],
  ['report', 'Match report'],
  ['explorer', 'Explorer'],
  ['lobby', 'Rank the lobby'],
  ['capture', 'Capture'],
];

interface Page {
  section: Section;
  /** The game that Film room and Match report show. */
  recordingId?: string;
  /** Match report shows what your games have in common. */
  across?: Across;
  /** Where another page asked Film room to open. */
  start?: FilmStart;
}
const HOME: Page = { section: 'learn' };

export function App() {
  const page = usePlace<Page>('page') ?? HOME;
  const { section, recordingId, across = false, start } = page;
  /** The game that Match report asked Who wins? to open. */
  const [compare, setCompare] = useState<{ recording: string }>();
  useEffect(loadPages, []);
  // Another page or game starts outside the guided review, unless it asks for it.
  const open = (changes: Partial<Page>) => visit({ page: { ...page, ...changes }, guided: undefined, step: undefined, quick: undefined });
  const go = (next: Section) => open({ section: next, start: undefined });
  const openFilm = (at: FilmStart) => open({ section: 'film', recordingId: at.recording, start: at });
  /** Another game in the same view, which a guided review stays in. */
  const select = (id: string) => visit({ page: { ...page, recordingId: id }, step: undefined });
  /** The five-minute review of a game. */
  const review = (id: string) => visit({ page: { ...page, section: 'report', recordingId: id, across: false, start: undefined }, guided: undefined, step: undefined, quick: 0 });
  const setAcross = (on: Across) => visit({ page: { ...page, across: on } });
  const lab = section === 'learn' || section === 'explorer' || section === 'lobby' ? section : null;

  return (
    <div className="app-shell">
      <header className="top">
        <img className="brand" src="/hexline.svg" alt="Hexline" />
        <nav aria-label="Primary">
          {SECTIONS.map(([id, label]) => (
            <button key={id} aria-current={section === id ? 'page' : undefined} onClick={() => go(id)}>{label}</button>
          ))}
        </nav>
        <ConnectAi />
      </header>

      <div className="app-page">
        <LabArea section={lab} compare={compare} />
        <Suspense fallback={<p className="empty" role="status">Opening…</p>}>
        {section === 'capture' && <CaptureView onOpenFilm={(id) => openFilm({ recording: id })} onReview={review} />}
        {section === 'film' && <FilmRoom recordingId={recordingId} onSelect={select} start={start} onCapture={() => go('capture')} />}
        {section === 'report' && <MatchReport recordingId={recordingId} onSelect={select} across={across} onAcross={setAcross} onReview={review} onFilm={openFilm} onCompare={(recording) => { setCompare({ recording }); go('learn'); }} onCapture={() => go('capture')} />}
        </Suspense>
      </div>
    </div>
  );
}
