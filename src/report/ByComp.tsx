import { useMemo, type ReactNode } from 'react';
import type { RecordingMeta } from '../capture/api';
import { ordinal, UnitIcon } from '../explorer/parts';
import { useExplorerData } from '../explorer/useExplorerData';
import { gameDate } from '../film/GameBar';
import { Legal } from '../Legal';
import { resultsByComp, type CompResult } from './compResults';
import { ENOUGH } from './habits';
import { carryNames } from './report';
import './bycomp.css';

/** How each comp you play goes. */
export function ByComp({ games, onOpen, children }: { games: RecordingMeta[]; onOpen: (id: string) => void; children?: ReactNode }) {
  const explorer = useExplorerData();
  const data = explorer.status === 'ready' ? explorer.data : undefined;
  const linked = games.filter((g) => g.match);
  const comps = useMemo(() => resultsByComp(linked, data), [linked.map((g) => `${g.id}${g.patch}`).join(), data]);
  const dates = new Map(games.map((g) => [g.id, gameDate(g.startedAt)]));
  const patches = new Set(linked.map((g) => g.patch));
  const often = comps.filter((c) => c.games.length >= ENOUGH);
  const rare = comps.filter((c) => c.games.length < ENOUGH);
  const best = [...often].sort((a, b) => a.average - b.average)[0];
  const row = (c: CompResult) => <li key={c.games[0].id}>
    <div className="bycomp-units" aria-hidden="true">{data && c.core.map((id) => {
      const unit = data.units.findIndex((u) => u.id === id);
      return unit >= 0 && <UnitIcon key={id} data={data} unit={unit} size={52} />;
    })}</div>
    <div>
      <h3>{carryNames(c.core, data) || 'No items on the last board'}</h3>
      <ol>{c.games.map((g) => <li key={g.id}><button type="button" data-top={g.place <= 4 || undefined} aria-label={`Open ${dates.get(g.id)}, ${ordinal(g.place)}`}
        title={[dates.get(g.id), ordinal(g.place), patches.size > 1 && g.patch && `patch ${g.patch}`].filter(Boolean).join(', ')} onClick={() => onOpen(g.id)}>{g.place}</button></li>)}</ol>
    </div>
    <p><strong>{c.games.length === 1 ? ordinal(c.average) : c.average.toFixed(1)}</strong> {c.games.length === 1 ? 'in one game' : `on average, top 4 in ${c.top4} of ${c.games.length}`}
      {c.others && <small>{c.others.average.toFixed(1)} for {c.others.boards.toLocaleString()} ranked boards with the same carries, patch {data!.patch}</small>}</p>
  </li>;
  return <main className="report"><div className="report-page">{children}<div className="bycomp">
    {!comps.length ? <><h1>No finished games to compare yet</h1><p className="bycomp-note">Results show up here once Riot has published your matches.</p></> : <>
      <h1>{best ? `You finish best with ${carryNames(best.core.slice(0, 2), data)}` : 'How each comp goes for you'}</h1>
      <p className="bycomp-note">Each number is where a game finished, oldest first, and opens it. Filled ones are top 4. A few games of a comp can go well or badly by chance.</p>
      {often.length > 0 && <ul>{often.map(row)}</ul>}
      {rare.length > 0 && <><h2>Played once or twice</h2><ul data-rare>{rare.map(row)}</ul></>}
    </>}
  </div></div><Legal /></main>;
}
