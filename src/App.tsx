import { useState } from 'react';
import { CaptureView } from './capture/CaptureView';
import { ConnectAi } from './connect/ConnectDialog';
import { LabArea, type LabSection } from './explorer/LabArea';
import { FilmRoom } from './film/FilmRoom';
import { MatchReport, type FilmStart } from './report/MatchReport';

type Section = 'film' | 'report' | 'capture' | LabSection;

const SECTIONS: [Section, string][] = [
  ['learn', 'Learn'],
  ['film', 'Film room'],
  ['report', 'Match report'],
  ['explorer', 'Explorer'],
  ['lobby', 'Rank the lobby'],
  ['capture', 'Capture'],
];

export function App() {
  const [section, setSection] = useState<Section>('learn');
  /** The game that Film room and Match report show. */
  const [recordingId, setRecordingId] = useState<string>();
  /** Match report shows what your games have in common. */
  const [across, setAcross] = useState(false);
  /** Where another page asked Film room to open. */
  const [start, setStart] = useState<FilmStart>();
  /** The game that Match report asked Who wins? to open. */
  const [compare, setCompare] = useState<{ recording: string }>();
  const go = (next: Section) => {
    setStart(undefined);
    setSection(next);
  };
  const openFilm = (at: FilmStart) => {
    setRecordingId(at.recording);
    setStart(at);
    setSection('film');
  };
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
        {section === 'capture' && <CaptureView onOpenFilm={(id) => openFilm({ recording: id })} />}
        {section === 'film' && <FilmRoom recordingId={recordingId} onSelect={setRecordingId} start={start} onCapture={() => go('capture')} />}
        {section === 'report' && <MatchReport recordingId={recordingId} onSelect={setRecordingId} across={across} onAcross={setAcross} onFilm={openFilm} onCompare={(recording) => { setCompare({ recording }); go('learn'); }} onCapture={() => go('capture')} />}
      </div>
    </div>
  );
}
