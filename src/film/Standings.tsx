import { ChevronRight } from 'lucide-react';
import type { RoundReading, Timeline } from '../capture/api';
import { ordinal } from '../explorer/parts';
import type { Lit } from './Landscape';
import { knockedOut, placeByHealth, signed, standings } from './timeline';
import './standings.css';

/** The whole lobby after a round, healthiest first, as the in-game scoreboard would list it. Pointing at someone lights up their line in the landscape. */
export function Standings({ timeline, round, lines, onOpen }: { timeline: Timeline; round: RoundReading; lines: Lit; /** Makes it the short version, with this behind its title. */ onOpen?: () => void }) {
  const index = timeline.rounds.indexOf(round);
  const players = standings(timeline, index);
  const place = placeByHealth(timeline, index);
  const face = (seat: number) => {
    const picture = {
      className: 'face',
      'aria-label': seat === 0 ? 'You' : `Opponent ${seat}`,
      style: timeline.portraits ? {
        backgroundImage: `url(${timeline.portraits})`, backgroundSize: `${players.length * 100}% 100%`, backgroundPosition: `${(100 * seat) / (players.length - 1)}% 0`,
      } : undefined,
    };
    const twin = timeline.lobby?.[seat - 1]?.twin;
    if (seat === 0 || twin) return <i role="img" title={twin && 'Looks the same as another player, so their lines can’t be told apart'} {...picture} />;
    return <button type="button" title="Show this player’s health line" aria-pressed={lines.picked === seat} onClick={() => lines.pick(seat)}
      onPointerEnter={() => lines.point(seat)} onPointerLeave={() => lines.point(undefined)} onFocus={() => lines.point(seat)} onBlur={() => lines.point(undefined)} {...picture} />;
  };
  return (
    <section className="standings" data-short={onOpen ? true : undefined} aria-label={`Lobby after ${round.stage}`}>
      {onOpen ? <h2><button id="film-open-lobby" type="button" onClick={onOpen}>Lobby after {round.stage}<ChevronRight size={15} /></button></h2>
        : <h2>After {round.stage} {knockedOut(round) ? <span>You're out</span> : place && <span>You're {ordinal(place)} in health</span>}</h2>}
      <ol>
        {players.map(({ seat, hp, level, change }) => (
          <li key={seat} className={seat === 0 ? 'is-you' : undefined} data-out={hp !== undefined && hp <= 0 || undefined}>
            {face(seat)}
            <span className="standings-level">{onOpen && seat === 0 ? 'You' : [seat === 0 && 'You', level !== undefined && `Lv ${level}`].filter(Boolean).join(', ')}</span>
            {!onOpen && <>
              <span className="standings-bar">{hp !== undefined && hp > 0 && <i style={{ width: `${Math.min(100, hp)}%` }} />}</span>
              <b className={change ? change > 0 ? 'good' : 'bad' : undefined}>{change ? (change > 0 ? `+${change}` : signed(change)) : ''}</b>
            </>}
            <strong>{hp === undefined ? '?' : hp <= 0 ? 'Out' : hp}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}
