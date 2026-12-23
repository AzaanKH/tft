import { useEffect, useRef } from 'react';
import type { RoundReading, Timeline } from '../capture/api';
import { clock, healthLost, knockedOut, leveledTo, lossText, signed, stageOf } from './timeline';

/** What happened, round by round. Opens on the rounds that cost health; the rest is one press away. */
export function Events({ timeline: { rounds, hp }, current, sofar, all, onAll, onSeek }: {
  timeline: Timeline; current?: RoundReading; /** The rest of the game is hidden. */ sofar?: boolean; all: boolean; onAll: (all: boolean) => void; onSeek: (time: number) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Keep the current event in view without scrolling anything but the list.
    const show = () => {
      const row = selected.current;
      const panel = list.current;
      if (!row || !panel) return;
      const top = row.offsetTop - panel.scrollTop;
      if (top < 0 || top + row.offsetHeight > panel.clientHeight) panel.scrollTop = row.offsetTop - panel.clientHeight / 3;
    };
    show();
    // A smaller window leaves a shorter list.
    const observer = new ResizeObserver(show);
    observer.observe(list.current!);
    return () => observer.disconnect();
  }, [current, all]);
  const costly = rounds.filter((r) => (healthLost(r) ?? 0) > 0 || knockedOut(r));

  function events(r: RoundReading, i: number, shown: RoundReading[]) {
    const lost = healthLost(r);
    const level = leveledTo(rounds, rounds.indexOf(r));
    const outcome = lossText(r) ?? 'Health not read';
    const showRound = all || (lost ?? 0) > 0;
    const left = [r.hpEnd === undefined ? undefined : r.hpEnd > 0 ? `${r.hpEnd} left` : `at ${signed(r.hpEnd)}`, r.goldEnd === undefined ? undefined : `${r.goldEnd} gold`, all && `${clock(r.end - r.start)} long`].filter(Boolean).join(', ');
    const event = (label: string, second: number, style: string, result?: string) => {
      const active = r === current && (result !== undefined || !showRound);
      return <button className={`event ${style}`} ref={active ? selected : undefined} aria-current={active || undefined}
        aria-label={`${result ? `${label}, ${result}` : `${label} in round ${r.stage}`}, ${r.goldEnd ?? 'unknown'} gold, ${r.hpEnd ?? 'unknown'} HP`}
        onClick={() => onSeek(second)}>
        <strong>{result ? r.stage : ''}</strong>
        <span><b>{result ?? label}</b>{result && left && <small>{left}</small>}</span>
        <time>{clock(second)}</time>
      </button>;
    };
    // Only health has precise change times. Level increases are known to the round.
    const out = knockedOut(r) && hp.find(([t, v]) => t >= r.start && t < r.end && v !== null && v <= 0);
    return <div key={r.stage} data-stage={i > 0 && stageOf(shown[i - 1]) !== stageOf(r) || undefined}>
      {showRound && event(`Round ${r.stage}`, r.start, (lost ?? 0) > 0 ? 'event--loss' : '', outcome)}
      {all && level !== undefined && event(`Level ${level}`, r.start, 'event--small')}
      {knockedOut(r) && event('Knocked out', out ? out[0] : r.start, 'event--loss event--small')}
    </div>;
  }

  return (
    <>
      <div className="pick" role="group" aria-label="Rounds shown">
        <button type="button" aria-pressed={!all} onClick={() => onAll(false)}>Cost health</button>
        <button type="button" aria-pressed={all} onClick={() => onAll(true)}>{sofar ? 'All so far' : rounds.length === 1 ? 'All rounds' : `All ${rounds.length} rounds`}</button>
      </div>
      <div className="events" ref={list}>
        {!all && !costly.length && <p>{sofar ? 'No health lost so far.' : 'No health loss was read in this game.'}</p>}
        {(all ? rounds : costly).map(events)}
      </div>
    </>
  );
}
