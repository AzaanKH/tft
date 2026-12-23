import { ChevronDown } from 'lucide-react';
import type { LinkedMatch, RecordingMeta } from '../capture/api';
import type { ExplorerData } from '../explorer/data';
import { ordinal, TraitIcon, UnitIcon } from '../explorer/parts';
import { useExplorerData } from '../explorer/useExplorerData';
import { carriers, carryNames, displayName } from '../report/report';

const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const gameDate = (at: number) => dateFmt.format(at);
export function gameTitle(match: LinkedMatch | undefined, data?: ExplorerData): string {
  if (!match) return 'Unlinked recording';
  const names = carryNames(carriers(match.units), data);
  return `${ordinal(match.placement)}${names && ` with ${names}`}`;
}

/** Which of your games is open and, when there are more, a way to open another. Film room has no title of its own, so it goes here. */
export function GameBar({ game, games, onSelect, film, hideResults }: { game: RecordingMeta; games: RecordingMeta[]; onSelect: (id: string) => void; film?: boolean; /** Whether a game goes by its date alone, because its result is hidden. */ hideResults?: (id: string) => boolean }) {
  const explorer = useExplorerData();
  const data = explorer.status === 'ready' ? explorer.data : undefined;
  const hidden = hideResults?.(game.id);
  return (
    <div className="page-controls game-bar">
      {film && <h1>{hidden ? dateFmt.format(game.startedAt) : gameTitle(game.match, data)}</h1>}
      {!hidden && <time>{dateFmt.format(game.startedAt)}</time>}
      {games.length > 1 && <>
        <ChevronDown size={17} aria-hidden />
        {/* The list opens from anywhere on the title: the select lies over it, unseen. */}
        <select aria-label="Recording" value={game.id} onChange={(e) => onSelect(e.target.value)}>
          {games.map((g) => <option key={g.id} value={g.id}>{!hideResults?.(g.id) && `${gameTitle(g.match, data)}, `}{dateFmt.format(g.startedAt)}</option>)}
        </select>
      </>}
    </div>
  );
}

/** What the game ended with. */
export function FinalLineup({ match }: { match: LinkedMatch }) {
  const explorer = useExplorerData();
  const data = explorer.status === 'ready' ? explorer.data : undefined;
  return (
    <section className="lineup" aria-labelledby="lineup-title">
      <h2 id="lineup-title">Your final board, level {match.level}</h2>
      <div className="lineup-units" role="group" aria-label="Final board">
        {[...match.units].sort((a, b) => b.items.length - a.items.length).map((u, i) => {
          const unit = data?.units.findIndex((entry) => entry.id === u.id) ?? -1;
          return data && unit >= 0 ? <UnitIcon key={i} data={data} unit={unit} size={44} star={u.star}
            items={u.items.map((id) => data.items.findIndex((it) => it.id === id)).filter((j) => j >= 0)} />
            : <span key={i}>{displayName(u.id)}</span>;
        })}
      </div>
      <div className="lineup-traits" role="group" aria-label="Final traits">
        {[...match.traits].sort((a, b) => b.tier - a.tier || b.units - a.units).map(({ id, units, tier }) => {
          const index = data?.traits.findIndex((t) => t.id === id) ?? -1;
          const name = data?.traits[index]?.name ?? displayName(id);
          return <span key={id} className={`trait-pill trait-pill--${Math.min(tier, 4)}`}>
            {data && index >= 0 && <TraitIcon data={data} trait={index} size={15} />}{units} {name}
          </span>;
        })}
      </div>
    </section>
  );
}

/** Shown instead of a game until there is one. */
export function NoGames({ offline, onCapture }: { offline: boolean; onCapture: () => void }) {
  return (
    <main className="no-games">
      <h1>{offline ? 'Your games are in the Hexline app' : 'Record a game to see it here'}</h1>
      <p>{offline
        ? <>This page can't reach the recorder. Open the desktop app with <code>npm run app</code>, or run <code>npm run capture</code>.</>
        : 'Turn on automatic recording in Capture and play. Once the game is over, Hexline reads the video and finds the match at Riot.'}</p>
      <button type="button" className="button button--primary" onClick={onCapture}>Open Capture</button>
    </main>
  );
}
